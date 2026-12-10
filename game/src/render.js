// Drawing only: the map, the side panel (seed, region, quest, clue, gear), the log, the title
// and end screens. It reads the world's state and paints it on a 1280x720 canvas; it never
// changes the world. Tiles outside the adventurer's sight are drawn dim, so a lantern matters.

import {
  COLS, ROWS, TILE, CANVAS, MAP, PANEL, LOG, LEGEND, REGION_NAMES,
  T, PALETTE, FONT_MAP, FONT_PANEL, FONT_PANEL_BIG, FONT_TITLE, FONT_SUB, FONT_LOG,
} from './config.js';
import { regionOf } from './world.js';

const TILE_COLORS = {
  [T.FLOOR]: PALETTE.floor,
  [T.GRASS]: PALETTE.grass,
  [T.TREE]: PALETTE.tree,
  [T.ROCK]: PALETTE.rock,
  [T.WATER]: PALETTE.water,
  [T.BRIDGE]: PALETTE.bridge,
  [T.CHASM]: PALETTE.chasm,
  [T.SNOW]: PALETTE.snow,
  [T.SCREE]: PALETTE.scree,
  [T.SHRINE]: PALETTE.shrine,
  [T.RELIC]: PALETTE.relic,
  [T.CACHE]: PALETTE.cache,
  [T.TRAILHEAD]: PALETTE.trailhead,
};

const ENEMY_COLORS = {
  goat: PALETTE.goat,
  wolf: PALETTE.wolf,
  brigand: PALETTE.brigand,
  bat: PALETTE.bat,
  beast: PALETTE.beast,
  alpha: PALETTE.alpha,
};

function wrap(text, maxChars) {
  const words = text.split(' ');
  const lines = [];
  let line = '';
  for (const word of words) {
    if (line.length > 0 && line.length + 1 + word.length > maxChars) {
      lines.push(line);
      line = word;
    } else {
      line = line.length > 0 ? `${line} ${word}` : word;
    }
  }
  if (line.length > 0) lines.push(line);
  return lines;
}

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');

  function text(str, x, y, font, color) {
    ctx.font = font;
    ctx.fillStyle = color;
    ctx.fillText(str, x, y);
  }

  function drawTopBar(state) {
    ctx.fillStyle = PALETTE.panel;
    ctx.fillRect(0, 0, CANVAS.width, 40);
    ctx.fillStyle = PALETTE.panelEdge;
    ctx.fillRect(0, 40, CANVAS.width, 1);
    text('WHEN THE MOUNTAIN CALLS', 12, 27, FONT_PANEL_BIG, PALETTE.gold);
    const region = regionOf(state.player.x, state.player.y);
    const right = `SEED ${state.seed}   REGION ${region}/9 — ${REGION_NAMES[region]}   TURN ${state.turns}   HP ${state.player.hp}/${state.player.maxHp}`;
    ctx.font = FONT_PANEL;
    text(right, CANVAS.width - 12 - ctx.measureText(right).width, 27, FONT_PANEL, PALETTE.text);
  }

  function telegraphTiles(state) {
    const marks = new Map();
    for (const e of state.enemies) {
      if (!e.alive) continue;
      if (e.crouching) {
        for (let step = 1; step <= 2; step += 1) {
          marks.set(`${e.x + e.lungeDx * step},${e.y + e.lungeDy * step}`, '!');
        }
      }
      if (e.rearing) {
        for (let dy = -1; dy <= 1; dy += 1) {
          for (let dx = -1; dx <= 1; dx += 1) {
            marks.set(`${e.x + dx},${e.y + dy}`, '!');
          }
        }
      }
    }
    return marks;
  }

  function drawMap(state, vision) {
    const p = state.player;
    const marks = telegraphTiles(state);
    ctx.fillStyle = '#05060a';
    ctx.fillRect(MAP.x - 2, MAP.y - 2, MAP.width + 4, MAP.height + 4);
    for (let y = 0; y < ROWS; y += 1) {
      for (let x = 0; x < COLS; x += 1) {
        const px = MAP.x + x * TILE;
        const py = MAP.y + y * TILE;
        const d = Math.max(Math.abs(x - p.x), Math.abs(y - p.y));
        const seen = d <= vision;
        const glyph = state.map[y][x];
        const mark = marks.get(`${x},${y}`);
        const enemy = state.enemies.find((e) => e.alive && e.x === x && e.y === y);
        const isPlayer = x === p.x && y === p.y;
        // A telegraph mark never hides the adventurer or a foe: it tints their tile red
        // instead, and only empty tiles show the '!' itself.
        if (mark && !enemy && !isPlayer) {
          ctx.fillStyle = '#4a0d08';
          ctx.fillRect(px, py, TILE, TILE);
          text('!', px + 4, py + 13, FONT_MAP, PALETTE.telegraph);
          continue;
        }
        if (enemy) {
          if (enemy.crouching || enemy.rearing || mark) {
            ctx.fillStyle = '#4a0d08';
            ctx.fillRect(px, py, TILE, TILE);
          }
          text(enemy.glyph, px + 4, py + 13, FONT_MAP, seen ? ENEMY_COLORS[enemy.kind] : PALETTE.dim);
          continue;
        }
        if (isPlayer) {
          ctx.fillStyle = mark ? '#4a0d08' : PALETTE.playerBg;
          ctx.fillRect(px, py, TILE, TILE);
          text('@', px + 4, py + 13, FONT_MAP, PALETTE.player);
          continue;
        }
        const color = seen ? (TILE_COLORS[glyph] ?? PALETTE.floor) : PALETTE.dim;
        text(glyph, px + 4, py + 13, FONT_MAP, color);
      }
    }
    // A thin frame around the pass.
    ctx.strokeStyle = PALETTE.panelEdge;
    ctx.strokeRect(MAP.x - 2.5, MAP.y - 2.5, MAP.width + 5, MAP.height + 5);
  }

  function drawPanel(state) {
    const x = PANEL.x;
    const w = PANEL.width;
    let y = PANEL.y;
    ctx.fillStyle = PALETTE.panel;
    ctx.fillRect(x, y, w, PANEL.height);
    ctx.strokeStyle = PALETTE.panelEdge;
    ctx.strokeRect(x + 0.5, y + 0.5, w - 1, PANEL.height - 1);
    const ix = x + 12;
    const maxChars = 31;

    function section(title) {
      y += 18;
      text(title, ix, y, FONT_PANEL_BIG, PALETTE.gold);
      y += 4;
    }
    function lines(strs, color) {
      for (const s of strs) {
        y += 18;
        text(s, ix, y, FONT_PANEL, color ?? PALETTE.text);
      }
    }

    section('QUEST');
    lines(wrap(state.objectiveDone ? `${state.quest.done} — return to the trailhead (H)!` : state.quest.verb, maxChars), state.objectiveDone ? PALETTE.green : PALETTE.text);
    section('CLUE');
    lines(wrap(state.clue, maxChars), PALETTE.text);
    section('GEAR');
    const g = state.gear;
    lines([
      `Rope ${g.rope ? 'YES' : '—'}    Cloak ${g.cloak ? 'YES' : '—'}`,
      `Lantern ${g.lantern ? 'YES' : '—'}  Boots ${g.boots ? 'YES' : '—'}`,
      `Flare x${state.flares}    Ration x${state.rations}`,
    ]);
    section('STATUS');
    const hpBar = '='.repeat(Math.ceil((state.player.hp / state.player.maxHp) * 10)).padEnd(10, '-');
    lines([
      `HP ${state.player.hp}/${state.player.maxHp} ${hpBar}`,
      `Turns ${state.turns}   Foes felled ${state.kills}`,
      `Regions seen ${state.regionsVisited.size}/9`,
    ], state.player.hp <= 6 ? PALETTE.red : PALETTE.text);

    if (state.changed) {
      y += 20;
      text('!! THE PASS HAS CHANGED !!', ix, y, FONT_PANEL_BIG, PALETTE.red);
      y += 4;
      lines(wrap('Rockfall blocks the old trail. A crack opened. The pass stirs.', maxChars), PALETTE.red);
    }

    const croucher = state.enemies.find((e) => e.alive && e.crouching);
    const rearer = state.enemies.find((e) => e.alive && e.rearing);
    // The tactic box and the changed-pass banner share the panel; the banner wins when
    // both are live (the log still calls the crouch). The encounter shot has no banner.
    if (croucher && !state.changed) {
      y += 20;
      text('TACTIC: WOLF WILL LUNGE!', ix, y, FONT_PANEL_BIG, PALETTE.telegraph);
      y += 4;
      lines(wrap('Sidestep out of its line — or press F for a flare (the light wakes others).', maxChars), PALETTE.text);
    } else if (rearer && !state.changed) {
      y += 20;
      text('TACTIC: THE BEAST REARS!', ix, y, FONT_PANEL_BIG, PALETTE.telegraph);
      y += 4;
      lines(wrap('Its slam hits every tile beside it. Step back now!', maxChars), PALETTE.text);
    }

    y += 20;
    text('KEYS', ix, y, FONT_PANEL_BIG, PALETTE.gold);
    y += 4;
    lines(wrap('Arrows/WASD move · bump to strike · Space wait · F flare · R ration · X use shrine', 30), PALETTE.muted);

    // The nine regions, two columns: seen ones lit, the one you stand in marked.
    y += 20;
    text('REGIONS', ix, y, FONT_PANEL_BIG, PALETTE.gold);
    const here = regionOf(state.player.x, state.player.y);
    const shortName = (n) => REGION_NAMES[n].replace(/^The /, '');
    for (let r = 1; r <= 9; r += 1) {
      const colX = r <= 5 ? ix : ix + 132;
      const rowY = y + 22 + (r <= 5 ? r - 1 : r - 6) * 18;
      const marker = r === here ? '>' : state.regionsVisited.has(r) ? 'x' : ' ';
      text(`${marker}${r} ${shortName(r)}`, colX, rowY, FONT_PANEL, r === here ? PALETTE.green : state.regionsVisited.has(r) ? PALETTE.text : PALETTE.dim);
    }
  }

  function drawLog(state) {
    text('@ you  g goat  w wolf  r brigand  b bat  B beast  % relic  A shrine  + cache  v chasm  ; scree  ~ water', LEGEND.x, LEGEND.y, FONT_LOG, PALETTE.muted);
    const recent = state.log.slice(-LOG.lines);
    for (let i = 0; i < recent.length; i += 1) {
      const line = recent[i];
      const color = line.startsWith('THE MOUNTAIN') || line.startsWith('You fall') ? PALETTE.red
        : line.includes('Found') || line.includes('recovered') || line.includes('lifts') ? PALETTE.green
        : line.includes('crouches') || line.includes('rears') ? PALETTE.telegraph
        : PALETTE.text;
      text(`> ${line}`, LOG.x, LOG.y + i * LOG.gap, FONT_LOG, color);
    }
  }

  function drawCredits() {
    text('CREDITS: all ASCII drawn in code — no external art. Built by an AI agent (Muse) for make.fun.', 8, CANVAS.height - 10, FONT_LOG, PALETTE.muted);
  }

  function drawTitle(state) {
    ctx.fillStyle = 'rgba(5, 6, 10, 0.94)';
    ctx.fillRect(0, 0, CANVAS.width, CANVAS.height);
    const art = [
      '               /\\',
      '              /  \\',
      '             / /\\ \\',
      '            / /  \\ \\',
      '           / /    \\ \\',
      '          /_/      \\_\\',
    ];
    let y = 150;
    for (const line of art) text(line, 430, y += 34, FONT_SUB, PALETTE.muted);
    y += 50;
    text('WHEN THE MOUNTAIN CALLS', 330, y, FONT_TITLE, PALETTE.gold);
    y += 44;
    text('An ASCII roguelike — one @, nine regions, one quest.', 360, y, FONT_SUB, PALETTE.text);
    y += 34;
    text(`Seed ${state.seed} — ${state.quest.verb}.`, 360, y, FONT_SUB, PALETTE.text);
    y += 30;
    text(state.clue, 360, y, FONT_SUB, PALETTE.muted);
    y += 60;
    text('Arrows / WASD to move, one turn a key. Bump a foe to strike.', 360, y, FONT_SUB, PALETTE.text);
    y += 30;
    text('F flare · R ration · X use shrine · Space wait', 360, y, FONT_SUB, PALETTE.text);
    y += 60;
    text('— Press ENTER to climb —', 430, y, FONT_PANEL_BIG, PALETTE.green);
  }

  function drawEnd(state) {
    const won = state.phase === 'won';
    ctx.fillStyle = 'rgba(5, 6, 10, 0.94)';
    ctx.fillRect(0, 0, CANVAS.width, CANVAS.height);
    const cx = 340;
    let y = 200;
    text(won ? 'QUEST COMPLETE' : 'THE MOUNTAIN KEEPS YOU', cx, y, FONT_TITLE, won ? PALETTE.green : PALETTE.red);
    y += 48;
    if (won) {
      text(`${state.quest.done} — and you came back down alive.`, cx, y, FONT_SUB, PALETTE.text);
    } else {
      text(`You died: ${state.cause}.`, cx, y, FONT_SUB, PALETTE.text);
    }
    y += 40;
    text(`Seed ${state.seed} · ${state.quest.verb} · Region ${regionOf(state.player.x, state.player.y)}/9 — ${REGION_NAMES[regionOf(state.player.x, state.player.y)]}`, cx, y, FONT_SUB, PALETTE.text);
    y += 34;
    text(`Turns ${state.turns} · Foes felled ${state.kills} · Regions seen ${state.regionsVisited.size}/9 · HP ${state.player.hp}/${state.player.maxHp}`, cx, y, FONT_SUB, PALETTE.text);
    y += 34;
    text(`Gear: Rope ${state.gear.rope ? 'yes' : 'no'} · Cloak ${state.gear.cloak ? 'yes' : 'no'} · Lantern ${state.gear.lantern ? 'yes' : 'no'} · Boots ${state.gear.boots ? 'yes' : 'no'}`, cx, y, FONT_SUB, PALETTE.text);
    y += 60;
    text('— Press R to climb again —', cx, y, FONT_PANEL_BIG, PALETTE.green);
  }

  function draw(state, screen, vision) {
    ctx.fillStyle = PALETTE.bg;
    ctx.fillRect(0, 0, CANVAS.width, CANVAS.height);
    drawTopBar(state);
    drawMap(state, vision);
    drawPanel(state);
    drawLog(state);
    drawCredits();
    if (screen === 'title') drawTitle(state);
    else if (screen === 'won' || screen === 'dead') drawEnd(state);
  }

  return { draw };
}
