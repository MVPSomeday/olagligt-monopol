'use strict';
// Packs the solo game (rules, AI players, three.js, fonts, models) into one HTML file that runs without a server:
//   npm run build:solo  ->  dist/olagligt-monopol-solo.html
const fs = require('fs');
const path = require('path');
const esbuild = require('esbuild');
const { bundleGame } = require('./bundle-game');

const root = path.join(__dirname, '..');
const read = (...p) => fs.readFileSync(path.join(root, ...p));
const b64 = (...p) => read(...p).toString('base64');

async function build() {
  const { outputFiles } = await esbuild.build({
    entryPoints: [path.join(root, 'public/js/main.js')],
    bundle: true, format: 'esm', target: 'es2022', minify: true, write: false, legalComments: 'inline', charset: 'utf8',
    plugins: [{
      name: 'game',
      setup(b) {
        b.onResolve({ filter: /^\/game\.js$/ }, () => ({ path: 'game', namespace: 'game' }));
        b.onLoad({ filter: /.*/, namespace: 'game' }, () => ({ contents: bundleGame(), loader: 'js' }));
      },
    }],
  });
  const css = read('public/css/style.css').toString().replace(/url\('\/vendor\/fonts\/([^']+)'\)/g, (_, f) => `url(data:font/woff2;base64,${b64('node_modules/@fontsource', f)})`);
  const data = { rules: read('game/RULES.md').toString(), models: { house: b64('public/assets/house.glb'), skyscraper: b64('public/assets/skyscraper.glb') } };
  const safe = (s) => s.replace(/<\/(script)/gi, '<\\/$1').replace(/<!--/g, '<\\!--');
  const html = read('public/index.html').toString()
    .replace(/<title>.*<\/title>/, (t) => `${t}\n<meta name="claude:search" content="Olagligt Monopol, Mega Edition: a playable 3D board game in a black and gold penthouse. Three spiral boards, a round Resort board, a Jail and a casino with roulette and blackjack. Play alone against AI players with their own personalities.">`)
    .replace(/<link rel="stylesheet"[^>]*>/, () => `<style>${css}</style>`)
    .replace(/<script type="importmap">.*?<\/script>\n/, '')
    .replace(/<script type="module" src="[^"]*"><\/script>/, () => `<script>window.STATIC_BUILD = ${JSON.stringify(data).replace(/</g, '\\u003c')};</script>\n<script type="module">${safe(outputFiles[0].text)}</script>`);
  const out = path.join(root, 'dist', 'olagligt-monopol-solo.html');
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, html);
  return out;
}
build().then((out) => console.log(`${path.relative(root, out)}  ${(fs.statSync(out).size / 1e6).toFixed(1)} MB`));
