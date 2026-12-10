// The game's rules and state, with no drawing and no browser in it: a seeded mountain pass of
// nine connected regions, one @ adventurer, keyboard turns, one quest per seed (recover a relic,
// break a curse, drive out a beast), gear that gates danger, and a pass that changes on the way
// back. turn() advances one turn and returns what happened as bit flags.
//
// The tactical heart is the telegraphed attack: a wolf that lines up two tiles away crouches
// for a turn, then lunges; a beast rears before it slams the tiles around it. Both are shown on
// the map, so the choice — sidestep, block with a flare, or take the hit — is a real one.

import { COLS, ROWS, REGION_W, REGION_H, REGION_NAMES, T, PLAYER_MAX_HP, PLAYER_ATTACK } from './config.js';
import { createRandom, int, pick } from './random.js';

export const EVENT_HIT = 1;
export const EVENT_KILL = 2;
export const EVENT_PICKUP = 4;
export const EVENT_QUEST = 8;
export const EVENT_CHANGED = 16;
export const EVENT_WIN = 32;
export const EVENT_DEAD = 64;
export const EVENT_COLD = 128;
export const EVENT_FLARE = 256;

const QUEST_DEFS = [
  {
    type: 'relic',
    verb: 'Recover the relic',
    done: 'Relic recovered',
    places: {
      7: 'past the frozen falls',
      8: 'in the dark below the falls',
      9: 'on the summit cairn',
    },
  },
  {
    type: 'curse',
    verb: 'Break the curse',
    done: 'Curse broken',
    places: {
      7: 'where the falls froze',
      8: 'in the lightless cave',
      9: 'on the summit',
    },
  },
  {
    type: 'beast',
    verb: 'Drive out the beast',
    done: 'Beast driven out',
    places: {
      7: 'among the frozen falls',
      8: 'in the deepest dark',
      9: 'at the top of the world',
    },
  },
];

// Doors cut through the ridges between regions: [x, y] of the gap tile. The first eight trace
// the serpentine trail 1-2-3-4-5-6-7-8-9; the last three are side passes that only matter
// once the rockfall blocks the trail.
const DOORS = [
  [20, 20], [40, 20], [50, 16], [40, 12],
  [20, 12], [10, 8], [20, 4], [40, 4],
  [30, 16], [30, 8], [50, 8],
];

const ENEMY_DEFS = {
  goat: { glyph: 'g', name: 'goat', hp: 4, dmg: 1, hunt: 1 },
  wolf: { glyph: 'w', name: 'wolf', hp: 8, dmg: 2, hunt: 7 },
  brigand: { glyph: 'r', name: 'brigand', hp: 8, dmg: 2, hunt: 6 },
  bat: { glyph: 'b', name: 'bat', hp: 3, dmg: 1, hunt: 6 },
  beast: { glyph: 'B', name: 'the Beast', hp: 12, dmg: 3, hunt: 8 },
  alpha: { glyph: 'W', name: 'alpha wolf', hp: 8, dmg: 3, hunt: 8 },
};

/** Region number (1-9) of a tile, by the serpentine numbering in config.js. */
export function regionOf(x, y) {
  const col = Math.floor(x / REGION_W);
  const row = Math.floor(y / REGION_H);
  if (row === 2) return col + 1;
  if (row === 1) return 6 - col;
  return 7 + col;
}

/** Chebyshev distance, the ruler every AI in this game uses. */
function dist(ax, ay, bx, by) {
  return Math.max(Math.abs(ax - bx), Math.abs(ay - by));
}

export function createWorld(seed) {
  const random = createRandom(seed);
  const questDef = QUEST_DEFS[seed % QUEST_DEFS.length];
  const targetRegion = 7 + Math.floor(random() * 3);
  const clue = `The ${questDef.type === 'relic' ? 'relic sleeps' : questDef.type === 'curse' ? 'curse was laid' : 'beast dens'} ${questDef.places[targetRegion]} — Region ${targetRegion}, ${REGION_NAMES[targetRegion]}.`;

  const state = {
    seed,
    quest: questDef,
    targetRegion,
    clue,
    map: [],
    player: { x: 10, y: 20, hp: PLAYER_MAX_HP, maxHp: PLAYER_MAX_HP },
    enemies: [],
    caches: [],
    gear: { rope: false, cloak: false, lantern: false, boots: false },
    flares: 0,
    rations: 0,
    turns: 0,
    kills: 0,
    regionsVisited: new Set([1]),
    log: [],
    phase: 'play',
    objectiveDone: false,
    changed: false,
    storm: false,
    cause: '',
    coldCounter: 0,
    relicAt: null,
    shrineAt: null,
    startAt: { x: 10, y: 20 },
  };

  function log(message) {
    state.log.push(message);
    if (state.log.length > 40) state.log.shift();
  }

  function inBounds(x, y) {
    return x >= 0 && x < COLS && y >= 0 && y < ROWS;
  }

  function tileAt(x, y) {
    return inBounds(x, y) ? state.map[y][x] : T.ROCK;
  }

  function enemyAt(x, y) {
    for (const e of state.enemies) if (e.alive && e.x === x && e.y === y) return e;
    return null;
  }

  function cacheAt(x, y) {
    for (const c of state.caches) if (!c.taken && c.x === x && c.y === y) return c;
    return null;
  }

  function walkable(x, y) {
    if (!inBounds(x, y)) return false;
    const t = tileAt(x, y);
    if (t === T.ROCK || t === T.TREE || t === T.WATER || t === T.SHRINE) return false;
    if (t === T.CHASM && !state.gear.rope) return false;
    return true;
  }

  function nearDoor(x, y) {
    for (const [dx, dy] of DOORS) {
      if (Math.abs(dx - x) + Math.abs(dy - y) <= 1) return true;
    }
    return false;
  }

  function randomFloorTile(region, margin) {
    for (let tries = 0; tries < 200; tries += 1) {
      const row = region <= 3 ? 2 : region <= 6 ? 1 : 0;
      // Regions are numbered serpentine, so recover the grid cell from the number.
      const gridCol = row === 2 ? region - 1 : row === 1 ? 6 - region : region - 7;
      const gridRow = row;
      const x = gridCol * REGION_W + int(random, margin, REGION_W - 1 - margin);
      const y = gridRow * REGION_H + int(random, margin, REGION_H - 1 - margin);
      const t = tileAt(x, y);
      // Never seal a doorway: a tree or rock beside a door would block the only way through.
      if ((t === T.FLOOR || t === T.GRASS || t === T.SNOW) && !nearDoor(x, y) && !enemyAt(x, y)
        && !(x === state.startAt.x && y === state.startAt.y) && dist(x, y, state.startAt.x, state.startAt.y) > 3) {
        return { x, y };
      }
    }
    return null;
  }

  function scatter(region, glyph, count, floorOnly) {
    for (let i = 0; i < count; i += 1) {
      const spot = randomFloorTile(region, 1);
      if (!spot) continue;
      if (floorOnly && tileAt(spot.x, spot.y) !== T.FLOOR) continue;
      state.map[spot.y][spot.x] = glyph;
    }
  }

  function build() {
    // Base ground: meadow grass low down, bare rock high up.
    for (let y = 0; y < ROWS; y += 1) {
      state.map[y] = [];
      for (let x = 0; x < COLS; x += 1) {
        state.map[y][x] = y >= 16 ? T.GRASS : T.FLOOR;
      }
    }
    // Ridges between regions and the outer wall.
    for (let x = 0; x < COLS; x += 1) {
      state.map[0][x] = T.ROCK;
      state.map[ROWS - 1][x] = T.ROCK;
      state.map[8][x] = T.ROCK;
      state.map[16][x] = T.ROCK;
    }
    for (let y = 0; y < ROWS; y += 1) {
      state.map[y][0] = T.ROCK;
      state.map[y][COLS - 1] = T.ROCK;
      state.map[y][20] = T.ROCK;
      state.map[y][40] = T.ROCK;
    }
    // Doors through the ridges.
    for (const [dx, dy] of DOORS) state.map[dy][dx] = T.FLOOR;
    // The Stream (region 3): a band of water with a plank bridge.
    for (let x = 41; x <= 58; x += 1) state.map[21][x] = T.WATER;
    state.map[21][47] = T.BRIDGE;
    state.map[21][48] = T.BRIDGE;
    state.map[21][49] = T.BRIDGE;
    // The Chasm (region 5): a crack two tiles wide, full height of the region bar the doors.
    for (let y = 9; y <= 14; y += 1) {
      state.map[y][29] = T.CHASM;
      state.map[y][30] = T.CHASM;
    }
    // The Frozen Falls (region 7): snow drifts.
    scatter(7, T.SNOW, 42, false);
    // The Scree (region 4): loose stone underfoot.
    scatter(4, T.SCREE, 16, true);
    // Trees low down, pillars in the caves.
    scatter(1, T.TREE, 6, false);
    scatter(2, T.TREE, 14, false);
    scatter(8, T.ROCK, 8, true);
    // The Old Shrine (region 6) keeps its altar.
    state.map[11][10] = T.SHRINE;
    // Trailhead cairn where the climb starts.
    state.map[state.startAt.y][state.startAt.x] = T.TRAILHEAD;

    // Supply caches: fixed kinds, seeded spots inside their regions.
    const cacheDefs = [
      { kind: 'rope', region: 3, x: 55, y: 19, name: 'ROPE' },
      { kind: 'boots', region: 4, x: 42, y: 11, name: 'IRON BOOTS' },
      { kind: 'cloak', region: 6, x: 12, y: 13, name: 'WARM CLOAK' },
      { kind: 'lantern', region: 6, x: 6, y: 14, name: 'LANTERN' },
      { kind: 'ration', region: 2, x: 25, y: 21, name: 'RATION' },
      { kind: 'flare', region: 4, x: 55, y: 10, name: 'FLARE' },
      { kind: 'ration', region: 7, x: 5, y: 3, name: 'RATION' },
      { kind: 'flare', region: 5, x: 25, y: 10, name: 'FLARE' },
      { kind: 'ration', region: 5, x: 35, y: 14, name: 'RATION' },
      { kind: 'ration', region: 8, x: 25, y: 3, name: 'RATION' },
    ];
    for (const def of cacheDefs) {
      state.caches.push({ ...def, taken: false });
      state.map[def.y][def.x] = T.CACHE;
    }

    // The quest's target, in the seeded region.
    if (questDef.type === 'relic') {
      const spot = randomFloorTile(targetRegion, 2);
      if (spot) {
        state.relicAt = spot;
        state.map[spot.y][spot.x] = T.RELIC;
      }
    } else if (questDef.type === 'curse') {
      const spot = randomFloorTile(targetRegion, 2);
      if (spot) {
        state.shrineAt = spot;
        state.map[spot.y][spot.x] = T.SHRINE;
      }
    }

    // The pass's inhabitants.
    const spawns = [
      ['goat', 1, 2], ['goat', 2, 2], ['wolf', 2, 1], ['goat', 3, 1], ['wolf', 3, 1],
      ['wolf', 4, 2], ['wolf', 5, 1], ['brigand', 5, 1], ['brigand', 6, 1], ['wolf', 6, 1],
      ['wolf', 7, 2], ['brigand', 7, 1], ['bat', 8, 3], ['brigand', 8, 1],
      ['wolf', 9, 1],
    ];
    for (const [kind, region, count] of spawns) {
      for (let i = 0; i < count; i += 1) {
        const spot = randomFloorTile(region, 1);
        if (!spot) continue;
        const def = ENEMY_DEFS[kind];
        state.enemies.push({
          kind, glyph: def.glyph, name: def.name, x: spot.x, y: spot.y,
          hp: def.hp, maxHp: def.hp, dmg: def.dmg, hunt: def.hunt,
          alive: true, crouching: false, lungeDx: 0, lungeDy: 0, rearing: false, winded: 0, flee: 0,
        });
      }
    }
    if (questDef.type === 'beast') {
      const spot = randomFloorTile(targetRegion, 2);
      if (spot) {
        const def = ENEMY_DEFS.beast;
        state.enemies.push({
          kind: 'beast', glyph: def.glyph, name: def.name, x: spot.x, y: spot.y,
          hp: def.hp, maxHp: def.hp, dmg: def.dmg, hunt: def.hunt,
          alive: true, crouching: false, lungeDx: 0, lungeDy: 0, rearing: false, winded: 0, flee: 0,
        });
      }
    }
  }

  function visionRadius() {
    let r = state.gear.lantern ? 9 : 5;
    if (regionOf(state.player.x, state.player.y) === 8 && !state.gear.lantern) r = 3;
    if (state.storm) r = Math.max(3, r - 1);
    return r;
  }

  function hurtPlayer(amount, cause) {
    state.player.hp -= amount;
    state.cause = cause;
    if (state.player.hp <= 0) {
      state.player.hp = 0;
      state.phase = 'dead';
      log(`You fall. ${cause}. The mountain keeps you.`);
      return EVENT_DEAD;
    }
    return EVENT_HIT;
  }

  function completeObjective(how) {
    state.objectiveDone = true;
    log(how);
    log(`${state.quest.done} — now get back to the trailhead, alive.`);
    wakeMountain();
    return EVENT_QUEST | EVENT_CHANGED;
  }

  // The return journey: rockfall blocks the old trail, a crack opens a new way, a storm rolls
  // in, and the pass stirs — wolves and an alpha move into the regions between you and home.
  function wakeMountain() {
    state.changed = true;
    state.storm = true;
    const rubble = [[20, 12], [40, 12]];
    for (const [x, y] of rubble) state.map[y][x] = T.ROCK;
    state.map[19][20] = T.FLOOR;
    log('THE MOUNTAIN WAKES — rockfall blocks the old trail!');
    log('A crack splits the ridge — a new way opens near the Trailhead.');
    for (let i = 0; i < 12; i += 1) {
      const spot = randomFloorTile(pick(random, [7, 8]), 1);
      if (spot) state.map[spot.y][spot.x] = T.SNOW;
    }
    const midRegions = [4, 5, 6].filter((r) => r !== state.targetRegion);
    const kinds = ['wolf', 'wolf', 'alpha'];
    for (const kind of kinds) {
      const region = pick(random, midRegions);
      const spot = randomFloorTile(region, 1);
      if (!spot) continue;
      const def = ENEMY_DEFS[kind];
      state.enemies.push({
        kind, glyph: def.glyph, name: def.name, x: spot.x, y: spot.y,
        hp: def.hp, maxHp: def.hp, dmg: def.dmg, hunt: def.hunt,
        alive: true, crouching: false, lungeDx: 0, lungeDy: 0, rearing: false, winded: 0, flee: 0,
      });
    }
    log('Something stirs in the pass behind you...');
  }

  function takeCache(cache) {
    cache.taken = true;
    state.map[cache.y][cache.x] = T.FLOOR;
    if (cache.kind === 'ration') {
      state.rations += 1;
      log(`Found a RATION (+8 HP when used, R).`);
    } else if (cache.kind === 'flare') {
      state.flares += 1;
      log(`Found a FLARE (F drives beasts back — but the light wakes things).`);
    } else {
      state.gear[cache.kind] = true;
      if (cache.kind === 'rope') log('Found a ROPE — now you can cross the chasm (v).');
      if (cache.kind === 'boots') log('Found IRON BOOTS — the scree (;) will not trip you now.');
      if (cache.kind === 'cloak') log('Found a WARM CLOAK — the cold of the Frozen Falls cannot bite.');
      if (cache.kind === 'lantern') log('Found a LANTERN — the dark caves are yours to see.');
    }
    return EVENT_PICKUP;
  }

  function attackEnemy(enemy) {
    enemy.hp -= PLAYER_ATTACK;
    if (enemy.hp <= 0) {
      enemy.alive = false;
      state.kills += 1;
      log(`You strike the ${enemy.name} (${PLAYER_ATTACK}) — it falls!`);
      if (enemy.kind === 'beast') return EVENT_KILL | completeObjective('The Beast is driven from the pass!');
      return EVENT_KILL;
    }
    log(`You hit the ${enemy.name} (${PLAYER_ATTACK}). It has ${enemy.hp} HP left.`);
    return 0;
  }

  function useFlare() {
    if (state.flares <= 0) {
      log('No flares left.');
      return 0;
    }
    state.flares -= 1;
    let driven = 0;
    for (const e of state.enemies) {
      if (!e.alive) continue;
      if ((e.kind === 'wolf' || e.kind === 'alpha' || e.kind === 'beast' || e.kind === 'bat')
        && dist(e.x, e.y, state.player.x, state.player.y) <= 4) {
        e.flee = 2;
        e.crouching = false;
        e.rearing = false;
        driven += 1;
        for (let step = 0; step < 3; step += 1) {
          const dx = Math.sign(e.x - state.player.x);
          const dy = Math.sign(e.y - state.player.y);
          const nx = e.x + dx;
          const ny = e.y + dy;
          if (walkable(nx, ny) && !enemyAt(nx, ny) && !(nx === state.player.x && ny === state.player.y)) {
            e.x = nx;
            e.y = ny;
          } else break;
        }
      }
    }
    log(`The flare bursts — ${driven} beast${driven === 1 ? '' : 's'} recoil${driven === 1 ? 's' : ''}! But the light wakes things nearby...`);
    return EVENT_FLARE;
  }

  function useRation() {
    if (state.rations <= 0) {
      log('No rations left.');
      return 0;
    }
    if (state.player.hp >= state.player.maxHp) {
      log('Already hale — save the ration.');
      return 0;
    }
    state.rations -= 1;
    state.player.hp = Math.min(state.player.maxHp, state.player.hp + 8);
    log(`You eat a ration. HP ${state.player.hp}/${state.player.maxHp}.`);
    return 0;
  }

  function moveEnemy(e) {
    if (!e.alive) return 0;
    if (e.winded > 0) {
      e.winded -= 1;
      return 0;
    }
    const p = state.player;
    const d = dist(e.x, e.y, p.x, p.y);
    // A crouching wolf lunges two tiles along its line; a rearing beast slams around itself.
    if (e.crouching) {
      e.crouching = false;
      let hit = false;
      for (let step = 1; step <= 2; step += 1) {
        const nx = e.x + e.lungeDx * step;
        const ny = e.y + e.lungeDy * step;
        if (!walkable(nx, ny)) break;
        if (nx === p.x && ny === p.y) hit = true;
        e.x = nx;
        e.y = ny;
        if (hit) break;
      }
      if (hit) {
        log(`The ${e.name} lunges and catches you! (-${e.dmg + 1} HP)`);
        return hurtPlayer(e.dmg + 1, `caught by a ${e.name}'s lunge`);
      }
      log(`The ${e.name} lunges — and finds only air. It is winded.`);
      e.winded = 1;
      return 0;
    }
    if (e.rearing) {
      e.rearing = false;
      if (d <= 1) {
        log(`The Beast slams the ground around you! (-${e.dmg} HP)`);
        return hurtPlayer(e.dmg, "crushed by the Beast's slam");
      }
      log('The Beast slams — you are clear of it.');
      e.winded = 1;
      return 0;
    }
    if (e.flee > 0) {
      e.flee -= 1;
      const dx = Math.sign(e.x - p.x);
      const dy = Math.sign(e.y - p.y);
      const nx = e.x + dx;
      const ny = e.y + dy;
      if (walkable(nx, ny) && !enemyAt(nx, ny) && !(nx === p.x && ny === p.y)) {
        e.x = nx;
        e.y = ny;
      }
      return 0;
    }
    // Telegraphs: a wolf two tiles off in a straight line crouches; a beast beside you rears.
    if (e.kind === 'wolf' || e.kind === 'alpha') {
      const aligned = (e.x === p.x && Math.abs(e.y - p.y) === 2) || (e.y === p.y && Math.abs(e.x - p.x) === 2);
      if (aligned && random() < 0.8) {
        e.crouching = true;
        e.lungeDx = Math.sign(p.x - e.x);
        e.lungeDy = Math.sign(p.y - e.y);
        log(`The ${e.name} crouches — it will lunge! Sidestep, or F for a flare.`);
        return 0;
      }
    }
    if (e.kind === 'beast' && d === 1 && random() < 0.5) {
      e.rearing = true;
      log('The Beast rears up — its slam is coming! Step back!');
      return 0;
    }
    // Hunt, wander, or nip at the adventurer.
    if (d <= e.hunt) {
      if (d === 1) {
        log(`The ${e.name} bites you. (-${e.dmg} HP)`);
        return hurtPlayer(e.dmg, `mauled by a ${e.name}`);
      }
      const stepX = Math.sign(p.x - e.x);
      const stepY = Math.sign(p.y - e.y);
      const tryFirst = Math.abs(p.x - e.x) >= Math.abs(p.y - e.y)
        ? [[stepX, 0], [0, stepY]] : [[0, stepY], [stepX, 0]];
      for (const [dx, dy] of tryFirst) {
        const nx = e.x + dx;
        const ny = e.y + dy;
        if (walkable(nx, ny) && !enemyAt(nx, ny) && !(nx === p.x && ny === p.y)) {
          e.x = nx;
          e.y = ny;
          return 0;
        }
      }
      return 0;
    }
    if (e.kind === 'bat' || random() < 0.4) {
      const dx = int(random, -1, 1);
      const dy = int(random, -1, 1);
      const nx = e.x + dx;
      const ny = e.y + dy;
      if (walkable(nx, ny) && !enemyAt(nx, ny) && !(nx === p.x && ny === p.y)) {
        e.x = nx;
        e.y = ny;
      }
    }
    return 0;
  }

  function enemiesAct() {
    let events = 0;
    for (const e of state.enemies) {
      events |= moveEnemy(e);
      if (state.phase === 'dead') break;
    }
    return events;
  }

  function coldCheck() {
    if (state.phase !== 'play') return 0;
    if (regionOf(state.player.x, state.player.y) !== 7 || state.gear.cloak) return 0;
    state.coldCounter += 1;
    if (state.coldCounter % 4 === 0) {
      log('The cold of the Frozen Falls bites. (-1 HP)');
      return hurtPlayer(1, 'frozen in the Frozen Falls') | EVENT_COLD;
    }
    return 0;
  }

  /**
   * One keyboard turn. `action` is { type: 'move', dx, dy }, { type: 'wait' },
   * { type: 'flare' }, { type: 'ration' } or { type: 'interact' }. Returns event flags.
   */
  function turn(action) {
    if (state.phase !== 'play') return 0;
    let events = 0;
    state.turns += 1;
    const p = state.player;

    if (action.type === 'move') {
      const nx = p.x + action.dx;
      const ny = p.y + action.dy;
      const foe = enemyAt(nx, ny);
      if (foe) {
        events |= attackEnemy(foe);
      } else if (!walkable(nx, ny)) {
        const t = tileAt(nx, ny);
        if (t === T.CHASM) log('The chasm yawns below — you need a ROPE to cross.');
        else if (t === T.WATER) log('Cold mountain water. The bridge is the way across.');
        else log('No way through there.');
      } else if (tileAt(nx, ny) === T.SCREE && !state.gear.boots && random() < 0.5) {
        // Loose stone: half the time the step fails and the turn is lost. Iron boots
        // make it solid ground. The pass is never sealed by scree alone.
        log('You slip on the scree and stay put. Iron boots would help.');
      } else {
        p.x = nx;
        p.y = ny;
        state.regionsVisited.add(regionOf(nx, ny));
        const cache = cacheAt(nx, ny);
        if (cache) events |= takeCache(cache);
        if (tileAt(nx, ny) === T.RELIC && !state.objectiveDone && state.quest.type === 'relic') {
          state.map[ny][nx] = T.FLOOR;
          events |= completeObjective('You lift the relic from its resting place. It is warm as a coal.');
        }
        if (tileAt(nx, ny) === T.TRAILHEAD && state.objectiveDone) {
          state.phase = 'won';
          log('You step onto the trailhead cairn. The mountain lets you go.');
          events |= EVENT_WIN;
        } else if (tileAt(nx, ny) === T.TRAILHEAD && !state.objectiveDone) {
          log('The trailhead waits — your quest is unfinished.');
        }
      }
    } else if (action.type === 'flare') {
      events |= useFlare();
    } else if (action.type === 'ration') {
      events |= useRation();
    } else if (action.type === 'interact') {
      const shrine = state.shrineAt;
      if (state.quest.type === 'curse' && !state.objectiveDone && shrine
        && dist(p.x, p.y, shrine.x, shrine.y) === 1) {
        state.map[shrine.y][shrine.x] = T.FLOOR;
        events |= completeObjective('You speak the unbinding word. The shrine cracks, and the curse lifts like smoke.');
      } else {
        log('Nothing here answers you.');
      }
    }
    // Wait costs a turn too; every action lets the pass move.
    if (state.phase === 'play') events |= enemiesAct();
    if (state.phase === 'play') events |= coldCheck();
    return events;
  }

  /** Breadth-first path from (sx, sy) to (tx, ty) over tiles walkable with current gear.
   *  With `cautious`, the path also keeps clear of live foes (except beside the target),
   *  so a traveller does not blunder into a pack while crossing a region. */
  function findPath(sx, sy, tx, ty, cautious = false) {
    if (!walkable(tx, ty) && !(tx === sx && ty === sy)) return null;
    const key = (x, y) => y * COLS + x;
    const prev = new Map();
    const queue = [[sx, sy]];
    prev.set(key(sx, sy), null);
    while (queue.length > 0) {
      const [x, y] = queue.shift();
      if (x === tx && y === ty) {
        const path = [];
        let cur = key(x, y);
        while (cur !== null) {
          path.push([cur % COLS, Math.floor(cur / COLS)]);
          cur = prev.get(cur);
        }
        path.reverse();
        return path;
      }
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = x + dx;
        const ny = y + dy;
        if (!inBounds(nx, ny) || prev.has(key(nx, ny))) continue;
        if (!walkable(nx, ny)) continue;
        if (enemyAt(nx, ny) && !(nx === tx && ny === ty)) continue;
        if (cautious && dist(nx, ny, tx, ty) > 1) {
          let besideFoe = false;
          for (const e of state.enemies) {
            if (e.alive && dist(e.x, e.y, nx, ny) === 1) {
              besideFoe = true;
              break;
            }
          }
          if (besideFoe) continue;
        }
        prev.set(key(nx, ny), key(x, y));
        queue.push([nx, ny]);
      }
    }
    return null;
  }

  build();
  log('The mountain calls. One quest. Nine regions. Come back alive.');
  log(`Quest: ${state.quest.verb}. The clue is in the panel — follow it.`);
  log('Move with arrows or WASD. Bump a foe to strike it.');

  return {
    state, turn, walkable, tileAt, enemyAt, cacheAt, regionOf, visionRadius, findPath,
    reset() {
      // A fresh world from the same seed: rebuild in place so the caller keeps its handle.
      const fresh = createWorld(seed);
      for (const k of Object.keys(state)) {
        if (k === 'map') state.map = fresh.state.map;
        else state[k] = fresh.state[k];
      }
    },
  };
}
