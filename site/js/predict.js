'use strict';
/* ===== prediction wrapper: worker, specs, forecast store, battles ===== */
var CFG = { N_FAST: 1000, N_FINAL: 10000, SAMPLER: 'anti' };
var Pred = { worker: null, jobs: {}, seq: 0, src: null, lib: null };
function predLib() { if (!Pred.lib) { Pred.lib = { M: PWModel, B: PWBacktest }; Pred.lib.M.setFitted(FITTED_PARAMS); } return Pred.lib; }
function getWorker() {
  if (Pred.worker !== null) return Pred.worker || null;
  try {
    var blob = new Blob(["importScripts('" + new URL('model.js', location.href).href + "');\n" + WORKER_GLUE + '\n' + RACELOG_GLUE], { type: 'text/javascript' }); var w = new Worker(URL.createObjectURL(blob));
    w.onmessage = function (ev) { var m = ev.data, j = Pred.jobs[m.id]; if (!j) return; if (m.error) { delete Pred.jobs[m.id]; j.rej(new Error(m.error)); return; } if (j.on) j.on(m); if (m.last) { delete Pred.jobs[m.id]; j.res(m); } };
    w.onerror = function (e) { Pred.worker = false; Object.keys(Pred.jobs).forEach(function (k) { Pred.jobs[k].rej(new Error('worker failed')); delete Pred.jobs[k]; }); };
    Pred.worker = w;
  } catch (e) { Pred.worker = false; }
  return Pred.worker || null;
}
var WORKER_GLUE = "\nvar FITTED_PARAMS=" + JSON.stringify(FITTED_PARAMS) + ";PWModel.setFitted(FITTED_PARAMS);\n" + [
  'function runSpec(spec,post){var M=PWModel;var S=M.newState(spec.over);spec.history.forEach(function(r){M.ingest(S,r)});',
  'var inp=M.buildInputs(S,spec.target,{});var fut=spec.future.map(function(f){var t={y:f.y,c:f.c,drivers:spec.target.drivers,wk:{},sprint:f.sprint,pWetR:f.pWet,pWetQ:f.pWet};var ti=M.buildInputs(S,t,{noWeekend:true});return{paceQ:ti.paceQ,paceR:ti.paceR,pDnf:ti.pDnf,cf:ti.cf,sprint:f.sprint,pWetR:f.pWet,pWetQ:f.pWet}});',
  'var stages=spec.stages,i,t0;for(i=0;i<stages.length;i++){t0=Date.now();var res=M.forecast({inp:inp,N:stages[i],seed:11+i,mode:spec.sampler||"anti",rules:spec.rules,futures:fut,base:spec.base,sprintDone:spec.sprintDone,includeThis:true});post({stage:i,res:res,ms:Date.now()-t0,last:i===stages.length-1})}}',
  'self.onmessage=function(ev){var m=ev.data;try{if(m.type==="forecast"){runSpec(m.spec,function(o){o.id=m.id;self.postMessage(o)})}else if(m.type==="backtest"){var r=PWBacktest.racesFromSeasons(m.seasons);var out=PWBacktest.evaluate(r,{},m.opts);self.postMessage({id:m.id,out:out,last:true})}else if(m.type==="racelog"){self.postMessage({id:m.id,out:raceLog(m.races,m.y,m.N),last:true})}}catch(e){self.postMessage({id:m.id,error:String(e&&e.stack||e)})}};'
].join('\n');
function callWorker(msg, on) { return new Promise(function (res, rej) { var w = getWorker(); var id = ++Pred.seq; msg.id = id; if (!w) { rej(new Error('no worker')); return; } Pred.jobs[id] = { res: res, rej: rej, on: on }; w.postMessage(msg); }); }

function rosterForRace(season, race) {
  var seen = {}, out = [];
  function push(id, team) { if (!seen[id] && team) { seen[id] = 1; out.push({ id: id, team: team }); } }
  if (season.editable) { (season.drivers || []).forEach(function (d) { if (d.active !== false) push(d.id, d.team); }); return out; }
  var last = lastRace(season); if (last) (last.res.r || []).forEach(function (x) { push(x[1], x[2]); });
  ['sq', 'q'].forEach(function (k) { (race.res[k] || []).forEach(function (x) { push(x[1], x[2]); }); });
  if (!out.length) seasonRoster(season).forEach(function (r) { push(r.id, r.team); });
  return out;
}
function historyFor(season, race) {
  var out = [], y;
  for (y = 2017; y <= season.y; y++) { var s = getSeason(y); if (!s) continue; s.races.forEach(function (r) { if (!(r.res.r && r.res.r.length)) return; if (y === season.y && r.n >= race.n) return; out.push({ y: y, n: r.n, c: r.c, res: { r: r.res.r.map(function (x) { return [x[0], x[1], x[2]]; }), q: (r.res.q || []).map(function (x) { return [x[0], x[1], x[2]]; }) } }); }); }
  return out;
}
function rainFor(race, key) { var w = weatherFor(race, key); if (w.kind === 'forecast' && w.rain != null) return w.rain / 100; var c = CLIM[race.c]; return c ? Math.min(0.6, c[1] / 100 * 0.6) : 0.1; }
function testingRows(season, roster) {
  var best = {}, ti = {}; roster.forEach(function (r) { ti[r.id] = r.team; });
  (season.testing || []).forEach(function (day) { (day.rows || []).forEach(function (x) { var ms = x.lap; if (ms && (!best[x.driver] || ms < best[x.driver])) best[x.driver] = ms; }); });
  var ids = Object.keys(best).sort(function (a, b) { return best[a] - best[b]; }); if (ids.length < 3) return null;
  return ids.map(function (id, i) { return [i + 1, id, ti[id], best[id]]; });
}
function forecastSpec(season, race, opts) {
  opts = opts || {};
  var roster = rosterForRace(season, race), st = computeStandings(season), base = { pts: {}, wins: {}, p2: {}, p3: {} };
  st.drivers.forEach(function (d) { base.pts[d.id] = d.pts; base.wins[d.id] = d.counts[0] || 0; base.p2[d.id] = d.counts[1] || 0; base.p3[d.id] = d.counts[2] || 0; });
  var wk = {}; ['fp1', 'fp2', 'fp3', 'sq', 'sp', 'q', 'g', 'sg'].forEach(function (k) { if (race.res[k] && race.res[k].length) wk[k] = race.res[k]; });
  var target = { y: season.y, c: race.c, round: race.n, drivers: roster, wk: wk, sprint: race.fmt === 'sprint', pWetR: rainFor(race, 'r'), pWetQ: rainFor(race, 'q') };
  if (race.n === 1 && !Object.keys(wk).length || (race.n === 1 && !wk.fp1)) { var tr = testingRows(season, roster); if (tr) target.testing = [tr]; }
  var fut = season.races.filter(function (r) { return r.n > race.n; }).map(function (r) { var c = CLIM[r.c]; return { y: season.y, c: r.c, sprint: r.fmt === 'sprint', pWet: c ? Math.min(0.6, c[1] / 100 * 0.6) : 0.1 }; });
  var tw=season&&season.doc&&season.doc.testWeight;var ov=opts.over||(tw!=null?{testW:+tw}:null);
  return { over: ov, history: historyFor(season, race), target: target, future: fut, base: base, rules: { race: season.rules.race, sprint: season.rules.sprint, raceFactor: 1 }, sprintDone: !!(race.res.sp && race.res.sp.length), stages: opts.stages || [CFG.N_FAST, CFG.N_FINAL], sampler: CFG.SAMPLER };
}
var FC = { cur: null, key: null, listeners: [], busy: false };
function onFc(fn) { FC.listeners.push(fn); }
function fireFc() { FC.listeners.forEach(function (f) { try { f(); } catch (e) { console.error(e); } }); }
function fcSig(season, race) { var n = 0; ['fp1', 'fp2', 'fp3', 'sq', 'sp', 'q', 'g', 'sg', 'r'].forEach(function (k) { n = n * 3 + ((race.res[k] || []).length ? 1 : 0); }); var w = DB.weather[race.key]; return season.y + ':' + race.n + ':' + n + ':' + (w ? w.at : 0) + ':' + (season.doc ? season.doc.v : 0) + ':' + Object.keys(BAKED.seasons).length; }
async function ensureForecast(season, race) {
  var key = fcSig(season, race); if (FC.key === key) return FC.cur; FC.key = key; FC.cur = { key: key, season: season, race: race, stage: -1, res: null, ids: null, status: 'running' }; fireFc();
  try { await Promise.all([ensureYear(2024), ensureYear(2020)].map(function (p) { return p.catch(function () { }); })); } catch (e) { }
  if (FC.key !== key) return FC.cur;
  var spec = forecastSpec(season, race), fin = function (m) { if (FC.key !== key) return; FC.cur.res = m.res; FC.cur.stage = m.stage; FC.cur.ms = m.ms; FC.cur.spec = spec; FC.cur.status = m.last ? 'done' : 'refining'; fireFc(); };
  try { await callWorker({ type: 'forecast', spec: spec }, fin); }
  catch (e) { try { var lib = predLib(), spec2 = forecastSpec(season, race, { stages: [1000] }); var S = lib.M.newState(); spec2.history.forEach(function (r) { lib.M.ingest(S, r); }); var inp = lib.M.buildInputs(S, spec2.target, {}); var res = lib.M.forecast({ inp: inp, N: 1000, seed: 3, mode: 'anti', rules: spec2.rules, futures: [], base: spec2.base, sprintDone: spec2.sprintDone }); fin({ res: res, stage: 0, last: true, ms: 0 }); } catch (e2) { FC.cur.status = 'error'; FC.cur.error = String(e2); fireFc(); } }
  return FC.cur;
}
/* championship: clinch sentence */
function maxRacePoints(season, r) { var R = season.rules; return (R.race[0] || 25) + (R.flPoint ? 1 : 0) + (r.fmt === 'sprint' ? (R.sprint[0] || 8) : 0); }
/* notable battles: score = closeness^1.5 x (0.5 + stakes); the components are kept for the dev panel */
function battles(res, season, race, fav, count) {
  if (!res) return []; var st = computeStandings(season), n = res.ids.length, idx = {}, out = [], i, j; res.ids.forEach(function (id, k) { idx[id] = k; });
  var dm = {}; st.drivers.forEach(function (d) { dm[d.id] = d; }); var tm = {}; st.teams.forEach(function (t) { tm[t.id] = t; });
  var team = {}; res.drivers.forEach(function (d, k) { }); var tOf = {}; (FC.cur && FC.cur.spec ? FC.cur.spec.target.drivers : []).forEach(function (d) { tOf[d.id] = d.team; });
  var remaining = season.races.filter(function (r) { return !(r.res.r && r.res.r.length); }).length, gapsLeft = remaining * 26;
  for (i = 0; i < n; i++) for (j = i + 1; j < n; j++) {
    var p = res.h2h[i * n + j], q = res.h2h[j * n + i], tot = p + q || 1, pa = p / tot, close = 1 - Math.abs(2 * pa - 1);
    if (close < 0.45) continue;
    var A = res.ids[i], B = res.ids[j], ta = tOf[A], tb = tOf[B], da = dm[A], db = dm[B], c = {}, why = [];
    if (da && db) { var gap = Math.abs(da.pts - db.pts); if (da.rank <= 4 && db.rank <= 4 && gap <= gapsLeft) { c.title = Math.exp(-gap / 30) * (1.4 - 0.2 * (Math.min(da.rank, db.rank) - 1)); why.push({ w: c.title, t: 'Title rivals, ' + Math.round(gap) + ' points apart' }); } else if (Math.abs(da.rank - db.rank) === 1 && Math.min(da.rank, db.rank) <= 10) { c.rank = Math.exp(-gap / 25) * 0.5; why.push({ w: c.rank, t: 'Fighting for P' + Math.min(da.rank, db.rank) + ' in the standings, ' + Math.round(gap) + ' points apart' }); } }
    if (ta && tb && ta !== tb && tm[ta] && tm[tb] && Math.abs(tm[ta].rank - tm[tb].rank) === 1) { var tg = Math.abs(tm[ta].pts - tm[tb].pts); c.team = Math.exp(-tg / 40) * 0.6; why.push({ w: c.team, t: "Constructors' fight, " + teamInfo(ta).name + ' v ' + teamInfo(tb).name + ', ' + Math.round(tg) + ' points apart' }); }
    if (ta && ta === tb) { c.mates = 0.35; why.push({ w: 0.35, t: 'Teammates at ' + teamInfo(ta).name }); }
    if (Math.abs(res.eGrid[i] - res.eGrid[j]) < 1) { c.grid = 0.25; why.push({ w: 0.25, t: 'Predicted to start side by side' }); }
    var w = 0, l = 0; season.races.forEach(function (r) { var ra = r.res.r && r.res.r.filter(function (x) { return x[1] === A && typeof x[0] === 'number'; })[0], rb = r.res.r && r.res.r.filter(function (x) { return x[1] === B && typeof x[0] === 'number'; })[0]; if (ra && rb) { if (ra[0] < rb[0]) w++; else l++; } });
    if (w + l >= 3) { c.h2h = 0.3 * (1 - Math.abs(w - l) / (w + l)); why.push({ w: c.h2h, t: 'Head to head this season: ' + w + '–' + l }); }
    if (fav) { if (fav.driver === A || fav.driver === B) { c.fav = 0.5; why.unshift({ w: 0.55, t: 'Your driver' }); } else if (fav.team && (ta === fav.team || tb === fav.team)) { c.fav = 0.2; why.push({ w: 0.2, t: 'Your team' }); } }
    var stakes = 0, k; for (k in c) stakes += c[k]; stakes = Math.min(stakes, 2);
    why.sort(function (x, y) { return y.w - x.w; });
    var score = Math.pow(close, 1.5) * (0.5 + stakes);
    out.push({ a: A, b: B, p: pa, close: close, c: c, stakes: stakes, score: score, reason: (why[0] ? why[0].t : 'A close call on pace') });
  }
  out.sort(function (x, y) { return y.score - x.score; });
  var cnt = {}, pick = [];
  out.forEach(function (b) { if (pick.length >= (count || 5)) return; if ((cnt[b.a] || 0) >= 2 || (cnt[b.b] || 0) >= 2) return; pick.push(b); cnt[b.a] = (cnt[b.a] || 0) + 1; cnt[b.b] = (cnt[b.b] || 0) + 1; });
  pick.all = out; return pick;
}
