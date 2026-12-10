// Pit Wall calendar feed: an iCalendar subscription that follows the season stored in the page database.
// URL: https://<project>.supabase.co/functions/v1/calendar?year=2027   (use webcal:// to subscribe)
// Deploy with JWT verification off (calendar apps cannot send headers):
//   supabase functions deploy calendar --no-verify-jwt
// It only reads public season documents (s/<year>) with the anon key, the same data the page shows.
const SESS: Record<string, [string, number]> = {
  fp1: ['Practice 1', 60], fp2: ['Practice 2', 60], fp3: ['Practice 3', 60],
  sq: ['Sprint qualifying', 45], sp: ['Sprint', 35], q: ['Qualifying', 60], r: ['Race', 125],
};
const esc = (s: unknown) => String(s ?? '').replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\n/g, '\\n');
const t = (ms: number) => new Date(ms).toISOString().replace(/[-:]/g, '').slice(0, 15) + 'Z';
const iso = (s: string) => Date.parse(s.length <= 10 ? s + 'T12:00:00Z' : s.replace(/Z?$/, 'Z'));
const fold = (l: string) => { const o: string[] = []; let s = l; while (s.length > 74) { o.push(s.slice(0, 74)); s = ' ' + s.slice(74); } o.push(s); return o.join('\r\n'); };

Deno.serve(async (req) => {
  const url = new URL(req.url);
  const base = Deno.env.get('SUPABASE_URL')!, key = Deno.env.get('SUPABASE_ANON_KEY')!;
  let year = Number(url.searchParams.get('year'));
  const q = year ? `path=eq.s/${year}` : 'col=eq.s';
  const r = await fetch(`${base}/rest/v1/docs?select=path,data&${q}`, { headers: { apikey: key, Authorization: `Bearer ${key}` } });
  if (!r.ok) return new Response('Could not read the season: ' + r.status, { status: 502 });
  const rows = (await r.json()) as { path: string; data: any }[];
  if (!rows.length) return new Response('No season found', { status: 404 });
  const doc = rows.map((x) => x.data).sort((a, b) => b.y - a.y)[0]; year = doc.y;
  const stamp = t(Date.now());
  const L = ['BEGIN:VCALENDAR', 'VERSION:2.0', `PRODID:-//Pit Wall//F1 ${year}//EN`, 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', `X-WR-CALNAME:F1 ${year} (Pit Wall)`, 'X-PUBLISHED-TTL:PT6H', 'REFRESH-INTERVAL;VALUE=DURATION:PT6H'];
  for (const race of (doc.cal || []).slice().sort((a: any, b: any) => a.n - b.n)) {
    const c = race.circuit || {}, place = (c.name || '') + (c.place ? ', ' + c.place : '');
    for (const k of Object.keys(SESS)) {
      const s = race.sessions && race.sessions[k]; if (!s || s.length <= 10) continue;
      const a = iso(s); if (!isFinite(a)) continue;
      L.push('BEGIN:VEVENT', `UID:${year}-${String(race.n).padStart(2, '0')}-${k}@pitwall`, `DTSTAMP:${stamp}`, `DTSTART:${t(a)}`, `DTEND:${t(a + SESS[k][1] * 60000)}`,
        `SUMMARY:${esc('F1 ' + race.name + ': ' + SESS[k][0])}`, `LOCATION:${esc(place)}`, `DESCRIPTION:${esc('Round ' + race.n + ' of ' + year)}`, 'END:VEVENT');
    }
  }
  (doc.testing || []).forEach((d: any, i: number) => {
    if (!d.start) return; const a = iso(d.start), b = d.end ? iso(d.end) : a + 9 * 36e5;
    L.push('BEGIN:VEVENT', `UID:${year}-test-${i}@pitwall`, `DTSTAMP:${stamp}`, `DTSTART:${t(a)}`, `DTEND:${t(b)}`, `SUMMARY:${esc('F1 ' + (d.label || 'Pre-season testing'))}`, `LOCATION:${esc(d.place || '')}`, 'END:VEVENT');
  });
  L.push('END:VCALENDAR');
  return new Response(L.map(fold).join('\r\n') + '\r\n', { headers: { 'content-type': 'text/calendar; charset=utf-8', 'cache-control': 'public, max-age=900', 'access-control-allow-origin': '*' } });
});
