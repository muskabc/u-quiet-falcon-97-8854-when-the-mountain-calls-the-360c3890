// When the Mountain Calls — the hand-in program.
//
// This program takes the finished game and hands it in: it copies game/ (the
// playable ASCII roguelike, static files only) and screenshots/ (four real
// renders of the game) into the output directory, then writes dossier.json
// there with the kit library's buildDossier, unchanged.
//
// Run it from anywhere; it finds the repository from its own location:
//
//   MAKEFUN_OUTPUT_DIR=out node main.ts
//
// With no MAKEFUN_OUTPUT_DIR it writes to /output, the grader's directory.
// The program runs twice and both runs must write the same bytes, so it
// starts by clearing the output directory's contents and every step below
// is deterministic: same files in, same bytes out.
//
// The output directory itself is never removed or chmodded into place: the
// grader pre-creates it under another user, and the program may write inside
// it without owning it. Removing it fails with EPERM and kills the run, so
// only its contents are cleared, and only as far as the program's own
// rights reach. Likewise the files it writes are set readable by any user
// (0644) and the directories enterable (0755), because the grader reads the
// output as a different user than the one running this program.
//
// Node 22+ runs this TypeScript file as it is. Standard library only, no
// install, no network.

import { chmodSync, cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

import { buildDossier } from './vendor/makefun-game.ts';

// The caps the gate judges the dossier against (RULES.txt): the text cap in
// UTF-8 bytes, at most four screenshots of at most 256 KiB each, and the
// game caps. Passing them makes this program fail exactly where the scorer
// would refuse the same input.
const DOSSIER_CAPS = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

// The two directories that make up the entry. Everything else in the
// repository (the kit, the transcripts, this program itself) stays out.
const ENTRY_DIRS = ['game', 'screenshots'];

/** The repository root: the directory this program lives in. */
function repoRoot(): string {
  return dirname(fileURLToPath(import.meta.url));
}

/** Where the entry goes: MAKEFUN_OUTPUT_DIR, else the grader's /output. */
function outputDir(): string {
  return resolve(process.env.MAKEFUN_OUTPUT_DIR || '/output');
}

/** Refuse an output directory that would swallow the repository or itself. */
function guardOutputDir(root: string, out: string): void {
  if (out === root || root.startsWith(out + sep)) {
    throw new Error(`output directory ${out} would swallow the repository at ${root}`);
  }
  for (const dir of ENTRY_DIRS) {
    const entryPath = join(root, dir);
    if (out === entryPath || out.startsWith(entryPath + sep)) {
      throw new Error(`output directory ${out} lives inside the entry's ${dir}/`);
    }
  }
}

/** Best-effort chmod: the grader's directory and its files may belong to
 * another user, so a permission fix we cannot apply must not kill the run.
 * Paths this program created are its own, so their chmod succeeds. */
function chmodBestEffort(path: string, mode: number): void {
  try {
    chmodSync(path, mode);
  } catch {
    // Not ours to change; carry on with the permissions it already has.
  }
}

/** Make sure the output directory exists and is enterable, then clear what
 * it holds. The directory itself is never removed: it may be the grader's,
 * pre-created under another user. Each leftover is removed as far as our
 * rights reach; anything left behind is overwritten below by the copy and
 * the dossier write, which is what makes a second run deterministic. */
function prepareOutputDir(out: string): void {
  mkdirSync(out, { recursive: true });
  chmodBestEffort(out, 0o755);
  for (const name of readdirSync(out)) {
    try {
      rmSync(join(out, name), { recursive: true, force: true });
    } catch {
      // A leftover we cannot remove (not ours); the copy below overwrites
      // the entries this program owns, so the hand-in stays correct.
    }
  }
}

/** Count the regular files under a directory, recursively. */
function countFiles(dir: string): number {
  let total = 0;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    total += entry.isDirectory() ? countFiles(join(dir, entry.name)) : 1;
  }
  return total;
}

/** Set a directory and everything under it readable/enterable by any user:
 * the directory itself 0755, files 0644, subdirectories 0755. The grader
 * reads the output as a different user, and the checkout's own modes
 * cannot be relied on. */
function fixPermissions(dir: string): void {
  chmodBestEffort(dir, 0o755);
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) {
      fixPermissions(path);
    } else if (entry.isFile()) {
      chmodBestEffort(path, 0o644);
    }
  }
}

/** Copy one entry directory into the output directory, files and all. */
function copyEntry(root: string, out: string, name: string): number {
  const from = join(root, name);
  if (!existsSync(from)) {
    throw new Error(`missing entry directory: ${from}`);
  }
  cpSync(from, join(out, name), { recursive: true });
  fixPermissions(join(out, name));
  return countFiles(join(out, name));
}

function main(): void {
  const root = repoRoot();
  const out = outputDir();
  guardOutputDir(root, out);

  // Clear the contents first: a second run must write the same bytes,
  // never inherit leftovers from an earlier one.
  prepareOutputDir(out);

  let copied = 0;
  for (const dir of ENTRY_DIRS) {
    copied += copyEntry(root, out, dir);
  }

  const dossier = buildDossier(out, DOSSIER_CAPS);
  const dossierPath = join(out, 'dossier.json');
  writeFileSync(dossierPath, dossier);
  chmodBestEffort(dossierPath, 0o644);

  // The gate rebuilds the dossier from the same files and compares byte
  // for byte, so prove here that a fresh rebuild of what was just written
  // matches, rather than finding out at submission time.
  const rebuilt = buildDossier(out, DOSSIER_CAPS);
  const written = readFileSync(dossierPath);
  if (!rebuilt.every((byte, i) => byte === written[i]) || rebuilt.length !== written.length) {
    throw new Error(`dossier.json does not match a fresh buildDossier of ${out}`);
  }

  const hash = createHash('sha256').update(dossier).digest('hex');
  console.log(`handed in ${copied} files to ${out}`);
  console.log(`dossier.json: ${dossier.length} bytes, sha256 ${hash}`);
}

main();
