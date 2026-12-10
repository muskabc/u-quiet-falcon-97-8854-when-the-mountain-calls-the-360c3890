// Every tuning number, colour and layout constant for When the Mountain Calls, in one place.
// The playfield is a fixed 60x24 tile grid drawn at 16 px a tile; the panel on the right holds
// the seed, the region, the quest, the clue and the gear, so a screenshot stays readable small.

export const COLS = 60;
export const ROWS = 24;
export const TILE = 16;

export const CANVAS = { width: 1280, height: 720 };
export const MAP = { x: 8, y: 48, width: COLS * TILE, height: ROWS * TILE };
export const PANEL = { x: 976, y: 48, width: 296, height: 640 };
export const LOG = { x: 8, y: 452, lines: 4, gap: 24 };
export const LEGEND = { x: 8, y: 436 };

export const PLAYER_MAX_HP = 24;
export const PLAYER_ATTACK = 4;

// One region is 20 tiles wide and 8 tall; the pass is a 3x3 grid of them, numbered along the
// trail in a serpentine climb: 1-2-3 along the bottom, 4-5-6 back across the middle, 7-8-9
// along the top, so region 9 is the summit.
export const REGION_W = 20;
export const REGION_H = 8;

export const REGION_NAMES = {
  1: 'The Trailhead',
  2: 'The Pinewood',
  3: 'The Stream',
  4: 'The Scree',
  5: 'The Chasm',
  6: 'The Old Shrine',
  7: 'The Frozen Falls',
  8: 'The Dark Caves',
  9: 'The Summit',
};

// Tile glyphs. Every glyph is plain ASCII so the map reads in any monospace font.
export const T = {
  ROCK: '#',
  FLOOR: '.',
  GRASS: ',',
  TREE: 'T',
  WATER: '~',
  BRIDGE: '=',
  CHASM: 'v',
  SNOW: '*',
  SCREE: ';',
  SHRINE: 'A',
  RELIC: '%',
  CACHE: '+',
  TRAILHEAD: 'H',
};

export const PALETTE = {
  bg: '#0d0f14',
  panel: '#141926',
  panelEdge: '#2c3648',
  text: '#e8e4d8',
  muted: '#8a93a6',
  dim: '#4a5060',
  gold: '#e8b93c',
  red: '#e5534b',
  green: '#7ec850',
  blue: '#6aa8d8',
  floor: '#6b7280',
  grass: '#5d7a4a',
  tree: '#4a7a3f',
  rock: '#7a7568',
  water: '#4a90c2',
  bridge: '#b08d57',
  chasm: '#7a5ac2',
  snow: '#dfe8f2',
  scree: '#8a7a5a',
  shrine: '#e8b93c',
  relic: '#ffd700',
  cache: '#ff9d3c',
  trailhead: '#7ec850',
  player: '#ffffff',
  playerBg: '#8a6d1f',
  goat: '#c9a86a',
  wolf: '#b0b8c8',
  brigand: '#e5534b',
  bat: '#9a8ac2',
  beast: '#ff5a3c',
  alpha: '#f2ede0',
  telegraph: '#ff2e1f',
};

export const FONT_MAP = '16px "DejaVu Sans Mono", "Courier New", monospace';
export const FONT_PANEL = '15px "DejaVu Sans Mono", "Courier New", monospace';
export const FONT_PANEL_BIG = 'bold 15px "DejaVu Sans Mono", "Courier New", monospace';
export const FONT_TITLE = 'bold 30px "DejaVu Sans Mono", "Courier New", monospace';
export const FONT_SUB = '17px "DejaVu Sans Mono", "Courier New", monospace';
export const FONT_LOG = '15px "DejaVu Sans Mono", "Courier New", monospace';
