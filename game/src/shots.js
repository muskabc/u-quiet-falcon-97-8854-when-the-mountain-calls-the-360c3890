// The screenshot scenes behind ?shot=start|encounter|return|end. Each one plays the real rules
// forward from a fresh world for a fixed seed, steered by a small autopilot (breadth-first
// paths to the next objective, sidesteps out of telegraphed lunges, a flare or a ration when
// hurt), so every frame is what a short game really looks like and the same seed always gives
// the same frame. No game rule is special-cased for the camera.

import { COLS, ROWS } from './config.js';

const MAX_TURNS = 700;

function dist(ax, ay, bx, by) {
  return Math.max(Math.abs(ax - bx), Math.abs(ay - by));
}

/** True when standing on (x, y) would eat a telegraphed lunge or slam next turn. */
function threatened(world, x, y) {
  const s = world.state;
  for (const e of s.enemies) {
    if (!e.alive) continue;
    if (e.crouching) {
      for (let step = 1; step <= 2; step += 1) {
        if (e.x + e.lungeDx * step === x && e.y + e.lungeDy * step === y) return true;
      }
    }
    if (e.rearing && dist(e.x, e.y, x, y) <= 1) return true;
  }
  return false;
}

/** A neighbouring tile that is safe to step onto, closest to (tx, ty). */
function safeStep(world, tx, ty) {
  const s = world.state;
  const p = s.player;
  let best = null;
  let bestScore = Infinity;
  for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const nx = p.x + dx;
    const ny = p.y + dy;
    if (!world.walkable(nx, ny) || world.enemyAt(nx, ny)) continue;
    if (threatened(world, nx, ny)) continue;
    const score = dist(nx, ny, tx, ty);
    if (score < bestScore) {
      bestScore = score;
      best = { dx, dy };
    }
  }
  return best;
}

/** The next objective tile for the climb: gear first, then the quest, then home. */
export function objective(world, mode) {
  const s = world.state;
  const p = s.player;
  if (mode === 'home') return { x: s.startAt.x, y: s.startAt.y, kind: 'home' };
  for (const kind of ['rope', 'boots', 'cloak', 'lantern']) {
    if (!s.gear[kind]) {
      const c = s.caches.find((cache) => cache.kind === kind && !cache.taken);
      if (c) return { x: c.x, y: c.y, kind: 'cache' };
    }
  }
  if (!s.objectiveDone) {
    if (s.quest.type === 'relic' && s.relicAt) return { x: s.relicAt.x, y: s.relicAt.y, kind: 'relic' };
    if (s.quest.type === 'curse' && s.shrineAt) {
      // Any walkable tile beside the shrine: stand there and use it (X).
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = s.shrineAt.x + dx;
        const ny = s.shrineAt.y + dy;
        if (world.walkable(nx, ny)) return { x: nx, y: ny, kind: 'shrine' };
      }
    }
    if (s.quest.type === 'beast') {
      const boss = s.enemies.find((e) => e.alive && e.kind === 'beast');
      if (boss) return { x: boss.x, y: boss.y, kind: 'boss' };
    }
  }
  return { x: s.startAt.x, y: s.startAt.y, kind: 'home' };
}

/** One autopilot turn toward the current objective. Returns false when the run is over. */
export function autoTurn(world, mode) {
  const s = world.state;
  if (s.phase !== 'play') return false;
  const p = s.player;

  if (s.player.hp <= 10 && s.rations > 0) {
    world.turn({ type: 'ration' });
    return s.phase === 'play';
  }
  // Out of the way of a telegraphed hit first; a flare is the fallback.
  if (threatened(world, p.x, p.y)) {
    const obj = objective(world, mode);
    const step = safeStep(world, obj.x, obj.y);
    if (step) {
      world.turn({ type: 'move', dx: step.dx, dy: step.dy });
      return s.phase === 'play';
    }
    if (s.flares > 0) {
      world.turn({ type: 'flare' });
      return s.phase === 'play';
    }
  }
  if (s.player.hp <= 6) {
    const near = s.enemies.filter((e) => e.alive && dist(e.x, e.y, p.x, p.y) === 1);
    if (near.length >= 2 && s.flares > 0) {
      world.turn({ type: 'flare' });
      return s.phase === 'play';
    }
    if (near.length === 1 && s.flares > 0 && near[0].kind !== 'goat') {
      world.turn({ type: 'flare' });
      return s.phase === 'play';
    }
  }
  // Never give an adjacent foe a free hit while walking on: strike the most dangerous one.
  const RANK = { beast: 5, alpha: 4, wolf: 3, brigand: 2, bat: 1, goat: 0 };
  let target = null;
  let targetRank = -1;
  for (const e of s.enemies) {
    if (!e.alive || dist(e.x, e.y, p.x, p.y) !== 1) continue;
    const rank = RANK[e.kind] ?? 0;
    if (rank > targetRank) {
      targetRank = rank;
      target = e;
    }
  }
  if (target) {
    world.turn({ type: 'move', dx: Math.sign(target.x - p.x), dy: Math.sign(target.y - p.y) });
    return s.phase === 'play';
  }

  const obj = objective(world, mode);
  if (obj.kind === 'shrine' && dist(p.x, p.y, obj.x, obj.y) === 0) {
    world.turn({ type: 'interact' });
    return s.phase === 'play';
  }
  if (obj.kind === 'boss') {
    const boss = s.enemies.find((e) => e.alive && e.kind === 'beast');
    if (boss && dist(p.x, p.y, boss.x, boss.y) === 1) {
      world.turn({ type: 'move', dx: Math.sign(boss.x - p.x), dy: Math.sign(boss.y - p.y) });
      return s.phase === 'play';
    }
  }

  const path = world.findPath(p.x, p.y, obj.x, obj.y, true)
    ?? world.findPath(p.x, p.y, obj.x, obj.y);
  if (path && path.length > 1) {
    const [nx, ny] = path[1];
    const foe = world.enemyAt(nx, ny);
    if (foe) {
      world.turn({ type: 'move', dx: Math.sign(nx - p.x), dy: Math.sign(ny - p.y) });
      return s.phase === 'play';
    }
    if (threatened(world, nx, ny)) {
      const step = safeStep(world, obj.x, obj.y);
      if (step) {
        world.turn({ type: 'move', dx: step.dx, dy: step.dy });
        return s.phase === 'play';
      }
    }
    world.turn({ type: 'move', dx: nx - p.x, dy: ny - p.y });
    return s.phase === 'play';
  }
  // No path: something is in the only doorway. Walk up to the nearest foe and clear it.
  let nearest = null;
  let nearestD = Infinity;
  for (const e of s.enemies) {
    if (!e.alive) continue;
    const d = dist(e.x, e.y, p.x, p.y);
    if (d < nearestD) {
      nearestD = d;
      nearest = e;
    }
  }
  if (nearest) {
    if (nearestD === 1) {
      world.turn({ type: 'move', dx: Math.sign(nearest.x - p.x), dy: Math.sign(nearest.y - p.y) });
      return s.phase === 'play';
    }
    const pathTo = world.findPath(p.x, p.y, nearest.x, nearest.y);
    if (pathTo && pathTo.length > 1) {
      const [nx, ny] = pathTo[1];
      world.turn({ type: 'move', dx: nx - p.x, dy: ny - p.y });
      return s.phase === 'play';
    }
  }
  world.turn({ type: 'wait' });
  return s.phase === 'play';
}

/** Steer toward a wolf until one crouches with the player in its lunge line. */
function stageEncounter(world) {
  const s = world.state;
  for (let i = 0; i < 220 && s.phase === 'play'; i += 1) {
    const p = s.player;
    const croucher = s.enemies.find((e) => e.alive && e.crouching);
    if (croucher && threatened(world, p.x, p.y)) return;
    // Find the nearest wolf and a staging tile two off it in a straight line.
    let wolf = null;
    let wolfD = Infinity;
    for (const e of s.enemies) {
      if (!e.alive || (e.kind !== 'wolf' && e.kind !== 'alpha')) continue;
      const d = dist(e.x, e.y, p.x, p.y);
      if (d < wolfD) {
        wolfD = d;
        wolf = e;
      }
    }
    if (!wolf) return;
    const aligned = (wolf.x === p.x && Math.abs(wolf.y - p.y) === 2)
      || (wolf.y === p.y && Math.abs(wolf.x - p.x) === 2);
    if (aligned) {
      world.turn({ type: 'wait' });
      continue;
    }
    if (s.player.hp <= 10 && s.rations > 0) {
      world.turn({ type: 'ration' });
      continue;
    }
    // Strike a foe that has closed in rather than let it bite for free.
    const RANK = { beast: 5, alpha: 4, wolf: 3, brigand: 2, bat: 1, goat: 0 };
    let foe = null;
    let foeRank = -1;
    for (const e of s.enemies) {
      if (!e.alive || dist(e.x, e.y, p.x, p.y) !== 1) continue;
      const rank = RANK[e.kind] ?? 0;
      if (rank > foeRank) {
        foeRank = rank;
        foe = e;
      }
    }
    if (foe) {
      world.turn({ type: 'move', dx: Math.sign(foe.x - p.x), dy: Math.sign(foe.y - p.y) });
      continue;
    }
    // Walk to a staging tile: two tiles off the wolf, same row or column, clear line.
    let staged = null;
    const candidates = [
      [wolf.x - 2, wolf.y], [wolf.x + 2, wolf.y],
      [wolf.x, wolf.y - 2], [wolf.x, wolf.y + 2],
    ];
    for (const [sx, sy] of candidates) {
      if (sx < 1 || sy < 1 || sx >= COLS - 1 || sy >= ROWS - 1) continue;
      if (!world.walkable(sx, sy) || world.enemyAt(sx, sy)) continue;
      const path = world.findPath(p.x, p.y, sx, sy, true) ?? world.findPath(p.x, p.y, sx, sy);
      if (path) {
        staged = path;
        break;
      }
    }
    if (staged && staged.length > 1) {
      const [nx, ny] = staged[1];
      world.turn({ type: 'move', dx: nx - p.x, dy: ny - p.y });
    } else {
      // No staging tile reachable: close in on the wolf itself.
      const path = world.findPath(p.x, p.y, wolf.x, wolf.y, true) ?? world.findPath(p.x, p.y, wolf.x, wolf.y);
      if (path && path.length > 1) {
        const [nx, ny] = path[1];
        world.turn({ type: 'move', dx: nx - p.x, dy: ny - p.y });
      } else {
        world.turn({ type: 'wait' });
      }
    }
  }
}

/**
 * Set `world` to the named scene (start, encounter, return or end) and return the screen to
 * draw over it.
 */
export function stageShot(name, world) {
  const s = world.state;
  if (name === 'encounter') {
    stageEncounter(world);
    return { screen: 'play' };
  }
  if (name === 'return' || name === 'end') {
    for (let i = 0; i < MAX_TURNS && s.phase === 'play' && !s.objectiveDone; i += 1) {
      autoTurn(world, 'quest');
    }
    if (name === 'return') {
      // Walk back down the changed pass far enough to meet the rockfall and the stir.
      for (let i = 0; i < 20 && s.phase === 'play'; i += 1) autoTurn(world, 'home');
      return { screen: 'play' };
    }
    for (let i = 0; i < MAX_TURNS && s.phase === 'play'; i += 1) autoTurn(world, 'home');
    return { screen: s.phase === 'won' ? 'won' : s.phase === 'dead' ? 'dead' : 'play' };
  }
  return { screen: 'play' };
}
