'use strict';
/* ===== UI shell, Now, Forecast ===== */
var S = { tab: 'now', year: null, sub: null, fav: { team: null, driver: null }, theme: 'system', exp: {}, fcOpen: {} };
function icon(name) {
  var P = { now: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>', fc: '<path d="M4 19V9M10 19V5M16 19v-7M22 19H2"/>', season: '<rect x="3" y="4" width="18" height="17" rx="3"/><path d="M3 9h18M8 2v4M16 2v4"/>', prof: '<circle cx="12" cy="8" r="4"/><path d="M4 21c1-5 15-5 16 0"/>', admin: '<path d="M12 3l8 4v5c0 5-3.5 8-8 9-4.5-1-8-4-8-9V7z"/>', gear: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>', back: '<path d="M15 5l-7 7 7 7"/>', fwd: '<path d="M9 5l7 7-7 7"/>', lock: '<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 018 0v3"/>', refresh: '<path d="M20 11a8 8 0 10-2.3 5.7M20 4v7h-7"/>', close: '<path d="M6 6l12 12M18 6L6 18"/>' };
  var s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('class', 'icon'); s.setAttribute('aria-hidden', 'true'); s.innerHTML = P[name] || ''; return s;
}
function loadPrefs() { S.fav = jparse(LS.get('pw.fav'), { team: null, driver: null }); S.theme = LS.get('pw.theme') || 'system'; applyTheme(); }
function applyTheme() { var r = document.documentElement; if (S.theme === 'system') { r.removeAttribute('data-theme'); r.setAttribute('data-theme', window.matchMedia && matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark'); } else r.setAttribute('data-theme', S.theme); }
function saveFav() { LS.set('pw.fav', JSON.stringify(S.fav)); }
function activeYear() { return newestYear(); }
function selYear() { if (S.year == null) S.year = activeYear(); return S.year; }
function isFavD(id) { return S.fav.driver === id; }
function isFavT(id) { return S.fav.team === id; }
function syncStatus() { var s = DB.weather && DB.weather._status; return s && s.at ? s : null; }
function mode() {
  if (navigator.onLine === false) return { k: 'offline', t: 'Offline', tip: 'No connection. Showing what was loaded last.' };
  if (DB.db && !DB.err) { var s = syncStatus(); if (s && NOW() - s.at > 12 * 36e5 && newestYear() >= FIRST_EDITABLE) return { k: 'manual', t: 'Stale', tip: 'The last automatic update was ' + fmtDT(s.at, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) + ', more than 12 hours ago. Data may be behind; an admin can press Update everything.' }; return { k: 'auto', t: 'Auto', tip: 'Calendar, teams, drivers, testing, results and weather update by themselves.' + (s ? ' Last update ' + fmtDT(s.at, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) + '.' : '') }; }
  return { k: 'manual', t: 'Manual', tip: 'The page database is not reachable, so only built-in seasons are shown.' };
}
function asOfLine(extra) { var t = DB.asOf || NOW(); return h('div', { class: 'row small muted', style: 'margin:14px 0 4px;gap:8px' }, h('span', { class: 'grow' }, h('div', { text: 'Data as of ' + fmtDT(t, { hour: '2-digit', minute: '2-digit' }) + ' · ' + (extra ? extra + ' · ' : '') + (syncStatus() ? 'auto-updated ' + fmtDT(syncStatus().at, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) + ' · ' : '') + 'F1DB to ' + BAKED.last + (DB.seasons && Object.keys(DB.seasons).length ? ' + page database' : '') }), freshLine()), h('button', { class: 'btn sm ghost', 'aria-label': 'Refresh', onclick: function () { FC.key = null; SC = {}; DB.seasonCache = {}; render(); toast('Refreshed'); } }, icon('refresh'), 'Refresh')); }
function dnote() { return DB.err && newestYear() >= FIRST_EDITABLE ? h('div', { class: 'msg err', text: DB.err }) : (DB.err ? h('div', { class: 'msg', text: DB.err }) : null); }

/* ----- position-likelihood lanes (reused for race forecast and championship final positions) ----- */
function lanes(rows, opt) {
  opt = opt || {}; var n = rows.length ? rows[0].pos.length : 0, wrap = h('div', { class: 'lanes' });
  wrap.appendChild(h('div', { class: 'lane-head', 'aria-hidden': 'true' }, h('span', { class: 'l' }), h('span', { class: 'a' }, h('span', { text: '1' }), h('span', { text: String(n) }))));
  rows.forEach(function (r, ri) {
    var p = r.pos, mx = 0, mi = 0, k; for (k = 0; k < n; k++) if (p[k] > mx) { mx = p[k]; mi = k; }
    var lane = h('div', { class: 'lane', style: 'grid-template-columns:repeat(' + n + ',1fr);--tc:' + r.color });
    if (mx >= 0.9995) { lane.appendChild(h('div', { class: 'lock', style: 'left:' + (mi / n * 100) + '%;width:' + Math.max(9, 100 / n) + '%', title: 'Certain' }, (function () { var s = icon('lock'); s.style.width = '14px'; s.style.height = '14px'; return s; })())); }
    else for (k = 0; k < n; k++) { var c = h('div', { class: 'c' + (k < (opt.zone || 3) ? ' zone' : '') + (k === mi ? ' top' : '') }); if (p[k] > 0.004) c.appendChild(h('i', { style: 'height:' + Math.round(Math.max(8, Math.pow(p[k], 0.55) * 100)) + '%;opacity:' + (0.35 + 0.65 * Math.min(1, p[k] / (mx || 1))).toFixed(2) })); lane.appendChild(c); }
    var key = (opt.id || 'l') + ':' + r.id, open = !!S.fcOpen[key];
    var btn = h('button', { class: 'lr' + (r.fav ? ' fav' : ''), 'aria-expanded': open ? 'true' : 'false', 'aria-label': r.label + ', most likely position ' + (mi + 1) + (mx >= 0.9995 ? ', certain' : ''), onclick: function () { S.fcOpen[key] = !S.fcOpen[key]; render(); } },
      h('span', { class: 'id' }, h('span', { class: 'rk', text: String(ri + 1) }), h('span', { class: 'flag' }, flagEl(r.flag)), r.bar, h('span', { class: 'code', text: r.label }), h('span', { class: 'num', text: r.num != null ? '#' + r.num : '' })), lane);
    wrap.appendChild(btn);
    if (open) { var d = h('div', { class: 'detail' }); var kv = h('div', { class: 'kv' }); (r.stats || []).forEach(function (s) { kv.appendChild(h('div', null, h('b', { text: s[1] }), h('span', { class: 'muted small', text: s[0] }))); }); d.appendChild(kv);
      var order = Array.prototype.map.call(p, function (v, i) { return [i, v]; }).sort(function (a, b) { return b[1] - a[1]; }).slice(0, 4).filter(function (x) { return x[1] > 0.004; });
      d.appendChild(h('div', { class: 'small muted', text: order.map(function (x) { return 'P' + (x[0] + 1) + ' ' + pct(x[1]); }).join('  ·  ') })); wrap.appendChild(d); }
  });
  return wrap;
}
function driverRows(res, field, season) {
  var tOf = {}; (FC.cur && FC.cur.spec ? FC.cur.spec.target.drivers : []).forEach(function (d) { tOf[d.id] = d.team; });
  var rows = res.drivers.map(function (d) { var di = driverInfo(d.id), t = tOf[d.id]; return { id: d.id, pos: d[field], e: field === 'pos' ? d.ePos : d.eTitle, label: di.code, num: di.num, flag: di.nat, bar: teamBar(t), color: tcol(t), fav: isFavD(d.id), stats: field === 'pos' ? [['Win', pct(d.pWin)], ['Podium', pct(d.pPod)], ['Points', pct(d.pPts)], ['Retire', pct(d.pDnf)], ['Avg finish', 'P' + d.ePos.toFixed(1)]] : [['Final rank', 'P' + d.eTitle.toFixed(1)], ['Expected pts', Math.round(d.ePts) + '']] }; });
  rows.sort(function (a, b) { return a.e - b.e; }); return rows;
}
function teamRows(res) { return res.titleT.map(function (t) { var ti = teamInfo(t.id), e = 0; for (var k = 0; k < t.pos.length; k++) e += (k + 1) * t.pos[k]; return { id: t.id, pos: t.pos, e: e, label: ti.name.length > 12 ? ti.name.slice(0, 11) + '…' : ti.name, flag: ti.nat, bar: teamBar(t.id), color: ti.color, fav: isFavT(t.id), stats: [['Final rank', 'P' + e.toFixed(1)]] }; }).sort(function (a, b) { return a.e - b.e; }); }

/* ----- shell ----- */
var TABS = [['now', 'Now', 'now'], ['forecast', 'Forecast', 'fc'], ['season', 'Season', 'season'], ['profiles', 'Profiles', 'prof']];
function buildShell() {
  var ld = document.getElementById('loading'); if (ld) ld.remove();
  var nav = h('nav', { class: 'nav', 'aria-label': 'Sections', id: 'nav' }); document.body.appendChild(h('main', { class: 'wrap', id: 'view', tabindex: '-1' })); document.body.appendChild(nav); document.body.appendChild(h('div', { id: 'layer' }));
}
function renderNav() {
  var nav = $('#nav'); nav.innerHTML = ''; var tabs = TABS.slice(); if (DB.admin || window.PW_AUTH) tabs.push(['admin', 'Admin', 'admin']);
  tabs.forEach(function (t) { nav.appendChild(h('button', { 'aria-current': S.tab === t[0] ? 'page' : null, onclick: function () { go(t[0]); } }, icon(t[2]), h('span', { text: t[1] }))); });
}
function go(tab) { S.tab = tab; S.sub = null; location.hash = tab; render(); window.scrollTo(0, 0); }
function topBar(title, extra) { return h('div', { class: 'top' }, h('h1', { text: title }), extra || null, h('button', { class: 'btn ghost', 'aria-label': 'Settings', onclick: openSettings }, icon('gear'))); }
var renderQueued = false;
function render() { var v = $('#view'); if (!v) return; if (S.sub) { renderSub(); } else closeFull(); renderNav(); var y = window.scrollY; v.innerHTML = ''; var fn = { now: renderNow, forecast: renderForecast, season: renderSeason, profiles: renderProfiles, admin: window.renderAdmin }[S.tab] || renderNow; try { fn(v); } catch (e) { console.error(e); v.appendChild(h('div', { class: 'msg err', text: 'Something went wrong drawing this screen: ' + e.message })); } if (!S.sub) window.scrollTo(0, y); }
function queueRender() { if (renderQueued) return; renderQueued = true; setTimeout(function () { renderQueued = false; if (!(document.activeElement && /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) && !$('#layer .sheet-bg') && !(window.EDIT && window.EDIT.open)) render(); }, 120); }
function closeFull() { var l = $('#layer'); if (l && l.firstChild && l.firstChild.classList && l.firstChild.classList.contains('full')) l.innerHTML = ''; }
function layer(node) { var l = $('#layer'); l.innerHTML = ''; l.appendChild(node); return node; }
function sheet(title, body, onClose) { var bg = h('div', { class: 'sheet-bg', onclick: function (e) { if (e.target === bg) close(); } }); var sh = h('div', { class: 'sheet', role: 'dialog', 'aria-modal': 'true', 'aria-label': title }, h('div', { class: 'row', style: 'margin-bottom:10px' }, h('h2', { class: 'grow', style: 'margin:0;font-size:20px;text-transform:none;letter-spacing:0;color:var(--text)', text: title }), h('button', { class: 'btn ghost', 'aria-label': 'Close', onclick: function () { close(); } }, icon('close'))), body); bg.appendChild(sh); function close() { bg.remove(); if (onClose) onClose(); } bg._close = close; document.addEventListener('keydown', function esc(e) { if (e.key === 'Escape') { document.removeEventListener('keydown', esc); close(); } }); $('#layer').appendChild(bg); var f = sh.querySelector('button,input,select'); if (f) f.focus(); return bg; }

/* ----- Now ----- */
function sessRow(race, s, now, withWx) {
  var st = sessStatus(race, s, now), w = withWx ? weatherFor(race, s.k) : null;
  var wx = w ? (w.kind === 'opens' ? h('span', { class: 'small muted', text: 'forecast opens ' + fmtDay(w.opens) }) : w.kind === 'none' ? null : h('span', { class: 'small', title: w.kind === 'forecast' ? 'Forecast' : 'Climate estimate' }, wxIcon(w) + ' ' + (w.temp != null ? Math.round(w.temp) + '° ' : '') + (w.rain != null ? Math.round(w.rain) + '%' : ''), w.kind === 'climate' ? h('span', { class: 'tag', style: 'margin-left:4px', text: 'est.' }) : null)) : null;
  var label = st === 'awaiting' ? 'Awaiting race results' : st === 'live' ? 'Live' : st === 'done' ? 'Done' : 'Upcoming';
  return h('div', { class: 'sess' }, h('div', { class: 't' }, h('div', { text: SESS[s.k] }), h('div', { class: 'small muted', text: fmtDT(s.t) })), h('div', { class: 'grow' }, wx), h('span', { class: 'badge ' + (st === 'live' ? 'live' : st === 'done' ? 'done' : ''), text: label }));
}
function raceHead(race, year) { return h('div', { class: 'row' }, h('span', { class: 'flag', style: 'width:44px' }, flagEl(race.ctry, 40)), h('div', { class: 'grow' }, h('div', { style: 'font-size:20px;font-weight:700' }, race.name, race.prov ? h('span', { class: 'small', style: 'margin-left:8px;padding:2px 6px;border:1px solid var(--warn);border-radius:6px;font-weight:600;vertical-align:middle', title: 'Dates come from the provisional OpenF1 schedule and may still change', text: 'Provisional' }) : null), h('div', { class: 'muted small', text: 'Round ' + race.n + ' · ' + race.circuit.name + (race.circuit.place ? ', ' + race.circuit.place : '') }))); }
function battlesCard(season, race, max, title) {
  var res = FC.cur && FC.cur.res; var card = h('div', { class: 'card' }, h('h2', { text: title || 'Notable battles' }));
  if (!res) { card.appendChild(h('div', { class: 'muted', text: FC.cur && FC.cur.status === 'error' ? 'The forecast could not run on this device.' : 'Simulating the race to find the closest fights…' })); return card; }
  var b = battles(res, season, race, S.fav, max || 5); if (!b.length) { card.appendChild(h('div', { class: 'muted', text: 'No close duels stand out for this race.' })); return card; }
  b.forEach(function (x) { var A = driverInfo(x.a), B = driverInfo(x.b), tA = tcol(FC.cur.spec.target.drivers.filter(function (d) { return d.id === x.a; })[0].team), tB = tcol(FC.cur.spec.target.drivers.filter(function (d) { return d.id === x.b; })[0].team);
    card.appendChild(h('div', { class: 'battle' }, h('div', { class: 'vs' }, h('span', { text: A.code }), h('span', { class: 'muted small', text: 'v' }), h('span', { text: B.code }), h('span', { class: 'grow' }), h('span', { class: 'small muted', text: Math.round(x.p * 100) + ' – ' + Math.round((1 - x.p) * 100) })), h('div', { class: 'p', 'aria-hidden': 'true' }, h('i', { style: 'width:' + x.p * 100 + '%;background:' + tA }), h('i', { style: 'width:' + (1 - x.p) * 100 + '%;background:' + tB })), h('div', { class: 'small muted', text: x.reason }))); });
  return card;
}
/* ----- Now: next event, last race, season recap, previews ----- */
function testStatus(t, now) { var st = t.start ? isoMs(t.start) : null, en = t.end ? isoMs(t.end) : (st != null ? st + 9 * 36e5 : null); if (st == null) return 'unknown'; return now < st ? 'upcoming' : now <= en ? 'live' : 'done'; }
function testingCard(season) {
  var now = NOW(), days = (season.testing || []).filter(function (t) { return t.start; }).sort(function (a, b) { return String(a.start).localeCompare(String(b.start)); });
  var c = h('div', { class: 'card' }, h('h2', { text: 'Pre-season testing' })), nxt = days.filter(function (t) { return testStatus(t, now) !== 'done'; })[0];
  if (nxt) { var live = testStatus(nxt, now) === 'live', t0 = isoMs(nxt.start); c.appendChild(h('div', { style: 'margin:6px 0 10px' }, h('div', { class: 'muted small', text: (live ? 'Live now: ' : 'Next: ') + nxt.label }), h('div', { class: 'cd', 'data-cd': t0, 'data-live': live ? '1' : '', text: live ? 'Live' : fmtCD(t0 - now) }))); }
  days.forEach(function (t) {
    var st = testStatus(t, now), rows = (t.rows || []).filter(function (x) { return x.lap; }).sort(function (a, b) { return a.lap - b.lap; }).slice(0, 3);
    c.appendChild(h('div', { class: 'row', style: 'min-height:44px;border-bottom:1px solid var(--line);align-items:flex-start;padding:6px 0' }, h('span', { class: 'flag' }, flagEl(t.ctry)), h('span', { class: 'grow' }, h('div', { style: 'font-weight:600', text: t.label }), h('div', { class: 'small muted', text: fmtDT(isoMs(t.start), { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) + (t.place ? ' · ' + t.place : '') }), st === 'done' && rows.length ? h('div', { class: 'small', style: 'margin-top:4px' }, rows.map(function (x, i) { return h('span', { style: 'margin-right:10px' }, h('span', { class: 'muted', text: (i + 1) + ' ' }), h('b', { text: driverInfo(x.driver).code }), h('span', { class: 'muted', text: ' ' + fmtMs(x.lap) })); })) : null), h('span', { class: 'badge ' + (st === 'live' ? 'live' : st === 'done' ? 'done' : ''), text: st === 'live' ? 'Live' : st === 'done' ? 'Done' : 'Upcoming' })));
  });
  c.appendChild(h('div', { class: 'small muted', style: 'margin-top:8px', text: 'Times in your time zone (' + devTZ + '). Testing lap times are not comparable to race pace: fuel, tyres and programmes differ.' })); return c;
}
function prevSeasonFor(y) { var p = y - 1; if (p < 1950) return null; var ps = getSeason(p); if (!ps && p <= BAKED.last) ensureYear(p).then(queueRender, function () { }); return ps; }
function lastRaceCard(season, last) {
  var rr = last.res.r, c = h('div', { class: 'card' }, h('h2', { text: 'Last race' }), h('div', { class: 'row', style: 'margin-bottom:8px' }, h('span', { class: 'flag' }, flagEl(last.ctry)), h('div', { class: 'grow' }, h('b', { text: last.name }), h('div', { class: 'small muted', text: season.y + ' · round ' + last.n + (last.d ? ' · ' + fmtDay(isoMs(last.d)) : '') }))));
  rr.slice(0, 3).forEach(function (x, i) { var di = driverInfo(x[1]); c.appendChild(h('div', { class: 'row', style: 'min-height:36px' }, h('b', { style: 'width:24px', text: String(i + 1) }), teamBar(x[2]), h('span', { class: 'code', text: di.code }), h('span', { class: 'grow muted', text: di.name }), h('span', { class: 'muted small', text: i === 0 ? '' : (x[6] || '') }))); });
  var pole = (last.res.q || [])[0], facts = []; if (pole && pole[0] === 1) facts.push('Pole: ' + driverInfo(pole[1]).code); if (last.fl) facts.push('Fastest lap: ' + driverInfo(last.fl).code);
  if (facts.length) c.appendChild(h('div', { class: 'small muted', style: 'margin-top:6px', text: facts.join(' · ') }));
  c.appendChild(h('button', { class: 'btn sm', style: 'margin-top:8px', onclick: function () { S.sub = { t: 'race', y: season.y, n: last.n }; render(); } }, 'Full result')); return c;
}
function recapCard(ps) {
  var st = computeStandings(ps), c = h('div', { class: 'card' }, h('h2', { text: ps.y + ' in review' })), ch = st.drivers[0], ru = st.drivers[1];
  function row(k, who, val, team) { c.appendChild(h('div', { class: 'row', style: 'min-height:38px;border-bottom:1px solid var(--line)' }, team ? teamBar(team) : null, h('span', { class: 'grow' }, h('div', { class: 'small muted', text: k }), h('div', { style: 'font-weight:600', text: who })), h('b', { text: val }))); }
  if (!ch || !(ch.pts > 0)) { c.appendChild(h('div', { class: 'muted', text: 'No results to review.' })); return c; }
  row('Drivers’ champion', driverInfo(ch.id).name, ch.pts + ' pts', ch.team);
  if (ru) row('Title margin', 'over ' + driverInfo(ru.id).name, '+' + (ch.pts - ru.pts), ru.team);
  if (ps.hasConstructors && st.teams[0]) row('Constructors’ champion', teamInfo(st.teams[0].id).name, st.teams[0].pts + ' pts', st.teams[0].id);
  seasonRecords(ps, st).slice(0, 4).forEach(function (r) { row(r[0], r[1], String(r[2])); });
  var winners = st.drivers.filter(function (d) { return d.wins > 0; }).length; if (winners) row('Different race winners', winners + ' drivers', String(winners));
  c.appendChild(h('button', { class: 'btn sm', style: 'margin-top:8px', onclick: function () { S.year = ps.y; go('season'); } }, 'Open ' + ps.y + ' season')); return c;
}
/* teammate qualifying duels: this season so far; before any qualifying result, last season's record for the same line-ups */
function qualDuels(season, race) {
  var roster = rosterForRace(season, race), byTeam = {}; roster.forEach(function (r) { (byTeam[r.team] = byTeam[r.team] || []).push(r.id); });
  function tally(se) { var out = {}; se.races.forEach(function (rc) { var q = rc.res.q; if (!q || !q.length) return; var pos = {}, lap = {}; q.forEach(function (x) { pos[x[1]] = typeof x[0] === 'number' ? x[0] : 99; lap[x[1]] = typeof x[6] === 'number' && x[6] > 30000 ? x[6] : null; });
    Object.keys(byTeam).forEach(function (t) { var ids = byTeam[t]; if (ids.length !== 2) return; var a = ids[0], b = ids[1]; if (pos[a] == null || pos[b] == null) return; var e = out[t] || (out[t] = { team: t, a: a, b: b, wa: 0, wb: 0, n: 0, gap: 0, g: 0 }); e.n++; if (pos[a] < pos[b]) e.wa++; else if (pos[b] < pos[a]) e.wb++; if (lap[a] && lap[b]) { e.gap += (lap[b] - lap[a]) / Math.min(lap[a], lap[b]) * 100; e.g++; } }); }); return out; }
  var cur = tally(season), used = season, ps = null;
  if (!Object.keys(cur).length) { ps = prevSeasonFor(season.y); if (ps) { cur = tally(ps); used = ps; } }
  var list = Object.keys(cur).map(function (k) { return cur[k]; }).filter(function (e) { return e.n; }).sort(function (a, b) { return (Math.abs(a.wa - a.wb) / a.n - Math.abs(b.wa - b.wb) / b.n) || (b.n - a.n); });
  return { list: list, season: used };
}
function duelsCard(season, race) {
  var d = qualDuels(season, race), c = h('div', { class: 'card' }, h('h2', { text: 'Teammate qualifying duels' }));
  if (!d.list.length) { c.appendChild(h('div', { class: 'muted', text: 'Shown once there is a qualifying result to compare.' })); return c; }
  c.appendChild(h('div', { class: 'small muted', style: 'margin-bottom:6px', text: (d.season.y === season.y ? 'This season so far' : 'From ' + d.season.y + ' (same line-ups), until qualifying has run this year') + ', closest duels first.' }));
  var shown = d.list.slice(0, 4), fav = S.fav.team && d.list.filter(function (e) { return e.team === S.fav.team; })[0]; if (fav && shown.indexOf(fav) < 0) shown.push(fav);
  shown.forEach(function (e) { var A = driverInfo(e.a), B = driverInfo(e.b), g = e.g ? e.gap / e.g : null, lead = g == null ? null : (g >= 0 ? A.code : B.code);
    c.appendChild(h('div', { class: 'row', style: 'min-height:40px;border-bottom:1px solid var(--line)' }, teamBar(e.team), h('span', { class: 'grow' }, h('b', { text: A.code }), h('span', { class: 'muted', text: '  ' + e.wa + ' – ' + e.wb + '  ' }), h('b', { text: B.code })), h('span', { class: 'small muted', text: g == null ? e.n + ' sessions' : lead + ' ' + Math.abs(g).toFixed(2) + '% faster on average' }))); });
  return c;
}
function raceCard(season, race, now) {
  var y = season.y, ws = weekStart(race), sess = sessionList(race), inWeekend = ws != null && now >= ws, rs = raceStart(race);
  var card = h('div', { class: 'card' }, raceHead(race, y));
  var nxt = null; sess.forEach(function (s) { var st2 = sessStatus(race, s, now); if (!nxt && (st2 === 'upcoming' || st2 === 'live')) nxt = { s: s, st: st2 }; });
  var raceSt = sess.length ? sessStatus(race, sess[sess.length - 1], now) : null;
  if (inWeekend && sess.length) {
    if (raceSt === 'awaiting') card.appendChild(h('div', { style: 'margin:14px 0 4px;font-size:22px;font-weight:700', text: 'Awaiting race results' }));
    else if (nxt) card.appendChild(h('div', { style: 'margin:12px 0 4px' }, h('div', { class: 'muted small', text: (nxt.st === 'live' ? 'Live now: ' : 'Next: ') + SESS[nxt.s.k] }), h('div', { class: 'cd', 'data-cd': nxt.s.t, 'data-live': nxt.st === 'live' ? '1' : '', text: nxt.st === 'live' ? 'Live' : fmtCD(nxt.s.t - now) })));
    sess.forEach(function (s) { card.appendChild(sessRow(race, s, now, true)); });
    card.appendChild(h('div', { class: 'small muted', style: 'margin-top:8px', text: 'Times in your time zone (' + devTZ + ').' + weatherFoot(race) }));
    if (nxt && nxt.st === 'live' || raceSt === 'awaiting') card.appendChild(h('div', { style: 'margin-top:10px' }, h('button', { class: 'btn pri', onclick: function () { openLive(season, race); } }, 'Live (manual)')));
  } else {
    card.appendChild(h('div', { style: 'margin:12px 0 4px' }, h('div', { class: 'muted small', text: rs ? fmtDT(rs, { weekday: 'long', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : 'Date to be set' }), rs ? h('div', { class: 'cd', 'data-cd': rs, text: fmtCD(rs - now) }) : null));
  }
  return card;
}
function renderNow(v) {
  var y = activeYear(), season = getSeason(y), now = NOW(), m = mode();
  var fr = freshness(); v.appendChild(topBar('Now', h('span', { class: 'row', style: 'gap:6px' }, h('span', { class: 'pill ' + (m.k === 'offline' ? 'warn' : ''), title: m.tip }, h('i'), 'Mode: ' + m.t), fr.level !== 'ok' ? freshPill() : null))); if (fr.level !== 'ok') v.appendChild(freshLine());
  var dn = dnote(); if (dn) v.appendChild(dn);
  if (!season) { v.appendChild(h('div', { class: 'msg', text: 'Loading the ' + y + ' season…' })); ensureYear(y).then(queueRender); return; }
  var race = nextRace(season), started = season.races.some(function (r) { return r.res.r && r.res.r.length; }), ps = started ? null : prevSeasonFor(y);
  var sess = race ? sessionList(race) : [], ws = race ? weekStart(race) : null, first = sess.length ? sess[0].t : (race ? raceStart(race) : null);
  var inWeekend = !!race && ws != null && now >= ws, soon = !!race && first != null && first - 7 * 864e5 <= now;
  var showPreview = !!race && (started || soon || inWeekend); // the preview always belongs to the next race, which is the one in progress during its own weekend
  if (!started && season.testing && season.testing.some(function (t) { return t.start; })) v.appendChild(testingCard(season));
  if (race) { v.appendChild(raceCard(season, race, now)); if (showPreview) ensureForecast(season, race); }
  else if (!season.races.length) {
    v.appendChild(h('div', { class: 'card' }, h('h2', { text: y + ' calendar' }), h('div', { class: 'muted', text: 'The ' + y + ' calendar is not published yet. It is picked up automatically as soon as it is.' }), DB.admin ? h('div', { style: 'margin-top:10px' }, h('button', { class: 'btn pri', onclick: function () { go('admin'); } }, 'Open Admin')) : null));
  } else {
    var st = computeStandings(season), ch = st.drivers[0];
    v.appendChild(h('div', { class: 'card' }, h('h2', { text: y + ' season complete' }), h('div', { style: 'font-size:22px;font-weight:700', text: ch ? driverInfo(ch.id).name + ' is champion' : 'No results yet' }), h('div', { class: 'muted', text: 'The ' + (y + 1) + ' season is added automatically once its calendar is published.' }), DB.admin ? h('div', { style: 'margin-top:10px' }, h('button', { class: 'btn pri', onclick: function () { go('admin'); } }, 'Open Admin')) : null));
  }
  var last = lastRace(season), lastSeason = season; if (!last && ps) { last = lastRace(ps); lastSeason = ps; }
  if (last) v.appendChild(lastRaceCard(lastSeason, last));
  if (showPreview) { v.appendChild(duelsCard(season, race)); v.appendChild(battlesCard(season, race, 4, 'Mini races to watch')); }
  if (!started && ps) v.appendChild(recapCard(ps));
  if (S.fav.driver) v.appendChild(myDriverCard(season, race));
  v.appendChild(asOfLine(''));
}
function weatherFoot(race) { var w = DB.weather[race.key]; return w ? ' Forecast updated ' + fmtDT(w.at, { hour: '2-digit', minute: '2-digit' }) + ', source: ' + (w.source || 'forecast') + '.' : ' “est.” marks climate estimates for this time of year; live forecasts cannot be fetched from a published page.'; }
function myDriverCard(season, race) {
  var id = S.fav.driver, st = computeStandings(season), d = st.byD[id]; var di = driverInfo(id), tm = d && d.team || null;
  var c = h('div', { class: 'card fav' }, h('h2', { text: 'My driver' }));
  if (!d) { c.appendChild(h('div', { class: 'muted', text: di.name + ' is not on the ' + season.y + ' grid.' })); return c; }
  var ahead = st.drivers[d.rank - 2], lr = lastRace(season), lrow = lr && lr.res.r && lr.res.r.filter(function (x) { return x[1] === id; })[0];
  c.appendChild(h('div', { class: 'row' }, teamBar(tm), h('div', { class: 'grow' }, h('div', { style: 'font-size:20px;font-weight:700', text: di.name }), h('div', { class: 'muted small', text: teamInfo(tm).name + ' · P' + d.rank + ' · ' + d.pts + ' pts' + (ahead ? ' · ' + (ahead.pts - d.pts) + ' behind ' + driverInfo(ahead.id).code : '') })), h('b', { style: 'font-size:26px', text: di.num != null ? '#' + di.num : '' })));
  var kv = h('div', { class: 'row small muted', style: 'margin-top:8px;gap:16px;flex-wrap:wrap' }); if (lrow) kv.appendChild(h('span', { text: 'Last race: ' + (typeof lrow[0] === 'number' ? 'P' + lrow[0] : posLabel(lrow[0])) }));
  var fr = FC.cur && FC.cur.res && FC.cur.res.drivers.filter(function (x) { return x.id === id; })[0]; if (fr && race) { kv.appendChild(h('span', { text: 'Next: P(points) ' + pct(fr.pPts) })); kv.appendChild(h('span', { text: 'avg finish P' + fr.ePos.toFixed(1) })); }
  c.appendChild(kv); c.appendChild(h('button', { class: 'btn sm', style: 'margin-top:8px', onclick: function () { S.sub = { t: 'driver', id: id, y: season.y }; render(); } }, 'Profile')); return c;
}
function tick() { var now = NOW(); document.querySelectorAll('[data-cd]').forEach(function (e) { var t = +e.getAttribute('data-cd'); if (e.getAttribute('data-live')) return; var s = fmtCD(t - now); if (e.textContent !== s) e.textContent = s; if (t - now <= 0 && !e._r) { e._r = 1; queueRender(); } }); }

/* ----- Forecast ----- */
function renderForecast(v) {
  v.appendChild(topBar('Forecast')); var dn = dnote(); if (dn) v.appendChild(dn);
  var y = activeYear(), season = getSeason(y); if (!season) { v.appendChild(h('div', { class: 'msg', text: 'Loading the ' + y + ' season…' })); ensureYear(y).then(queueRender); return; }
  var race = nextRace(season);
  if (!race) { var st = computeStandings(season); v.appendChild(h('p', { class: 'sub', text: 'The ' + y + ' season is complete; final positions are certain.' })); var rows = st.drivers.map(function (d) { var p = new Float32Array(st.drivers.length); p[d.rank - 1] = 1; var di = driverInfo(d.id); return { id: d.id, pos: p, label: di.code, num: di.num, flag: di.nat, bar: teamBar(d.team), color: tcol(d.team), fav: isFavD(d.id), stats: [['Final rank', 'P' + d.rank], ['Points', d.pts + '']] }; }); v.appendChild(lanes(rows, { id: 'final' })); return; }
  v.appendChild(h('p', { class: 'sub', text: 'Each row is a driver: the tallest, outlined square is the most likely finish. Tap a row for numbers.' }));
  var fc = FC.cur; ensureForecast(season, race);
  var hd = h('div', { class: 'card' }, raceHead(race, y)); var basis = []; ['fp1', 'fp2', 'fp3'].forEach(function (k) { if (race.res[k] && race.res[k].length) basis.push(k); });
  var wk = (race.res.fp1 || race.res.fp2 || race.res.fp3 ? 'practice' : '') + (race.res.sq ? ' + sprint qualifying' : '') + (race.res.sp ? ' + sprint' : '');
  hd.appendChild(h('div', { class: 'small muted', style: 'margin-top:8px', text: (race.res.g && race.res.g.length) || (race.res.q && race.res.q.length) ? 'Starting grid known' : (wk ? 'Using ' + wk.replace(/^ \+ /, '') + ' so far' : 'Based on form this season and track record') + (race.n === 1 && season.testing && season.testing.length ? ' + pre-season testing' : '') }));
  v.appendChild(hd);
  if (!fc || !fc.res) { v.appendChild(h('div', { class: 'msg', text: fc && fc.status === 'error' ? 'The forecast could not run on this device: ' + fc.error : 'Running the race simulation…' })); return; }
  var res = fc.res, drivers = res.drivers.slice();
  v.appendChild(h('div', { class: 'small muted', style: 'margin:-6px 0 10px', text: (fc.status === 'refining' ? 'Quick estimate (' + res.N.toLocaleString() + ' runs), refining…' : res.N.toLocaleString() + ' simulated races') + ' · data as of ' + fmtDT(DB.asOf || NOW(), { hour: '2-digit', minute: '2-digit' }) }));
  var pod = drivers.slice().sort(function (a, b) { return b.pPod - a.pPod; }).slice(0, 3).sort(function (a, b) { return a.ePos - b.ePos; });
  var pd = h('div', { class: 'podium' }); pod.forEach(function (d, i) { var di = driverInfo(d.id); pd.appendChild(h('div', { class: 'p' }, h('div', { class: 'small muted', text: 'Podium ' + (i + 1) }), h('div', { class: 'big', text: di.code }), h('div', { class: 'small muted', text: pct(d.pPod) + ' podium' }))); }); v.appendChild(pd);
  v.appendChild(h('div', { class: 'sec' }, h('h2', { text: 'Race finish' }))); v.appendChild(lanes(driverRows(res, 'pos', season), { id: 'race', zone: 3 }));
  var tb = h('div', { class: 'card tbl' }, h('h2', { text: 'Win · podium · points' })); drivers.sort(function (a, b) { return b.pWin - a.pWin || a.ePos - b.ePos; }).slice(0, 10).forEach(function (d) { var di = driverInfo(d.id), tm = fc.spec.target.drivers.filter(function (x) { return x.id === d.id; })[0].team; tb.appendChild(h('div', { class: 'tr' + (isFavD(d.id) ? ' fav' : '') }, teamBar(tm), h('span', { class: 'code grow', text: di.code }), h('span', { style: 'width:56px;text-align:right', text: pct(d.pWin) }), h('span', { style: 'width:56px;text-align:right', text: pct(d.pPod) }), h('span', { style: 'width:56px;text-align:right', text: pct(d.pPts) }))); });
  tb.insertBefore(h('div', { class: 'tr small muted' }, h('span', { class: 'grow' }), h('span', { style: 'width:56px;text-align:right', text: 'Win' }), h('span', { style: 'width:56px;text-align:right', text: 'Podium' }), h('span', { style: 'width:56px;text-align:right', text: 'Points' })), tb.children[1]); v.appendChild(tb);
  v.appendChild(battlesCard(season, race, 5));
  var st2 = computeStandings(season);
  v.appendChild(h('div', { class: 'sec' }, h('h2', { text: "Drivers' championship, final positions" }))); v.appendChild(scenariosCard(season, st2, 'drivers')); v.appendChild(lanes(driverRows(res, 'title', season), { id: 'title', zone: 1 }));
  v.appendChild(h('div', { class: 'sec' }, h('h2', { text: "Constructors' championship, final positions" }))); v.appendChild(scenariosCard(season, st2, 'teams')); v.appendChild(lanes(teamRows(res), { id: 'ctitle', zone: 1 }));
  v.appendChild(asOfLine('Monte Carlo model, fitted on 2019–2025'));
}
