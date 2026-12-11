import { spawnSync } from 'node:child_process';
const root = new URL('../../', import.meta.url).pathname;
export function runSync(scenario, args = []) {
  const r = spawnSync(process.execPath, ['--import', root + 'tests/helpers/preload.mjs', root + 'sync/sync.mjs', ...args], { env: { ...process.env, FAKE_SCENARIO: scenario, SUPABASE_URL: 'http://db.test', SUPABASE_SERVICE_KEY: 'k' }, encoding: 'utf8', timeout: 120000 });
  const i = r.stdout.lastIndexOf('__STORE__'), out = i >= 0 ? JSON.parse(r.stdout.slice(i + 9)) : { store: {}, calls: {} };
  return { log: r.stdout.slice(0, i < 0 ? undefined : i), err: r.stderr, status: r.status, ...out };
}
