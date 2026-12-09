// Pit Wall sync: fills in the calendar and session times (Jolpica, the Ergast successor that mirrors the official F1 calendar), weather (Open-Meteo) and results (Jolpica) for the seasons you manage.
// Run by GitHub Actions (see .github/workflows/sync.yml) or by hand:
//   SUPABASE_URL=... SUPABASE_SERVICE_KEY=... node sync/sync.mjs [--calendar] [--weather] [--results] [--overwrite] [--dry]
// Needs Node 20+. The service key bypasses the database rules: keep it in GitHub secrets only, never in the page.
const URL_ = (process.env.SUPABASE_URL || '').replace(/\/$/, ''), KEY = process.env.SUPABASE_SERVICE_KEY || '';
const args = new Set(process.argv.slice(2)), DRY = args.has('--dry'), OVERWRITE = args.has('--overwrite');
const any = ['--calendar', '--weather', '--results'].some(a => args.has(a)), doCalendar = args.has('--calendar') || !any, doWeather = args.has('--weather') || !any, doResults = args.has('--results') || !any;
const FIRST_EDITABLE = 2027, NOW = () => Date.now(), pad = n => String(n).padStart(2, '0'), sleep = ms => new Promise(r => setTimeout(r, ms));
if (!URL_ || !KEY) { console.error('Set SUPABASE_URL and SUPABASE_SERVICE_KEY.'); process.exit(1); }

const H = { apikey: KEY, Authorization: 'Bearer ' + KEY, 'Content-Type': 'application/json' };
async function dbGet(col) { const r = await fetch(`${URL_}/rest/v1/docs?col=eq.${col}&select=path,data`, { headers: H }); if (!r.ok) throw new Error('read ' + col + ': ' + r.status + ' ' + await r.text()); return r.json(); }
async function dbPut(path, data) { if (DRY) { console.log('[dry] write', path); return; } const r = await fetch(`${URL_}/rest/v1/docs?on_conflict=path`, { method: 'POST', headers: { ...H, Prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify({ path, col: path.split('/')[0], data }) }); if (!r.ok) throw new Error('write ' + path + ': ' + r.status + ' ' + await r.text()); }
async function logChange(what, path, before, after) { const id = NOW().toString(36) + Math.random().toString(36).slice(2, 6); await dbPut('log/' + id, { t: NOW(), by: 'sync', what, path, before: before == null ? null : JSON.stringify(before), after: after == null ? null : JSON.stringify(after) }); }
async function getJson(url) { const r = await fetch(url, { headers: { 'User-Agent': 'pitwall-sync' } }); if (!r.ok) { if (r.status === 404) return null; throw new Error(url + ' -> ' + r.status); } return r.json(); }

const ms = s => s ? Date.parse(s) : NaN;
const DUR = { fp1: 60, fp2: 60, fp3: 60, sq: 45, sp: 40, q: 70, r: 130 }; // minutes after start before we look for results

/* ---------- calendar (schedule and session times) ---------- */
const slug = t => String(t).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const COUNTRY = { Australia: 'au', Austria: 'at', Azerbaijan: 'az', Bahrain: 'bh', Belgium: 'be', Brazil: 'br', Canada: 'ca', China: 'cn', France: 'fr', Germany: 'de', Hungary: 'hu', Italy: 'it', Japan: 'jp', Mexico: 'mx', Monaco: 'mc', Netherlands: 'nl', Portugal: 'pt', Qatar: 'qa', 'Saudi Arabia': 'sa', Singapore: 'sg', Spain: 'es', Turkey: 'tr', UAE: 'ae', 'United Arab Emirates': 'ae', UK: 'gb', 'United Kingdom': 'gb', USA: 'us', 'United States': 'us', Argentina: 'ar', Korea: 'kr', Malaysia: 'my', Morocco: 'ma', Russia: 'ru', 'South Africa': 'za', Thailand: 'th', Uruguay: 'uy', Chile: 'cl', Colombia: 'co', Denmark: 'dk', Sweden: 'se', Finland: 'fi', Poland: 'pl', Ireland: 'ie', India: 'in', Indonesia: 'id' };
const stamp = x => x && x.date && x.time ? `${x.date}T${x.time.slice(0, 5)}Z` : null; // Jolpica gives UTC times like 13:00:00Z
const SRC = { fp1: 'FirstPractice', fp2: 'SecondPractice', fp3: 'ThirdPractice', sq: 'SprintQualifying', sp: 'Sprint', q: 'Qualifying' };
async function zoneOf(lat, lon) { try { const j = await getJson(`https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m&timezone=auto`); return j && j.timezone && j.timezone !== 'GMT' ? j.timezone : 'UTC'; } catch { return 'UTC'; } }
async function fetchCalendar(y) { const j = await getJson(`https://api.jolpi.ca/ergast/f1/${y}.json?limit=100`); return j && j.MRData && j.MRData.RaceTable && j.MRData.RaceTable.Races || []; }
async function syncCalendar(seasons) {
  const have = new Set(seasons.map(s => s.y)), last = Math.max(...seasons.map(s => s.y), FIRST_EDITABLE - 1);
  // Start the next year automatically when the official calendar is out: copy teams, drivers and rules from the latest season you manage.
  if (seasons.length) { const prev = seasons.find(s => s.y === last), ny = last + 1; if (prev && !have.has(ny)) { try { const src = await fetchCalendar(ny); if (src.length) { const doc = { y: ny, teams: JSON.parse(JSON.stringify(prev.teams || [])), drivers: JSON.parse(JSON.stringify(prev.drivers || [])), cal: [], testing: [], rules: JSON.parse(JSON.stringify(prev.rules || {})), v: 1, upd: NOW() }; await dbPut('s/' + ny, doc); await logChange(`Sync: started ${ny} from ${last}`, 's/' + ny, null, doc); console.log('calendar: started', ny); seasons.push(doc); } } catch (e) { console.warn('calendar start', ny, e.message); } } }
  for (const s of seasons) {
    let src; try { await sleep(400); src = await fetchCalendar(s.y); } catch (e) { console.warn('calendar', s.y, e.message); continue; }
    if (!src.length) { console.log('calendar', s.y, ': not published yet'); continue; }
    const before = JSON.parse(JSON.stringify(s.cal || [])), cal = JSON.parse(JSON.stringify(s.cal || [])), seen = new Set();
    for (const r of src) {
      const n = +r.round, c = r.Circuit || {}, loc = c.Location || {}, lat = loc.lat == null ? null : +loc.lat, lon = loc.long == null ? null : +loc.long, sessions = {};
      for (const [k, f] of Object.entries(SRC)) { const t = stamp(r[f === 'SprintQualifying' && !r.SprintQualifying ? 'SprintShootout' : f]); if (t) sessions[k] = t; }
      const rt = stamp(r); if (rt) sessions.r = rt;
      const format = r.Sprint ? 'sprint' : 'normal'; seen.add(n);
      let rec = cal.find(x => x.n === n);
      if (!rec) {
        const tz = lat != null && lon != null ? await zoneOf(lat, lon) : 'UTC'; if (!COUNTRY[loc.country]) console.warn(`calendar ${s.y} round ${n}: unknown country "${loc.country}", set it under Admin > Calendar.`);
        rec = { n, id: slug(r.raceName), name: r.raceName, circuitId: slug(c.circuitName || r.raceName), circuit: { name: c.circuitName || r.raceName, place: loc.locality || '', lat, lon, tz }, ctry: COUNTRY[loc.country] || '', tz, format, sessions: {}, laps: null }; cal.push(rec);
      }
      rec.format = format; rec.sessions = { ...(rec.sessions || {}) };
      for (const k of ['fp1', 'fp2', 'fp3', 'sq', 'sp']) if (!sessions[k]) delete rec.sessions[k]; // a session that no longer exists on this weekend format
      Object.assign(rec.sessions, sessions); // official times win; everything else (names, laps, circuit details you edited) stays as it is
      rec.circuit = rec.circuit || {}; if (rec.circuit.lat == null && lat != null) { rec.circuit.lat = lat; rec.circuit.lon = lon; }
      if (!rec.circuit.tz && !rec.tz && lat != null) { rec.tz = rec.circuit.tz = await zoneOf(lat, lon); }
    }
    for (const r of cal) if (!seen.has(r.n)) console.warn(`calendar ${s.y}: round ${r.n} (${r.name}) is not in the official calendar any more. Left as is; remove it under Admin > Calendar if it was cancelled.`);
    cal.sort((a, b) => a.n - b.n);
    if (JSON.stringify(cal) === JSON.stringify(before.slice().sort((a, b) => a.n - b.n))) { console.log('calendar', s.y, ': up to date'); continue; }
    const doc = JSON.parse(JSON.stringify(s)); doc.cal = cal; doc.v = (doc.v || 0) + 1; doc.upd = NOW();
    await dbPut('s/' + s.y, doc); await logChange(`Sync: ${s.y} calendar and session times from Jolpica`, 's/' + s.y, s, doc); console.log('calendar', s.y, ': updated,', cal.length, 'rounds'); Object.assign(s, doc);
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
      await dbPut('w/' + key, doc); console.log('weather', key, hours.map(h => `${h.k}:${h.temp}C/${h.pp}%`).join(' '));
    } catch (e) { console.warn('weather', key, e.message); }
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
        } catch (e) { console.warn('results', key, k, e.message); }
      }
      if (missing.size) console.warn(`${key}: not in your driver list, skipped: ${[...missing].join(', ')}. Add them under Admin > Drivers.`);
      if (changed) { cur.upd = NOW(); await dbPut('r/' + key, cur); await logChange(`Sync: round ${race.n} ${todo.join(', ')} from Jolpica`, 'r/' + key, byKey[key] || null, cur); console.log('results', key, todo.join(',')); }
    }
  }
}

const seasons = (await dbGet('s')).map(d => d.data).filter(s => s && s.y >= FIRST_EDITABLE && Array.isArray(s.cal));
if (doCalendar) await syncCalendar(seasons);
console.log('seasons:', seasons.map(s => s.y).join(', ') || 'none');
if (doWeather) await syncWeather(seasons);
if (doResults) await syncResults(seasons, await dbGet('r'));
