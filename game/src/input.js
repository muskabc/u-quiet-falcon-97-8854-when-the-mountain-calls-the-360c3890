// Keyboard and pointer input. This is a turn-based game, so every keypress is exactly one
// turn: presses are queued as actions and taken once by the loop, and held-key repeats are
// ignored, so a long press can never burn several turns by accident.

export const ACTION_CONFIRM = 1;
export const ACTION_RESTART = 2;

const MOVES = {
  ArrowUp: [0, -1], KeyW: [0, -1], KeyK: [0, -1],
  ArrowDown: [0, 1], KeyS: [0, 1], KeyJ: [0, 1],
  ArrowLeft: [-1, 0], KeyA: [-1, 0], KeyH: [-1, 0],
  ArrowRight: [1, 0], KeyD: [1, 0], KeyL: [1, 0],
};
const CONFIRM = new Set(['Enter', 'Space']);
const WAIT = new Set(['Space', 'Period', 'Numpad5']);
const FLARE = new Set(['KeyF']);
const RATION = new Set(['KeyR']);
const INTERACT = new Set(['KeyX']);

export function createInput(canvas) {
  const queue = [];
  let actions = 0;

  window.addEventListener('keydown', (event) => {
    if (event.repeat) return;
    if (MOVES[event.code]) {
      const [dx, dy] = MOVES[event.code];
      queue.push({ type: 'move', dx, dy });
    } else if (FLARE.has(event.code)) {
      queue.push({ type: 'flare' });
    } else if (INTERACT.has(event.code)) {
      queue.push({ type: 'interact' });
    } else if (WAIT.has(event.code)) {
      queue.push({ type: 'wait' });
    } else if (event.code === 'KeyR') {
      // R is both ration (while playing) and restart (on an end screen); the loop decides.
      queue.push({ type: 'ration' });
      actions |= ACTION_RESTART;
    } else if (CONFIRM.has(event.code)) {
      actions |= ACTION_CONFIRM;
    } else return;
    event.preventDefault();
  });

  canvas.addEventListener('pointerdown', (event) => {
    // Clicking a neighbouring tile steps onto it (or strikes the foe on it); clicking
    // anywhere else on the title or end screen confirms.
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    const px = (event.clientX - rect.left) * scaleX;
    const py = (event.clientY - rect.top) * scaleY;
    actions |= ACTION_CONFIRM;
    queue.push({ type: 'click', px, py });
  });

  return {
    /** The next queued turn action, or null. */
    takeTurn() {
      return queue.shift() ?? null;
    },
    /** One-shot presses since the last call, as ACTION_* flags. */
    takeActions() {
      const taken = actions;
      actions = 0;
      return taken;
    },
  };
}
