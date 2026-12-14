import test from 'node:test';
import assert from 'node:assert/strict';
import { loadModel, loadSeasons } from './helpers/model.mjs';

const { M, B } = loadModel(), races = B.racesFromSeasons(loadSeasons(2014, 2026));
const state = () => { const S = M.newState({}); M.ingestAll(S, races); return S; };

test('circuit character: street circuits are stickier on the grid and more incident-prone than the average', () => {
  const S = state(), mon = M.circuitFactors(S, 'monaco'), flat = M.circuitFactors(S, 'no-such-circuit');
  assert.deepEqual(flat, { sc: 1, dnf: 1, grid: 1 });
  assert.ok(mon.grid > 1, 'monaco grid factor ' + mon.grid);
  assert.ok(mon.sc > 1, 'monaco incident factor ' + mon.sc);
});
test('backtest still runs and beats a coin flip on the winner', () => {
  const r = B.evaluate(races, {}, { from: 2020, to: 2026, mode: 'grid', N: 200 });
  assert.ok(r.winHit > 0.4 && r.mae < 4, JSON.stringify(r));
});

test('split reliability predicts retirements better than the old single rate', () => {
  const score = over => { const S = M.newState(over); let ll = 0, n = 0;
    for (const rc of races) { if (rc.y >= 2017) { const t = B.targetFor(rc, 'base'), inp = M.buildInputs(S, t, {}), dnf = {}; rc.res.r.forEach(x => { dnf[x[1]] = typeof x[0] !== 'number' ? 1 : 0; });
      t.drivers.forEach((d, i) => { const p = Math.min(0.99, Math.max(0.005, inp.pDnf[i])); ll += -Math.log(dnf[d.id] ? p : 1 - p); n++; }); } M.ingest(S, rc); }
    return ll / n; };
  assert.ok(score({}) < score({ relSplit: 0 }), 'split should beat the single rate');
});
