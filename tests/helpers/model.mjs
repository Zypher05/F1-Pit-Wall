// Pulls the prediction model + backtest out of site/index.html (the <script id="wsrc"> block) and the baked history out of site/data, for Node experiments and tests.
import fs from 'node:fs'; import zlib from 'node:zlib'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url)), site = path.join(here, '../../site');
export function loadModel(file = path.join(site, 'index.html')) {
  const html = fs.readFileSync(file, 'utf8'), src = html.match(/<script id="wsrc" type="text\/plain">([\s\S]*?)<\/script>/)[1];
  const fitted = JSON.parse(html.match(/var FITTED_PARAMS=(\{.*?\});/)[1]);
  const lib = new Function(src + '\n;return {M:PWModel,B:PWBacktest};')(); lib.M.setFitted(fitted); return lib;
}
export function loadSeasons(from = 2014, to = 2026) {
  const out = {};
  for (const f of fs.readdirSync(path.join(site, 'data'))) {
    const j = JSON.parse(zlib.gunzipSync(Buffer.from(fs.readFileSync(path.join(site, 'data', f), 'utf8').trim(), 'base64')).toString());
    for (const y of Object.keys(j)) if (+y >= from && +y <= to) out[y] = j[y];
  }
  return out;
}
