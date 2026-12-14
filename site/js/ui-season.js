'use strict';
/* ===== Season, Profiles, race and profile pages, year switcher, settings, onboarding, live (manual) ===== */
function setYear(y) { var mx = newestYear(); y = Math.max(1950, Math.min(mx, y)); if (y === S.year) return; ensureYear(y).then(function () { S.year = y; S.exp = {}; render(); }).catch(function () { toast('Could not load ' + y + ' — check your connection.'); }); }
function yearBar() {
  var y = selYear(), mx = newestYear();
  return h('div', { class: 'yr' }, h('button', { class: 'btn', 'aria-label': 'Previous season', disabled: y <= 1950, onclick: function () { setYear(y - 1); } }, icon('back')), h('button', { class: 'y', 'aria-label': 'Season ' + y + ', choose a year', onclick: function () { openYearPicker(); }, text: String(y) }), h('button', { class: 'btn', 'aria-label': 'Next season', disabled: y >= mx, onclick: function () { setYear(y + 1); } }, icon('fwd')));
}
function openYearPicker(pick, cur, valid) {
  var mx = newestYear(), decs = [], d; for (d = 1950; d <= decOf(mx); d += 10) decs.push(d);
  var g = h('div', { class: 'decs', style: '--cols:' + decs.length }); decs.forEach(function (dc) { g.appendChild(h('b', { text: dc + 's' })); });
  for (var r = 0; r < 10; r++) decs.forEach(function (dc) { var yy = dc + r; if (yy < 1950 || yy > mx) g.appendChild(h('span')); else g.appendChild(h('button', { disabled: valid && !valid[yy] ? '' : null, 'aria-disabled': valid && !valid[yy] ? 'true' : null, style: valid && !valid[yy] ? 'opacity:.3' : '', 'aria-current': yy === (cur != null ? cur : S.year) ? 'true' : null, onclick: function () { bg._close(); (pick || setYear)(yy); } }, String(yy))); });
  var bg = sheet('Choose a season', g);
}
var swipe = null;
function initSwipe() {
  var v = document.body; v.addEventListener('touchstart', function (e) { if ((S.tab !== 'season' && S.tab !== 'profiles') || S.sub || e.touches.length !== 1 || e.target.closest('[data-noswipe],input,select,textarea')) { swipe = null; return; } swipe = { x: e.touches[0].clientX, y: e.touches[0].clientY }; }, { passive: true });
  v.addEventListener('touchend', function (e) { if (!swipe) return; var t = e.changedTouches[0], dx = t.clientX - swipe.x, dy = t.clientY - swipe.y; swipe = null; if (Math.abs(dx) > 70 && Math.abs(dx) > 1.6 * Math.abs(dy)) setYear(selYear() + (dx < 0 ? 1 : -1)); }, { passive: true });
}
function needSeason(v, y) {
  var s = getSeason(y); if (s) return s;
  if (isEditable(y)) v.appendChild(h('div', { class: 'msg', text: DB.ready ? 'The ' + y + ' season has not been set up yet.' + (DB.admin ? ' Open Admin to create it.' : '') : 'Loading the ' + y + ' season from the page database…' }));
  else { v.appendChild(h('div', { class: 'msg', text: 'Loading the ' + y + ' season…' })); ensureYear(y).then(queueRender).catch(function () { v.appendChild(h('div', { class: 'msg err', text: 'Could not load ' + y + '. Check your connection and refresh.' })); }); }
  return null;
}
function resChip(row, sp) {
  var out = !row || typeof row[0] !== 'number'; var t = row ? (typeof row[0] === 'number' ? String(row[0]) : posLabel(row[0])) : '–';
  return h('div', { class: 'chip' + (row && row[0] === 1 ? ' w1' : '') + (out ? ' out' : '') }, h('b', { text: t }), h('span', { class: 'small muted', text: sp || '' }));
}
function standRow(kind, e, season, st) {
  var isD = kind === 'd', id = e.id, di = isD ? driverInfo(id) : null, ti = isD ? null : teamInfo(id), key = kind + ':' + season.y + ':' + id, open = !!S.exp[key];
  var row = h('button', { class: 'tr' + ((isD ? isFavD(id) || isFavT(e.team) : isFavT(id)) ? ' fav' : ''), 'aria-expanded': open ? 'true' : 'false', onclick: function () { S.exp[key] = !S.exp[key]; render(); } },
    h('span', { class: 'pos', text: String(e.rank) }), isD ? h('span', { class: 'flag' }, flagEl(di.nat)) : null, teamBar(isD ? e.team : id), h('span', { class: 'grow' }, h('span', { class: 'code', text: isD ? di.code : ti.name }), h('span', { class: 'muted', style: 'margin-left:8px;font-size:14px', text: isD ? di.name + (e.team ? ' · ' + teamInfo(e.team).name : '') : '' })), h('span', { class: 'w', title: 'Wins', text: e.wins ? String(e.wins) : '' }), h('span', { class: 'pts', text: (Math.round(e.pts * 100) / 100) + (e.dagger ? '†' : '') }));
  var frag = document.createDocumentFragment(); frag.appendChild(row);
  if (open) { var chips = h('div', { class: 'chips' }); season.races.forEach(function (r) { if (isD) { var rr = e.res[r.n], sp = e.spres[r.n]; if (!rr && !sp && !(r.res.r && r.res.r.length)) return; chips.appendChild(h('div', { style: 'display:flex;flex-direction:column;gap:2px' }, h('span', { class: 'small muted', style: 'text-align:center', text: 'R' + r.n }), rr ? resChip(rr, sp ? 'S' + posLabel(sp[0]) : '') : resChip(null, sp ? 'S' + posLabel(sp[0]) : ''))); } else { if (!(r.res.r && r.res.r.length)) return; var p = e.res[r.n] || 0; chips.appendChild(h('div', { style: 'display:flex;flex-direction:column;gap:2px' }, h('span', { class: 'small muted', style: 'text-align:center', text: 'R' + r.n }), h('div', { class: 'chip' }, h('b', { text: String(Math.round(p * 10) / 10) })))); } }); frag.appendChild(chips); frag.appendChild(h('div', { style: 'padding:0 6px 10px 36px' }, h('button', { class: 'btn sm', onclick: function () { S.sub = { t: isD ? 'driver' : 'team', id: id, y: season.y }; render(); } }, 'Profile'))); }
  return frag;
}
function pointsChart(season, kind, st) {
  var done = season.races.filter(function (r) { return r.res.r && r.res.r.length; }); if (done.length < 2) return h('div', { class: 'msg', text: 'The chart appears after two races have results.' });
  var ents = (kind === 'd' ? st.drivers : st.teams).slice(0, kind === 'd' ? 8 : 12), by = {}, W = Math.max(300, Math.min(640, (window.innerWidth || 640) - 56)), H = Math.max(300, (kind === 'd' ? 8 : 12) * 20 + 60), L = 36, R = 84, T = 12, B = 26, max = 0;
  ents.forEach(function (e) { by[e.id] = []; });
  done.forEach(function (r) { var s2 = computeStandings(season, r.n); (kind === 'd' ? s2.drivers : s2.teams).forEach(function (e) { if (by[e.id]) { by[e.id].push([r.n, e.calc]); if (e.calc > max) max = e.calc; } }); });
  var xs = function (i) { return L + (W - L - R) * i / (done.length - 1); }, ys = function (p) { return H - B - (H - B - T) * p / (max || 1); };
  var svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); svg.setAttribute('viewBox', '0 0 ' + W + ' ' + H); svg.setAttribute('class', 'chart'); svg.setAttribute('role', 'img'); svg.setAttribute('aria-label', 'Points by round'); svg.style.width = '100%'; var html = '';
  [0, 0.5, 1].forEach(function (f) { var yy = ys(max * f); html += '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + yy + '" y2="' + yy + '" stroke="currentColor" opacity=".12"/><text x="' + (L - 6) + '" y="' + (yy + 4) + '" text-anchor="end">' + Math.round(max * f) + '</text>'; });
  var teamSeen = {}, lab = [];
  ents.forEach(function (e) { var pts = by[e.id]; if (!pts.length) return; var tm = kind === 'd' ? e.team : e.id, dash = teamSeen[tm] ? ' stroke-dasharray="5 4"' : ''; teamSeen[tm] = (teamSeen[tm] || 0) + 1; var d = pts.map(function (p, i) { return (i ? 'L' : 'M') + xs(done.findIndex(function (r) { return r.n === p[0]; })).toFixed(1) + ' ' + ys(p[1]).toFixed(1); }).join(' '); var fav = kind === 'd' ? isFavD(e.id) : isFavT(e.id); html += '<path d="' + d + '" fill="none" stroke="' + tcol(tm) + '" stroke-width="' + (fav ? 4 : 2.4) + '"' + dash + ' stroke-linejoin="round"/>'; var last = pts[pts.length - 1]; lab.push({ y: ys(last[1]), t: kind === 'd' ? driverInfo(e.id).code : teamShort(teamInfo(e.id).name), c: tcol(tm) }); });
  lab.sort(function (a, b) { return a.y - b.y; }); for (var i = 1; i < lab.length; i++) if (lab[i].y - lab[i - 1].y < 15) lab[i].y = lab[i - 1].y + 15; for (var j = lab.length - 1; j >= 0; j--) { var mxY = H - B - 2 - (lab.length - 1 - j) * 15; if (lab[j].y > mxY) lab[j].y = mxY; } lab.forEach(function (l) { html += '<text x="' + (W - R + 6) + '" y="' + (l.y + 4) + '" style="fill:' + l.c + ';font-weight:700">' + esc(l.t) + '</text>'; });
  done.forEach(function (r, i) { if (done.length <= 12 || i % 2 === 0) html += '<text x="' + xs(i) + '" y="' + (H - 8) + '" text-anchor="middle">' + r.n + '</text>'; });
  svg.innerHTML = html;
  /* hover / touch readout: a vertical bar follows the pointer, snapped to a round, with every plotted entry's points at that round */
  var ns = 'http://www.w3.org/2000/svg', cur = document.createElementNS(ns, 'line'); cur.setAttribute('y1', T); cur.setAttribute('y2', H - B); cur.setAttribute('stroke', 'currentColor'); cur.setAttribute('stroke-width', '1.5'); cur.setAttribute('opacity', '.55'); cur.style.display = 'none'; cur.style.pointerEvents = 'none'; svg.appendChild(cur);
  var tip = h('div', { class: 'chart-tip', 'aria-hidden': 'true' }), box = h('div', { 'data-noswipe': '1', class: 'chart-box', style: 'position:relative;overflow:hidden;touch-action:pan-y' }, svg, tip), shown = -1;
  var ptsAt = ents.map(function (e) { var m = {}; (by[e.id] || []).forEach(function (p) { m[p[0]] = p[1]; }); return { e: e, m: m, tm: kind === 'd' ? e.team : e.id }; });
  function showAt(clientX) {
    var rc = svg.getBoundingClientRect(); if (!rc.width) return; var vx = (clientX - rc.left) / rc.width * W, i = Math.round((vx - L) / (W - L - R) * (done.length - 1)); i = Math.max(0, Math.min(done.length - 1, i)); if (i === shown) return; shown = i;
    var r = done[i], x = xs(i); cur.setAttribute('x1', x); cur.setAttribute('x2', x); cur.style.display = '';
    var rows = ptsAt.filter(function (q) { return q.m[r.n] != null; }).sort(function (a, b) { return b.m[r.n] - a.m[r.n] || (kind === 'd' ? driverInfo(a.e.id).last.localeCompare(driverInfo(b.e.id).last) : teamInfo(a.e.id).name.localeCompare(teamInfo(b.e.id).name)); });
    tip.innerHTML = ''; tip.appendChild(h('div', { class: 'tt-h', text: 'Round ' + r.n + ' · ' + (r.short || r.name || '') }));
    rows.forEach(function (q) { tip.appendChild(h('div', { class: 'tt-r' }, h('span', { class: 'tt-s', style: 'background:' + tcol(q.tm) }), h('span', { class: 'grow', text: kind === 'd' ? driverInfo(q.e.id).code : teamInfo(q.e.id).name }), h('b', { text: String(q.m[r.n]) }))); });
    tip.style.display = 'block'; var bw = box.clientWidth, tw = tip.offsetWidth, px = x / W * bw, left = px + 12; if (left + tw > bw) left = px - tw - 12; tip.style.left = Math.max(2, left) + 'px'; tip.style.top = '4px';
  }
  function hide() { shown = -1; cur.style.display = 'none'; tip.style.display = 'none'; }
  box.addEventListener('pointermove', function (e) { showAt(e.clientX); }); box.addEventListener('pointerdown', function (e) { showAt(e.clientX); });
  box.addEventListener('pointerleave', function (e) { if (e.pointerType === 'mouse') hide(); }); box.addEventListener('pointercancel', hide);
  return box;
}
function seasonRecords(season, st) {
  var recs = [], best = function (f) { var b = null; st.drivers.forEach(function (d) { var v = f(d); if (v > 0 && (!b || v > b.v)) b = { d: d, v: v }; }); return b; };
  [['Most wins', function (d) { return d.wins; }], ['Most podiums', function (d) { return d.podiums; }], ['Most poles', function (d) { return d.poles; }], ['Most fastest laps', function (d) { return d.fl; }], ['Most retirements', function (d) { return d.dnf; }]].forEach(function (x) { var b = best(x[1]); if (b) recs.push([x[0], driverInfo(b.d.id).name, b.v]); });
  var gain = null; season.races.forEach(function (r) { (r.res.r || []).forEach(function (x) { if (typeof x[0] === 'number' && x[3]) { var g = x[3] - x[0]; if (!gain || g > gain.g) gain = { g: g, id: x[1], r: r }; } }); }); if (gain && gain.g > 0) recs.push(['Biggest climb', driverInfo(gain.id).name + ' (' + gain.r.short + ')', '+' + gain.g]);
  return recs;
}
function renderSeason(v) {
  v.appendChild(topBar('Season')); v.appendChild(yearBar()); var y = selYear(), season = needSeason(v, y); if (!season) return;
  var st = computeStandings(season), dn = dnote(); if (dn && season.editable) v.appendChild(dn);
  if (!st.done && !season.races.some(function (r) { return Object.keys(r.res).length; })) v.appendChild(h('div', { class: 'msg', text: season.races.length ? 'No results yet for ' + y + ': standings start at zero points, in alphabetical order.' : 'This season has no calendar yet.' }));
  var c1 = h('div', { class: 'card tbl' }, h('h2', { text: 'Drivers' })); st.drivers.forEach(function (e) { c1.appendChild(standRow('d', e, season, st)); }); if (!st.drivers.length) c1.appendChild(h('div', { class: 'muted', text: 'No drivers entered.' })); v.appendChild(c1);
  var c2 = h('div', { class: 'card tbl' }, h('h2', { text: 'Constructors' })); if (!season.hasConstructors) c2.appendChild(h('div', { class: 'muted', text: 'There was no constructors’ championship in ' + y + '.' })); else st.teams.forEach(function (e) { c2.appendChild(standRow('t', e, season, st)); }); v.appendChild(c2);
  var chk = selfCheck(season); v.appendChild(h('div', { class: 'small ' + (chk.ok ? 'muted' : ''), style: 'margin:-6px 0 12px', text: chk.ok ? '✓ Standings equal the sum of the race results' + (chk.dagger ? ' († = official total counts only a driver’s best results: ' + chk.dagger + ' driver' + (chk.dagger > 1 ? 's' : '') + ')' : '') + '.' : '⚠ Standings differ from the race results: ' + chk.bad.slice(0, 3).join('; ') }));
  if (season.testing && season.testing.some(function (t) { return t.start; })) v.appendChild(testingCard(season));
  var cal = h('div', { class: 'card tbl' }, h('h2', { text: 'Calendar and results' }), calendarButtons(season)); if (!season.races.length) cal.appendChild(h('div', { class: 'muted', text: 'No races yet.' }));
  season.races.forEach(function (r) { var res = r.res.r && r.res.r.length ? r.res.r : null, t = raceStart(r); cal.appendChild(h('button', { class: 'tr', onclick: function () { S.sub = { t: 'race', y: y, n: r.n }; render(); } }, h('span', { class: 'pos', text: String(r.n) }), h('span', { class: 'flag' }, flagEl(r.ctry)), h('span', { class: 'grow' }, h('div', { style: 'font-weight:600', text: r.name }), h('div', { class: 'small muted', text: (t && r.d ? fmtDay(t) : r.d) + ' · ' + r.circuit.name })), res ? h('span', { class: 'small pod' }, res.slice(0, 3).map(function (x, i) { return h('div', null, h('span', { class: 'muted pn', text: String(i + 1) }), h('span', { class: 'bar', style: 'display:inline-block;width:4px;height:12px;margin-right:4px;background:' + tcol(x[2]) }), h('span', { class: 'code', text: driverInfo(x[1]).code })); })) : h('span', { class: 'small muted', text: t && t > NOW() ? 'Upcoming' : (y === newestYear() ? 'Awaiting results' : '') }))); }); v.appendChild(cal);
  var cc = h('div', { class: 'card' }, h('div', { class: 'row', style: 'margin-bottom:8px' }, h('h2', { class: 'grow', style: 'margin:0', text: 'Points by round' }), h('div', { class: 'seg', role: 'group', 'aria-label': 'Chart of' }, h('button', { 'aria-pressed': S.chart !== 't', onclick: function () { S.chart = 'd'; render(); } }, 'Drivers'), h('button', { 'aria-pressed': S.chart === 't', disabled: !season.hasConstructors, onclick: function () { S.chart = 't'; render(); } }, 'Teams')))); cc.appendChild(pointsChart(season, S.chart === 't' && season.hasConstructors ? 't' : 'd', st)); v.appendChild(cc);
  if (st.done && nextRace(season)) v.appendChild(scenariosCard(season, st, 'drivers'));
  v.appendChild(formCard(season, st)); v.appendChild(altPointsCard(season)); v.appendChild(accuracyCard(season));
  var rec = seasonRecords(season, st), rc = h('div', { class: 'card' }, h('h2', { text: y + ' records' })); if (!rec.length) rc.appendChild(h('div', { class: 'muted', text: 'Records appear once a race has a result.' })); rec.forEach(function (x) { rc.appendChild(h('div', { class: 'row', style: 'min-height:36px;border-bottom:1px solid var(--line)' }, h('span', { class: 'grow muted', text: x[0] }), h('b', { text: x[1] }), h('b', { style: 'width:44px;text-align:right', text: String(x[2]) }))); });
  var D = BAKED.dict && BAKED.dict.D, top = function (f) { return Object.keys(D).map(function (k) { return [k, D[k][6][f]]; }).sort(function (a, b) { return b[1] - a[1]; }).slice(0, 3).map(function (x) { return D[x[0]][2] + ' ' + x[1]; }).join(' · '); };
  if (D) { rc.appendChild(h('div', { class: 'small muted', style: 'margin-top:10px', text: 'All time through ' + BAKED.last + ' — titles: ' + top('t') + ' | wins: ' + top('w') + ' | poles: ' + top('pl') })); } v.appendChild(rc);
  v.appendChild(asOfLine(season.editable ? 'page database' : 'F1DB'));
}
/* ----- race page ----- */
function resTable(race, key, season) {
  var rows = race.res[key]; if (!rows || !rows.length) return h('div', { class: 'muted small', text: 'No result for this session.' });
  var t = h('div', { class: 'tbl' }), isRace = key === 'r' || key === 'sp', isQ = key === 'q' || key === 'sq', isG = key === 'g' || key === 'sg';
  rows.forEach(function (x) { var di = driverInfo(x[1]); var cell = isG ? (x[4] ? 'Pit lane' : '') + (x[7] ? (x[4] ? ' · ' : '') + x[7] : '') + (!x[4] && !x[7] && x[3] && x[3] !== x[0] ? 'Q' + x[3] : '') : isRace ? (x[6] || '') : isQ ? fmtMs(x[5] || x[4] || x[3] || x[6]) : fmtMs(x[3]); var pts = isRace ? rowsPoints(season, race, key, x) : null; t.appendChild(h('div', { class: 'tr' + (isFavD(x[1]) ? ' fav' : '') }, h('span', { class: 'pos', text: posLabel(x[0]) }), teamBar(x[2]), h('span', { class: 'code', style: 'width:44px', text: di.code }), h('span', { class: 'grow small muted', text: teamInfo(x[2]).name }), key === 'r' && typeof x[0] === 'number' && gridOf(race, x) != null ? (function () { var dd = gridOf(race, x) - x[0]; return h('span', { class: 'small', title: 'Started P' + gridOf(race, x), style: 'width:30px;text-align:right;color:' + (dd > 0 ? 'var(--ok)' : dd < 0 ? 'var(--bad)' : 'var(--mute)'), text: dd > 0 ? '+' + dd : dd < 0 ? String(dd) : '=' }); })() : null, h('span', { class: 'small', style: 'text-align:right;min-width:70px', text: (typeof x[0] !== 'number' && isRace && x[7] ? x[7] : cell) }), race.fl === x[1] && key === 'r' ? h('span', { class: 'tag', title: 'Fastest lap', text: 'FL' }) : null, isRace ? h('span', { class: 'pts', text: pts ? String(Math.round(pts * 10) / 10) : '' }) : null)); });
  return t;
}
function renderSub() {
  var s = S.sub, root = h('div', { class: 'full' }), body = h('div', { class: 'wrap', style: 'padding-top:16px' });
  function back() { S.sub = null; render(); }
  var bar = h('div', { class: 'top' }, h('button', { class: 'btn', 'aria-label': 'Back', onclick: back }, icon('back'), 'Back'));
  if (s.t === 'race') { var season = getSeason(s.y), race = season && season.races.filter(function (r) { return r.n === s.n; })[0]; if (!race) { back(); return; } body.appendChild(bar); body.appendChild(raceHead(race, s.y)); var t = raceStart(race); body.appendChild(h('div', { class: 'small muted', style: 'margin:6px 0 14px', text: (t && race.s.r.length > 10 ? fmtDT(t, { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }) + ' (' + devTZ + ')' : race.d) })); var keys = ['r', 'g', 'q', 'sp', 'sg', 'sq', 'fp3', 'fp2', 'fp1']; var any = false; keys.forEach(function (k) { if (!race.res[k] || !race.res[k].length) return; any = true; body.appendChild(h('details', { class: 'acc', open: k === 'r' || (k === 'q' && !race.res.r) || null }, h('summary', { text: SESS[k] }), h('div', null, resTable(race, k, season)))); }); if (!any) body.appendChild(h('div', { class: 'msg', text: 'No results for this weekend yet.' })); if (race.res.r && race.res.r.length) { body.appendChild(moversCard(season, race)); body.appendChild(raceDetailCard(season, race)); } }
  else if (s.t === 'driver') driverProfile(body, bar, s);
  else if (s.t === 'team') teamProfile(body, bar, s);
  root.appendChild(body); layer(root); root.scrollTop = 0;
  if (!root._k) { document.addEventListener('keydown', function esc(e) { if (e.key === 'Escape' && S.sub && !$('#layer .sheet-bg')) { document.removeEventListener('keydown', esc); S.sub = null; render(); } }); root._k = 1; }
}
function fpGap(race, id) { var best = null, mine = null; ['fp1', 'fp2', 'fp3'].forEach(function (k) { var rows = race.res[k]; if (!rows) return; var b = Infinity; rows.forEach(function (x) { if (x[3] && x[3] < b) b = x[3]; }); rows.forEach(function (x) { if (x[1] === id && x[3] && isFinite(b)) { var g = (x[3] / b - 1) * 100; if (mine == null || g < mine) mine = g; } }); }); return mine; }
/* a team name that fits 12 characters: full when it fits, otherwise drop generic words, otherwise the first word */
function teamShort(n) { if (n.length <= 12) return n; var w = n.split(/\s+/).filter(function (x) { return !/^(racing|team|scuderia|f1|formula|grand|prix|motor|motors|motorsport|engineering|international)$/i.test(x); }); var j = w.join(' '); if (j && j.length <= 12) return j; return (w[0] || n).slice(0, 12); }
function entityYears(kind, id) {
  var set = {}, b = kind === 'd' ? (BAKED.dict.D[id] && BAKED.dict.D[id][6]) : (BAKED.dict.C[id] && BAKED.dict.C[id][3]);
  ((b && b.ys) || []).forEach(function (y) { set[y] = 1; });
  Object.keys(DB.seasons || {}).forEach(function (y) { var d = DB.seasons[y]; if (!d) return; if (kind === 'd' ? (d.drivers || []).some(function (x) { return x.id === id; }) : (d.teams || []).some(function (x) { return x.id === id; })) set[y] = 1; });
  return set;
}
function profileYearBar(s, withCareer) {
  var mx = newestYear(), y = s.y, career = S.pview === 'c', kind = s.t === 'driver' ? 'd' : 't', valid = entityYears(kind, s.id), ys = Object.keys(valid).map(Number).sort(function (a, b) { return a - b; });
  var prev = ys.filter(function (v) { return v < y; }).pop(), next = ys.filter(function (v) { return v > y; })[0];
  function go(yy) { if (!valid[yy]) return; S.sub = { t: s.t, id: s.id, y: yy }; S.pview = 's'; render(); }
  var row = h('div', { class: 'yr', style: 'margin-bottom:12px;justify-content:flex-start' },
    h('button', { class: 'btn', 'aria-label': 'Previous season', disabled: prev == null, onclick: function () { go(prev); } }, icon('back')),
    h('button', { class: 'y', 'aria-label': 'Season ' + y + ', choose a year', 'aria-pressed': career ? 'false' : 'true', style: career ? 'opacity:.6' : '', onclick: function () { openYearPicker(go, y, valid); }, text: String(y) }),
    h('button', { class: 'btn', 'aria-label': 'Next season', disabled: next == null, onclick: function () { go(next); } }, icon('fwd')));
  if (true) row.appendChild(h('button', { class: 'btn', style: 'margin-left:auto', 'aria-pressed': career ? 'true' : 'false', onclick: function () { S.pview = career ? 's' : 'c'; render(); } }, 'Career'));
  return row;
}
var CAREER = { all: false, loading: false, cache: {} };
function careerAll() { if (CAREER.all || CAREER.loading) return; CAREER.loading = true; var p = []; for (var d = 1950; d <= 2020; d += 10) p.push(ensureYear(d)); Promise.all(p).then(function () { CAREER.all = true; CAREER.loading = false; CAREER.cache = {}; queueRender(); }).catch(function () { CAREER.loading = false; CAREER.failed = true; queueRender(); }); }
function careerLines(id, kind) {
  kind = kind || 'd';
  var out = [], y, top = newestYear();
  for (y = 1950; y <= top; y++) { var se = getSeason(y); if (!se) continue; var c = se.editable ? null : CAREER.cache[y]; if (!c) { c = { st: computeStandings(se), done: se.races.length > 0 && se.races.every(function (r) { return r.res.r && r.res.r.length; }) }; if (!se.editable) CAREER.cache[y] = c; }
    var e = kind === 'd' ? c.st.byD[id] : c.st.byT[id]; if (!e || !(kind === 'd' ? (e.starts > 0 || e.pts > 0 || Object.keys(e.res).length) : (e.pts > 0 || e.wins > 0 || e.podiums > 0 || Object.keys(e.res).length))) continue; if (kind === 't' && !se.hasConstructors) { out.push({ y: y, team: id, rank: null, pts: 0, wins: e.wins, pod: e.podiums, pole: 0, fl: 0, dnf: 0, starts: 0, title: false, open: !c.done, nochamp: true }); continue; }
    out.push({ y: y, team: kind === 'd' ? e.team : id, rank: e.rank, pts: e.pts, wins: e.wins, pod: e.podiums, pole: e.poles, fl: e.fl, dnf: e.dnf, starts: e.starts, title: c.done && e.rank === 1 && e.pts > 0, open: !c.done, drv: kind === 't' ? c.st.drivers.filter(function (d) { return d.team === id; }).map(function (d) { return driverInfo(d.id).code; }).join(' ') : '' }); }
  return out;
}
function careerBody(body, id, kind) {
  kind = kind || 'd'; var di = kind === 'd' ? driverInfo(id) : teamInfo(id); if (kind === 't') di.first = di.name; careerAll();
  if (!CAREER.all) { body.appendChild(h('div', { class: 'msg' + (CAREER.failed ? ' err' : ''), text: CAREER.failed ? 'Could not load every season. Check your connection and refresh.' : 'Loading all seasons…' })); return; }
  var L = careerLines(id, kind); if (!L.length) { body.appendChild(h('div', { class: 'msg', text: di.first + ' has no race entries in the data.' })); return; }
  var T = { sn: L.length, st: 0, w: 0, p: 0, pl: 0, fl: 0, t: 0, pts: 0, dnf: 0 }; L.forEach(function (l) { T.st += l.starts; T.w += l.wins; T.p += l.pod; T.pl += l.pole; T.fl += l.fl; T.t += l.title ? 1 : 0; T.pts += l.pts; T.dnf += l.dnf; });
  var best = L.filter(function (l) { return !l.open && l.rank != null; }).reduce(function (a, l) { return !a || l.rank < a ? l.rank : a; }, null);
  var k = h('div', { class: 'grid3', style: 'margin-bottom:12px' }); (kind === 'd' ? [['Seasons', T.sn], ['Titles', T.t], ['Best finish', best ? 'P' + best : '–'], ['Starts', T.st], ['Wins', T.w], ['Podiums', T.p], ['Poles', T.pl], ['Fastest laps', T.fl], ['Points', Math.round(T.pts * 10) / 10], ['Retirements', T.dnf]] : [['Seasons', T.sn], ['Titles', T.t], ['Best finish', best ? 'P' + best : '–'], ['Wins', T.w], ['Podiums', T.p], ['Points', Math.round(T.pts * 10) / 10]]).forEach(function (x) { k.appendChild(h('div', { class: 'card', style: 'margin:0;text-align:center' }, h('div', { style: 'font-size:20px;font-weight:700', text: String(x[1]) }), h('div', { class: 'small muted', text: x[0] }))); }); body.appendChild(k);
  var tb = h('div', { class: 'card tbl' }, h('h2', { text: 'Season by season' }));
  var hd = h('div', { class: 'tr small muted' }, h('span', { style: 'width:40px', text: 'Year' }), h('span', { style: 'width:30px;text-align:right', text: 'Pos' }), h('span', { class: 'grow', text: kind === 'd' ? 'Team' : 'Drivers' }), h('span', { style: 'width:34px;text-align:right', text: 'Pts' }), h('span', { style: 'width:26px;text-align:right', text: 'W' }), h('span', { style: 'width:26px;text-align:right', text: 'Pod' })); tb.appendChild(hd);
  L.slice().reverse().forEach(function (l) { tb.appendChild(h('button', { class: 'tr', 'aria-label': l.y + ', position ' + l.rank + (l.title ? ', champion' : ''), onclick: function () { S.sub = { t: kind === 'd' ? 'driver' : 'team', id: id, y: l.y }; S.pview = 's'; render(); } }, h('span', { style: 'width:40px;font-weight:700', text: String(l.y) }), h('span', { style: 'width:30px;text-align:right', text: l.rank == null ? '–' : (l.title ? '★ ' : '') + l.rank }), h('span', { class: 'grow' }, kind === 'd' ? [teamBar(l.team), h('span', { text: ' ' + teamInfo(l.team).name })] : h('span', { class: 'small muted', text: l.drv || '' })), h('span', { style: 'width:34px;text-align:right', text: String(Math.round(l.pts * 10) / 10) }), h('span', { style: 'width:26px;text-align:right', text: String(l.wins) }), h('span', { style: 'width:26px;text-align:right', text: String(l.pod) }))); });
  body.appendChild(tb); body.appendChild(h('div', { class: 'small muted', style: 'margin:0 4px 12px', text: 'Built from the season data in this app, ' + L[0].y + ' to ' + L[L.length - 1].y + '. ★ marks a title; the current season is counted as it stands, not as a title.' + (L.some(function (l) { return l.open; }) ? '' : '') }));
}
function driverProfile(body, bar, s) {
  var season = getSeason(s.y), di = driverInfo(s.id), st = season && computeStandings(season), e = st && st.byD[s.id];
  body.appendChild(bar);
  if (!season && !isEditable(s.y)) { ensureYear(s.y).then(queueRender).catch(function () {}); } var tm = e && e.team || null;
  body.appendChild(h('div', { class: 'card' }, h('div', { class: 'row' }, di.photo ? h('img', { src: '/_blob/' + di.photo, alt: '', style: 'width:64px;height:64px;border-radius:50%;object-fit:cover' }) : null, teamBar(tm || ''), h('div', { class: 'grow' }, h('div', { style: 'font-size:24px;font-weight:700', text: di.name }), h('div', { class: 'muted row', style: 'gap:6px' }, flagEl(di.nat, 20), h('span', { text: countryName(di.nat) + (tm ? ' · ' + teamInfo(tm).name : '') }))), h('div', { style: 'text-align:right' }, h('div', { style: 'font-size:32px;font-weight:700', text: di.num != null ? '#' + di.num : '' }), h('div', { class: 'code', text: di.code })))));
  body.appendChild(profileYearBar(s, true));
  if (S.pview === 'c') { careerBody(body, s.id); return; }
  if (e) { var k = h('div', { class: 'grid3', style: 'margin-bottom:12px' }); [['Standing', 'P' + e.rank], ['Points', String(e.pts)], ['Wins', String(e.wins)], ['Podiums', String(e.podiums)], ['Poles', String(e.poles)], ['Retirements', String(e.dnf)]].forEach(function (x) { k.appendChild(h('div', { class: 'card', style: 'margin:0;text-align:center' }, h('div', { style: 'font-size:22px;font-weight:700', text: x[1] }), h('div', { class: 'small muted', text: x[0] }))); }); body.appendChild(h('div', { class: 'sec' }, h('h2', { text: s.y + ' season' }))); body.appendChild(k);
    var wk = h('div', { class: 'card tbl' }, h('h2', { text: 'Weekend by weekend' })); wk.appendChild(h('div', { class: 'tr small muted' }, h('span', { style: 'width:28px', text: 'Rd' }), h('span', { class: 'grow', text: 'Practice gap' }), h('span', { style: 'width:44px', text: 'SQ' }), h('span', { style: 'width:44px', text: 'Spr' }), h('span', { style: 'width:44px', text: 'Q' }), h('span', { style: 'width:44px', text: 'Race' })));
    season.races.forEach(function (r) { var f = function (k2) { var x = (r.res[k2] || []).filter(function (y2) { return y2[1] === s.id; })[0]; return x ? posLabel(x[0]) : ''; }; var g = fpGap(r, s.id); if (!f('r') && !f('q') && g == null) return; wk.appendChild(h('button', { class: 'tr', onclick: function () { S.sub = { t: 'race', y: s.y, n: r.n }; render(); } }, h('span', { style: 'width:28px', text: String(r.n) }), h('span', { class: 'grow small', text: g != null ? '+' + g.toFixed(2) + '%' : '' }), h('span', { style: 'width:44px', text: f('sq') }), h('span', { style: 'width:44px', text: f('sp') }), h('span', { style: 'width:44px', text: f('q') }), h('b', { style: 'width:44px', text: f('r') }))); }); body.appendChild(wk);
  } else body.appendChild(h('div', { class: 'msg', text: season ? (entityYears('d', s.id)[s.y] ? di.first + ' only drove in practice sessions in ' + s.y + ', so there is no championship entry.' : di.first + ' did not race in ' + s.y + '.') : 'Loading the ' + s.y + ' season…' }));
  var c = di.career; if (c) body.appendChild(h('div', { class: 'card' }, h('h2', { text: 'Career through ' + BAKED.last }), h('div', { class: 'row small', style: 'flex-wrap:wrap;gap:14px' }, [['Seasons', c.sn], ['Starts', c.st], ['Wins', c.w], ['Podiums', c.p], ['Poles', c.pl], ['Titles', c.t], ['Points', c.pts]].map(function (x) { return h('div', null, h('b', { style: 'font-size:18px;display:block', text: String(x[1]) }), h('span', { class: 'muted', text: x[0] })); }))));
}
function teamProfile(body, bar, s) {
  var season = getSeason(s.y), ti = teamInfo(s.id), st = season && computeStandings(season), e = st && st.byT[s.id]; body.appendChild(bar); if (!season && !isEditable(s.y)) { ensureYear(s.y).then(queueRender).catch(function () {}); }
  body.appendChild(h('div', { class: 'card' }, h('div', { class: 'row' }, teamBar(s.id), ti.logo ? h('img', { src: '/_blob/' + ti.logo, alt: '', style: 'height:40px;max-width:90px;object-fit:contain' }) : null, h('div', { class: 'grow' }, h('div', { style: 'font-size:24px;font-weight:700', text: ti.name }), h('div', { class: 'muted row', style: 'gap:6px' }, flagEl(ti.nat, 20), h('span', { text: countryName(ti.nat) + ' · colour ' + ti.color }))))));
  body.appendChild(profileYearBar(s, true));
  if (S.pview === 'c') { careerBody(body, s.id, 't'); return; }
  if (e && season.hasConstructors) body.appendChild(h('div', { class: 'grid3', style: 'margin-bottom:12px' }, [['Standing', 'P' + e.rank], ['Points', String(e.pts)], ['Wins', String(e.wins)]].map(function (x) { return h('div', { class: 'card', style: 'margin:0;text-align:center' }, h('div', { style: 'font-size:22px;font-weight:700', text: x[1] }), h('div', { class: 'small muted', text: x[0] })); })));
  var ds = h('div', { class: 'card tbl' }, h('h2', { text: s.y + ' drivers' })); if (st) st.drivers.filter(function (d) { return d.team === s.id; }).forEach(function (d) { ds.appendChild(h('button', { class: 'tr', onclick: function () { S.sub = { t: 'driver', id: d.id, y: s.y }; render(); } }, h('span', { class: 'pos', text: 'P' + d.rank }), h('span', { class: 'code grow', text: driverInfo(d.id).name }), h('span', { class: 'pts', text: String(d.pts) }))); }); body.appendChild(ds); if (season) body.appendChild(h2hCard(season, s.id));
  var c = ti.career; if (c) body.appendChild(h('div', { class: 'card' }, h('h2', { text: 'All time through ' + BAKED.last }), h('div', { class: 'row small', style: 'gap:16px;flex-wrap:wrap' }, [['Starts', c.st], ['Wins', c.w], ['Podiums', c.p], ['Poles', c.pl], ['Titles', c.t]].map(function (x) { return h('div', null, h('b', { style: 'font-size:18px;display:block', text: String(x[1]) }), h('span', { class: 'muted', text: x[0] })); }))));
}
function renderProfiles(v) {
  v.appendChild(topBar('Profiles')); v.appendChild(yearBar()); var y = selYear(), season = needSeason(v, y); if (!season) return; var st = computeStandings(season);
  var c1 = h('div', { class: 'sec' }, h('h2', { text: 'Drivers' })); v.appendChild(c1); var g = h('div', { class: 'pick' }); st.drivers.slice().sort(function (a, b) { return a.rank - b.rank; }).forEach(function (d) { var di = driverInfo(d.id); g.appendChild(h('button', { class: (isFavD(d.id) ? 'fav' : ''), onclick: function () { S.sub = { t: 'driver', id: d.id, y: y }; render(); } }, teamBar(d.team), h('span', { class: 'grow' }, h('b', { text: di.code }), h('span', { class: 'muted small', text: ' ' + (di.num != null ? '#' + di.num : '') }), h('div', { class: 'small muted', text: di.name }))), h('span', { class: 'flag' }, flagEl(di.nat))); }); v.appendChild(g);
  if (season.hasConstructors) { v.appendChild(h('div', { class: 'sec' }, h('h2', { text: 'Teams' }))); var g2 = h('div', { class: 'pick' }); st.teams.forEach(function (t) { var ti = teamInfo(t.id); g2.appendChild(h('button', { class: isFavT(t.id) ? 'fav' : '', onclick: function () { S.sub = { t: 'team', id: t.id, y: y }; render(); } }, teamBar(t.id), h('span', { class: 'grow' }, h('b', { text: ti.name }), h('div', { class: 'small muted', text: 'P' + t.rank + ' · ' + t.pts + ' pts' })))); }); v.appendChild(g2); }
}
/* ----- settings, onboarding ----- */
function favPicker(onDone) {
  var season = getSeason(activeYear()) || getSeason(BAKED.last), st = computeStandings(season), wrap = h('div'), open = { t: false, d: false }, q = { t: '', d: '' };
  var seated = {}, raced = {}; if (!season.editable) season.races.forEach(function (r) { ['r', 'sp', 'q', 'sq'].forEach(function (k) { (r.res[k] || []).forEach(function (x) { raced[x[1]] = 1; }); }); });
  seasonRoster(season).forEach(function (r) { if (season.editable || raced[r.id]) seated[r.id] = r.team; });
  var curT = {}; st.teams.forEach(function (t) { curT[t.id] = 1; });
  var curD = st.drivers.map(function (d) { return d; }).filter(function (d) { return seated[d.id]; }).sort(function (a, b) { return driverInfo(a.id).last.localeCompare(driverInfo(b.id).last); });
  var inD = {}; curD.forEach(function (d) { inD[d.id] = 1; });
  var dict = BAKED.dict || { D: {}, C: {} };
  var oldT = Object.keys(dict.C).filter(function (id) { return !curT[id]; }).sort(function (a, b) { return teamInfo(a).name.localeCompare(teamInfo(b).name); });
  var oldD = Object.keys(dict.D).filter(function (id) { return !inD[id]; }).sort(function (a, b) { return driverInfo(a).last.localeCompare(driverInfo(b).last) || driverInfo(a).first.localeCompare(driverInfo(b).first); });
  function tBtn(id) { return h('button', { 'aria-pressed': S.fav.team === id ? 'true' : 'false', onclick: function () { S.fav.team = S.fav.team === id ? null : id; saveFav(); draw(); } }, teamBar(id), h('b', { text: teamInfo(id).name })); }
  function dBtn(id, team) { var di = driverInfo(id); return h('button', { 'aria-pressed': S.fav.driver === id ? 'true' : 'false', onclick: function () { S.fav.driver = S.fav.driver === id ? null : id; saveFav(); draw(); } }, team ? teamBar(team) : null, h('span', null, h('b', { text: di.code || '—' }), h('span', { class: 'muted small', text: ' ' + di.last }))); }
  function more(key, ids, mk, label) {
    var box = h('div', { style: 'margin-top:10px' }), norm = function (s) { return (s || '').toLowerCase(); };
    box.appendChild(h('button', { class: 'btn sm', 'aria-expanded': open[key] ? 'true' : 'false', onclick: function () { open[key] = !open[key]; draw(); } }, (open[key] ? 'Hide ' : 'Show ') + label + ' (' + ids.length + ')'));
    if (open[key]) {
      var inp = h('input', { type: 'search', placeholder: 'Search', 'aria-label': 'Search ' + label, value: q[key], style: 'display:block;width:100%;min-height:40px;margin:8px 0;border-radius:8px;border:1px solid var(--line);background:var(--panel2);padding:0 10px', oninput: function (e) { q[key] = e.target.value; fill(); } });
      var g = h('div', { class: 'pick' }); box.appendChild(inp); box.appendChild(g);
      var fill = function () { g.innerHTML = ''; var n = norm(q[key]), c = 0; ids.forEach(function (id) { var di = key === 'd' ? driverInfo(id) : teamInfo(id); if (n && norm(di.name + ' ' + (di.code || '') + ' ' + (di.full || '')).indexOf(n) < 0) return; c++; g.appendChild(mk(id)); }); if (!c) g.appendChild(h('div', { class: 'muted small', text: 'No match.' })); };
      fill();
    }
    return box;
  }
  function draw() {
    wrap.innerHTML = ''; wrap.appendChild(h('div', { class: 'sub', text: 'Pick a favourite team and driver. They are saved on this device only.' }));
    wrap.appendChild(h('h2', { class: 'muted small', text: 'TEAM' })); var g = h('div', { class: 'pick' }); st.teams.forEach(function (t) { g.appendChild(tBtn(t.id)); }); wrap.appendChild(g);
    wrap.appendChild(more('t', oldT, tBtn, 'past teams'));
    wrap.appendChild(h('h2', { class: 'muted small', style: 'margin-top:14px', text: 'DRIVER' })); var g2 = h('div', { class: 'pick' }); curD.forEach(function (d) { g2.appendChild(dBtn(d.id, seated[d.id])); }); wrap.appendChild(g2);
    wrap.appendChild(more('d', oldD, function (id) { return dBtn(id, null); }, 'not on the grid: reserve, past and former drivers'));
  }
  draw(); return wrap;
}
function showOnboarding() {
  if (LS.get('pw.seen')) return; var root = h('div', { class: 'full' }), body = h('div', { class: 'wrap', style: 'padding-top:20px' });
  function fin() { LS.set('pw.seen', '1'); root.remove(); render(); }
  body.appendChild(h('div', { class: 'top' }, h('h1', { text: 'Pit Wall' }), h('button', { class: 'btn ghost', onclick: fin }, 'Skip')));
  body.appendChild(favPicker()); body.appendChild(h('div', { style: 'position:sticky;bottom:12px;margin-top:16px' }, h('button', { class: 'btn pri', style: 'width:100%;min-height:48px', onclick: fin }, 'Done')));
  root.appendChild(body); document.body.appendChild(root);
}
var devTaps = 0;
function openSettings() {
  var body = h('div'); function draw() { body.innerHTML = '';
    body.appendChild(h('div', { class: 'field' }, h('span', { text: 'Appearance' }), h('div', { class: 'seg', role: 'group' }, ['system', 'light', 'dark'].map(function (t) { return h('button', { 'aria-pressed': S.theme === t, onclick: function () { S.theme = t; LS.set('pw.theme', t); applyTheme(); draw(); } }, t[0].toUpperCase() + t.slice(1)); }))));
    body.appendChild(h('h2', { class: 'muted small', text: 'FAVOURITES' })); body.appendChild(favPicker());
    body.appendChild(h('h2', { class: 'muted small', style: 'margin-top:16px', text: 'DATA' })); var seasons = Object.keys(BAKED.seasons).length;
    body.appendChild(h('div', { class: 'small muted', text: 'Seasons up to ' + BAKED.last + ' are built in (F1DB, CC BY 4.0, read-only). ' + (isEditable(newestYear()) ? 'Later seasons come from the page database.' : 'No later season has been set up.') + ' Font: Titillium Web. Team colours are the F1 broadcast palette, not verified against an official page.' }));
    var out = h('div', { class: 'small', style: 'margin-top:8px' }); body.appendChild(h('button', { class: 'btn sm', style: 'margin-top:8px', onclick: async function () { out.textContent = 'Loading all seasons…'; try { for (var d = 1950; d <= 2020; d += 10) await ensureYear(d); var ok = 0, dag = 0, bad = []; for (var y = 1950; y <= BAKED.last; y++) { var s = getSeason(y); if (!s) continue; var c = selfCheck(s); if (c.ok) ok++; if (c.dagger) dag++; if (!c.ok) bad.push(y); } out.textContent = 'Self-check: ' + ok + ' seasons reconcile exactly with their results (' + dag + ' use official best-results totals, marked †).' + (bad.length ? ' Not reconciled: ' + bad.join(', ') : ''); } catch (e) { out.textContent = 'Could not load every season: ' + e.message; } } }, 'Run self-check on all seasons')); body.appendChild(out);
    body.appendChild(h('div', { class: 'small muted', style: 'margin-top:16px;line-height:1.5', text: 'Unofficial fan project, not affiliated with Formula 1, the FIA or any team. Data: F1DB (history, CC BY 4.0), Jolpica (schedule, entries, results), OpenF1 (testing, lap data, provisional schedule), Open-Meteo (weather and places).' }));
    body.appendChild(h('button', { class: 'btn ghost sm', style: 'margin-top:16px', onclick: function () { devTaps++; if (devTaps >= 5) { devTaps = 0; bg._close(); openDev(); } }, text: 'Version ' + versionLabel() }));
  } draw(); var bg = sheet('Settings', body);
}
/* ----- Live (manual) ----- */
var LIVE = null;
function projectLive(season, race, kind, order) {
  function clone(withLive) { var rs = season.races.map(function (r) { var res = Object.assign({}, r.res); if (withLive && r.n === race.n) res[kind] = order.map(function (id, i) { var d = rosterForRace(season, race).filter(function (x) { return x.id === id; })[0]; return [i + 1, id, d ? d.team : '', 0, 0, 0, null, null, null]; }); return Object.assign({}, r, { res: res }); }); return Object.assign({}, season, { editable: true, rules: season.rules && season.rules.race ? Object.assign({}, DEFAULT_RULES, season.rules) : DEFAULT_RULES, races: rs, fd: null, fc: null }); }
  return { now: computeStandings(clone(false)), proj: computeStandings(clone(true)) };
}
function openLive(season, race) {
  var key = 'pw.live.' + race.key, roster = rosterForRace(season, race), kinds = sessionList(race).filter(function (s) { return s.k === 'r' || s.k === 'sp' || s.k === 'q' || s.k === 'sq'; }).map(function (s) { return s.k; });
  var saved = jparse(LS.get(key), null); LIVE = saved && saved.order ? saved : { kind: 'r', order: [] }; if (kinds.indexOf(LIVE.kind) < 0) LIVE.kind = 'r';
  var root = h('div', { class: 'full' }), body = h('div', { class: 'wrap', style: 'padding-top:16px' }); root.appendChild(body); layer(root);
  function save() { LS.set(key, JSON.stringify(LIVE)); } function close() { S.sub = null; $('#layer').innerHTML = ''; render(); }
  function draw() {
    body.innerHTML = ''; body.appendChild(h('div', { class: 'top' }, h('button', { class: 'btn', onclick: close }, icon('back'), 'Back'), h('h1', { style: 'font-size:20px', text: 'Live (manual)' }), h('span', { class: 'pill warn' }, h('i'), 'Mode: Manual')));
    body.appendChild(h('div', { class: 'row', style: 'margin-bottom:10px' }, h('b', { class: 'grow', text: race.name }), h('div', { class: 'seg', role: 'group' }, kinds.map(function (k) { return h('button', { 'aria-pressed': LIVE.kind === k, onclick: function () { LIVE.kind = k; LIVE.order = []; save(); draw(); } }, k === 'r' ? 'Race' : k === 'sp' ? 'Sprint' : k === 'q' ? 'Quali' : 'SQ'); }))));
    var pickd = h('div', { class: 'live-pick' }); roster.forEach(function (d) { var di = driverInfo(d.id), used = LIVE.order.indexOf(d.id) >= 0; pickd.appendChild(h('button', { disabled: used, onclick: function () { LIVE.order.push(d.id); save(); draw(); } }, teamBar(d.team), h('span', { text: di.code }), h('span', { class: 'muted small', text: di.num != null ? '#' + di.num : '' }))); });
    var ordc = h('div', { class: 'card' }, h('div', { class: 'row' }, h('h2', { class: 'grow', style: 'margin:0', text: 'Order (' + LIVE.order.length + '/' + roster.length + ')' }), h('button', { class: 'btn sm', disabled: !LIVE.order.length, onclick: function () { LIVE.order.pop(); save(); draw(); } }, 'Undo last'), h('button', { class: 'btn sm', disabled: !LIVE.order.length, onclick: function () { LIVE.order = []; save(); draw(); } }, 'Clear')), h('div', { class: 'row small', style: 'flex-wrap:wrap;gap:6px;margin-top:8px' }, LIVE.order.length ? LIVE.order.map(function (id, i) { return h('span', { class: 'tag' }, (i + 1) + ' ' + driverInfo(id).code); }) : h('span', { class: 'muted', text: 'Tap drivers below in finishing order, first place first.' })));
    body.appendChild(ordc);
    if (LIVE.order.length && (LIVE.kind === 'r' || LIVE.kind === 'sp')) { var p = projectLive(season, race, LIVE.kind, LIVE.order), prev = {}; p.now.drivers.forEach(function (d) { prev[d.id] = d.rank; }); var pc = h('div', { class: 'card tbl' }, h('div', { class: 'row', style: 'margin-bottom:6px' }, h('h2', { class: 'grow', style: 'margin:0', text: 'If it ended now' }), h('span', { class: 'prov', text: 'PROVISIONAL' }))); p.proj.drivers.slice(0, 10).forEach(function (d) { var mv = (prev[d.id] || d.rank) - d.rank; pc.appendChild(h('div', { class: 'tr' + (isFavD(d.id) ? ' fav' : '') }, h('span', { class: 'pos', text: String(d.rank) }), teamBar(d.team), h('span', { class: 'code grow', text: driverInfo(d.id).code }), h('span', { class: 'small', style: 'width:34px;text-align:right;color:' + (mv > 0 ? 'var(--ok)' : mv < 0 ? 'var(--bad)' : 'var(--mute)'), text: mv > 0 ? '▲' + mv : mv < 0 ? '▼' + (-mv) : '–' }), h('span', { class: 'pts', text: String(Math.round(d.pts * 10) / 10) }))); }); body.appendChild(pc);
      var tc = h('div', { class: 'card tbl' }, h('h2', { text: "Constructors if it ended now" })); p.proj.teams.slice(0, 6).forEach(function (t) { tc.appendChild(h('div', { class: 'tr' + (isFavT(t.id) ? ' fav' : '') }, h('span', { class: 'pos', text: String(t.rank) }), teamBar(t.id), h('span', { class: 'grow', text: teamInfo(t.id).name }), h('span', { class: 'pts', text: String(Math.round(t.pts * 10) / 10) }))); }); body.appendChild(tc); }
    if (DB.admin && season.editable && LIVE.order.length) body.appendChild(h('button', { class: 'btn pri', style: 'margin:0 0 12px', onclick: function () { if (window.saveSessionOrder) window.saveSessionOrder(season, race, LIVE.kind, LIVE.order).then(function () { toast('Saved as the official result'); LIVE.order = []; save(); draw(); }, function (e) { toast('Could not save: ' + e.message); }); } }, 'Save as official result'));
    else if (!season.editable && LIVE.order.length) body.appendChild(h('div', { class: 'small muted', style: 'margin:0 0 12px', text: 'The ' + season.y + ' season is built in and read-only, so this projection stays on this device.' }));
    body.appendChild(pickd);
  }
  draw();
}
