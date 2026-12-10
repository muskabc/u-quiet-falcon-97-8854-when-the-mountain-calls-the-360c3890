// A small seeded random number generator (mulberry32) plus the few helpers worldgen and the
// autopilot use: the same seed always builds the same pass, which is what makes the screenshot
// scenes repeatable and the seed worth printing on screen.

export function createRandom(seed) {
  let a = seed | 0;
  return function random() {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Integer in [min, max] inclusive. */
export function int(random, min, max) {
  return min + Math.floor(random() * (max - min + 1));
}

/** One element of `list`, uniformly. */
export function pick(random, list) {
  return list[Math.floor(random() * list.length)];
}

/** True with probability `p`. */
export function chance(random, p) {
  return random() < p;
}
