// Test harness: replaces fetch with an in-memory Supabase (REST subset) and fake Jolpica / OpenF1 / Open-Meteo,
// then prints the final database as JSON on exit. The scenario module is named in FAKE_SCENARIO.
const sc = (await import(new URL('../scenarios/' + process.env.FAKE_SCENARIO + '.mjs', import.meta.url))).default;
const store = structuredClone(sc.store), calls = { patch: 0, ext: [] }, J = (b, status = 200) => new Response(JSON.stringify(b), { status, headers: { 'content-type': 'application/json' } });
const qs = u => Object.fromEntries(new URL(u).searchParams.entries());
const colOf = p => p.split('/')[0];
globalThis.fetch = async (u, o = {}) => {
  u = String(u);
  if (u.includes('/rest/v1/docs')) {
    const q = qs(u), method = o.method || 'GET';
    if (method === 'GET') {
      const rows = Object.entries(store);
      if (q.col) return J(rows.filter(([p]) => colOf(p) === q.col.replace('eq.', '')).map(([path, data]) => ({ path, data })));
      if (q.path) { const p = q.path.replace('eq.', ''); return J(store[p] ? [{ data: store[p] }] : []); }
    }
    if (method === 'POST') { const b = JSON.parse(o.body), ignore = /ignore-duplicates/.test((o.headers || {}).Prefer || ''); if (ignore && store[b.path]) return J([]); store[b.path] = b.data; return J(ignore ? [b] : [], 201); }
    if (method === 'PATCH') {
      const p = q.path.replace('eq.', ''), field = Object.keys(q).find(k => k.startsWith('data->>')), want = q[field].replace('eq.', ''), f = field.slice(7);
      calls.patch++; if (sc.beforePatch) sc.beforePatch(store, p, calls.patch);
      if (!store[p] || String(store[p][f]) !== want) return J([]);
      store[p] = JSON.parse(o.body).data; return J([{ path: p }]);
    }
  }
  calls.ext.push(u);
  const r = sc.external && sc.external(u, store); if (r !== undefined) return r === null ? new Response('{"detail":"No results found."}', { status: 404 }) : J(r);
  return new Response('{}', { status: 404 });
};
process.on('exit', () => process.stdout.write('\n__STORE__' + JSON.stringify({ store, calls: { patch: calls.patch, ext: calls.ext.length } })));
