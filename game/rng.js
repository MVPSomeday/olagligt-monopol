// Seeded RNG (mulberry32). The generator state lives in the game state (state.rng) so a game can be
// saved, copied and replayed: same seed + same actions = same game.

function seedState(seed) {
  return (Number(seed) >>> 0) || 0x9e3779b9;
}

// Returns a float in [0, 1) and advances state.rng.
function next(state) {
  let t = (state.rng = (state.rng + 0x6d2b79f5) >>> 0);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

const int = (state, n) => Math.floor(next(state) * n); // 0..n-1
const die = (state) => 1 + int(state, 6);
const pick = (state, arr) => arr[int(state, arr.length)];

function shuffle(state, arr) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = int(state, i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

module.exports = { seedState, next, int, die, pick, shuffle };
