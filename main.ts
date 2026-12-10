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
// starts by clearing the output directory and every step below is
// deterministic: same files in, same bytes out.
//
// Node 22+ runs this TypeScript file as it is. Standard library only, no
// install, no network.

import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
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

/** Count the regular files under a directory, recursively. */
function countFiles(dir: string): number {
  let total = 0;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    total += entry.isDirectory() ? countFiles(join(dir, entry.name)) : 1;
  }
  return total;
}

/** Copy one entry directory into the output directory, files and all. */
function copyEntry(root: string, out: string, name: string): number {
  const from = join(root, name);
  if (!existsSync(from)) {
    throw new Error(`missing entry directory: ${from}`);
  }
  cpSync(from, join(out, name), { recursive: true });
  return countFiles(join(out, name));
}

function main(): void {
  const root = repoRoot();
  const out = outputDir();
  guardOutputDir(root, out);

  // Clear first: a second run must write the same bytes, never inherit
  // leftovers from an earlier one.
  rmSync(out, { recursive: true, force: true });
  mkdirSync(out, { recursive: true });

  let copied = 0;
  for (const dir of ENTRY_DIRS) {
    copied += copyEntry(root, out, dir);
  }

  const dossier = buildDossier(out, DOSSIER_CAPS);
  const dossierPath = join(out, 'dossier.json');
  writeFileSync(dossierPath, dossier);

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
