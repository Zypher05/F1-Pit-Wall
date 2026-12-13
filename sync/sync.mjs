// Pit Wall sync, run by GitHub Actions (see .github/workflows/sync.yml) or by hand:
//   SUPABASE_URL=... SUPABASE_SERVICE_KEY=... node sync/sync.mjs [--calendar] [--roster] [--testing] [--results] [--weather] [--overwrite] [--dry]
// With no step flag every step runs. All the logic lives in site/sync-core.mjs, which the Admin screen of the page uses too.
// Needs Node 20+. The service key bypasses the database rules: keep it in GitHub secrets only, never in the page.
import { runSync, STEPS } from '../site/sync-core.mjs';
const URL_ = (process.env.SUPABASE_URL || '').replace(/\/$/, ''), KEY = process.env.SUPABASE_SERVICE_KEY || '';
const args = new Set(process.argv.slice(2));
if (!URL_ || !KEY) { console.error('Set SUPABASE_URL and SUPABASE_SERVICE_KEY.'); process.exit(1); }
const H = { apikey: KEY, Authorization: 'Bearer ' + KEY, 'Content-Type': 'application/json' };
const io = {
  by: 'sync',
  say: l => console.log(l),
  loadJson: async name => JSON.parse((await import('node:fs')).readFileSync(new URL('../site/' + name, import.meta.url), 'utf8')),
  sleep: ms => new Promise(r => setTimeout(r, ms)),
  fetch: url => fetch(url, { headers: { 'User-Agent': 'pitwall-sync' } }),
  async get(col) { const r = await fetch(`${URL_}/rest/v1/docs?col=eq.${col}&select=path,data`, { headers: H }); if (!r.ok) throw new Error('read ' + col + ': ' + r.status + ' ' + await r.text()); return r.json(); },
  async getOne(path) { const r = await fetch(`${URL_}/rest/v1/docs?path=eq.${encodeURIComponent(path)}&select=data`, { headers: H }); if (!r.ok) throw new Error('read ' + path + ': ' + r.status); const a = await r.json(); return a[0] ? a[0].data : null; },
  // Writes only if the stored document still has the version/upd we read (expect === null: only if it does not exist yet; undefined: no check).
  async putIf(path, data, expect, field) {
    if (expect === undefined) { await io.put(path, data); return true; }
    const col = path.split('/')[0];
    if (expect === null) { const r = await fetch(`${URL_}/rest/v1/docs`, { method: 'POST', headers: { ...H, Prefer: 'resolution=ignore-duplicates,return=representation' }, body: JSON.stringify({ path, col, data }) }); if (!r.ok) throw new Error('write ' + path + ': ' + r.status + ' ' + await r.text()); return (await r.json()).length > 0; }
    const r = await fetch(`${URL_}/rest/v1/docs?path=eq.${encodeURIComponent(path)}&data->>${field}=eq.${encodeURIComponent(expect)}`, { method: 'PATCH', headers: { ...H, Prefer: 'return=representation' }, body: JSON.stringify({ data }) });
    if (!r.ok) throw new Error('write ' + path + ': ' + r.status + ' ' + await r.text()); return (await r.json()).length > 0;
  },
  async del(path) { const r = await fetch(`${URL_}/rest/v1/docs?path=eq.${encodeURIComponent(path)}`, { method: 'DELETE', headers: H }); if (!r.ok) throw new Error('delete ' + path + ': ' + r.status); },
  async put(path, data) { const r = await fetch(`${URL_}/rest/v1/docs?on_conflict=path`, { method: 'POST', headers: { ...H, Prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify({ path, col: path.split('/')[0], data }) }); if (!r.ok) throw new Error('write ' + path + ': ' + r.status + ' ' + await r.text()); }
};
const steps = STEPS.filter(s => args.has('--' + s));
const res = await runSync(io, { steps, overwrite: args.has('--overwrite'), dry: args.has('--dry') });
if (res.errors.length) { console.error('Errors:', res.errors.join(' | ')); process.exitCode = 1; }
