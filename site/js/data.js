'use strict';
/* ===== baked data (F1DB, 1950-2026): core inline, older decades lazy ===== */
var BAKED = { dict: null, seasons: {}, decades: {}, last: 2026, loading: {} };
async function gunzip(buf) { var ds = new DecompressionStream('gzip'), w = ds.writable.getWriter(); w.write(buf); w.close(); return new Response(ds.readable).arrayBuffer(); }
function b64u8(b) { var s = atob(b), a = new Uint8Array(s.length); for (var i = 0; i < s.length; i++) a[i] = s.charCodeAt(i); return a; }
async function loadCore() { var t = (await (await fetch('data/core.txt')).text()).trim(), o = JSON.parse(new TextDecoder().decode(await gunzip(b64u8(t)))); BAKED.dict = o.dict; BAKED.last = o.dict.last; for (var y in o.seasons) BAKED.seasons[y] = o.seasons[y]; BAKED.decades[2020] = 'part'; }
function decOf(y) { return Math.floor(y / 10) * 10; }
async function ensureYear(y) {
  if (y > BAKED.last || BAKED.seasons[y]) return true; var d = decOf(y);
  if (BAKED.loading[d]) return BAKED.loading[d];
  BAKED.loading[d] = (async function () {
    var r = await fetch('data/d' + d + '.txt'), buf = await r.arrayBuffer(), u = new Uint8Array(buf);
    if (!(u[0] === 0x1f && u[1] === 0x8b)) u = b64u8(new TextDecoder().decode(u).trim());
    var o = JSON.parse(new TextDecoder().decode(await gunzip(u)));
    for (var k in o) if (!BAKED.seasons[k]) BAKED.seasons[k] = o[k];
    return true;
  })();
  try { return await BAKED.loading[d]; } catch (e) { delete BAKED.loading[d]; throw e; }
}

/* ===== database layer (2027+) ===== */
var DB = { db: null, user: null, admin: false, ready: false, err: null, seasons: {}, races: {}, weather: {}, logs: [], asOf: null, listeners: [] };
var FIRST_EDITABLE = 2027;
function onDb(fn) { DB.listeners.push(fn); }
function fireDb() { DB.asOf = NOW(); DB.listeners.forEach(function (f) { try { f(); } catch (e) { console.error(e); } }); }
async function initDb() {
  if (!(window.claude && window.claude.use)) { DB.err = 'The page database is not available in this view; baked seasons still work.'; DB.ready = true; fireDb(); return; }
  var timer = setTimeout(function () { if (!DB.ready) { DB.err = 'The page database did not answer yet; showing baked data only.'; DB.ready = true; fireDb(); } }, 10000);
  try {
    DB.user = await window.claude.use('user'); DB.db = await window.claude.use('db');
    if (DB.user) { var cw = await DB.user.can('data.write'), ce = await DB.user.canEdit(); DB.admin = cw === true && ce !== false; }
    if (!DB.db) { DB.err = 'Sign in to Claude to load seasons from 2027 onwards.'; clearTimeout(timer); DB.ready = true; fireDb(); return; }
    var first = { s: false, r: false };
    function sub(col) {
      DB.db.collection(col).onSnapshot(function (snap) { var m = {}; snap.docs.forEach(function (d) { m[d.id] = d.data(); }); DB['_' + col] = m; first[col] = true; if (first.s && first.r) { clearTimeout(timer); DB.ready = true; } DB.err = null; applyDb(); }, function (e) { DB.err = 'Could not read the page database (' + (e && e.code || 'error') + ').'; DB.ready = true; fireDb(); });
    }
    sub('s'); sub('r');
    DB.db.collection('w').onSnapshot(function (snap) { var m = {}; snap.docs.forEach(function (d) { m[d.id] = d.data(); }); DB.weather = m; fireDb(); }, function () { });
    if (DB.admin) DB.db.collection('log').orderBy('t', 'desc').limit(100).onSnapshot(function (snap) { DB.logs = snap.docs.map(function (d) { return Object.assign({ id: d.id }, d.data()); }); fireDb(); }, function () { });
  } catch (e) { DB.err = 'The page database is unavailable (' + (e && e.code || e) + ').'; clearTimeout(timer); DB.ready = true; fireDb(); }
}
function applyDb() { DB.seasons = DB._s || {}; DB.races = DB._r || {}; DB.seasonCache = {}; fireDb(); }
async function dbSet(path, data, cas) { // cas = { v: stored version, f: 'v' | 'upd' }: write only if the stored copy is still the one we started from
  if (!DB.db) throw new Error('No database'); var d = DB.db.doc(path), body = JSON.parse(JSON.stringify(data));
  if (cas && d.setIf) await d.setIf(body, cas.v, cas.f); else await d.set(body);
}
async function dbDel(path) { if (!DB.db) throw new Error('No database'); await DB.db.doc(path).delete(); }
function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }
async function logChange(what, path, before, after) {
  var by = null; try { by = DB.user && DB.user.id ? await DB.user.id() : null; } catch (e) { }
  var id = uid(); var rec = { t: NOW(), by: by, what: what, path: path, before: before == null ? null : JSON.stringify(before), after: after == null ? null : JSON.stringify(after) };
  if (rec.before && rec.before.length > 120000) { rec.before = null; rec.big = 1; } if (rec.after && rec.after.length > 120000) rec.after = null;
  try { await DB.db.doc('log/' + id).set(rec); } catch (e) { console.warn('log failed', e); }
}
async function writeDoc(path, data, what) { // single write path for every admin change: logs before/after
  var cur = path.split('/'), col = cur[0], id = cur[1], before = (col === 's' ? DB.seasons : col === 'r' ? DB.races : {})[id] || null;
  var cas = null; if (col === 's' || col === 'r') { var f = col === 's' ? 'v' : 'upd'; cas = { f: f, v: before ? before[f] : null }; if (before && before[f] == null) cas = null; }
  if (data === null) await dbDel(path); else await dbSet(path, data, cas);
  await logChange(what, path, before, data);
}
async function undoLog(entry) {
  var cur = entry.path.split('/'), col = cur[0], id = cur[1], now = (col === 's' ? DB.seasons : DB.races)[id] || null;
  var before = entry.before ? JSON.parse(entry.before) : null;
  if (entry.part && now) { /* a partial entry only holds the parts that changed: put them back on the current copy */
    var whole = JSON.parse(JSON.stringify(now)), fld = col === 's' ? 'v' : 'upd', cas = now[fld] != null ? { f: fld, v: now[fld] } : null;
    (entry.keys || []).forEach(function (k) { if (before && k in before) whole[k] = before[k]; else delete whole[k]; });
    whole[fld] = fld === 'v' ? (+now.v || 0) + 1 : NOW();
    await dbSet(entry.path, whole, cas); await logChange('Undo: ' + entry.what, entry.path, now, whole); return;
  }
  if (entry.big && !before) throw new Error('This change was too large to keep an undo copy.');
  var f2 = col === 's' ? 'v' : 'upd', cas2 = (col === 's' || col === 'r') && now && now[f2] != null ? { f: f2, v: now[f2] } : null;
  if (before === null) await dbDel(entry.path); else { if (before && (col === 's' || col === 'r')) before[f2] = f2 === 'v' ? ((now && +now.v) || 0) + 1 : NOW(); /* the restored copy gets a newer token, so a stale editor cannot overwrite it */ await dbSet(entry.path, before, cas2); }
  await logChange('Undo: ' + entry.what, entry.path, now, before);
}

/* ===== entities: drivers, teams, circuits (baked dictionary + admin overrides) ===== */
var COL = { mercedes: '#27F4D2', ferrari: '#E80020', mclaren: '#FF8000', 'red-bull': '#3671C6', 'aston-martin': '#229971', alpine: '#FF87BC', williams: '#64C4FF', 'racing-bulls': '#6692FF', haas: '#B6BABD', audi: '#F50537', cadillac: '#8C9196', sauber: '#52E252', 'alfa-romeo': '#C92D4B', alphatauri: '#5E8FAA', renault: '#FFF500', lotus: '#FFB800', 'force-india': '#FF80C7', 'racing-point': '#F596C8' };
COL['toro-rosso'] = '#469BFF';
var PATTERN = { 'racing-bulls': 'stripe', haas: 'dots', cadillac: 'stripe', williams: 'none', audi: 'none', alpine: 'none' };
function hashCol(id) { var x = 0, i; for (i = 0; i < id.length; i++) x = (x * 31 + id.charCodeAt(i)) >>> 0; return 'hsl(' + (x % 360) + ' 38% 52%)'; }
function dbEntity(kind, id) { var best = null, y; for (y in DB.seasons) { var s = DB.seasons[y], l = s[kind]; if (l) for (var i = 0; i < l.length; i++) if (l[i].id === id) best = l[i]; } return best; }
function driverInfo(id) {
  var e = dbEntity('drivers', id), b = BAKED.dict && BAKED.dict.D[id];
  if (e) return { id: id, first: e.first || '', last: e.last || e.name || id, name: ((e.first || '') + ' ' + (e.last || e.name || id)).trim(), code: (e.code || '').toUpperCase(), num: e.number, nat: e.nat, photo: e.photo, dob: e.dob || (b && b[5]), career: b && b[6] };
  if (b) return { id: id, first: b[0], last: b[1], name: b[0] + ' ' + b[1], code: b[2], num: b[3], nat: b[4], dob: b[5], career: b[6] };
  return { id: id, first: '', last: id, name: id, code: id.slice(0, 3).toUpperCase(), num: null, nat: null };
}
function teamInfo(id, y) {
  var e = dbEntity('teams', id), b = BAKED.dict && BAKED.dict.C[id];
  var col = e && e.color || COL[id] || hashCol(id);
  if (e) return { id: id, name: e.name, full: e.name, nat: e.nat, color: col, logo: e.logo, pattern: e.pattern || PATTERN[id] || 'none', career: b && b[3], verified: false };
  if (b) return { id: id, name: b[0], full: b[1], nat: b[2], color: col, pattern: PATTERN[id] || 'none', career: b[3], verified: false };
  return { id: id, name: id, full: id, color: col, pattern: 'none' };
}
function circuitInfo(id) { var b = BAKED.dict && BAKED.dict.CI[id]; return b ? { id: id, name: b[0], place: b[1], ctry: b[2], lat: b[3], lon: b[4], tz: b[5] } : { id: id, name: id }; }
function flagCode(countryId) { var c = BAKED.dict && BAKED.dict.CT[countryId], a = c && c[0]; if (!a && countryId && countryId.length === 2) a = countryId; return a && /^[A-Za-z]{2}$/.test(a) ? a.toLowerCase() : null; }
/* flat SVG flags (flag-icons, MIT) served from flags/xx.svg; an unknown country gets an empty placeholder of the same size */
function flagEl(countryId, w) { var k = flagCode(countryId), width = w || 24, hgt = Math.round(width * 3 / 4); if (!k) return h('span', { class: 'flag-img none', style: 'width:' + width + 'px;height:' + hgt + 'px' }); var im = h('img', { class: 'flag-img', src: 'flags/' + k + '.svg', alt: '', width: width, height: hgt, loading: 'lazy', decoding: 'async', style: 'width:' + width + 'px;height:' + hgt + 'px' }); im.onerror = function () { im.className = 'flag-img none'; im.removeAttribute('src'); }; return im; }
function countryName(id) { var c = BAKED.dict && BAKED.dict.CT[id]; return c ? c[1] : (id || ''); }
function teamBar(id) { var t = teamInfo(id), s = 'background:' + t.color; if (t.pattern === 'stripe') s = 'background:repeating-linear-gradient(135deg,' + t.color + ' 0 3px,#fff 3px 5px)'; else if (t.pattern === 'dots') s = 'background:radial-gradient(#0008 1.2px,' + t.color + ' 1.5px) 0 0/4px 4px'; return h('span', { class: 'bar', style: s, 'aria-hidden': 'true' }); }
function tcol(id) { return teamInfo(id).color; }

/* ===== seasons (baked + admin) normalised ===== */
var DEFAULT_RULES = { race: [25, 18, 15, 12, 10, 8, 6, 4, 2, 1], sprint: [8, 7, 6, 5, 4, 3, 2, 1], flPoint: false, shortFactor: 0.5 };
function newestYear() { var y = BAKED.last, k; for (k in DB.seasons) if (+k > y) y = +k; return y; }
function isEditable(y) { return y >= FIRST_EDITABLE; }
var SC = {};
function getSeason(y) {
  if (isEditable(y)) { if (!DB.seasons[y]) return null; var key = y + ':' + JSON.stringify([DB.seasons[y].v, Object.keys(DB.races).length, DB.asOf]); if (SC[y] && SC[y].key === key) return SC[y].s; var s = buildDbSeason(y); SC[y] = { key: key, s: s }; return s; }
  var b = BAKED.seasons[y]; if (!b) return null; if (SC[y]) return SC[y].s;
  var s2 = { y: y, editable: false, source: 'baked', rules: DEFAULT_RULES, races: b.cal.map(function (r) { var c = circuitInfo(r.c); return { n: r.n, id: r.gp, name: r.name, short: r.short, c: r.c, circuit: c, ctry: r.ctry, d: r.d, s: r.s, fmt: r.fmt, res: r.res || {}, fl: r.fl || null, laps: r.laps, key: y + '_' + pad(r.n) }; }), fd: b.fd, fc: b.fc, testing: [] };
  s2.hasConstructors = !!b.fc; SC[y] = { s: s2 }; return s2;
}
function buildDbSeason(y) {
  var d = DB.seasons[y], races = (d.cal || []).slice().sort(function (a, b) { return a.n - b.n; }).map(function (r) {
    var rd = DB.races[y + '_' + pad(r.n)] || {}, c = r.circuit || {};
    return { n: r.n, id: r.id || r.name, name: r.name, short: r.name, c: r.circuitId || (c.name || '').toLowerCase(), circuit: { name: c.name || r.name, place: c.place || '', ctry: r.ctry, lat: c.lat, lon: c.lon, tz: c.tz }, ctry: r.ctry, d: (r.sessions && r.sessions.r || '').slice(0, 10), s: r.sessions || {}, fmt: r.format === 'sprint' ? 'sprint' : 'normal', res: rd.res || {}, fl: rd.fl || null, pole: rd.pole || null, short_race: !!rd.short, prov: !!r.prov, laps: r.laps, key: y + '_' + pad(r.n) };
  });
  return { y: y, editable: true, source: 'database', rules: Object.assign({}, DEFAULT_RULES, d.rules || {}), races: races, fd: null, fc: null, hasConstructors: true, testing: d.testing || [], doc: d, teams: d.teams || [], drivers: d.drivers || [] };
}
function rowsPoints(season, race, kind, row) {
  var pos = row[0]; if (typeof pos !== 'number') return 0;
  if (!season.editable) return row[5] || 0;
  var R = season.rules, p = 0;
  if (kind === 'r') { p = R.race[pos - 1] || 0; if (R.flPoint && race.fl === row[1] && pos <= 10) p += 1; if (race.short_race) p = p * (R.shortFactor == null ? 0.5 : R.shortFactor); }
  else p = R.sprint[pos - 1] || 0; return p;
}
function seasonRoster(season) { // [{id,team,num}] most recent team per driver
  var m = {}, ord = [];
  if (season.editable) { (season.drivers || []).forEach(function (d) { if (d.active === false) return; m[d.id] = { id: d.id, team: d.team, num: d.number }; ord.push(d.id); }); return ord.map(function (i) { return m[i]; }); }
  season.races.forEach(function (r) { ['q', 'r', 'sp', 'sq'].forEach(function (k) { (r.res[k] || []).forEach(function (x) { var did = x[1], num = k === 'r' ? x[8] : k === 'q' || k === 'sq' ? x[7] : x[5]; if (!m[did]) { m[did] = { id: did, team: x[2], num: num }; ord.push(did); } else if (k === 'r' || k === 'q') { m[did].team = x[2]; if (num != null) m[did].num = num; } }); }); });
  return ord.map(function (i) { return m[i]; });
}
function lastName(id) { return driverInfo(id).last.toLowerCase(); }
function cmpCounts(a, b) { var n = Math.max(a.length, b.length), i; for (i = 0; i < n; i++) { var x = a[i] || 0, y = b[i] || 0; if (x !== y) return y - x; } return 0; }
/* Standings: points, then FIA countback (most wins, then 2nds, 3rds ...), then alphabetical (driver last name / team name). Never insertion order. */
function computeStandings(season, upto) {
  var roster = seasonRoster(season), D = {}, T = {}, i;
  function dEnt(id, team) { return D[id] || (D[id] = { id: id, team: team, pts: 0, calc: 0, counts: [], res: {}, spres: {}, wins: 0, podiums: 0, dnf: 0, starts: 0, poles: 0, fl: 0 }); }
  function tEnt(id) { return T[id] || (T[id] = { id: id, pts: 0, calc: 0, counts: [], res: {}, wins: 0, podiums: 0 }); }
  roster.forEach(function (r) { dEnt(r.id, r.team); tEnt(r.team); });
  var done = 0;
  season.races.forEach(function (race) {
    if (upto != null && race.n > upto) return; var rr = race.res.r, sp = race.res.sp;
    if (rr && rr.length) done++;
    (rr || []).forEach(function (row) { var d = dEnt(row[1], row[2]), t = tEnt(row[2]); d.team = row[2]; var p = rowsPoints(season, race, 'r', row); d.calc += p; t.calc += p; t.res[race.n] = (t.res[race.n] || 0) + p; d.res[race.n] = row;
      if (typeof row[0] === 'number') { d.counts[row[0] - 1] = (d.counts[row[0] - 1] || 0) + 1; t.counts[row[0] - 1] = (t.counts[row[0] - 1] || 0) + 1; if (row[0] === 1) { d.wins++; t.wins++; } if (row[0] <= 3) { d.podiums++; t.podiums++; } } else if (row[0] === 'DNF' || row[0] === 'NC') d.dnf++;
      if (!NOSTART[row[0]]) d.starts++; });
    (sp || []).forEach(function (row) { var d = dEnt(row[1], row[2]), t = tEnt(row[2]); var p = rowsPoints(season, race, 'sp', row); d.calc += p; t.calc += p; t.res[race.n] = (t.res[race.n] || 0) + p; d.spres[race.n] = row; });
    (race.res.q || []).forEach(function (row) { if (row[0] === 1) dEnt(row[1], row[2]).poles++; });
    if (race.fl && race.res.r && race.res.r.length) dEnt(race.fl, '').fl++;
  });
  var full = upto == null, offD = {}, offT = {};
  if (full && season.fd) season.fd.forEach(function (x) { offD[x[1]] = x; }); if (full && season.fc) season.fc.forEach(function (x) { offT[x[1]] = x; });
  var dl = Object.keys(D).map(function (k) { var d = D[k]; d.pts = (full && offD[k]) ? offD[k][2] : d.calc; d.dagger = full && offD[k] && Math.abs(offD[k][2] - d.calc) > 0.001; return d; });
  var tl = Object.keys(T).map(function (k) { var t = T[k]; t.pts = (full && offT[k]) ? offT[k][2] : t.calc; t.dagger = full && offT[k] && Math.abs(offT[k][2] - t.calc) > 0.001; return t; });
  dl = dl.filter(function (d) { return d.team || d.pts || d.starts; });
  dl.sort(function (a, b) { return (b.pts - a.pts) || cmpCounts(a.counts, b.counts) || lastName(a.id).localeCompare(lastName(b.id)) || driverInfo(a.id).first.localeCompare(driverInfo(b.id).first); });
  tl.sort(function (a, b) { return (b.pts - a.pts) || cmpCounts(a.counts, b.counts) || teamInfo(a.id).name.localeCompare(teamInfo(b.id).name); });
  dl.forEach(function (d, k) { d.rank = k + 1; }); tl.forEach(function (t, k) { t.rank = k + 1; });
  return { drivers: dl, teams: tl, done: done, byD: D, byT: T };
}
function selfCheck(season) { // independent re-sum of every points row; compare with the table
  var st = computeStandings(season), sumD = {}, sumT = {}, bad = [], dag = 0, tot = 0;
  season.races.forEach(function (race) { [['r', race.res.r], ['sp', race.res.sp]].forEach(function (kr) { (kr[1] || []).forEach(function (row) { var p = rowsPoints(season, race, kr[0], row); sumD[row[1]] = (sumD[row[1]] || 0) + p; sumT[row[2]] = (sumT[row[2]] || 0) + p; }); }); });
  st.drivers.forEach(function (d) { tot++; var s = sumD[d.id] || 0; if (Math.abs(s - d.pts) > 0.001) { if (d.dagger) dag++; else bad.push(driverInfo(d.id).code + ' ' + s + ' vs ' + d.pts); } });
  st.teams.forEach(function (t) { var s = sumT[t.id] || 0; if (Math.abs(s - t.pts) > 0.001 && !t.dagger) bad.push(teamInfo(t.id).name + ' ' + s + ' vs ' + t.pts); });
  var tp = 0, dp = 0; st.drivers.forEach(function (d) { dp += d.pts; }); st.teams.forEach(function (t) { tp += t.pts; });
  return { ok: bad.length === 0, bad: bad, dagger: dag, drivers: tot, teamSumEqDriverSum: Math.abs(tp - dp) < 0.01 || !season.hasConstructors || dag > 0 };
}
/* ===== race helpers ===== */
function raceStart(race) { return isoMs(race.s.r); }
function sessionList(race) { var order = race.fmt === 'sprint' ? ['fp1', 'sq', 'sp', 'q', 'r'] : ['fp1', 'fp2', 'fp3', 'q', 'r'], out = []; order.forEach(function (k) { if (race.s[k] && race.s[k].length > 10) out.push({ k: k, t: isoMs(race.s[k]) }); }); out.sort(function (a, b) { return a.t - b.t; }); return out; }
function sessStatus(race, s, now) { var has = race.res[s.k] && race.res[s.k].length; if (has) return 'done'; if (now < s.t) return 'upcoming'; if (now < s.t + SESS_DUR[s.k] * 60000) return 'live'; return s.k === 'r' ? 'awaiting' : 'done'; }
function nextRace(season) { for (var i = 0; i < season.races.length; i++) { var r = season.races[i]; if (!(r.res.r && r.res.r.length)) return r; } return null; }
function lastRace(season) { var l = null; season.races.forEach(function (r) { if (r.res.r && r.res.r.length) l = r; }); return l; }
function weekStart(race) { var t = raceStart(race); if (t == null) return null; var d = new Date(t); d.setHours(0, 0, 0, 0); var dow = (d.getDay() + 6) % 7; d.setDate(d.getDate() - dow); return d.getTime(); }
/* ===== climate estimate (typical race-month conditions; approximate, labelled in the UI) ===== */
var CLIM = { melbourne: [22, 25], shanghai: [16, 30], suzuka: [16, 35], miami: [29, 40], montreal: [20, 30], monaco: [22, 15], catalunya: [24, 15], spielberg: [22, 40], silverstone: [20, 35], 'spa-francorchamps': [20, 45], hungaroring: [27, 20], zandvoort: [20, 30], monza: [24, 20], madring: [25, 10], baku: [27, 5], sepang: [31, 60], 'marina-bay': [31, 60], austin: [25, 15], 'mexico-city': [22, 25], interlagos: [25, 45], 'las-vegas': [15, 3], lusail: [28, 2], 'yas-marina': [27, 1] };
function weatherFor(race, key) {
  var w = DB.weather[race.key], t = isoMs(race.s[key]); var days = t ? (t - NOW()) / 86400000 : 99;
  if (w && w.hours && t) { var best = null, bd = 1e18; w.hours.forEach(function (x) { var dd = Math.abs(isoMs(x.t) - t); if (dd < bd) { bd = dd; best = x; } }); if (best && bd <= 3 * 3600000) return { kind: 'forecast', temp: best.temp, rain: best.pp, wind: best.wind, cloud: best.cloud, at: w.at, source: w.source || 'forecast' }; }
  var c = CLIM[race.c]; if (days > 16 && t) return { kind: 'opens', opens: t - 16 * 86400000, temp: c && c[0], rain: c && c[1] };
  return c ? { kind: 'climate', temp: c[0], rain: c[1] } : { kind: 'none' };
}
function wxIcon(w) { if (!w || w.rain == null) return '—'; return w.rain >= 50 ? '\u{1F327}' : w.rain >= 25 ? '\u{1F326}' : (w.cloud != null && w.cloud > 70) ? '☁' : '☀'; }
