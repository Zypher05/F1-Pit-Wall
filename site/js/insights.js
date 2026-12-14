'use strict';
/* ===== Insights (1.2): title scenarios, forecast accuracy, freshness, form, teammate head-to-head, movers, lap chart, tyres, calendar export, other points systems ===== */

/* ----- 1. title scenarios: exact margins for the next round, plus readable position examples ----- */
function weekendMax(season, r, kind) { var R = season.rules; if (kind === 'teams') return (R.race[0] || 0) + (R.race[1] || 0) + (R.flPoint ? 1 : 0) + (r.fmt === 'sprint' ? (R.sprint[0] || 0) + (R.sprint[1] || 0) : 0); return maxRacePoints(season, r); }
function titleScenarios(season, st, kind) {
  var list = kind === 'teams' ? st.teams : st.drivers, nm = function (e) { return kind === 'teams' ? teamInfo(e.id).name : driverInfo(e.id).last; };
  var rem = season.races.filter(function (r) { return !(r.res.r && r.res.r.length); });
  var out = { lines: [], contenders: [], table: [], note: '' };
  if (list.length < 2 || !(list[0].pts > 0)) { out.lines.push('Scenarios start once points have been scored.'); return out; }
  var L = list[0], M = 0; rem.forEach(function (r) { M += weekendMax(season, r, kind); });
  out.contenders = list.filter(function (e) { return e.pts + M >= L.pts; }).map(function (e) { return { e: e, max: e.pts + M, gap: L.pts - e.pts }; });
  if (!rem.length) { out.lines.push(nm(L) + ' won the title by ' + (L.pts - list[1].pts) + ' points.'); return out; }
  var rivals = out.contenders.filter(function (c) { return c.e !== L; });
  if (!rivals.length) { out.lines.push(nm(L) + ' has clinched the title: nobody can catch them with ' + M + ' points left.'); return out; }
  var r1 = rem[0], M1 = weekendMax(season, r1, kind), M2 = M - M1;
  // leader is champion after r1 if, against every rival, (lead after r1) > M2. Equal points would go to countback, so it is not counted as settled.
  var need = rivals.map(function (c) { return { c: c, n: M2 - c.gap + 1 }; });
  var hardest = need.reduce(function (a, b) { return b.n > a.n ? b : a; });
  if (hardest.n > M1) out.lines.push(nm(L) + ' cannot clinch at ' + r1.short + ': ' + M + ' points are still available and ' + nm(hardest.c.e) + ' is ' + hardest.c.gap + ' behind.');
  else if (M2 === 0) need.forEach(function (x) { if (x.c.gap + 1 > M1) { out.lines.push(nm(x.c.e) + ' can only draw level on points (maximum score with ' + nm(L) + ' scoring nothing), which goes to countback.'); return; } out.lines.push(nm(x.c.e) + ' needs to outscore ' + nm(L) + ' by ' + (x.c.gap + 1) + '+ points in the final round' + (x.c.gap > 0 ? ' (exactly ' + x.c.gap + ' is a tie on points, decided on countback: most wins, then 2nds…)' : '') + '.'); });
  else out.lines.push(nm(L) + ' clinches at ' + r1.short + ' if they ' + need.map(function (x) { return x.n > 0 ? 'outscore ' + nm(x.c.e) + ' by ' + x.n + '+' : x.n === 0 ? 'are not outscored by ' + nm(x.c.e) : 'are not outscored by ' + nm(x.c.e) + ' by more than ' + (-x.n); }).join(', and ') + ' points.');
  // eliminations at r1
  if (rivals.length > 1 && M2 > 0) rivals.forEach(function (c) { var gapAfterWorst = c.gap + M1; if (gapAfterWorst > M2) out.lines.push(nm(c.e) + ' is out of contention after ' + r1.short + ' if ' + nm(L) + ' outscores them by ' + Math.max(1, M2 - c.gap + 1) + '+.'); });
  // position examples (race result only, drivers only)
  if (kind !== 'teams' && hardest.n <= M1) {
    var R = season.rules.race, pts = function (p) { return p >= 1 && p <= R.length ? R[p - 1] : 0; };
    for (var a = 1; a <= R.length && out.table.length < 6; a++) {
      var ok = true, conds = [];
      need.forEach(function (x) { var allow = pts(a) - x.n; if (allow < 0) { ok = false; return; } var b = 1; while (b <= R.length + 1 && (b === a || pts(b) > allow)) b++; if (b > R.length + 1) { ok = false; return; } if (b === 1 || (b === 2 && a === 1)) return; conds.push(driverInfo(x.c.e.id).code + (b > R.length ? ' out of the points' : ' P' + b + ' or lower')); });
      if (ok) out.table.push({ a: a, conds: conds });
    }
    out.note = (r1.fmt === 'sprint' ? 'Race positions only, assuming the sprint points cancel out. ' : '') + (season.rules.flPoint ? 'The fastest-lap point can shift a line by one point. ' : '') + 'Margins above are exact.';
  }
  return out;
}
function scenariosCard(season, st, kind) {
  var sc = titleScenarios(season, st, kind), c = h('div', { class: 'card' }, h('h2', { text: (kind === 'teams' ? "Constructors'" : "Drivers'") + ' title scenarios' }));
  sc.lines.forEach(function (l, i) { c.appendChild(h('div', { style: i ? 'margin-top:4px' : 'font-weight:600', class: i ? 'small' : '', text: l })); });
  if (sc.table.length) { var t = h('div', { class: 'tbl', style: 'margin-top:8px' }); var who = driverInfo((kind === 'teams' ? st.teams : st.drivers)[0].id).code; sc.table.forEach(function (r) { t.appendChild(h('div', { class: 'tr' }, h('span', { style: 'width:110px;font-weight:700', text: who + ' finishes P' + r.a }), h('span', { class: 'grow small', text: r.conds.length ? 'and ' + r.conds.join(', ') : 'champion whatever the others do' }))); }); c.appendChild(t); if (sc.note) c.appendChild(h('div', { class: 'small muted', style: 'margin-top:6px', text: sc.note })); }
  if (sc.contenders.length > 1) c.appendChild(h('div', { class: 'small muted', style: 'margin-top:8px', text: 'Still in contention: ' + sc.contenders.map(function (x) { return (kind === 'teams' ? teamShort(teamInfo(x.e.id).name) : driverInfo(x.e.id).code) + (x.gap ? ' −' + x.gap : ' (leader)') + ', max ' + x.max; }).join(' · ') }));
  return c;
}

/* ----- 2. forecast accuracy: the model re-run before every finished race with only the data it would have had ----- */
var ACC = {};
function accHistory(season) { // all races 2017..season with results, incl. this season, plus weekend rows needed for the 'grid' mode
  var out = [], y; for (y = 2017; y <= season.y; y++) { var s = getSeason(y); if (!s) continue; s.races.forEach(function (r) { if (!(r.res.r && r.res.r.length)) return; out.push({ y: y, n: r.n, c: r.c, sprint: r.fmt === 'sprint', res: { r: r.res.r.map(function (x) { return [x[0], x[1], x[2]]; }), q: (r.res.q || []).map(function (x) { return [x[0], x[1], x[2]]; }) } }); }); }
  return out;
}
function ensureAccuracy(season) {
  var done = season.races.filter(function (r) { return r.res.r && r.res.r.length; }).length, key = season.y + ':' + done + ':' + (season.doc ? season.doc.v : 0);
  if (ACC[season.y] && ACC[season.y].key === key) return ACC[season.y];
  var A = ACC[season.y] = { key: key, status: 'running', rows: null };
  if (season.y < 2018 || !done) { A.status = 'none'; return A; }
  Promise.all([ensureYear(2024), ensureYear(2020), ensureYear(2010)].map(function (p) { return p.catch(function () { }); })).then(function () {
    return callWorker({ type: 'racelog', races: accHistory(season), y: season.y, N: 400 });
  }).then(function (m) { if (ACC[season.y] !== A) return; A.rows = m.out; A.status = 'done'; queueRender(); }, function (e) { A.status = 'error'; A.error = String(e && e.message || e); queueRender(); });
  return A;
}
var RACELOG_GLUE = [
  'function raceLog(races,y,N){var M=PWModel,S=M.newState(),out=[],rules={race:[25,18,15,12,10,8,6,4,2,1],sprint:[8,7,6,5,4,3,2,1]};',
  'for(var i=0;i<races.length;i++){var rc=races[i];if(rc.y===y){var row={n:rc.n};["base","grid"].forEach(function(mode){var d=[],seen={};rc.res.r.forEach(function(x){if(!seen[x[1]]){seen[x[1]]=1;d.push({id:x[1],team:x[2]})}});',
  'var wk={};if(mode==="grid"&&rc.res.q&&rc.res.q.length)wk.q=rc.res.q;var t={y:rc.y,c:rc.c,drivers:d,wk:wk,sprint:!!rc.sprint,pWetR:0.1,pWetQ:0.1,round:rc.n};',
  'var f=M.forecast({inp:M.buildInputs(S,t,{}),N:N,seed:500+i,mode:"anti",rules:rules,futures:[],includeThis:true});',
  'var act={};rc.res.r.forEach(function(x){if(typeof x[0]==="number")act[x[1]]=x[0]});var ord=f.drivers.slice().sort(function(a,b){return a.ePos-b.ePos}),rk={};ord.forEach(function(q,k){rk[q.id]=k+1});',
  'var err=0,c=0;Object.keys(act).forEach(function(id){if(rk[id]!=null){err+=Math.abs(rk[id]-act[id]);c++}});var w=Object.keys(act).filter(function(k){return act[k]===1})[0];',
  'var fav=f.drivers.slice().sort(function(a,b){return b.pWin-a.pWin})[0],pw=f.drivers.filter(function(q){return q.id===w})[0];',
  'var apod=Object.keys(act).filter(function(k){return act[k]<=3}),ppod=f.drivers.slice().sort(function(a,b){return b.pPod-a.pPod}).slice(0,3).map(function(q){return q.id});',
  'row[mode]={mae:c?err/c:null,fav:fav.id,favP:fav.pWin,winner:w,pWinner:pw?pw.pWin:0,winnerRank:w?rk[w]:null,pod:ppod.filter(function(id){return apod.indexOf(id)>=0}).length,ppod:ppod}});out.push(row)}',
  'M.ingest(S,rc)}return out}'
].join('\n');
function accuracyCard(season) {
  var c = h('div', { class: 'card' }, h('h2', { text: 'Forecast accuracy' }));
  var A = ensureAccuracy(season);
  if (A.status === 'none') { c.appendChild(h('div', { class: 'muted', text: season.y < 2018 ? 'The model starts in 2017, so accuracy is checked from 2018 on.' : 'Shown after the first race.' })); return c; }
  if (A.status === 'error') { c.appendChild(h('div', { class: 'muted', text: 'Could not run the check on this device: ' + A.error })); return c; }
  if (!A.rows) { c.appendChild(h('div', { class: 'muted', text: 'Re-running the model before every race of ' + season.y + '…' })); return c; }
  var mk = S.accMode === 'base' ? 'base' : 'grid', rows = A.rows.filter(function (r) { return r[mk]; });
  c.appendChild(h('div', { class: 'seg', role: 'group', 'aria-label': 'Forecast moment', style: 'margin-bottom:10px' }, h('button', { 'aria-pressed': mk === 'base', onclick: function () { S.accMode = 'base'; render(); } }, 'Before the weekend'), h('button', { 'aria-pressed': mk === 'grid', onclick: function () { S.accMode = 'grid'; render(); } }, 'With the grid')));
  var n = rows.length, hit = 0, pod = 0, mae = 0, mn = 0; rows.forEach(function (r) { var x = r[mk]; if (x.fav === x.winner) hit++; pod += x.pod; if (x.mae != null) { mae += x.mae; mn++; } });
  var k = h('div', { class: 'grid3', style: 'margin-bottom:10px' }); [['Winner picked', hit + '/' + n], ['Podium places', Math.round(pod / (3 * n) * 100) + '%'], ['Avg position error', mn ? (mae / mn).toFixed(1) : '–']].forEach(function (x) { k.appendChild(h('div', { class: 'card', style: 'margin:0;text-align:center' }, h('div', { style: 'font-size:20px;font-weight:700', text: x[1] }), h('div', { class: 'small muted', text: x[0] }))); }); c.appendChild(k);
  var t = h('div', { class: 'tbl' }); t.appendChild(h('div', { class: 'tr small muted' }, h('span', { style: 'width:28px', text: 'Rd' }), h('span', { class: 'grow', text: 'Favourite → winner' }), h('span', { style: 'width:62px;text-align:right', text: 'Podium' }), h('span', { style: 'width:52px;text-align:right', text: 'Error' })));
  rows.slice().reverse().forEach(function (r) { var x = r[mk], race = season.races.filter(function (q) { return q.n === r.n; })[0], ok = x.fav === x.winner; t.appendChild(h('div', { class: 'tr' }, h('span', { style: 'width:28px;font-weight:700', text: String(r.n) }), h('span', { class: 'grow small' }, h('b', { text: driverInfo(x.fav).code }), h('span', { class: 'muted', text: ' ' + pct(x.favP) + ' → ' }), h('b', { style: ok ? 'color:var(--ok)' : '', text: x.winner ? driverInfo(x.winner).code : '–' }), ok ? null : h('span', { class: 'muted', text: x.winner ? ' (had ' + pct(x.pWinner) + ', ranked ' + x.winnerRank + ')' : '' }), race ? h('span', { class: 'muted', text: ' · ' + race.short }) : null), h('span', { style: 'width:62px;text-align:right', text: x.pod + '/3' }), h('span', { style: 'width:52px;text-align:right', text: x.mae != null ? x.mae.toFixed(1) : '' }))); });
  c.appendChild(t);
  c.appendChild(h('div', { class: 'small muted', style: 'margin-top:8px', text: 'The current model re-run before each race using only results from before it (race and qualifying, no practice or weather), ' + '400 simulations per race. It is not a log of what this page showed on the day. “Error” = average places between predicted and actual finishing order.' }));
  return c;
}

/* ----- 3. data freshness ----- */
function freshness() {
  var now = NOW(), s = syncStatus(), y = newestYear(), season = isEditable(y) ? getSeason(y) : null, out = { level: 'ok', bits: [] };
  if (navigator.onLine === false) return { level: 'warn', bits: ['Offline: showing what was loaded last'] };
  if (!isEditable(y)) { out.bits.push('Built-in data (F1DB to ' + BAKED.last + ')'); return out; }
  if (!DB.db || DB.err) return { level: 'bad', bits: [DB.err || 'Page database not reachable'] };
  if (!s) return { level: 'warn', bits: ['The automatic update has never run'] };
  var age = now - s.at, d = new Date(now).getUTCDay(), weekend = d === 0 || d === 1 || d === 5 || d === 6, limit = (weekend ? 2 : 13) * 36e5;
  var ago = age < 36e5 ? Math.max(1, Math.round(age / 6e4)) + ' min ago' : age < 864e5 ? Math.round(age / 36e5) + ' h ago' : Math.round(age / 864e5) + ' days ago';
  out.bits.push('Auto-update ' + ago + ' (Jolpica, OpenF1, Open-Meteo)');
  if (age > limit) { out.level = age > 3 * limit ? 'bad' : 'warn'; out.bits.push('later than expected: check the Actions tab'); }
  if (s.errors && s.errors.length) { out.level = 'warn'; out.bits.push(s.errors.length + ' step' + (s.errors.length > 1 ? 's' : '') + ' failed: ' + s.errors.map(function (e) { return String(e).split(':')[0]; }).join(', ')); }
  if (season) { season.races.forEach(function (r) { var t = raceStart(r); if (t && now > t + 5 * 36e5 && now < t + 7 * 864e5 && !(r.res.r && r.res.r.length)) { out.level = out.level === 'bad' ? 'bad' : 'warn'; out.bits.push(r.short + ' result still missing'); } }); }
  return out;
}
function freshPill() { var f = freshness(); return h('span', { class: 'pill ' + (f.level === 'ok' ? 'ok' : 'warn'), style: f.level === 'bad' ? 'border-color:var(--bad)' : '', title: f.bits.join(' · ') }, h('i', { style: f.level === 'bad' ? 'background:var(--bad)' : '' }), f.level === 'ok' ? 'Data fresh' : f.level === 'warn' ? 'Check data' : 'Data stale'); }
function freshLine() { var f = freshness(); return h('div', { class: 'small', style: 'margin:2px 0 0;color:' + (f.level === 'ok' ? 'var(--mute)' : f.level === 'warn' ? 'var(--warn)' : 'var(--bad)') }, h('span', { text: (f.level === 'ok' ? '● ' : '▲ ') + f.bits.join(' · ') })); }

/* ----- 6. form: last five weekends against the season average ----- */
function formCard(season, st) {
  var done = season.races.filter(function (r) { return r.res.r && r.res.r.length; }), c = h('div', { class: 'card' }, h('h2', { text: 'Form, last 5 races' }));
  if (done.length < 3) { c.appendChild(h('div', { class: 'muted', text: 'Shown after three races.' })); return c; }
  var last = done.slice(-5), set = {}; last.forEach(function (r) { set[r.n] = 1; });
  var rows = st.drivers.map(function (d) { var p5 = 0, f5 = [], all = 0; done.forEach(function (r) { var rr = d.res[r.n], sp = d.spres[r.n], p = (rr ? rowsPoints(season, r, 'r', rr) : 0) + (sp ? rowsPoints(season, r, 'sp', sp) : 0); all += p; if (set[r.n]) { p5 += p; f5.push(rr ? rr[0] : null); } }); return { d: d, ppr: p5 / last.length, avg: all / done.length, f5: f5 }; }).filter(function (x) { return x.avg > 0 || x.ppr > 0; });
  rows.sort(function (a, b) { return b.ppr - a.ppr || a.d.rank - b.d.rank; });
  var t = h('div', { class: 'tbl' }); t.appendChild(h('div', { class: 'tr small muted' }, h('span', { style: 'width:44px', text: '' }), h('span', { class: 'grow', text: 'Last 5 (oldest first)' }), h('span', { style: 'width:56px;text-align:right', text: 'Pts/race' }), h('span', { style: 'width:56px;text-align:right', text: 'Season' })));
  rows.slice(0, 10).forEach(function (x) { var diff = x.ppr - x.avg, arrow = diff > 2 ? '▲' : diff < -2 ? '▼' : '•', col = diff > 2 ? 'var(--ok)' : diff < -2 ? 'var(--bad)' : 'var(--mute)';
    t.appendChild(h('div', { class: 'tr' + (isFavD(x.d.id) ? ' fav' : '') }, teamBar(x.d.team), h('span', { class: 'code', style: 'width:36px', text: driverInfo(x.d.id).code }), h('span', { class: 'grow small muted', text: x.f5.map(function (p) { return p == null ? '–' : posLabel(p); }).join('  ') }), h('b', { style: 'width:56px;text-align:right', text: x.ppr.toFixed(1) }), h('span', { style: 'width:56px;text-align:right;color:' + col, text: arrow + ' ' + x.avg.toFixed(1) }))); });
  c.appendChild(t); c.appendChild(h('div', { class: 'small muted', style: 'margin-top:6px', text: 'Points per race weekend (sprints included) over the last ' + last.length + ' races, against the whole season so far. ▲/▼ = more than 2 points above/below the season rate.' }));
  return c;
}

/* ----- 7. teammate head-to-head over a season (team profile) ----- */
function teammateH2H(season, team) {
  var cnt = {}; season.races.forEach(function (r) { (r.res.r || []).forEach(function (x) { if (x[2] === team) cnt[x[1]] = (cnt[x[1]] || 0) + 1; }); });
  var ids = Object.keys(cnt).sort(function (a, b) { return cnt[b] - cnt[a]; }); if (ids.length < 2) return null;
  var A = ids[0], B = ids[1], o = { a: A, b: B, q: [0, 0], r: [0, 0], rBoth: 0, pts: [0, 0], gap: 0, g: 0, best: [99, 99], n: 0 };
  season.races.forEach(function (r) {
    var q = r.res.q || [], rr = r.res.r || [], qa = q.filter(function (x) { return x[1] === A && x[2] === team; })[0], qb = q.filter(function (x) { return x[1] === B && x[2] === team; })[0];
    if (qa && qb) { var pa = typeof qa[0] === 'number' ? qa[0] : 99, pb = typeof qb[0] === 'number' ? qb[0] : 99; if (pa < pb) o.q[0]++; else if (pb < pa) o.q[1]++; var la = typeof qa[6] === 'number' && qa[6] > 30000 ? qa[6] : null, lb = typeof qb[6] === 'number' && qb[6] > 30000 ? qb[6] : null; if (la && lb) { o.gap += (lb - la) / Math.min(la, lb) * 100; o.g++; } }
    var ra = rr.filter(function (x) { return x[1] === A && x[2] === team; })[0], rb = rr.filter(function (x) { return x[1] === B && x[2] === team; })[0];
    [[ra, 0], [rb, 1]].forEach(function (z) { if (z[0]) { o.pts[z[1]] += rowsPoints(season, r, 'r', z[0]); if (typeof z[0][0] === 'number' && z[0][0] < o.best[z[1]]) o.best[z[1]] = z[0][0]; } });
    (r.res.sp || []).forEach(function (x) { if (x[2] !== team) return; if (x[1] === A) o.pts[0] += rowsPoints(season, r, 'sp', x); if (x[1] === B) o.pts[1] += rowsPoints(season, r, 'sp', x); });
    if (ra && rb) { o.n++; var fa = typeof ra[0] === 'number', fb = typeof rb[0] === 'number'; if (fa && fb) { o.rBoth++; if (ra[0] < rb[0]) o.r[0]++; else o.r[1]++; } else if (fa) o.r[0]++; else if (fb) o.r[1]++; }
  });
  return o;
}
function h2hCard(season, team) {
  var o = teammateH2H(season, team), c = h('div', { class: 'card' }, h('h2', { text: season.y + ' teammate head-to-head' }));
  if (!o) { c.appendChild(h('div', { class: 'muted', text: 'Needs two drivers with race results for this team.' })); return c; }
  var A = driverInfo(o.a), B = driverInfo(o.b), col = tcol(team);
  function line(label, a, b, fmt) { var tot = (+a) + (+b), pa = tot ? a / tot : 0.5; return h('div', { style: 'margin:8px 0' }, h('div', { class: 'row small' }, h('b', { style: 'width:48px', text: fmt ? fmt(a) : String(a) }), h('span', { class: 'grow muted', style: 'text-align:center', text: label }), h('b', { style: 'width:48px;text-align:right', text: fmt ? fmt(b) : String(b) })), h('div', { class: 'p', style: 'display:flex;height:6px;border-radius:3px;overflow:hidden;background:var(--panel2);margin-top:4px', 'aria-hidden': 'true' }, h('i', { style: 'width:' + pa * 100 + '%;background:' + col }), h('i', { style: 'width:' + (1 - pa) * 100 + '%;background:' + col + ';opacity:.4' }))); }
  c.appendChild(h('div', { class: 'row', style: 'font-weight:700;font-size:18px' }, h('span', { text: A.code }), h('span', { class: 'grow' }), h('span', { text: B.code })));
  c.appendChild(line('Qualifying', o.q[0], o.q[1])); c.appendChild(line('Race (ahead at the flag)', o.r[0], o.r[1])); c.appendChild(line('Points', o.pts[0], o.pts[1], function (v) { return String(Math.round(v * 10) / 10); }));
  var g = o.g ? o.gap / o.g : null; c.appendChild(h('div', { class: 'small muted', text: (g != null ? (g >= 0 ? A.code : B.code) + ' ' + Math.abs(g).toFixed(2) + '% faster in qualifying on average (' + o.g + ' sessions) · ' : '') + 'best finish ' + (o.best[0] < 99 ? 'P' + o.best[0] : '–') + ' v ' + (o.best[1] < 99 ? 'P' + o.best[1] : '–') + ' · race count includes a retirement as being behind (' + o.rBoth + ' of ' + o.n + ' with both classified).' }));
  return c;
}

/* ----- 8. movers: grid to flag ----- */
function gridOf(race, x) { if (typeof x[3] === 'number' && x[3] > 0) return x[3]; var g = (race.res.g || []).filter(function (z) { return z[1] === x[1]; })[0]; if (g && typeof g[0] === 'number') return g[0]; return null; }
function moversCard(season, race) {
  var rr = race.res.r || [], n = rr.length, c = h('div', { class: 'card' }, h('h2', { text: 'Grid to flag' }));
  var list = rr.filter(function (x) { return typeof x[0] === 'number'; }).map(function (x) { var g = gridOf(race, x); if (g == null) g = n; return { x: x, g: g, d: g - x[0] }; });
  if (!list.length) { c.appendChild(h('div', { class: 'muted', text: 'No classified finishers.' })); return c; }
  var gain = list.slice().sort(function (a, b) { return b.d - a.d || a.x[0] - b.x[0]; }), loss = list.slice().sort(function (a, b) { return a.d - b.d; });
  // driver of the race (computed): places gained, weighted up for the front of the field; plus a winner-from-behind bonus
  var dotr = list.map(function (m) { return { m: m, s: m.d * (1 + (n - m.x[0]) / n) + (m.x[0] === 1 ? 3 : 0) + (m.x[0] <= 3 ? 1 : 0) }; }).sort(function (a, b) { return b.s - a.s; })[0];
  if (dotr && dotr.m.d > 0) { var di = driverInfo(dotr.m.x[1]); c.appendChild(h('div', { class: 'row', style: 'margin-bottom:8px' }, teamBar(dotr.m.x[2]), h('div', { class: 'grow' }, h('div', { class: 'small muted', text: 'Drive of the race (by the numbers)' }), h('div', { style: 'font-weight:700;font-size:18px', text: di.name })), h('b', { text: 'P' + dotr.m.g + ' → P' + dotr.m.x[0] }))); }
  function rowOf(m) { var di = driverInfo(m.x[1]); return h('div', { class: 'tr' }, teamBar(m.x[2]), h('span', { class: 'code', style: 'width:44px', text: di.code }), h('span', { class: 'grow small muted', text: 'P' + m.g + ' → P' + m.x[0] }), h('b', { style: 'width:44px;text-align:right;color:' + (m.d > 0 ? 'var(--ok)' : m.d < 0 ? 'var(--bad)' : 'var(--mute)'), text: (m.d > 0 ? '+' : '') + m.d })); }
  var t = h('div', { class: 'tbl' }); gain.slice(0, 3).filter(function (m) { return m.d > 0; }).forEach(function (m) { t.appendChild(rowOf(m)); }); loss.slice(0, 2).filter(function (m) { return m.d < 0; }).forEach(function (m) { t.appendChild(rowOf(m)); }); c.appendChild(t);
  c.appendChild(h('div', { class: 'small muted', style: 'margin-top:6px', text: 'Classified finishers only. Pit-lane starters count from the back. The official Driver of the Day is a fan vote and is not in the data.' }));
  return c;
}

/* ----- 5 + 7. lap chart and tyre strategy (OpenF1, 2023 onwards, loaded on request) ----- */
var OF1 = { base: 'https://api.openf1.org/v1/', cache: {}, busy: {} };
function of1Sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
async function of1Get(path) { for (var t = 0; t < 3; t++) { var r = await fetch(OF1.base + path); if (r.status === 429) { await of1Sleep(1200 * (t + 1)); continue; } if (!r.ok) throw new Error('OpenF1 answered ' + r.status); return r.json(); } throw new Error('OpenF1 is busy, try again in a minute'); }
async function loadRaceDetail(season, race) {
  var key = race.key; if (OF1.cache[key]) return OF1.cache[key]; if (OF1.busy[key]) return OF1.busy[key];
  OF1.busy[key] = (async function () {
    var ss = await of1Get('sessions?year=' + season.y + '&session_name=Race'), day = (race.d || '').slice(0, 10), t0 = isoMs(race.d);
    var sess = ss.filter(function (s) { return String(s.date_start || '').slice(0, 10) === day; })[0] || ss.sort(function (a, b) { return Math.abs(Date.parse(a.date_start) - t0) - Math.abs(Date.parse(b.date_start) - t0); })[0];
    if (!sess || Math.abs(Date.parse(sess.date_start) - t0) > 3 * 864e5) throw new Error('OpenF1 has no race session for this weekend');
    var k = sess.session_key, out = {};
    var parts = ['drivers', 'laps', 'position', 'stints', 'pit', 'race_control'];
    for (var i = 0; i < parts.length; i++) { out[parts[i]] = await of1Get(parts[i] + '?session_key=' + k); await of1Sleep(350); }
    return (OF1.cache[key] = buildDetail(race, out));
  })();
  try { return await OF1.busy[key]; } finally { delete OF1.busy[key]; }
}
function buildDetail(race, o) {
  var rr = race.res.r || [], byCode = {}, byNum = {}; rr.forEach(function (x) { byCode[driverInfo(x[1]).code] = x; if (x[8] != null) byNum[x[8]] = x; });
  var map = {}; (o.drivers || []).forEach(function (d) { var x = byCode[d.name_acronym] || byNum[d.driver_number]; map[d.driver_number] = x ? { id: x[1], team: x[2], code: driverInfo(x[1]).code } : { id: null, team: null, code: d.name_acronym || String(d.driver_number), col: d.team_colour ? '#' + d.team_colour : '#888' }; });
  var laps = {}, maxLap = 0; (o.laps || []).forEach(function (l) { if (!l.lap_number) return; (laps[l.driver_number] = laps[l.driver_number] || []).push(l); if (l.lap_number > maxLap) maxLap = l.lap_number; });
  var pos = {}; (o.position || []).forEach(function (p) { (pos[p.driver_number] = pos[p.driver_number] || []).push([Date.parse(p.date), p.position]); }); Object.keys(pos).forEach(function (k) { pos[k].sort(function (a, b) { return a[0] - b[0]; }); });
  function posAt(dn, t) { var a = pos[dn]; if (!a || !a.length) return null; var v = a[0][1]; for (var i = 0; i < a.length && a[i][0] <= t; i++) v = a[i][1]; return v; }
  var series = {}; Object.keys(laps).forEach(function (dn) { var L = laps[dn].sort(function (a, b) { return a.lap_number - b.lap_number; }), s = []; var gx = map[dn] && rr.filter(function (x) { return x[1] === map[dn].id; })[0], g = gx ? gridOf(race, gx) : null; s.push([0, g || (pos[dn] && pos[dn][0] ? pos[dn][0][1] : null)]);
    L.forEach(function (l, i) { var st = Date.parse(l.date_start), en = L[i + 1] && L[i + 1].date_start ? Date.parse(L[i + 1].date_start) : (st && l.lap_duration ? st + l.lap_duration * 1000 : null); if (!en) return; var p = posAt(dn, en); if (p != null) s.push([l.lap_number, p]); }); series[dn] = s; });
  var pits = {}; (o.pit || []).forEach(function (p) { (pits[p.driver_number] = pits[p.driver_number] || []).push(p.lap_number); });
  var sc = [], open = null; (o.race_control || []).filter(function (m) { return m.category === 'SafetyCar' && m.lap_number != null; }).sort(function (a, b) { return Date.parse(a.date) - Date.parse(b.date); }).forEach(function (m) { var msg = String(m.message || '').toUpperCase(), vsc = msg.indexOf('VIRTUAL') >= 0; if (/DEPLOYED/.test(msg) && !open) open = { a: m.lap_number, v: vsc }; else if (/(IN THIS LAP|ENDING|WITHDRAWN)/.test(msg) && open) { sc.push({ a: open.a, b: m.lap_number, v: open.v }); open = null; } }); if (open) sc.push({ a: open.a, b: open.a + 1, v: open.v });
  var red = (o.race_control || []).filter(function (m) { return m.category === 'Flag' && m.flag === 'RED' && m.lap_number != null; }).map(function (m) { return m.lap_number; });
  var stints = {}; (o.stints || []).forEach(function (s) { (stints[s.driver_number] = stints[s.driver_number] || []).push(s); });
  return { map: map, series: series, maxLap: Math.max(maxLap, race.laps || 0), pits: pits, sc: sc, red: red, stints: stints };
}
function detailOrder(race, D) { var fin = {}; (race.res.r || []).forEach(function (x, i) { fin[x[1]] = i; }); return Object.keys(D.map).sort(function (a, b) { var A = D.map[a], B = D.map[b]; return (A.id != null && fin[A.id] != null ? fin[A.id] : 99) - (B.id != null && fin[B.id] != null ? fin[B.id] : 99); }); }
function dcol(m) { return m.team ? tcol(m.team) : (m.col || '#888'); }
function lapChart(race, D) {
  var order = detailOrder(race, D).filter(function (dn) { return D.series[dn] && D.series[dn].length > 1; }), N = order.length, X = D.maxLap || 1;
  var W = Math.max(320, Math.min(760, (window.innerWidth || 700) - 40)), rowH = 16, Hh = N * rowH + 40, L = 34, R = 44, T = 10, B = 24, ns = 'http://www.w3.org/2000/svg';
  var xs = function (l) { return L + (W - L - R) * l / X; }, ys = function (p) { return T + (p - 1) * (Hh - T - B) / Math.max(1, N - 1); };
  var html = '', seen = {}, sel = S.lapSel || null;
  D.sc.forEach(function (s) { html += '<rect x="' + xs(s.a - 1) + '" y="' + T + '" width="' + Math.max(2, xs(s.b) - xs(s.a - 1)) + '" height="' + (Hh - T - B) + '" fill="' + (s.v ? 'var(--warn)' : 'var(--warn)') + '" opacity="' + (s.v ? 0.1 : 0.2) + '"/><text x="' + (xs(s.a - 1) + 2) + '" y="' + (T + 10) + '" style="font-size:10px;fill:var(--warn)">' + (s.v ? 'VSC' : 'SC') + '</text>'; });
  D.red.forEach(function (l) { html += '<line x1="' + xs(l) + '" x2="' + xs(l) + '" y1="' + T + '" y2="' + (Hh - B) + '" stroke="var(--bad)" stroke-width="2"/>'; });
  for (var p = 1; p <= N; p++) if (p === 1 || p % 5 === 0) html += '<text x="' + (L - 6) + '" y="' + (ys(p) + 4) + '" text-anchor="end">' + p + '</text>';
  for (var l = 0; l <= X; l += (X > 40 ? 10 : 5)) html += '<text x="' + xs(l) + '" y="' + (Hh - 6) + '" text-anchor="middle">' + l + '</text>';
  order.forEach(function (dn) { var m = D.map[dn], s = D.series[dn], tm = m.team || dn, dash = seen[tm] ? ' stroke-dasharray="5 3"' : ''; seen[tm] = 1; var dim = sel && sel !== dn ? ' opacity=".18"' : ''; var fav = m.id && isFavD(m.id);
    html += '<path d="' + s.map(function (q, i) { return (i ? 'L' : 'M') + xs(q[0]).toFixed(1) + ' ' + ys(q[1]).toFixed(1); }).join(' ') + '" fill="none" stroke="' + dcol(m) + '" stroke-width="' + (fav || sel === dn ? 3.2 : 1.8) + '"' + dash + dim + ' stroke-linejoin="round"/>';
    (D.pits[dn] || []).forEach(function (pl) { var q = s.filter(function (z) { return z[0] === pl; })[0]; if (q) html += '<circle cx="' + xs(q[0]) + '" cy="' + ys(q[1]) + '" r="2.6" fill="var(--bg)" stroke="' + dcol(m) + '"' + dim + '/>'; });
    var last = s[s.length - 1]; html += '<text x="' + (xs(last[0]) + 4) + '" y="' + (ys(last[1]) + 4) + '" style="fill:' + dcol(m) + ';font-weight:700;font-size:11px"' + dim + '>' + esc(m.code) + '</text>'; });
  var svg = document.createElementNS(ns, 'svg'); svg.setAttribute('viewBox', '0 0 ' + W + ' ' + Hh); svg.setAttribute('class', 'chart'); svg.setAttribute('role', 'img'); svg.setAttribute('aria-label', 'Position of every driver lap by lap'); svg.style.width = '100%'; svg.innerHTML = html;
  var pick = h('div', { class: 'row', style: 'flex-wrap:wrap;gap:4px;margin-top:6px' }); order.forEach(function (dn) { var m = D.map[dn]; pick.appendChild(h('button', { class: 'btn sm' + (sel === dn ? ' pri' : ''), style: 'min-height:30px;padding:0 8px;border-left:3px solid ' + dcol(m), onclick: function () { S.lapSel = S.lapSel === dn ? null : dn; render(); } }, m.code)); });
  return h('div', { 'data-noswipe': '1' }, h('div', { style: 'overflow-x:auto' }, svg), pick, h('div', { class: 'small muted', style: 'margin-top:6px', text: 'Lap 0 is the grid. Circles are pit stops; shaded laps are safety car (SC) or virtual safety car (VSC) periods. Tap a code to highlight a driver. Teammates share a colour, the second one dashed.' }));
}
var TYRE = { SOFT: ['#ff3a30', 'S', '#fff'], MEDIUM: ['#ffd400', 'M', '#111'], HARD: ['#eeeeee', 'H', '#111'], INTERMEDIATE: ['#3cb043', 'I', '#fff'], WET: ['#1e6fd9', 'W', '#fff'] };
function tyreStrips(race, D) {
  var order = detailOrder(race, D).filter(function (dn) { return D.stints[dn] && D.stints[dn].length; }), X = D.maxLap || 1, wrap = h('div', { 'data-noswipe': '1' });
  if (!order.length) return h('div', { class: 'muted small', text: 'No tyre data for this race.' });
  order.forEach(function (dn) { var m = D.map[dn], bar = h('div', { style: 'position:relative;flex:1;height:18px;background:var(--panel2);border-radius:5px;overflow:hidden' });
    D.stints[dn].slice().sort(function (a, b) { return a.stint_number - b.stint_number; }).forEach(function (s) { var a = (s.lap_start || 1) - 1, b = s.lap_end || a + 1, ty = TYRE[String(s.compound || '').toUpperCase()] || ['#777', '?', '#fff']; bar.appendChild(h('div', { title: (s.compound || 'Unknown') + ', laps ' + (a + 1) + '–' + b + (s.tyre_age_at_start ? ' (' + s.tyre_age_at_start + ' laps old at the start)' : ' (new)'), style: 'position:absolute;top:0;bottom:0;left:' + (a / X * 100) + '%;width:calc(' + ((b - a) / X * 100) + '% - 2px);background:' + ty[0] + ';color:' + ty[2] + ';box-shadow:inset 0 0 0 1px rgba(0,0,0,.18);font-size:11px;font-weight:700;display:flex;align-items:center;padding-left:4px;' + (s.tyre_age_at_start ? 'background-image:repeating-linear-gradient(135deg,transparent 0 5px,rgba(0,0,0,.18) 5px 7px)' : '') }, (b - a) >= 3 ? ty[1] : '')); });
    wrap.appendChild(h('div', { class: 'row', style: 'gap:8px;min-height:24px' }, h('span', { class: 'code small', style: 'width:36px;color:' + dcol(m), text: m.code }), bar)); });
  wrap.appendChild(h('div', { class: 'small muted', style: 'margin-top:8px', text: 'S soft · M medium · H hard · I intermediate · W wet. Hatched = used set. Source: OpenF1.' }));
  return wrap;
}
function raceDetailCard(season, race) {
  var c = h('div', { class: 'card' }, h('h2', { text: 'Lap chart and tyres' })), D = OF1.cache[race.key];
  if (season.y < 2023) { c.appendChild(h('div', { class: 'muted', text: 'Lap-by-lap data (OpenF1) starts in 2023.' })); return c; }
  if (!(race.res.r && race.res.r.length)) { c.appendChild(h('div', { class: 'muted', text: 'Available after the race.' })); return c; }
  if (D) { c.appendChild(h('div', { class: 'seg', role: 'group', style: 'margin-bottom:10px' }, h('button', { 'aria-pressed': S.rdTab !== 'tyre', onclick: function () { S.rdTab = 'lap'; render(); } }, 'Positions'), h('button', { 'aria-pressed': S.rdTab === 'tyre', onclick: function () { S.rdTab = 'tyre'; render(); } }, 'Tyres'))); c.appendChild(S.rdTab === 'tyre' ? tyreStrips(race, D) : lapChart(race, D)); return c; }
  var st = OF1.err && OF1.err[race.key];
  c.appendChild(h('div', { class: 'small muted', style: 'margin-bottom:8px', text: st ? 'Could not load: ' + st : 'Positions on every lap, pit stops, safety cars and tyre stints, from OpenF1 (about 5 seconds).' }));
  c.appendChild(h('button', { class: 'btn pri', disabled: OF1.busy[race.key] ? '' : null, onclick: function () { OF1.err = OF1.err || {}; delete OF1.err[race.key]; var p = loadRaceDetail(season, race); render(); p.then(render, function (e) { OF1.err[race.key] = e.message; render(); }); } }, OF1.busy[race.key] ? 'Loading…' : (st ? 'Try again' : 'Load lap chart')));
  return c;
}

/* ----- 9. calendar: download and subscription ----- */
function icsEsc(s) { return String(s).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\n/g, '\\n'); }
function icsTime(ms) { return new Date(ms).toISOString().replace(/[-:]/g, '').slice(0, 15) + 'Z'; }
function buildIcs(season) {
  var L = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Pit Wall//F1 ' + season.y + '//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', 'X-WR-CALNAME:F1 ' + season.y + ' (Pit Wall)', 'X-PUBLISHED-TTL:PT6H'], stamp = icsTime(NOW());
  season.races.forEach(function (r) { sessionList(r).forEach(function (s) { L.push('BEGIN:VEVENT', 'UID:' + season.y + '-' + pad(r.n) + '-' + s.k + '@pitwall', 'DTSTAMP:' + stamp, 'DTSTART:' + icsTime(s.t), 'DTEND:' + icsTime(s.t + SESS_DUR[s.k] * 60000), 'SUMMARY:' + icsEsc('F1 ' + (r.short || r.name) + ': ' + SESS[s.k]), 'LOCATION:' + icsEsc(r.circuit.name + (r.circuit.place ? ', ' + r.circuit.place : '')), 'DESCRIPTION:' + icsEsc('Round ' + r.n + ' of ' + season.y), 'END:VEVENT'); }); });
  (season.testing || []).forEach(function (t, i) { if (!t.start) return; var a = isoMs(t.start), b = t.end ? isoMs(t.end) : a + 9 * 36e5; L.push('BEGIN:VEVENT', 'UID:' + season.y + '-test-' + i + '@pitwall', 'DTSTAMP:' + stamp, 'DTSTART:' + icsTime(a), 'DTEND:' + icsTime(b), 'SUMMARY:' + icsEsc('F1 ' + (t.label || 'Pre-season testing')), 'LOCATION:' + icsEsc(t.place || ''), 'END:VEVENT'); });
  L.push('END:VCALENDAR'); return L.map(function (l) { var o = [], s = l; while (s.length > 74) { o.push(s.slice(0, 74)); s = ' ' + s.slice(74); } o.push(s); return o.join('\r\n'); }).join('\r\n') + '\r\n';
}
function calSubUrl(y) { var c = window.PITWALL_CONFIG; return c && c.url && !/YOUR-/.test(c.url) ? c.url.replace(/^https?:\/\//, 'webcal://') + '/functions/v1/calendar?year=' + y : null; }
function calendarButtons(season) {
  var has = season.races.some(function (r) { return sessionList(r).length; }) || (season.testing || []).some(function (t) { return t.start; }); if (!has) return null;
  var row = h('div', { class: 'row', style: 'gap:6px;flex-wrap:wrap;margin:0 0 10px' });
  var sub = season.editable ? calSubUrl(season.y) : null;
  if (sub) row.appendChild(h('a', { class: 'btn sm pri', href: sub, title: 'Adds a calendar that follows schedule changes by itself' }, 'Subscribe in Calendar'));
  row.appendChild(h('button', { class: 'btn sm', onclick: function () { var b = new Blob([buildIcs(season)], { type: 'text/calendar' }), a = h('a', { href: URL.createObjectURL(b), download: 'F1 ' + season.y + ' Pit Wall.ics' }); document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1000); } }, 'Download .ics'));
  if (sub) row.appendChild(h('button', { class: 'btn sm ghost', onclick: function () { var u = sub.replace(/^webcal/, 'https'); (navigator.clipboard ? navigator.clipboard.writeText(u) : Promise.reject()).then(function () { toast('Link copied'); }, function () { prompt('Calendar link', u); }); } }, 'Copy link'));
  return row;
}

/* ----- 11. the season under other points systems ----- */
var ALT_SYS = [
  { k: 'now', t: 'As scored' },
  { k: '2010', t: '2010–2018', race: [25, 18, 15, 12, 10, 8, 6, 4, 2, 1] },
  { k: '2003', t: '2003–2009', race: [10, 8, 6, 5, 4, 3, 2, 1] },
  { k: '1991', t: '1991–2002', race: [10, 6, 4, 3, 2, 1] },
  { k: '1961', t: '1961–1990', race: [9, 6, 4, 3, 2, 1] },
  { k: 'medal', t: 'Most wins' }
];
function altStandings(season, sysK) {
  var sys = ALT_SYS.filter(function (s) { return s.k === sysK; })[0] || ALT_SYS[0], st = computeStandings(season); if (sys.k === 'now') return st.drivers.map(function (d) { return { id: d.id, team: d.team, pts: d.pts, rank: d.rank, act: d.rank }; });
  var P = {}, C = {}; st.drivers.forEach(function (d) { P[d.id] = 0; C[d.id] = []; });
  season.races.forEach(function (r) { (r.res.r || []).forEach(function (x) { if (P[x[1]] == null) { P[x[1]] = 0; C[x[1]] = []; } if (typeof x[0] !== 'number') return; C[x[1]][x[0] - 1] = (C[x[1]][x[0] - 1] || 0) + 1; if (sys.race) P[x[1]] += sys.race[x[0] - 1] || 0; }); });
  var actR = {}; st.drivers.forEach(function (d) { actR[d.id] = d.rank; });
  var l = Object.keys(P).map(function (id) { return { id: id, team: (st.byD[id] || {}).team, pts: P[id], c: C[id], act: actR[id] }; });
  l.sort(function (a, b) { return (sys.k === 'medal' ? 0 : b.pts - a.pts) || cmpCounts(a.c, b.c) || (a.act || 99) - (b.act || 99); }); l.forEach(function (e, i) { e.rank = i + 1; if (sys.k === 'medal') e.pts = (e.c[0] || 0); }); return l;
}
function altPointsCard(season) {
  var c = h('div', { class: 'card' }, h('div', { class: 'row', style: 'margin-bottom:8px;flex-wrap:wrap' }, h('h2', { class: 'grow', style: 'margin:0', text: 'Other points systems' }))), k = S.altSys || '2003';
  var sel = h('select', { 'aria-label': 'Points system', onchange: function () { S.altSys = sel.value; render(); } }); ALT_SYS.slice(1).forEach(function (s) { sel.appendChild(h('option', { value: s.k, selected: s.k === k ? '' : null }, s.t)); }); c.firstChild.appendChild(sel);
  if (!season.races.some(function (r) { return r.res.r && r.res.r.length; })) { c.appendChild(h('div', { class: 'muted', text: 'Shown once races have results.' })); return c; }
  var l = altStandings(season, k), t = h('div', { class: 'tbl' }), sys = ALT_SYS.filter(function (s) { return s.k === k; })[0];
  l.slice(0, 10).forEach(function (e) { var d = (e.act || 0) - e.rank; t.appendChild(h('div', { class: 'tr' + (isFavD(e.id) ? ' fav' : '') }, h('span', { class: 'pos', text: String(e.rank) }), teamBar(e.team || ''), h('span', { class: 'code grow', text: driverInfo(e.id).name }), h('span', { class: 'small', style: 'width:52px;text-align:right;color:' + (d > 0 ? 'var(--ok)' : d < 0 ? 'var(--bad)' : 'var(--mute)'), text: e.act ? (d > 0 ? '▲' + d : d < 0 ? '▼' + (-d) : '=') : '' }), h('span', { class: 'pts', text: String(e.pts) + (k === 'medal' ? ' W' : '') }))); });
  c.appendChild(t);
  var champ = l[0], actual = l.filter(function (e) { return e.act === 1; })[0];
  c.appendChild(h('div', { class: 'small', style: 'margin-top:8px;font-weight:600', text: champ && actual && champ.id !== actual.id ? driverInfo(champ.id).name + ' would be champion instead of ' + driverInfo(actual.id).name + '.' : 'Same champion' + (champ ? ': ' + driverInfo(champ.id).name : '') + '.' }));
  c.appendChild(h('div', { class: 'small muted', style: 'margin-top:4px', text: (sys.race ? sys.race.join('-') + ' for the race only: no sprints, no fastest-lap point, every result counts (older seasons dropped their worst results; that is left out). ' : 'Ranked by wins, then 2nds, 3rds… ') + '▲/▼ compares with the real standings.' }));
  return c;
}
