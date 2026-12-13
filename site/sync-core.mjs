// Pit Wall sync core. One module, two callers:
//   - sync/sync.mjs (GitHub Action, service key) and
//   - the Admin screen of the page ("Update now", the signed-in admin's own session).
// It fills in, for every season you manage (2027 onwards):
//   calendar + session times (Jolpica), teams + drivers (Jolpica / OpenF1), pre-season testing (OpenF1),
//   results (Jolpica) and weather (Open-Meteo). Nothing here deletes anything you entered.
// The caller passes `io`: { get(col) -> [{path,data}], put(path,data), fetch(url) -> Response, sleep(ms), say(line), by, now() }.
let IO = null, DRY = false, OVERWRITE = false, LOG = [], WRITES = 0;
const FIRST_EDITABLE = 2027, pad = n => String(n).padStart(2, '0');
const NOW = () => (IO && IO.now ? IO.now() : Date.now()), sleep = ms => IO.sleep(ms);
function say(...a) { const l = a.join(' '); LOG.push(l); if (IO && IO.say) IO.say(l); }
function warnx(...a) { const l = '! ' + a.join(' '); LOG.push(l); if (IO && IO.say) IO.say(l); }
const dbGet = col => IO.get(col);
async function dbPut(path, data) { if (DRY) { say('[dry] write', path); return; } await IO.put(path, data); if (!/^(log\/|w\/_status)/.test(path)) WRITES++; }
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
async function logChange(what, path, before, after) {
  // A season or result that changed only in a few top-level parts is logged as just those parts (`keys`), which keeps the log small; undo puts those parts back.
  if (before && after && typeof before === 'object' && typeof after === 'object' && /^[sr]\//.test(path)) {
    const keys = [...new Set([...Object.keys(before), ...Object.keys(after)])].filter(k => k !== 'v' && k !== 'upd' && !same(before[k], after[k]));
    if (keys.length && keys.length < Object.keys(after).length - 1) {
      const pick = o => { const r = {}; for (const k of keys) if (k in o) r[k] = o[k]; return JSON.stringify(r); };
      const id = NOW().toString(36) + Math.random().toString(36).slice(2, 6);
      await dbPut('log/' + id, { t: NOW(), by: IO.by || 'sync', what, path, before: pick(before), after: pick(after), keys, part: 1 }); return;
    }
  }
  const id = NOW().toString(36) + Math.random().toString(36).slice(2, 6), B = before == null ? null : JSON.stringify(before), A = after == null ? null : JSON.stringify(after);
  await dbPut('log/' + id, { t: NOW(), by: IO.by || 'sync', what, path, before: B && B.length > 120000 ? null : B, after: A && A.length > 120000 ? null : A, big: B && B.length > 120000 ? 1 : undefined });
}
async function getJson(url, retry = 1) {
  const r = await IO.fetch(url);
  if (r.status === 429 && retry > 0) { await sleep(2500); return getJson(url, retry - 1); }
  if (!r.ok) { if (r.status === 404) return null; throw new Error(url + ' -> ' + r.status); }
  return r.json();
}

/* Safe season writes: a season is written only if nobody changed it since it was read (compare-and-set on its version number).
   On a conflict the season is read again and the change is made again on the fresh copy, so an edit made in Admin while a sync runs is never lost.
   mutate(doc) changes the copy and returns true when it changed something. */
const clone = x => JSON.parse(JSON.stringify(x));
/* Checks a season document and lists what is wrong with it. A sync never writes a season that has *more* problems than it had before. */
const STAMP = /^\d{4}-\d\d-\d\dT\d\d:\d\dZ$/, HEX = /^#[0-9a-fA-F]{6}$/;
export function sanity(doc) {
  const e = [], dup = (arr, f, what) => { const u = new Set(); for (const x of arr || []) { const k = f(x); if (u.has(k)) e.push(`duplicate ${what} ${k}`); u.add(k); } };
  dup(doc.teams, t => t.id, 'team'); dup(doc.drivers, d => d.id, 'driver'); dup(doc.cal, r => r.n, 'round'); dup(doc.cal, r => r.id, 'race id');
  for (const t of doc.teams || []) if (t.color && !HEX.test(t.color)) e.push(`team ${t.id}: colour ${t.color}`);
  const tids = new Set((doc.teams || []).map(t => t.id)), per = {};
  for (const d of doc.drivers || []) {
    if (d.team && !tids.has(d.team)) e.push(`driver ${d.id}: unknown team ${d.team}`);
    if (d.number != null && !Number.isInteger(d.number)) e.push(`driver ${d.id}: number ${d.number}`);
    if (d.active !== false && d.team) per[d.team] = (per[d.team] || 0) + 1;
  }
  for (const [t, n] of Object.entries(per)) if (n > 3) e.push(`team ${t}: ${n} active drivers`);
  for (const r of doc.cal || []) {
    let last = -Infinity;
    for (const k of ['fp1', 'fp2', 'fp3', 'sq', 'sp', 'q', 'r']) { const v = r.sessions && r.sessions[k]; if (!v) continue; if (!STAMP.test(v)) { e.push(`round ${r.n} ${k}: bad time ${v}`); continue; } const t = Date.parse(v); if (t < last) e.push(`round ${r.n}: ${k} is before an earlier session`); last = Math.max(last, t); }
  }
  for (const t of doc.testing || []) if (t.start && t.end && String(t.start) >= String(t.end)) e.push(`testing ${t.label}: start is not before end`);
  return e;
}
async function readSeason(y) { return IO.getOne ? IO.getOne('s/' + y) : ((await dbGet('s')).map(d => d.data).find(x => x && x.y === y) || null); }
async function updateSeason(y, what, mutate, base) {
  for (let attempt = 0; attempt < 4; attempt++) {
    const cur = attempt === 0 && base ? base : await readSeason(y); if (!cur) return null;
    const doc = clone(cur); if (!(await mutate(doc))) return cur;
    const was = new Set(sanity(cur)), fresh = sanity(doc).filter(m => !was.has(m));
    if (fresh.length) { warnx(`${y}: not written (${what}): ${fresh.slice(0, 4).join('; ')}`); return cur; }
    doc.v = (cur.v || 0) + 1; doc.upd = NOW();
    if (DRY) { say('[dry] write s/' + y); return doc; }
    if (await IO.putIf('s/' + y, doc, cur.v == null ? undefined : cur.v, 'v')) { WRITES++; await logChange(what, 's/' + y, cur, doc); return doc; }
    warnx(`${y} was changed while the sync ran (attempt ${attempt + 1}), reading it again`); await sleep(600);
  }
  throw new Error(`season ${y} kept changing, will try again next run`);
}
const ms = s => s ? Date.parse(s) : NaN;
const DUR = { fp1: 60, fp2: 60, fp3: 60, sq: 45, sp: 40, q: 70, r: 130 }; // minutes after start before we look for results

/* ---------- calendar (schedule and session times) ---------- */
const slug = t => String(t).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const COUNTRY = { Australia: 'au', Austria: 'at', Azerbaijan: 'az', Bahrain: 'bh', Belgium: 'be', Brazil: 'br', Canada: 'ca', China: 'cn', France: 'fr', Germany: 'de', Hungary: 'hu', Italy: 'it', Japan: 'jp', Mexico: 'mx', Monaco: 'mc', Netherlands: 'nl', Portugal: 'pt', Qatar: 'qa', 'Saudi Arabia': 'sa', Singapore: 'sg', Spain: 'es', Turkey: 'tr', UAE: 'ae', 'United Arab Emirates': 'ae', UK: 'gb', 'United Kingdom': 'gb', USA: 'us', 'United States': 'us', Argentina: 'ar', Korea: 'kr', Malaysia: 'my', Morocco: 'ma', Russia: 'ru', 'South Africa': 'za', Thailand: 'th', Uruguay: 'uy', Chile: 'cl', Colombia: 'co', Denmark: 'dk', Sweden: 'se', Finland: 'fi', Poland: 'pl', Ireland: 'ie', India: 'in', Indonesia: 'id' };
const stamp = x => x && x.date && x.time ? `${x.date}T${x.time.slice(0, 5)}Z` : null; // Jolpica gives UTC times like 13:00:00Z
const SRC = { fp1: 'FirstPractice', fp2: 'SecondPractice', fp3: 'ThirdPractice', sq: 'SprintQualifying', sp: 'Sprint', q: 'Qualifying' };
async function zoneOf(lat, lon) { try { const j = await getJson(`https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m&timezone=auto`); return j && j.timezone && j.timezone !== 'GMT' ? j.timezone : 'UTC'; } catch { return 'UTC'; } }
const iso16 = t => new Date(Date.parse(t)).toISOString().slice(0, 16) + 'Z';
const OF1_SESSION = { 'Practice 1': 'fp1', 'Practice 2': 'fp2', 'Practice 3': 'fp3', 'Sprint Qualifying': 'sq', 'Sprint Shootout': 'sq', Sprint: 'sp', Qualifying: 'q', Race: 'r' };
// Both sources give the same normal form: { n, name, circuitName, place, ctry, countryName, lat, lon, sessions, format }.
async function calendarJolpica(y) {
  const j = await getJson(`https://api.jolpi.ca/ergast/f1/${y}.json?limit=100`), races = j && j.MRData && j.MRData.RaceTable && j.MRData.RaceTable.Races || [];
  return races.map(r => { const c = r.Circuit || {}, loc = c.Location || {}, sessions = {};
    for (const [k, f] of Object.entries(SRC)) { const t = stamp(r[f === 'SprintQualifying' && !r.SprintQualifying ? 'SprintShootout' : f]); if (t) sessions[k] = t; }
    const rt = stamp(r); if (rt) sessions.r = rt;
    return { n: +r.round, name: r.raceName, circuitName: c.circuitName || r.raceName, place: loc.locality || '', ctry: COUNTRY[loc.country] || '', countryName: loc.country, lat: loc.lat == null ? null : +loc.lat, lon: loc.long == null ? null : +loc.long, sessions, format: r.Sprint ? 'sprint' : 'normal' }; });
}
// OpenF1 publishes the schedule (testing, every session of every weekend) before Jolpica has it. It has no coordinates: those come from the geocoder when a round is new.
async function calendarOpenF1(y) {
  await sleep(400); const meets = await getJson(`https://api.openf1.org/v1/meetings?year=${y}`); if (!meets || !meets.length) return [];
  await sleep(400); const ses = await getJson(`https://api.openf1.org/v1/sessions?year=${y}`) || [];
  const races = meets.filter(m => !m.is_cancelled && !/test|shakedown/i.test(m.meeting_name || '') && !/test/i.test(m.meeting_official_name || '')).sort((a, b) => Date.parse(a.date_start) - Date.parse(b.date_start));
  return races.map((m, i) => { const sessions = {}; ses.filter(x => x.meeting_key === m.meeting_key && !x.is_cancelled).forEach(x => { const k = OF1_SESSION[x.session_name]; if (k) sessions[k] = iso16(x.date_start); });
    return { n: i + 1, name: m.meeting_name, circuitName: m.circuit_short_name || m.meeting_name, place: m.location || '', ctry: COUNTRY[m.country_name] || IOC[m.country_code] || '', countryName: m.country_name, lat: null, lon: null, sessions, format: sessions.sp ? 'sprint' : 'normal', query: [m.location, m.circuit_short_name, m.country_name] }; });
}
/* Known circuits (site/circuits.json, taken from the built-in history): exact coordinates and time zone, so the geocoder is only a fallback for a circuit that is really new. */
let CIRCUITS = null;
async function knownCircuit(r) {
  if (CIRCUITS === null) { try { CIRCUITS = IO.loadJson ? await IO.loadJson('circuits.json') : []; } catch (e) { CIRCUITS = []; warnx('circuits.json not loaded:', e.message); } }
  const names = [r.circuitName, r.place].filter(Boolean).map(norm), ids = [r.circuitName, r.place].filter(Boolean).map(slug);
  return (CIRCUITS || []).find(c => ids.includes(c.id) || names.includes(norm(c.name)) || names.includes(norm(c.place)) || names.some(n => n.length > 5 && (norm(c.name).includes(n) || n.includes(norm(c.name))))) || null;
}
async function geocode(r) {
  for (const q of (r.query || [r.place, r.circuitName]).filter(Boolean)) { try { await sleep(300); const j = await getJson(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(q)}&count=5&language=en&format=json`), hits = j && j.results || []; const hit = hits.find(x => r.ctry && (x.country_code || '').toLowerCase() === r.ctry) || (r.ctry ? null : hits[0]); if (hit) return { lat: hit.latitude, lon: hit.longitude, tz: hit.timezone || 'UTC' }; } catch (e) { /* try the next name */ } }
  return null;
}
async function fetchCalendar(y) { let races = []; try { races = await calendarJolpica(y); } catch (e) { warnx('calendar', y, 'Jolpica:', e.message); } if (races.length) return { src: 'Jolpica', races }; try { races = await calendarOpenF1(y); } catch (e) { warnx('calendar', y, 'OpenF1:', e.message); } return { src: 'OpenF1', races }; }
const sameRace = (rec, r) => norm(rec.name) === norm(r.name) || (rec.circuit && rec.circuit.place && norm(rec.circuit.place) === norm(r.place)) || (rec.circuit && rec.circuit.lat != null && r.lat != null && Math.abs(rec.circuit.lat - r.lat) < 0.3 && Math.abs(rec.circuit.lon - r.lon) < 0.3) || (rec.circuitId && rec.circuitId === slug(r.circuitName));
async function syncCalendar(seasons) {
  const have = new Set(seasons.map(s => s.y)), last = Math.max(...seasons.map(s => s.y), FIRST_EDITABLE - 1);
  // Start the next year automatically when its calendar is out: copy teams, drivers and rules from the latest season you manage.
  if (seasons.length) { const prev = seasons.find(s => s.y === last), ny = last + 1; if (prev && !have.has(ny)) { try { const c = await fetchCalendar(ny); if (c.races.length) { const doc = { y: ny, teams: clone(prev.teams || []), drivers: clone(prev.drivers || []), cal: [], testing: [], rules: clone(prev.rules || {}), v: 1, upd: NOW() }; if (DRY) say('[dry] start', ny); else if (await IO.putIf('s/' + ny, doc, null, 'v')) { WRITES++; await logChange(`Sync: started ${ny} from ${last}`, 's/' + ny, null, doc); say('calendar: started', ny); seasons.push(doc); } } } catch (e) { warnx('calendar start', ny, e.message); } } }
  for (const s of seasons) {
    let c; try { await sleep(400); c = await fetchCalendar(s.y); } catch (e) { warnx('calendar', s.y, e.message); continue; }
    if (!c.races.length) { say('calendar', s.y, ': not published yet (Jolpica and OpenF1 have no rounds)'); continue; }
    const out = await updateSeason(s.y, `Sync: ${s.y} calendar and session times from ${c.src}`, async doc => {
      const before = JSON.stringify((doc.cal || []).slice().sort((a, b) => a.n - b.n)), cal = doc.cal = doc.cal || [], seen = new Set();
      for (const r of c.races) {
        seen.add(r.n); let rec = cal.find(x => x.n === r.n);
        if (rec && rec.lock) continue; // you locked this round: the sync leaves it alone
        if (rec && !sameRace(rec, r)) { // the order changed: only replace a round that has not been raced yet
          const when = rec.sessions && rec.sessions.r ? Date.parse(rec.sessions.r) : Infinity;
          if (when > NOW()) { warnx(`calendar ${s.y} round ${r.n}: was ${rec.name}, now ${r.name}. Replaced (names and laps you set for the old round are gone).`); cal.splice(cal.indexOf(rec), 1); rec = null; }
          else { warnx(`calendar ${s.y} round ${r.n}: the source says ${r.name} but ${rec.name} has already been raced. Left as is.`); continue; }
        }
        if (!rec) {
          const kc = await knownCircuit(r);
          let g = kc ? { lat: kc.lat, lon: kc.lon, tz: kc.tz } : r.lat != null && r.lon != null ? { lat: r.lat, lon: r.lon, tz: await zoneOf(r.lat, r.lon) } : await geocode(r);
          if (!g) warnx(`calendar ${s.y} round ${r.n} (${r.name}): no coordinates found, so no weather. Set them under Admin > Calendar.`);
          if (!r.ctry) warnx(`calendar ${s.y} round ${r.n} (${r.name}): unknown country "${r.countryName}", set it under Admin > Calendar.`);
          rec = { n: r.n, id: slug(r.name), name: r.name, circuitId: slug(r.circuitName), circuit: { name: r.circuitName, place: r.place, lat: g ? g.lat : null, lon: g ? g.lon : null, tz: g ? g.tz : 'UTC' }, ctry: r.ctry, tz: g ? g.tz : 'UTC', format: r.format, sessions: {}, laps: null }; cal.push(rec);
        }
        rec.format = r.format; rec.sessions = { ...(rec.sessions || {}) };
        for (const k of ['fp1', 'fp2', 'fp3', 'sq', 'sp']) if (!r.sessions[k]) delete rec.sessions[k]; // a session that no longer exists on this weekend format
        Object.assign(rec.sessions, r.sessions); // official times win; everything else (names, laps, circuit details you edited) stays as it is
        if (c.src === 'OpenF1') rec.prov = true; else delete rec.prov; // OpenF1's schedule is provisional until Jolpica lists the season
        rec.circuit = rec.circuit || {}; const kc2 = await knownCircuit(r); // a round made earlier from the geocoder gets the exact coordinates once
        if (kc2 && (rec.circuit.lat == null || Math.abs(rec.circuit.lat - kc2.lat) > 0.02 || Math.abs(rec.circuit.lon - kc2.lon) > 0.02)) { rec.circuit.lat = kc2.lat; rec.circuit.lon = kc2.lon; if (!rec.circuit.tz || rec.circuit.tz === 'UTC') rec.circuit.tz = kc2.tz; if (!rec.tz || rec.tz === 'UTC') rec.tz = kc2.tz; }
        if (rec.circuit.lat == null && r.lat != null) { rec.circuit.lat = r.lat; rec.circuit.lon = r.lon; }
        if (!rec.ctry && r.ctry) rec.ctry = r.ctry;
        if (!rec.circuit.tz && !rec.tz && rec.circuit.lat != null) { rec.tz = rec.circuit.tz = await zoneOf(rec.circuit.lat, rec.circuit.lon); }
      }
      for (const r of cal) if (!seen.has(r.n)) warnx(`calendar ${s.y}: round ${r.n} (${r.name}) is not in the ${c.src} calendar any more. Left as is; remove it under Admin > Calendar if it was cancelled.`);
      cal.sort((a, b) => a.n - b.n); return JSON.stringify(cal) !== before;
    }, s);
    if (out && out !== s) { Object.assign(s, out); say('calendar', s.y, ': updated from', c.src + ',', (out.cal || []).length, 'rounds'); } else say('calendar', s.y, ': up to date (' + c.src + ')');
  }
}

/* ---------- weather ---------- */
async function syncWeather(seasons, weatherDocs) {
  for (const s of seasons) for (const race of s.cal || []) {
    const key = `${s.y}_${pad(race.n)}`, c = race.circuit || {}, sess = race.sessions || {};
    if (c.lat == null || c.lon == null) continue;
    const upcoming = Object.entries(sess).filter(([k, t]) => t && t.length > 10 && ms(t) > NOW() - 3600e3 && ms(t) < NOW() + 15.5 * 864e5);
    if (!upcoming.length) continue;
    try {
      const u = `https://api.open-meteo.com/v1/forecast?latitude=${c.lat}&longitude=${c.lon}&hourly=temperature_2m,precipitation_probability,wind_speed_10m,cloud_cover&forecast_days=16&timezone=UTC&wind_speed_unit=kmh`;
      const j = await getJson(u); if (!j || !j.hourly) continue; const hr = j.hourly, times = hr.time.map(t => Date.parse(t + 'Z'));
      const hours = upcoming.map(([k, t]) => { let bi = 0, bd = 1e18; times.forEach((x, i) => { const d = Math.abs(x - ms(t)); if (d < bd) { bd = d; bi = i; } });
        return { k, t, temp: hr.temperature_2m[bi] == null ? null : Math.round(hr.temperature_2m[bi]), pp: hr.precipitation_probability[bi] == null ? null : hr.precipitation_probability[bi], wind: hr.wind_speed_10m[bi], cloud: hr.cloud_cover[bi] }; });
      const doc = { at: NOW(), source: 'Open-Meteo', hours };
      await dbPut('w/' + key, doc); say('weather', key, hours.map(h => `${h.k}:${h.temp}C/${h.pp}%`).join(' '));
    } catch (e) { warnx('weather', key, e.message); }
    await sleep(300);
  }
}

/* ---------- results ---------- */
const lapMs = t => { if (!t) return null; const m = /^(?:(\d+):)?(\d+)\.(\d{1,3})$/.exec(t.trim()); if (!m) return null; return (+(m[1] || 0)) * 60000 + (+m[2]) * 1000 + +m[3].padEnd(3, '0'); };
const norm = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z]/g, '');
function finder(roster) {
  const byCode = {}, byLast = {}, byNum = {}; roster.forEach(d => { byCode[(d.code || '').toUpperCase()] = d; byLast[norm(d.last)] = d; if (d.number != null) byNum[d.number] = d; });
  return e => byCode[(e.Driver.code || '').toUpperCase()] || byLast[norm(e.Driver.familyName)] || null;
}
const statusOf = st => /^(Finished|\+\d+ Laps?|Lapped)$/i.test(st) ? 'FIN' : /disqualif/i.test(st) ? 'DSQ' : /did not start|withdrew/i.test(st) ? 'DNS' : 'DNF';
function raceRows(list, find, warn) {
  const out = []; let pos = 0, fl = null; const fin = [], rest = [];
  list.forEach(e => { const d = find(e); if (!d) { warn(e.Driver.code || e.Driver.familyName); return; } const st = statusOf(e.status); (st === 'FIN' ? fin : rest).push({ e, d, st }); if (e.FastestLap && e.FastestLap.rank === '1') fl = d.id; });
  fin.concat(rest).forEach(({ e, d, st }) => { const p = st === 'FIN' ? ++pos : st, g = e.grid === undefined ? null : +e.grid; out.push([p, d.id, d.team || '', Number.isFinite(g) ? g : null, e.laps ? +e.laps : null, null, null, st === 'FIN' ? null : e.status, d.number]); });
  return { rows: out, fl };
}
function qualiRows(list, find, warn) {
  const out = []; list.forEach(e => { const d = find(e); if (!d) { warn(e.Driver.code || e.Driver.familyName); return; } out.push([+e.position, d.id, d.team || '', null, null, null, lapMs(e.Q3) || lapMs(e.Q2) || lapMs(e.Q1), d.number]); });
  return out.sort((a, b) => a[0] - b[0]).map((r, i) => (r[0] = i + 1, r));
}
async function writeResult(key, y, n, got, todo, base, what) { // fills only what is still empty at write time; never replaces a result entered meanwhile
  for (let attempt = 0; attempt < 3; attempt++) {
    const fresh = attempt === 0 ? base : (IO.getOne ? await IO.getOne('r/' + key) : null), doc = fresh ? clone(fresh) : { y, n, res: {} }; doc.res = doc.res || {}; let any = false;
    for (const k of todo) if (got[k] && got[k].length && (OVERWRITE || !(doc.res[k] && doc.res[k].length))) { doc.res[k] = got[k]; any = true; }
    if (!any) return false; doc.upd = NOW();
    if (DRY) { say('[dry] write r/' + key); return true; }
    if (await IO.putIf('r/' + key, doc, fresh ? fresh.upd : null, 'upd')) { WRITES++; await logChange(what, 'r/' + key, fresh, doc); return true; }
    warnx(`results ${key} changed while the sync ran, checking again`); await sleep(600);
  }
  return false;
}
async function syncResults(seasons, raceDocs) {
  const byKey = Object.fromEntries(raceDocs.map(d => [d.path.slice(2), d.data]));
  for (const s of seasons) {
    const find = finder(s.drivers || []);
    for (const race of s.cal || []) {
      const key = `${s.y}_${pad(race.n)}`, sess = race.sessions || {}, cur = byKey[key] ? JSON.parse(JSON.stringify(byKey[key])) : { y: s.y, n: race.n, res: {} }; cur.res = cur.res || {};
      const due = k => sess[k] && sess[k].length > 10 && NOW() > ms(sess[k]) + DUR[k] * 60000 && (OVERWRITE || !(cur.res[k] && cur.res[k].length));
      const todo = ['q', 'r'].concat(race.format === 'sprint' ? ['sp'] : []).filter(due); if (!todo.length) continue;
      let changed = false; const missing = new Set(), warn = c => missing.add(c);
      for (const k of todo) {
        const base = `https://api.jolpi.ca/ergast/f1/${s.y}/${race.n}/`; await sleep(400);
        try {
          if (k === 'q') { const j = await getJson(base + 'qualifying.json'), l = j && j.MRData.RaceTable.Races[0] && j.MRData.RaceTable.Races[0].QualifyingResults; if (l && l.length) { cur.res.q = qualiRows(l, find, warn); changed = true; } }
          else { const j = await getJson(base + (k === 'r' ? 'results.json' : 'sprint.json')), rc = j && j.MRData.RaceTable.Races[0], l = rc && (k === 'r' ? rc.Results : rc.SprintResults); if (l && l.length) { const o = raceRows(l, find, warn); cur.res[k] = o.rows; if (k === 'r') cur.fl = o.fl; changed = true; } }
        } catch (e) { warnx('results', key, k, e.message); }
      }
      if (missing.size) warnx(`${key}: not in your driver list, skipped: ${[...missing].join(', ')}. Add them under Admin > Drivers.`);
      if (changed) { const got = cur.res; if (await writeResult(key, s.y, race.n, got, todo, byKey[key] || null, `Sync: round ${race.n} ${todo.join(', ')} from Jolpica`)) say('results', key, todo.join(',')); }
    }
  }
}


/* ---------- teams and drivers ---------- */
const NAT_DEMONYM = { British: 'gb', Dutch: 'nl', Monegasque: 'mc', Thai: 'th', Spanish: 'es', Australian: 'au', Finnish: 'fi', German: 'de', French: 'fr', Mexican: 'mx', Canadian: 'ca', Japanese: 'jp', Chinese: 'cn', Danish: 'dk', Italian: 'it', Brazilian: 'br', American: 'us', 'New Zealander': 'nz', Argentine: 'ar', Swiss: 'ch', Austrian: 'at', Belgian: 'be', Polish: 'pl', Russian: 'ru', Swedish: 'se', Indonesian: 'id', Hungarian: 'hu', Irish: 'ie', Estonian: 'ee' };
const IOC = { POR: 'pt', TUR: 'tr', GBR: 'gb', NED: 'nl', MON: 'mc', THA: 'th', ESP: 'es', AUS: 'au', FIN: 'fi', GER: 'de', FRA: 'fr', MEX: 'mx', CAN: 'ca', JPN: 'jp', CHN: 'cn', DEN: 'dk', ITA: 'it', BRA: 'br', USA: 'us', NZL: 'nz', ARG: 'ar', SUI: 'ch', AUT: 'at', BEL: 'be', POL: 'pl', RUS: 'ru', SWE: 'se', INA: 'id', HUN: 'hu', IRL: 'ie', EST: 'ee', BRN: 'bh', UAE: 'ae', ARE: 'ae', QAT: 'qa', KSA: 'sa', SGP: 'sg', AZE: 'az' };
const TEAM_ALIAS = { rbf1team: 'racingbulls', visacashapprb: 'racingbulls', visacashapprbformulaone: 'racingbulls', rb: 'racingbulls', haasf1team: 'haas', alpinef1team: 'alpine', kicksauber: 'sauber', stakef1teamkicksauber: 'sauber' };
const teamKey = n => { const k = norm(n); return TEAM_ALIAS[k] || k; };
const tcase = s => /^[^a-z]+$/.test(s || '') ? String(s).toLowerCase().replace(/(^|[\s'-])\w/g, c => c.toUpperCase()) : s;
function findTeam(teams, name) {
  const k = teamKey(name); if (!k) return null;
  return teams.find(t => teamKey(t.name) === k) || teams.find(t => { const a = teamKey(t.name); return k.length >= 4 && a.length >= 4 && (a.includes(k) || k.includes(a)); }) || null;
}
/* entries: [{first,last,code,number,nat,teamName,teamNat,teamColour}]. strict (testing sessions list reserve drivers too): never add a driver to a full team, never switch anyone off. */
export function applyEntries(doc, entries, strict) {
  doc.teams = doc.teams || []; doc.drivers = doc.drivers || []; let changed = false; const present = new Set();
  for (const e of entries) {
    if (!e.last) continue;
    let team = findTeam(doc.teams, e.teamName);
    if (!team && e.teamName) { team = { id: slug(e.teamName), name: e.teamName, color: /^#[0-9a-fA-F]{6}$/.test(e.teamColour || '') ? e.teamColour : '#888888', nat: e.teamNat || '', pattern: '' }; doc.teams.push(team); changed = true; say(`roster ${doc.y}: new team ${team.name} (colour ${team.color}${team.color === '#888888' ? ', set the real colour under Admin > Teams' : ''})`); }
    let d = doc.drivers.find(x => e.code && (x.code || '').toUpperCase() === e.code.toUpperCase()) || doc.drivers.find(x => norm(x.last) === norm(e.last));
    if (!d) {
      if (strict && team && doc.drivers.filter(x => x.team === team.id && x.active !== false).length >= 2) continue;
      d = { id: slug(e.first + ' ' + e.last), first: e.first, last: e.last, code: (e.code || e.last.slice(0, 3)).toUpperCase(), number: e.number, nat: e.nat || '', team: team ? team.id : '' }; doc.drivers.push(d); changed = true; say(`roster ${doc.y}: new driver ${e.first} ${e.last} (${team ? team.name : 'no team'})`);
    } else if (d.lock) { // hand-edited driver: the sync leaves it alone, but it counts as present
      present.add(d.id); continue;
    } else {
      if (team && d.team !== team.id) { say(`roster ${doc.y}: ${d.first} ${d.last} now at ${team.name}`); d.team = team.id; changed = true; }
      if (e.number != null && d.number !== e.number) { d.number = e.number; changed = true; }
      if (d.active === false && !strict) { d.active = true; changed = true; } // only a real race entry list brings a driver back; the pre-season list never does
    }
    present.add(d.id);
  }
  if (!strict) for (const t of doc.teams) { // a seat taken over: more than two active drivers in one team, the one that is not in the latest entry list goes inactive
    const act = doc.drivers.filter(d => d.team === t.id && d.active !== false);
    if (act.length > 2) for (const d of act.slice()) if (!present.has(d.id) && !d.lock && act.length > 2) { d.active = false; act.splice(act.indexOf(d), 1); changed = true; say(`roster ${doc.y}: ${d.first} ${d.last} is no longer racing for ${t.name}`); }
  }
  return changed;
}
async function entriesJolpica(y) {
  const j = await getJson(`https://api.jolpi.ca/ergast/f1/${y}/last/results.json`), rc = j && j.MRData && j.MRData.RaceTable.Races[0];
  if (!rc || !rc.Results || rc.Results.length < 10) return null;
  return rc.Results.map(r => ({ first: r.Driver.givenName, last: r.Driver.familyName, code: r.Driver.code, number: r.number ? +r.number : (r.Driver.permanentNumber ? +r.Driver.permanentNumber : null), nat: NAT_DEMONYM[r.Driver.nationality] || '', teamName: r.Constructor.name, teamNat: NAT_DEMONYM[r.Constructor.nationality] || '' }));
}
async function entriesOpenF1(y) {
  const ses = await getJson(`https://api.openf1.org/v1/sessions?year=${y}`); if (!ses || !ses.length) return null;
  const started = ses.filter(s => Date.parse(s.date_start) <= NOW()).sort((a, b) => Date.parse(b.date_start) - Date.parse(a.date_start));
  for (const s of started.slice(0, 3)) {
    await sleep(400); const ds = await getJson(`https://api.openf1.org/v1/drivers?session_key=${s.session_key}`);
    if (ds && ds.length >= 10) { const seen = new Set(); return ds.filter(d => !seen.has(d.driver_number) && seen.add(d.driver_number)).map(d => ({ first: tcase(d.first_name), last: tcase(d.last_name), code: d.name_acronym, number: d.driver_number, nat: IOC[d.country_code] || '', teamName: d.team_name, teamNat: '', teamColour: d.team_colour ? '#' + d.team_colour : '' })); }
  }
  return null;
}
async function syncRoster(seasons) {
  for (const s of seasons) {
    let entries = null, src = '', strict = false;
    try { await sleep(400); entries = await entriesJolpica(s.y); src = 'Jolpica, latest race'; } catch (e) { warnx('roster', s.y, 'Jolpica:', e.message); }
    if (!entries) try { await sleep(400); entries = await entriesOpenF1(s.y); src = 'OpenF1, latest session'; strict = true; } catch (e) { warnx('roster', s.y, 'OpenF1:', e.message); }
    if (!entries || !entries.length) { say('roster', s.y, ': no entry list published yet, keeping the current teams and drivers'); continue; }
    const out = await updateSeason(s.y, `Sync: ${s.y} teams and drivers from ${src}`, doc => applyEntries(doc, entries, strict), s);
    if (out && out !== s) { Object.assign(s, out); say('roster', s.y, ': updated from', src); } else say('roster', s.y, ': up to date (' + src + ')');
  }
}

/* ---------- pre-season testing (OpenF1 lists testing days as sessions of a "Pre-Season Testing" meeting) ---------- */
async function syncTesting(seasons) {
  for (const s of seasons) {
    try {
      await sleep(400); const meets = await getJson(`https://api.openf1.org/v1/meetings?year=${s.y}`);
      const keys = new Set((meets || []).filter(m => /test|shakedown/i.test(m.meeting_name || '') || /test/i.test(m.meeting_official_name || '')).map(m => m.meeting_key));
      if (!keys.size) { say('testing', s.y, ': no testing published yet'); continue; }
      await sleep(400); const all = await getJson(`https://api.openf1.org/v1/sessions?year=${s.y}`);
      const sess = (all || []).filter(x => keys.has(x.meeting_key)).sort((a, b) => Date.parse(a.date_start) - Date.parse(b.date_start));
      const fetched = {}; // lap data is downloaded once even if the write has to be retried
      const out = await updateSeason(s.y, `Sync: ${s.y} pre-season testing from OpenF1`, async doc => {
        doc.testing = doc.testing || []; let changed = false, nr = 0;
        const roster = doc.drivers || [], byCode = {}, byNum = {}; roster.forEach(d => { byCode[(d.code || '').toUpperCase()] = d; if (d.number != null) byNum[d.number] = d; });
        for (const x of sess) {
          let rec = doc.testing.find(t => t.sk === x.session_key) || doc.testing.find(t => !t.sk && t.start && iso16(x.date_start).slice(0, 10) === String(t.start).slice(0, 10));
          if (rec && rec.lock) continue; // locked: you manage this day yourself
          const label = (x.location || x.country_name || 'Testing') + ' ' + (x.session_name || 'Day');
          if (!rec) { rec = { label, rows: [] }; doc.testing.push(rec); changed = true; say('testing', s.y, ': added', label); }
          const patch = { sk: x.session_key, start: iso16(x.date_start), end: iso16(x.date_end), place: x.location || '', ctry: IOC[x.country_code] || rec.ctry || '', circuit: x.circuit_short_name || '' };
          for (const k of ['sk', 'start', 'end', 'place', 'ctry', 'circuit']) if (patch[k] !== undefined && rec[k] !== patch[k] && (rec[k] == null || rec[k] === '' || k === 'start' || k === 'end' || k === 'sk')) { rec[k] = patch[k]; changed = true; }
          if (Date.parse(x.date_end) + 20 * 60000 < NOW() && (OVERWRITE || !(rec.rows && rec.rows.length)) && nr < 6) {
            nr++; if (!fetched[x.session_key]) { await sleep(500); const ds = await getJson(`https://api.openf1.org/v1/drivers?session_key=${x.session_key}`); await sleep(500); fetched[x.session_key] = { ds, laps: await getJson(`https://api.openf1.org/v1/laps?session_key=${x.session_key}`) }; }
            const { ds, laps } = fetched[x.session_key], code = {}; (ds || []).forEach(d => { code[d.driver_number] = d.name_acronym; });
            const best = {}, cnt = {}; (laps || []).forEach(l => { if (!(l.lap_duration > 0)) return; const n = l.driver_number; cnt[n] = (cnt[n] || 0) + 1; if (!best[n] || l.lap_duration < best[n]) best[n] = l.lap_duration; });
            const rows = []; for (const n of Object.keys(best)) { const d = byCode[(code[n] || '').toUpperCase()] || byNum[+n]; if (!d) { warnx('testing', s.y, label + ': driver #' + n + ' (' + (code[n] || '?') + ') is not in your driver list, skipped'); continue; } rows.push({ driver: d.id, lap: Math.round(best[n] * 1000), laps: cnt[n] }); }
            rows.sort((a, b) => a.lap - b.lap); if (rows.length) { rec.rows = rows; changed = true; say('testing', s.y, label + ': results for', rows.length, 'drivers'); }
          }
        }
        if (changed) doc.testing.sort((a, b) => String(a.start || '9').localeCompare(String(b.start || '9')));
        return changed;
      }, s);
      if (out && out !== s) Object.assign(s, out); else say('testing', s.y, ': up to date');
    } catch (e) { warnx('testing', s.y, e.message); }
  }
}

export const STEPS = ['calendar', 'roster', 'testing', 'results', 'weather'];
/* The change log keeps the newest 300 entries, and anything younger than 90 days. */
async function pruneLog() {
  const all = (await dbGet('log')).map(d => ({ path: d.path, t: (d.data && d.data.t) || 0 })).sort((a, b) => b.t - a.t), cutoff = NOW() - 90 * 864e5;
  const old = all.slice(300).filter(x => x.t < cutoff);
  for (const x of old) await IO.del(x.path);
  if (old.length) say('log: removed', old.length, 'old entries');
}
export async function runSync(io, opts = {}) {
  IO = io; DRY = !!opts.dry; OVERWRITE = !!opts.overwrite; LOG = []; WRITES = 0;
  const steps = (opts.steps && opts.steps.length ? opts.steps : STEPS).filter(x => STEPS.includes(x)), errors = [];
  const seasons = (await dbGet('s')).map(d => d.data).filter(s => s && s.y >= FIRST_EDITABLE && Array.isArray(s.cal));
  say('seasons:', seasons.map(s => s.y).join(', ') || 'none');
  const run = async (name, fn) => { if (!steps.includes(name)) return; try { await fn(); } catch (e) { errors.push(name + ': ' + e.message); warnx(name, 'failed:', e.message); } };
  await run('calendar', () => syncCalendar(seasons));
  await run('roster', () => syncRoster(seasons));
  await run('testing', () => syncTesting(seasons));
  await run('results', async () => syncResults(seasons, await dbGet('r')));
  await run('weather', () => syncWeather(seasons));
  if (!DRY && IO.del) try { await pruneLog(); } catch (e) { warnx('log cleanup failed:', e.message); }
  const status = { at: NOW(), by: IO.by || 'sync', steps, changes: WRITES, errors, notes: LOG.filter(l => l[0] === '!').slice(0, 12) };
  if (!DRY) await dbPut('w/_status', status);
  return { log: LOG, errors, changes: WRITES, status };
}
