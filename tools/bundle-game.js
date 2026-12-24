'use strict';
// Turns the CommonJS rules engine into one ES module, so the browser can run the same code as the server:
// to show legal moves and rents, and to host a whole solo game without a server.
const fs = require('fs');
const path = require('path');

const DIR = path.join(__dirname, '..', 'game');
const MODULES = ['data.json', 'rng', 'model', 'calc', 'cards', 'casino', 'trade', 'engine', 'ai', 'pace', 'view', 'room'];

function bundleGame() {
  const parts = MODULES.map((name) => {
    if (name.endsWith('.json')) return `${JSON.stringify('./' + name)}: (module) => { module.exports = ${JSON.stringify(JSON.parse(fs.readFileSync(path.join(DIR, name), 'utf8')))}; }`;
    return `${JSON.stringify('./' + name)}: (module, exports, require) => {\n${fs.readFileSync(path.join(DIR, name + '.js'), 'utf8')}\n}`;
  });
  return `// Generated from game/*.js by tools/bundle-game.js.
const defs = {\n${parts.join(',\n')}\n};
const cache = {};
const load = (id) => { if (!cache[id]) { cache[id] = { exports: {} }; defs[id](cache[id], cache[id].exports, load); } return cache[id].exports; };
export const Model = load('./model');
export const Calc = load('./calc');
export const Engine = load('./engine');
export const Casino = load('./casino');
export const AI = load('./ai');
export const Pace = load('./pace');
export const View = load('./view');
export const RoomLib = load('./room');
`;
}
module.exports = { bundleGame };
if (require.main === module) process.stdout.write(bundleGame());
