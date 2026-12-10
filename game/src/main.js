// Boot and the one loop: the game is turn-based, so the loop only paints and drains one
// queued keypress per animation frame; a turn happens only when the player acts. The game
// moves between three screens: title, play, and the run's end (won or dead).
//
// ?seed=N fixes the pass. ?shot=start|encounter|return|end (with &seed=N) stages that scene
// instead of running the loop, paints it twice and sets window.__shotReady for a screenshot.

import { createWorld } from './world.js';
import { ACTION_CONFIRM, ACTION_RESTART, createInput } from './input.js';
import { createRenderer } from './render.js';
import { stageShot } from './shots.js';
import { MAP, TILE } from './config.js';

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
let world = createWorld(seed);
const renderer = createRenderer(canvas);

function runShot(name) {
  const scene = stageShot(name, world);
  let painted = 0;
  function paint() {
    renderer.draw(world.state, scene.screen, world.visionRadius());
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  const input = createInput(canvas);
  let screen = 'title';

  function announce(message) {
    status.textContent = message;
  }

  function startGame() {
    // A fixed ?seed= replays the same pass; otherwise every climb is a new mountain.
    if (Number.isInteger(seedParam)) world.reset();
    else world = createWorld(Math.floor(Math.random() * 4294967296));
    screen = 'play';
    // A confirm press must not also spend a turn.
    while (input.takeTurn()) { /* drain */ }
    announce(`Playing. ${world.state.quest.verb}. ${world.state.clue}`);
  }

  function endGame() {
    screen = world.state.phase;
    announce(world.state.phase === 'won'
      ? `Quest complete. ${world.state.quest.done}, in ${world.state.turns} turns.`
      : `You died: ${world.state.cause}.`);
  }

  function clickTile(px, py) {
    const tx = Math.floor((px - MAP.x) / TILE);
    const ty = Math.floor((py - MAP.y) / TILE);
    const p = world.state.player;
    if (Math.abs(tx - p.x) <= 1 && Math.abs(ty - p.y) <= 1 && !(tx === p.x && ty === p.y)) {
      world.turn({ type: 'move', dx: tx - p.x, dy: ty - p.y });
      if (world.state.phase !== 'play') endGame();
    }
  }

  function frame() {
    requestAnimationFrame(frame);
    const actions = input.takeActions();
    if (screen === 'title' && (actions & ACTION_CONFIRM)) startGame();
    else if ((screen === 'won' || screen === 'dead') && (actions & (ACTION_CONFIRM | ACTION_RESTART))) startGame();
    else if (screen === 'play') {
      const turn = input.takeTurn();
      if (turn) {
        if (turn.type === 'click') clickTile(turn.px, turn.py);
        else {
          world.turn(turn);
          if (world.state.phase !== 'play') endGame();
        }
      }
    }
    renderer.draw(world.state, screen, world.visionRadius());
  }

  announce('When the Mountain Calls. Press Enter to climb.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
