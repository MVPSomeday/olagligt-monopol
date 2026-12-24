// Static game data and lookups built from game/data.json. Nothing here depends on a game state.
const data = require('./data.json');

const RULES = data.rules;
const sq = {}; // id -> square
for (const s of data.squares) sq[s.id] = s;

const PROPERTY_KINDS = new Set(['street', 'rail', 'utility', 'cab', 'luxury', 'transit', 'resort']);
const isProperty = (id) => PROPERTY_KINDS.has(sq[id].kind);

const boards = data.boards;
const groups = {};
for (const g of data.groups) groups[g.id] = g;

// Spiral boards 0..2: path ids, position index, airport id.
const spiral = [0, 1, 2].map((b) => ({ path: boards[b].path, airport: boards[b].airport }));
const goOf = (b) => boards[b].path[0];
const AIRPORT = { 0: boards[0].airport, 1: boards[1].airport, 2: boards[2].airport, 3: boards[3].airport };
const RESORT_AIRPORT = boards[3].airport;
const JAIL_PATH = boards[4].path;
const JAIL_LEN = JAIL_PATH.length;

// Transit stations per spiral board in play order.
const transitList = [0, 1, 2].map((b) => boards[b].path.filter((id) => sq[id].kind === 'transit'));

// Square lists by kind (all boards) and per board.
const byKind = {};
for (const s of data.squares) (byKind[s.kind] ??= []).push(s.id);
const propsOnBoards123 = data.squares.filter((s) => isProperty(s.id) && s.board <= 2).map((s) => s.id);
const streetsOfBoard = [0, 1, 2].map((b) => data.squares.filter((s) => s.kind === 'street' && s.board === b).map((s) => s.id));
const WIN_PROPERTIES = data.meta.counts.winProperties;

// Resort graph: neighbours, all-pairs distance, and the squares reachable by a walk of exactly n steps.
const resortIds = Object.keys(boards[3].neighbors);
const nb = boards[3].neighbors;
function bfs(from) {
  const dist = { [from]: 0 };
  const q = [from];
  for (let i = 0; i < q.length; i++) for (const n of nb[q[i]]) if (dist[n] === undefined) { dist[n] = dist[q[i]] + 1; q.push(n); }
  return dist;
}
const resortDist = {};
for (const id of resortIds) resortDist[id] = bfs(id);
const walkCache = new Map();
// Squares reachable by walking exactly n steps (turning any way, passing through squares freely).
function walkSet(from, n) {
  const key = from + '|' + n;
  let r = walkCache.get(key);
  if (r) return r;
  let cur = new Set([from]);
  for (let i = 0; i < n; i++) {
    const nx = new Set();
    for (const id of cur) for (const m of nb[id]) nx.add(m);
    cur = nx;
  }
  r = [...cur];
  walkCache.set(key, r);
  return r;
}

// Shortest route between two Resort squares, for drawing the walk.
function resortRoute(from, to) {
  const route = [];
  let at = from;
  while (at !== to && route.length < 80) { at = nb[at].find((n) => resortDist[to][n] < resortDist[to][at]); route.push(at); }
  return route.length ? route : [to];
}

const groupMembers = (gid) => groups[gid].members;

module.exports = {
  data, RULES, sq, isProperty, PROPERTY_KINDS, boards, groups, groupMembers, spiral, goOf, AIRPORT,
  RESORT_AIRPORT, JAIL_PATH, JAIL_LEN, transitList, byKind, propsOnBoards123, streetsOfBoard,
  WIN_PROPERTIES, resortIds, resortDist, resortRoute, walkSet, resortNeighbors: nb,
};
