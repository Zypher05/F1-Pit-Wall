/* Pit Wall prediction model. Pure functions; runs in Node (backtest) and in the Web Worker (app). */
(function (root) {
'use strict';
// ---- parameters (the fitted values are written by build/fit.js into FITTED below) ----
var DEFAULTS = {
  carry: 0.7,              // weight kept when a new season starts (rules and cars reset)
  kTeam: 1.5, kDrv: 3, muTeam: -0.4, aT: 1, aD: 1,
  wq: 0.5,                 // qualifying vs race pace blend in the base rating
  kTrack: 2, wTrack: 0.3, trackDecay: 0.8,
  pDnf0: 0.1, kRelD: 12, kRelT: 25, relMix: 0.5,
  relSplit: 1, pMech0: 0.09, pInc0: 0.07, kMechT: 15, kIncD: 60, // relSplit 1: retirements split into mechanical (team) and incident (driver) causes
  sigQ: 0.8, sigR: 1.0, sigTQ: 0.3, sigTR: 0.4,
  wFpQ: 0.35, wSqQ: 0.5, wSpQ: 0.4,  // weekend signal -> qualifying
  wFpR: 0.15, wSqR: 0.2, wSpR: 0.3,  // weekend signal -> race
  wGrid: 0.35,             // grid pull on the race result
  pSC: 0.4, scMult: 1.3, wetMult: 1.5, pSCwet: 0.7,
  testW: 0.2,              // pre-season testing weight (round 1 only, admin adjustable, no history to fit)
  sigS: 1.0, wGridS: 0.3,  // sprint
  wLapQ: 0, wLapR: 0, kLap: 3, lapScale: 0.5, // lap-time pace: how much the real size of past qualifying gaps (not just the order) counts for qualifying and race
  kCirc: 4, circDecay: 0.85, // circuit character: how strongly a circuit's history is trusted, and how fast old races fade
  wCircSC: 1, wCircDnf: 0, wCircGrid: 1 // how much of the circuit's incident rate / grid stickiness is used (0 = ignore)
};
var FITTED = {};
var HALF = 8; // races
function params(over) { var p = {}, k; for (k in DEFAULTS) p[k] = DEFAULTS[k]; for (k in FITTED) p[k] = FITTED[k]; if (over) for (k in over) p[k] = over[k]; return p; }

// ---- random numbers ----
function mulberry(seed) { var a = seed >>> 0; return function () { a = (a + 0x6D2B79F5) | 0; var t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function normGen(rnd) { var has = false, sp = 0; return function () { if (has) { has = false; return sp; } var u = rnd() || 1e-12, v = rnd(), r = Math.sqrt(-2 * Math.log(u)), t = 6.283185307179586 * v; sp = r * Math.sin(t); has = true; return r * Math.cos(t); }; }
function invPhi(p) { // Acklam
  var a = [-39.69683028665376, 220.9460984245205, -275.9285104469687, 138.357751867269, -30.66479806614716, 2.506628277459239],
    b = [-54.47609879822406, 161.5858368580409, -155.6989798598866, 66.80131188771972, -13.28068155288572],
    c = [-0.007784894002430293, -0.3223964580411365, -2.400758277161838, -2.549732539343734, 4.374664141464968, 2.938163982698783],
    d = [0.007784695709041462, 0.3224671290700398, 2.445134137142996, 3.754408661907416], q, r;
  if (p < 0.02425) { q = Math.sqrt(-2 * Math.log(p)); return (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1); }
  if (p > 0.97575) { q = Math.sqrt(-2 * Math.log(1 - p)); return -(((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1); }
  q = p - 0.5; r = q * q; return (((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q / (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1);
}

// ---- rating state ----
function newState(over) { return { P: params(over), A: {}, lap: {}, track: {}, circ: {}, glob: { inc: 0, stick: 0, w: 0 }, y: null, n: 0 }; }
// Circuit character from past races: incident rate (retirements from collisions, accidents, spins, damage: a stand-in for safety cars, since the history has no safety-car records) and grid stickiness (how closely the finish follows the grid).
var INCIDENT = /accident|collision|spun|crash|damage|debris|puncture/i;
function raceCharacter(rows) {
  var inc = 0, n = 0, sx = 0, sy = 0, sxx = 0, syy = 0, sxy = 0, i, r;
  for (i = 0; i < rows.length; i++) { r = rows[i]; if (!isInt(r[0])) { if (INCIDENT.test(String(r[7] || ''))) inc++; } else if (r[3] > 0) { n++; sx += r[3]; sy += r[0]; sxx += r[3] * r[3]; syy += r[0] * r[0]; sxy += r[3] * r[0]; } }
  var den = Math.sqrt((n * sxx - sx * sx) * (n * syy - sy * sy));
  return { inc: inc, stick: n > 5 && den > 0 ? (n * sxy - sx * sy) / den : null };
}
// Lap-time pace: how far each team's cars were from the fastest in the first qualifying session, in percent. Unlike a finishing order this keeps the size of the gaps (0.1% or 1.5%).
function ingestLaps(S, rc) {
  var P = S.P, lam = Math.pow(0.5, 1 / HALF), k, a, rows = rc.res && rc.res.q; 
  for (k in S.lap) { a = S.lap[k]; if (S.y != null && rc.y !== S.y) { a.w *= P.carry; a.x *= P.carry; } a.w *= lam; a.x *= lam; }
  if (!rows || rows.length < 10) return;
  var best = Infinity, i, r; for (i = 0; i < rows.length; i++) { r = rows[i]; if (r[3] > 0 && r[3] < best) best = r[3]; }
  if (!isFinite(best)) return;
  var byT = {}, all = []; for (i = 0; i < rows.length; i++) { r = rows[i]; if (!(r[3] > 0)) continue; var g = (r[3] / best - 1) * 100; if (g > 8) continue; (byT[r[2]] = byT[r[2]] || []).push(g); all.push(g); }
  if (all.length < 8) return; all.sort(function (x, y) { return x - y; }); var med = all[all.length >> 1], t;
  for (t in byT) { var m = byT[t].reduce(function (x, y) { return x + y; }, 0) / byT[t].length; a = S.lap['t:' + t] || (S.lap['t:' + t] = { w: 0, x: 0 }); a.w += 1; a.x += (med - m) / P.lapScale; }
}
function lapRating(S, tkey) { var a = S.lap[tkey]; return a ? a.x / (a.w + S.P.kLap) : 0; }
function ingestCircuit(S, rc) {
  var rows = rc.res && rc.res.r; if (!rc.c || !rows || rows.length < 10) return;
  var ch = raceCharacter(rows), c = S.circ[rc.c] || (S.circ[rc.c] = { inc: 0, stick: 0, wi: 0, ws: 0 }), g = S.glob, d = S.P.circDecay;
  c.inc = c.inc * d + ch.inc; c.wi = c.wi * d + 1; if (ch.stick != null) { c.stick = c.stick * d + ch.stick; c.ws = c.ws * d + 1; }
  g.inc += ch.inc; g.w += 1; if (ch.stick != null) { g.stick += ch.stick; g.gs = (g.gs || 0) + 1; }
}
function circuitFactors(S, circ) { // multipliers around 1: incident rate and grid stickiness of this circuit versus the average, shrunk towards the average
  var P = S.P, g = S.glob, c = S.circ[circ], out = { sc: 1, dnf: 1, grid: 1 };
  if (!g.w || !c) return out;
  var gi = g.inc / g.w, gs = g.gs ? g.stick / g.gs : 0, ri = (c.inc + P.kCirc * gi) / (c.wi + P.kCirc) / Math.max(gi, 0.05);
  out.sc = Math.pow(ri, P.wCircSC); out.dnf = Math.pow(ri, P.wCircDnf);
  if (c.ws > 0 && gs > 0) out.grid = Math.pow(((c.stick + P.kCirc * gs) / (c.ws + P.kCirc)) / gs, P.wCircGrid);
  return out;
}
function acc(S, k) { return S.A[k] || (S.A[k] = { wq: 0, xq: 0, wr: 0, xr: 0, rn: 0, rd: 0, rm: 0, ri: 0 }); }
var ZCACHE = {};
function rankScore(pos, n) { if (n < 2) return 0; var t = ZCACHE[n] || (ZCACHE[n] = []); if (t[pos] === undefined) t[pos] = invPhi((n - pos + 0.5) / n); return t[pos]; }
function isInt(x) { return typeof x === 'number'; }
function scoresFromRows(rows, kind) {
  // returns {id:{u,team,dnf}} ; kind 'r' (race) or 'q'
  var out = {}, n = 0, i, r;
  for (i = 0; i < rows.length; i++) if (isInt(rows[i][0]) && rows[i][0] > n) n = rows[i][0];
  for (i = 0; i < rows.length; i++) {
    r = rows[i];
    if (isInt(r[0])) out[r[1]] = { u: rankScore(r[0], n), team: r[2], dnf: 0, pos: r[0] };
    else if (kind === 'r' && (r[0] === 'DNF' || r[0] === 'NC')) out[r[1]] = { u: null, team: r[2], dnf: 1, inc: INCIDENT.test(String(r[7] || '')) ? 1 : 0, pos: null };
  }
  return out;
}
function teamMeans(sc) { var t = {}, id; for (id in sc) { if (sc[id].u == null) continue; (t[sc[id].team] = t[sc[id].team] || []).push(sc[id].u); } var m = {}; for (id in t) m[id] = t[id].reduce(function (a, b) { return a + b; }, 0) / t[id].length; return { m: m, n: t }; }

function ratingOf(S, key, which, scale, isTeam) { // which 'q' or 'r'
  var a = S.A[key], P = S.P, w = a ? a['w' + which] * scale : 0, x = a ? a['x' + which] * scale : 0;
  if (isTeam) return (x + P.kTeam * P.muTeam) / (w + P.kTeam);
  return x / (w + P.kDrv);
}
function affinity(S, circ, key, isTeam) {
  var t = S.track[circ] && S.track[circ][key], P = S.P; if (!t) return 0;
  var sw = 0, sx = 0, g = 1, i; for (i = t.length - 1; i >= 0; i--) { sw += g; sx += g * t[i]; g *= P.trackDecay; }
  return sx / (sw + P.kTrack);
}
function ingest(S, rc) {
  ingestLaps(S, rc);
  ingestCircuit(S, rc);
  var P = S.P, lam = Math.pow(0.5, 1 / HALF), k, a;
  if (S.y != null && rc.y !== S.y) for (k in S.A) { a = S.A[k]; a.wq *= P.carry; a.xq *= P.carry; a.wr *= P.carry; a.xr *= P.carry; a.rn *= P.carry; a.rd *= P.carry; a.rm *= P.carry; a.ri *= P.carry; }
  for (k in S.A) { a = S.A[k]; a.wq *= lam; a.xq *= lam; a.wr *= lam; a.xr *= lam; a.rn *= lam; a.rd *= lam; a.rm *= lam; a.ri *= lam; }
  S.y = rc.y; S.n++;
  var res = rc.res || {}, kinds = [['r', 'r'], ['q', 'q']], ki, circ = rc.c;
  for (ki = 0; ki < 2; ki++) {
    var which = kinds[ki][1], rows = res[kinds[ki][0]]; if (!rows || !rows.length) continue;
    var sc = scoresFromRows(rows, kinds[ki][0]), tm = teamMeans(sc), id, tk, dk;
    for (id in sc) {
      var s = sc[id]; tk = 't:' + s.team; dk = 'd:' + id;
      if (which === 'r') { // reliability
        var ad = acc(S, dk), at = acc(S, tk); ad.rn += 1; at.rn += 1; if (s.dnf) { ad.rd += 1; at.rd += 1; if (s.inc) { ad.ri += 1; at.ri += 1; } else { ad.rm += 1; at.rm += 1; } }
      }
      if (s.u == null) continue;
    }
    // team and driver residual updates (with track deviations measured before the update)
    var seenT = {}, id2;
    for (id2 in sc) {
      var s2 = sc[id2]; if (s2.u == null) continue;
      tk = 't:' + s2.team; dk = 'd:' + id2;
      var tx = tm.m[s2.team];
      if (!seenT[tk]) {
        seenT[tk] = 1;
        if (which === 'r' && circ) { var pre = ratingOf(S, tk, 'r', 1, true); pushTrack(S, circ, tk, tx - pre); }
        var at2 = acc(S, tk); at2['w' + which] += 1; at2['x' + which] += tx;
      }
      if (tm.n[s2.team].length >= 2) {
        var res2 = s2.u - tx;
        if (which === 'r' && circ) { var preD = ratingOf(S, dk, 'r', 1, false); pushTrack(S, circ, dk, res2 - preD); }
        var ad2 = acc(S, dk); ad2['w' + which] += 1; ad2['x' + which] += res2;
      }
    }
  }
}
function pushTrack(S, circ, key, dev) { var t = (S.track[circ] || (S.track[circ] = {})); (t[key] = t[key] || []).push(dev); if (t[key].length > 6) t[key].shift(); }
function reliability(S, tk, dk, scale) {
  var P = S.P, a = S.A[dk], b = S.A[tk];
  if (P.relSplit) { // team-level mechanical failures and driver-level incidents are different things: mechanical belongs to the car, incidents to the driver (and the circuit, applied later)
    var pm = ((b ? b.rm * scale : 0) + P.kMechT * P.pMech0) / ((b ? b.rn * scale : 0) + P.kMechT), pi = ((a ? a.ri * scale : 0) + P.kIncD * P.pInc0) / ((a ? a.rn * scale : 0) + P.kIncD);
    return 1 - (1 - pm) * (1 - pi);
  }
  var pd = ((a ? a.rd * scale : 0) + P.kRelD * P.pDnf0) / ((a ? a.rn * scale : 0) + P.kRelD);
  var pt = ((b ? b.rd * scale : 0) + P.kRelT * P.pDnf0) / ((b ? b.rn * scale : 0) + P.kRelT);
  return P.relMix * pd + (1 - P.relMix) * pt;
}

// ---- weekend signals ----
function zs(vals) { // vals: array of numbers or null -> z array (null -> 0)
  var xs = vals.filter(function (v) { return v != null; }); if (xs.length < 3) return vals.map(function () { return 0; });
  var m = xs.reduce(function (a, b) { return a + b; }, 0) / xs.length, v = xs.reduce(function (a, b) { return a + (b - m) * (b - m); }, 0) / xs.length, sd = Math.sqrt(v) || 1;
  return vals.map(function (x) { return x == null ? 0 : Math.max(-2.5, Math.min(2.5, (x - m) / sd)); });
}
function weekendSignals(ids, wk) {
  // returns {fp:[z], sq:[u], sp:[u]} aligned with ids (higher = faster). Missing data -> 0.
  var n = ids.length, out = { fp: new Array(n).fill(0), sq: new Array(n).fill(0), sp: new Array(n).fill(0), has: { fp: false, sq: false, sp: false } };
  if (!wk) return out;
  var idx = {}, i, j; for (i = 0; i < n; i++) idx[ids[i]] = i;
  var wts = { fp1: 0.8, fp2: 1, fp3: 1.2 }, tot = 0, k;
  for (k in wts) {
    var rows = wk[k]; if (!rows || !rows.length) continue;
    var best = Infinity; rows.forEach(function (r) { if (r[3] && r[3] < best) best = r[3]; });
    if (!isFinite(best)) continue;
    var gaps = new Array(n).fill(null); rows.forEach(function (r) { if (r[3] && idx[r[1]] != null) gaps[idx[r[1]]] = -((r[3] / best - 1) * 100); });
    var z = zs(gaps); for (i = 0; i < n; i++) out.fp[i] += wts[k] * z[i]; tot += wts[k]; out.has.fp = true;
  }
  if (tot) for (i = 0; i < n; i++) out.fp[i] /= tot;
  function rk(rows, t) { if (!rows || !rows.length) return; var m = 0; rows.forEach(function (r) { if (isInt(r[0]) && r[0] > m) m = r[0]; }); rows.forEach(function (r) { var q = idx[r[1]]; if (q == null) return; if (isInt(r[0])) out[t][q] = rankScore(r[0], m); else out[t][q] = -1; }); out.has[t] = true; }
  rk(wk.sq, 'sq'); rk(wk.sp, 'sp');
  return out;
}

// ---- build simulation inputs for one target race ----
// target: {y, c, drivers:[{id,team}], wk:{fp1,fp2,fp3,sq,sp,q}, testing:[{rows}], pWetR, pWetQ, round, sprint}
function buildInputs(S, target, opt) {
  opt = opt || {};
  var P = S.P, n = target.drivers.length, ids = target.drivers.map(function (d) { return d.id; });
  var scale = (S.y != null && target.y !== S.y) ? P.carry : 1;
  var inp = { n: n, ids: ids, teams: [], tIdx: new Int32Array(n), paceQ: new Float64Array(n), paceR: new Float64Array(n), wkQ: new Float64Array(n), wkR: new Float64Array(n),
    pDnf: new Float64Array(n), zt: new Float64Array(n), grid: null, spGrid: null, P: P, cf: circuitFactors(S, target.c), pWetR: target.pWetR || 0, pWetQ: target.pWetQ || 0, sprint: !!target.sprint };
  var tmap = {}, i; for (i = 0; i < n; i++) inp.zt[i] = rankScore(i + 1, n);
  for (i = 0; i < n; i++) { var tk = target.drivers[i].team; if (tmap[tk] == null) { tmap[tk] = inp.teams.length; inp.teams.push(tk); } inp.tIdx[i] = tmap[tk]; }
  var sig = opt.noWeekend ? weekendSignals(ids, null) : weekendSignals(ids, target.wk);
  // pre-season testing (round 1 only): same shape as an FP signal at admin weight
  var tz = null;
  if (!opt.noWeekend && target.testing && target.testing.length && !(sig.has.fp)) {
    var t = weekendSignals(ids, { fp1: target.testing[0] }); tz = t.fp;
  }
  for (i = 0; i < n; i++) {
    var d = target.drivers[i], tkey = 't:' + d.team, dkey = 'd:' + d.id;
    var tq = ratingOf(S, tkey, 'q', scale, true), tr = ratingOf(S, tkey, 'r', scale, true), dq = ratingOf(S, dkey, 'q', scale, false), dr = ratingOf(S, dkey, 'r', scale, false);
    var aT = affinity(S, target.c, tkey, true), aD = affinity(S, target.c, dkey, false);
    var base = P.wq * (P.aT * tq + P.aD * dq) + (1 - P.wq) * (P.aT * tr + P.aD * dr), tr_ = P.wTrack * (P.aT * aT + P.aD * aD);
    inp.paceQ[i] = P.aT * tq + P.aD * dq + tr_; inp.paceR[i] = P.aT * tr + P.aD * dr + tr_;
    inp.paceQ[i] = 0.5 * inp.paceQ[i] + 0.5 * base; inp.paceR[i] = 0.5 * inp.paceR[i] + 0.5 * base;
    var lp = lapRating(S, tkey); inp.paceQ[i] += P.wLapQ * lp; inp.paceR[i] += P.wLapR * lp;
    inp.pDnf[i] = reliability(S, tkey, dkey, scale);
    inp.wkQ[i] = P.wFpQ * sig.fp[i] + P.wSqQ * sig.sq[i] + P.wSpQ * sig.sp[i] + (tz ? P.testW * tz[i] : 0);
    inp.wkR[i] = P.wFpR * sig.fp[i] + P.wSqR * sig.sq[i] + P.wSpR * sig.sp[i] + (tz ? P.testW * 0.5 * tz[i] : 0);
  }
  var gRows = target.wk && ((target.wk.g && target.wk.g.length) ? target.wk.g : target.wk.q), sgRows = target.wk && ((target.wk.sg && target.wk.sg.length) ? target.wk.sg : target.wk.sq);
  if (opt.knownGrid || (gRows && gRows.length && !opt.ignoreQuali)) inp.grid = permFromRows(gRows, ids);
  if (target.sprint && sgRows && sgRows.length && !opt.noWeekend) inp.spGrid = permFromRows(sgRows, ids);
  return inp;
}

function permFromRows(rows, ids) {
  var n = ids.length, idx = {}, i; if (!rows || !rows.length) return null;
  for (i = 0; i < n; i++) idx[ids[i]] = i;
  var g = new Float64Array(n), used = {}, maxp = 0;
  rows.forEach(function (r) { if (isInt(r[0]) && r[0] > maxp) maxp = r[0]; });
  if (!maxp) return null;
  var k2 = maxp;
  rows.forEach(function (r) { var j = idx[r[1]]; if (j != null && isInt(r[0])) { g[j] = r[0]; used[j] = 1; } });
  for (i = 0; i < n; i++) if (!used[i]) g[i] = ++k2;
  var ord = Array.from({ length: n }, function (_, j) { return j; }).sort(function (a, b) { return g[a] - g[b]; });
  var out = new Float64Array(n); ord.forEach(function (j, p) { out[j] = p + 1; }); return out;
}
// ---- simulation ----
function simRace(inp, st, out, useWeekend, grid) {
  // st: {z, rnd}; out: {pos:Int32Array n (0-based classified position), dnf:Uint8Array}
  var P = inp.P, n = inp.n, i, j, z = st.z, rnd = st.rnd;
  var nt = inp.teams.length, etaQ = st.etaQ, etaR = st.etaR, key = st.key, ord = st.ord, gs = st.gs;
  var wetR = rnd() < inp.pWetR, wetQ = rnd() < inp.pWetQ, sc = rnd() < (wetR ? P.pSCwet : Math.min(0.95, P.pSC * (inp.cf ? inp.cf.sc : 1))), dm = inp.cf ? inp.cf.dnf : 1;
  var mQ = wetQ ? P.wetMult : 1, mR = (wetR ? P.wetMult : 1) * (sc ? P.scMult : 1);
  for (i = 0; i < nt; i++) { etaQ[i] = P.sigTQ * z(); etaR[i] = P.sigTR * z(); }
  var g = grid;
  if (!g) {
    for (i = 0; i < n; i++) key[i] = inp.paceQ[i] + (useWeekend ? inp.wkQ[i] : 0) + etaQ[inp.tIdx[i]] * mQ + P.sigQ * mQ * z();
    rankDesc(key, ord, n); g = st.g; for (i = 0; i < n; i++) g[ord[i]] = i + 1;
  }
  for (i = 0; i < n; i++) gs[i] = inp.zt[g[i] - 1];
  for (i = 0; i < n; i++) {
    var dnf = rnd() < inp.pDnf[i] * dm, ro = rnd();
    out.dnf[i] = dnf ? 1 : 0;
    key[i] = inp.paceR[i] + (useWeekend ? inp.wkR[i] : 0) + P.wGrid * (inp.cf ? inp.cf.grid : 1) * gs[i] + etaR[inp.tIdx[i]] + P.sigR * mR * z();
    if (dnf) key[i] = -1e6 + ro; // retirements after the finishers, random order
  }
  rankDesc(key, ord, n);
  for (i = 0; i < n; i++) out.pos[ord[i]] = i;
}
function rankDesc(key, ord, n) { var i, j, t; for (i = 0; i < n; i++) ord[i] = i; for (i = 1; i < n; i++) { t = ord[i]; j = i - 1; while (j >= 0 && key[ord[j]] < key[t]) { ord[j + 1] = ord[j]; j--; } ord[j + 1] = t; } }
function simSprint(inp, st, outPos, spGrid) {
  var P = inp.P, n = inp.n, i, z = st.z, key = st.key, ord = st.ord;
  for (i = 0; i < n; i++) { var gs = spGrid ? inp.zt[spGrid[i] - 1] : 0; key[i] = inp.paceR[i] + P.wGridS * gs + st.etaR[inp.tIdx[i]] * 0.5 + P.sigS * z(); var d1 = st.rnd() < inp.pDnf[i] * 0.3, d2 = st.rnd(); if (d1) key[i] = -1e6 + d2; }
  rankDesc(key, ord, n); for (i = 0; i < n; i++) outPos[ord[i]] = i;
}

// samplers: 'plain' | 'anti' (antithetic) | 'lhs' (stratified + antithetic). Returns a z() generator object for pair-aware sampling.
function makeStream(seed, mode, pairs, K0) {
  var rnd = mulberry(seed), g = normGen(rnd), st = { rnd: rnd, mode: mode, z: null, mirror: false, buf: [], bi: 0, rec: false, call: 0, pair: 0 };
  if (mode === 'plain') { st.z = g; return st; }
  if (mode === 'lhs') { // Latin hypercube over the first K0 normals of each simulated weekend, mirrored for the antithetic partner
    var Z = [], j, s, t, perm;
    for (j = 0; j < K0; j++) { perm = new Int32Array(pairs); for (s = 0; s < pairs; s++) perm[s] = s; for (s = pairs - 1; s > 0; s--) { t = Math.floor(rnd() * (s + 1)); var q = perm[s]; perm[s] = perm[t]; perm[t] = q; } var a = new Float32Array(pairs); for (s = 0; s < pairs; s++) a[s] = invPhi((perm[s] + rnd()) / pairs); Z.push(a); }
    var plainZ = function () { if (st.mirror) return -st.buf[st.bi++]; var v = g(); st.buf.push(v); return v; };
    st.z = function () { var c = st.call++; if (c < K0) return st.mirror ? -Z[c][st.pair] : Z[c][st.pair]; return plainZ(); };
    var urnd0 = st.rnd, ub = [], ui2 = 0;
    st.rnd = function () { if (st.mirror) return 1 - ub[ui2++]; var v = urnd0(); ub.push(v); return v; };
    st.begin = function (second, pair) { st.mirror = second; st.bi = 0; st.call = 0; st.pair = pair; ui2 = 0; if (!second) { st.buf.length = 0; ub.length = 0; } };
    return st;
  }
  // antithetic: record normals on the first run of a pair, replay negated on the second
  st.z = function () { if (st.mirror) return -st.buf[st.bi++]; var v = g(); st.buf.push(v); return v; };
  st.begin = function (second) { st.mirror = second; st.bi = 0; if (!second) st.buf.length = 0; };
  // uniforms are also mirrored for Bernoulli draws
  var urnd = st.rnd, ubuf = [], ui = 0;
  st.rnd = function () { if (st.mirror) return 1 - ubuf[ui++]; var v = urnd(); ubuf.push(v); return v; };
  var begin = st.begin; st.begin = function (second) { begin(second); ui = 0; if (!second) ubuf.length = 0; };
  return st;
}

// ---- main entry: forecast for one race + championship ----
// req: {inp, futures:[{inp-like pace arrays...}], base:{pts:{id:n}, wins:{id:n}, p2, p3, teamPts:{}}, rules, N, seed, mode, chunk}
function forecast(req, onChunk) {
  var inp = req.inp, n = inp.n, N = req.N, mode = req.mode || 'anti', rules = req.rules, P = inp.P;
  var pairsN = (mode === 'plain') ? N : Math.ceil(N / 2), st = makeStream(req.seed || 1, mode, pairsN, 2 * inp.teams.length + 3 * n);
  var nt = inp.teams.length;
  var scratch = { z: st.z, rnd: st.rnd, etaQ: new Float64Array(nt), etaR: new Float64Array(nt), key: new Float64Array(n), ord: new Int32Array(n), g: new Float64Array(n), gs: new Float64Array(n) };
  var out = { pos: new Int32Array(n), dnf: new Uint8Array(n) }, sp = new Int32Array(n);
  var posCnt = new Float64Array(n * n), dnfCnt = new Float64Array(n), ptsCnt = new Float64Array(n), sumPts = new Float64Array(n);
  var ids = inp.ids, idIx = {}, i, s, r; for (i = 0; i < n; i++) idIx[ids[i]] = i;
  var base = req.base || { pts: {}, wins: {}, p2: {}, p3: {} };
  var fut = req.futures || [], includeThis = req.includeThis !== false;
  // title: drivers positions & team positions
  var h2h = new Float64Array(n * n), gridSum = new Float64Array(n), titleD = new Float64Array(n * n), titleT = new Float64Array(nt * nt), tpts = new Float64Array(n), cnt = new Float64Array(n * 3);
  var curPts = new Float64Array(n), curKey = new Float64Array(n), tP = new Float64Array(nt), tKey = new Float64Array(nt), ordD = new Int32Array(n), ordT = new Int32Array(nt);
  var racePts = rules.race || [25, 18, 15, 12, 10, 8, 6, 4, 2, 1], spPts = rules.sprint || [8, 7, 6, 5, 4, 3, 2, 1], pf = rules.raceFactor || 1;
  var bp = new Float64Array(n), bw = new Float64Array(n), b2 = new Float64Array(n), b3 = new Float64Array(n), btp = new Float64Array(nt);
  for (i = 0; i < n; i++) { var id = ids[i]; bp[i] = base.pts[id] || 0; bw[i] = base.wins[id] || 0; b2[i] = base.p2[id] || 0; b3[i] = base.p3[id] || 0; }
  for (i = 0; i < n; i++) btp[inp.tIdx[i]] += bp[i];
  var thisSprintKnownPts = req.sprintPtsThis || null; // drivers' sprint points already in base when sprint is done
  var pairs = (mode === 'plain') ? N : Math.ceil(N / 2), done = 0, chunk = req.chunk || 0;
  var runIdx = 0;
  function oneSim(second, pairIdx) {
    if (st.begin) st.begin(second, pairIdx);
    var pts = curPts, k, f;
    for (k = 0; k < n; k++) pts[k] = bp[k], cnt[k * 3] = bw[k], cnt[k * 3 + 1] = b2[k], cnt[k * 3 + 2] = b3[k];
    if (includeThis) {
      if (inp.sprint && !req.sprintDone) { // simulate sprint for this weekend
        simSprint(inp, scratch, sp, inp.spGrid || null);
        for (k = 0; k < n; k++) if (sp[k] < spPts.length) pts[k] += spPts[sp[k]];
      }
      simRace(inp, scratch, out, true, inp.grid);
      var half = (scratch.rnd() < (rules.pShort || 0)) ? 0.5 : 1;
      for (k = 0; k < n; k++) {
        var p = out.pos[k];
        posCnt[k * n + p]++; if (out.dnf[k]) dnfCnt[k]++;
        gridSum[k] += inp.grid ? inp.grid[k] : scratch.g[k];
        for (var k2 = k + 1; k2 < n; k2++) { if (p < out.pos[k2]) h2h[k * n + k2]++; else h2h[k2 * n + k]++; }
        if (p < racePts.length && !out.dnf[k]) { pts[k] += racePts[p] * half * pf; ptsCnt[k]++; }
        if (!out.dnf[k]) { if (p === 0) cnt[k * 3]++; else if (p === 1) cnt[k * 3 + 1]++; else if (p === 2) cnt[k * 3 + 2]++; }
      }
    }
    for (f = 0; f < fut.length; f++) { // future races, rating-only
      var fi = fut[f];
      var tmp = { n: n, ids: ids, teams: inp.teams, tIdx: inp.tIdx, paceQ: fi.paceQ, paceR: fi.paceR, wkQ: inp.wkQ, wkR: inp.wkR, zt: inp.zt, grid: null, pDnf: fi.pDnf, P: P, cf: fi.cf, pWetR: fi.pWetR || 0.1, pWetQ: fi.pWetQ || 0.1, sprint: fi.sprint };
      if (fi.sprint) { simSprint(tmp, scratch, sp, null); for (k = 0; k < n; k++) if (sp[k] < spPts.length) pts[k] += spPts[sp[k]]; }
      simRace(tmp, scratch, out, false, null);
      for (k = 0; k < n; k++) { var q = out.pos[k]; if (!out.dnf[k]) { if (q < racePts.length) pts[k] += racePts[q] * pf; if (q === 0) cnt[k * 3]++; else if (q === 1) cnt[k * 3 + 1]++; else if (q === 2) cnt[k * 3 + 2]++; } }
    }
    for (k = 0; k < n; k++) { curKey[k] = pts[k] + cnt[k * 3] * 1e-3 + cnt[k * 3 + 1] * 1e-6 + cnt[k * 3 + 2] * 1e-9; sumPts[k] += pts[k]; }
    rankDesc(curKey, ordD, n); for (k = 0; k < n; k++) titleD[ordD[k] * n + k]++;
    for (k = 0; k < nt; k++) tP[k] = 0;
    for (k = 0; k < n; k++) tP[inp.tIdx[k]] += pts[k];
    for (k = 0; k < nt; k++) tKey[k] = tP[k] + (k * 1e-9);
    rankDesc(tKey, ordT, nt); for (k = 0; k < nt; k++) titleT[ordT[k] * nt + k]++;
  }
  var total = 0;
  for (s = 0; s < pairs; s++) {
    oneSim(false, s); total++;
    if (mode !== 'plain') { oneSim(true, s); total++; }
    if (chunk && onChunk && total % chunk < (mode === 'plain' ? 1 : 2) && total >= chunk) onChunk(finish(total));
  }
  function finish(T) {
    var res = { N: T, ids: ids, teams: inp.teams, drivers: [], titleT: [], h2h: new Float32Array(n * n), eGrid: new Float32Array(n) }, k, p, e;
    for (k = 0; k < n * n; k++) res.h2h[k] = h2h[k] / T; for (k = 0; k < n; k++) res.eGrid[k] = gridSum[k] / T;
    for (k = 0; k < n; k++) {
      var pp = new Float32Array(n), ep = 0; for (p = 0; p < n; p++) { pp[p] = posCnt[k * n + p] / T; ep += (p + 1) * pp[p]; }
      var pod = pp[0] + pp[1] + pp[2], ptsP = ptsCnt[k] / T, tp = new Float32Array(n); for (p = 0; p < n; p++) tp[p] = titleD[k * n + p] / T;
      var ets = 0; for (p = 0; p < n; p++) ets += (p + 1) * tp[p];
      res.drivers.push({ id: ids[k], pos: pp, ePos: ep, pWin: pp[0], pPod: pod, pPts: ptsP, pDnf: dnfCnt[k] / T, title: tp, eTitle: ets, ePts: sumPts[k] / T });
    }
    for (k = 0; k < nt; k++) { var tt = new Float32Array(nt); for (p = 0; p < nt; p++) tt[p] = titleT[k * nt + p] / T; res.titleT.push({ id: inp.teams[k], pos: tt }); }
    return res;
  }
  return finish(total);
}

// ---- history helpers ----
function ingestAll(S, races, upto) { for (var i = 0; i < races.length; i++) { if (upto && upto(races[i], i)) break; ingest(S, races[i]); } return S; }
function targetFromRace(rc, drivers, extra) { // drivers [{id,team}]
  var wk = {}, k; var res = rc.res || {}; ['fp1', 'fp2', 'fp3', 'sq', 'sp', 'q'].forEach(function (x) { if (res[x]) wk[x] = res[x]; });
  var t = { y: rc.y, c: rc.c, round: rc.n, drivers: drivers, wk: wk, sprint: !!(rc.s && (rc.s.sp || rc.s.sq)) || !!(res.sp), pWetR: 0.1, pWetQ: 0.1 };
  if (extra) for (k in extra) t[k] = extra[k];
  return t;
}

var api = { circuitFactors: circuitFactors, params: params, DEFAULTS: DEFAULTS, setFitted: function (f) { FITTED = f || {}; }, getFitted: function () { return FITTED; }, mulberry: mulberry, newState: newState, ingest: ingest, ingestAll: ingestAll, buildInputs: buildInputs, forecast: forecast,
  targetFromRace: targetFromRace, weekendSignals: weekendSignals, reliability: reliability, ratingOf: ratingOf, scoresFromRows: scoresFromRows, rankScore: rankScore, HALF: HALF, invPhi: invPhi, makeStream: makeStream };
if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.PWModel = api;
})(typeof self !== 'undefined' ? self : this);

/* Pit Wall backtest harness (Node + worker). Walk-forward: each race is predicted using only earlier data. */
(function (root) {
'use strict';
var M = root.PWModel;

function racesFromSeasons(seasons) { // seasons: {year: seasonJson}; -> chronological race list with res
  var out = [];
  Object.keys(seasons).map(Number).sort(function (a, b) { return a - b; }).forEach(function (y) {
    (seasons[y].cal || []).forEach(function (r) { if (r.res && r.res.r) out.push({ y: y, n: r.n, c: r.c, gp: r.gp, s: r.s, res: r.res, name: r.name }); });
  });
  return out;
}
function driversOf(rc) { var seen = {}, out = []; (rc.res.r || []).forEach(function (x) { if (!seen[x[1]]) { seen[x[1]] = 1; out.push({ id: x[1], team: x[2] }); } }); return out; }
function actualOrder(rc) { var m = {}; (rc.res.r || []).forEach(function (x) { if (typeof x[0] === 'number') m[x[1]] = x[0]; }); return m; }

// mode: 'base' (no weekend data), 'fp' (practice only), 'wk' (practice + sprint), 'grid' (known qualifying grid, plus all weekend data)
function targetFor(rc, mode) {
  var d = driversOf(rc), res = rc.res, wk = {};
  if (mode !== 'base') { ['fp1', 'fp2', 'fp3'].forEach(function (k) { if (res[k]) wk[k] = res[k]; }); }
  if (mode === 'wk' || mode === 'grid') { if (res.sq) wk.sq = res.sq; if (res.sp) wk.sp = res.sp; }
  if (mode === 'grid' && res.q) wk.q = res.q;
  return { y: rc.y, c: rc.c, drivers: d, wk: wk, sprint: !!(res.sp || res.sq), pWetR: 0.1, pWetQ: 0.1, round: rc.n };
}

function evaluate(races, over, o) {
  // o: {from, to (years), mode, N, seed, rankChecks:boolean}
  o = o || {}; var S = M.newState(over), N = o.N || 400, mode = o.mode || 'wk';
  var m = { races: 0, mae: 0, maeN: 0, win: 0, pod: 0, brier: 0, ll: 0, rankErr: 0, rankN: 0 };
  var P = S.P, rules = { race: [25, 18, 15, 12, 10, 8, 6, 4, 2, 1], sprint: [8, 7, 6, 5, 4, 3, 2, 1] };
  for (var i = 0; i < races.length; i++) {
    var rc = races[i];
    if (rc.y >= o.from && rc.y <= o.to) {
      var t = targetFor(rc, mode), inp = M.buildInputs(S, t, { });
      var f = M.forecast({ inp: inp, N: N, seed: 1000 + i, mode: o.sampler || 'anti', rules: rules, futures: [], includeThis: true });
      var act = actualOrder(rc), ids = f.drivers.map(function (d) { return d.id; });
      var order = f.drivers.slice().sort(function (a, b) { return a.ePos - b.ePos; });
      var rank = {}; order.forEach(function (d, k) { rank[d.id] = k + 1; });
      var err = 0, c = 0; ids.forEach(function (id) { if (act[id] != null) { err += Math.abs(rank[id] - act[id]); c++; } });
      if (c) { m.mae += err / c; m.maeN++; }
      var winner = Object.keys(act).filter(function (k) { return act[k] === 1; })[0];
      var fav = f.drivers.slice().sort(function (a, b) { return b.pWin - a.pWin; })[0];
      if (fav.id === winner) m.win++;
      var apod = Object.keys(act).filter(function (k) { return act[k] <= 3; });
      var ppod = f.drivers.slice().sort(function (a, b) { return b.pPod - a.pPod; }).slice(0, 3).map(function (d) { return d.id; });
      m.pod += ppod.filter(function (id) { return apod.indexOf(id) >= 0; }).length / 3;
      var br = 0; f.drivers.forEach(function (d) { var y = d.id === winner ? 1 : 0; br += (d.pWin - y) * (d.pWin - y); });
      m.brier += br; var pw = f.drivers.filter(function (d) { return d.id === winner; })[0]; m.ll += -Math.log(Math.max(0.01, pw ? pw.pWin : 0.01));
      m.races++;
    }
    M.ingest(S, rc);
  }
  if (!m.races) return m;
  return { races: m.races, mae: m.mae / m.maeN, winHit: m.win / m.races, podHit: m.pod / m.races, brier: m.brier / m.races, ll: m.ll / m.races };
}

// season-end rank error: after round k of each season, predict final driver rank (expected title position) and compare to the official final standings
function rankError(races, finals, over, o) {
  o = o || {}; var S = M.newState(over), rules = { race: [25, 18, 15, 12, 10, 8, 6, 4, 2, 1], sprint: [8, 7, 6, 5, 4, 3, 2, 1] };
  var bySeason = {}; races.forEach(function (r) { (bySeason[r.y] = bySeason[r.y] || []).push(r); });
  var tot = 0, cnt = 0, per = [];
  var checks = o.checks || [3, 8, 13, 18];
  for (var i = 0; i < races.length; i++) {
    var rc = races[i];
    M.ingest(S, rc);
    if (rc.y >= o.from && rc.y <= o.to && checks.indexOf(rc.n) >= 0 && races[i + 1] && races[i + 1].y === rc.y) {
      // points so far
      var all = bySeason[rc.y], pts = {}, wins = {}, p2 = {}, p3 = {};
      all.filter(function (r) { return r.n <= rc.n; }).forEach(function (r) {
        ['r', 'sp'].forEach(function (k) { (r.res[k] || []).forEach(function (x) { pts[x[1]] = (pts[x[1]] || 0) + (x[5] || 0); if (k === 'r') { if (x[0] === 1) wins[x[1]] = (wins[x[1]] || 0) + 1; if (x[0] === 2) p2[x[1]] = (p2[x[1]] || 0) + 1; if (x[0] === 3) p3[x[1]] = (p3[x[1]] || 0) + 1; } }); });
      });
      var nxt = all.filter(function (r) { return r.n === rc.n + 1; })[0], drivers = driversOf(nxt);
      // roster: drivers in the next race
      var t = targetFor(nxt, 'base'); var inp = M.buildInputs(S, t, {});
      var fut = all.filter(function (r) { return r.n > rc.n + 1; }).map(function (r) { var ti = M.buildInputs(S, Object.assign({}, targetFor(r, 'base')), {}); return { paceQ: ti.paceQ, paceR: ti.paceR, pDnf: ti.pDnf, cf: ti.cf, sprint: !!(r.res.sp || r.s && r.s.sp) }; });
      var f = M.forecast({ inp: inp, N: o.N || 300, seed: 7 + i, mode: 'anti', rules: rules, futures: fut, includeThis: true, base: { pts: pts, wins: wins, p2: p2, p3: p3 }, sprintDone: false });
      var fin = finals[rc.y]; if (!fin) continue;
      var finRank = {}; fin.forEach(function (x) { finRank[x[1]] = x[0]; });
      var e = 0, c = 0; f.drivers.forEach(function (d) { if (finRank[d.id] != null && finRank[d.id] <= 10) { e += Math.abs(d.eTitle - finRank[d.id]); c++; } });
      if (c) { tot += e / c; cnt++; per.push([rc.y, rc.n, e / c]); }
    }
  }
  return { rankErr: cnt ? tot / cnt : null, n: cnt, per: per };
}
var api = { racesFromSeasons: racesFromSeasons, evaluate: evaluate, rankError: rankError, targetFor: targetFor, driversOf: driversOf };
if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.PWBacktest = api;
})(typeof self !== 'undefined' ? self : this);
