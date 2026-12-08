/* Pit Wall: connects the page to Supabase.
   The app talks to window.claude.use('db' | 'user' | ...), a small database interface.
   This file provides the same interface on top of Supabase, so the app itself is unchanged.
   Without a valid config.js nothing is defined and the app runs read-only on its baked data. */
(function () {
  var cfg = window.PITWALL_CONFIG || {};
  if (!cfg.url || !cfg.anonKey || /YOUR-/.test(cfg.url + cfg.anonKey) || !window.supabase) { console.warn('Pit Wall: Supabase is not configured, running on baked data only.'); return; }
  var sb = window.supabase.createClient(cfg.url, cfg.anonKey), adminP = null, session = null;
  function fail(e) { var err = new Error((e && e.message) || 'Database error'); err.code = (e && (e.code || e.status)) || 'error'; return err; }
  function colOf(path) { return String(path).split('/')[0]; }
  function snap(row) { return { id: row.path.split('/').slice(1).join('/'), exists: true, data: function () { return JSON.parse(JSON.stringify(row.data)); } }; }
  function isAdmin() {
    if (!adminP) adminP = (async function () {
      var s = (await sb.auth.getSession()).data.session; session = s; if (!s) return false;
      var r = await sb.from('admins').select('user_id').eq('user_id', s.user.id).maybeSingle(); return !!(r && r.data);
    })();
    return adminP;
  }
  function collection(col) {
    var ord = null, lim = null;
    var q = {
      orderBy: function (f, d) { ord = [f, d]; return q; },
      limit: function (n) { lim = n; return q; },
      _fetch: async function () {
        var b = sb.from('docs').select('path,data').eq('col', col);
        if (ord) b = b.order('updated_at', { ascending: ord[1] !== 'desc' }); if (lim) b = b.limit(lim);
        var r = await b; if (r.error) throw fail(r.error); return r.data.map(snap);
      },
      get: async function () { return { docs: await q._fetch() }; },
      onSnapshot: function (cb, errCb) {
        var timer = null, dead = false;
        function run() { q._fetch().then(function (docs) { if (!dead) cb({ docs: docs, size: docs.length }); }, function (e) { if (!dead && errCb) errCb(e); }); }
        run();
        var ch = sb.channel('pw-' + col + '-' + Math.random().toString(36).slice(2)).on('postgres_changes', { event: '*', schema: 'public', table: 'docs', filter: 'col=eq.' + col }, function () { clearTimeout(timer); timer = setTimeout(run, 200); }).subscribe();
        return function () { dead = true; sb.removeChannel(ch); };
      }
    };
    return q;
  }
  function doc(path) {
    return {
      id: path.split('/').pop(), path: path,
      get: async function () { var r = await sb.from('docs').select('path,data').eq('path', path).maybeSingle(); if (r.error) throw fail(r.error); return r.data ? snap(r.data) : { id: path.split('/').pop(), exists: false, data: function () { return undefined; } }; },
      set: async function (d) { var r = await sb.from('docs').upsert({ path: path, col: colOf(path), data: d }); if (r.error) throw fail(r.error); },
      delete: async function () { var r = await sb.from('docs').delete().eq('path', path); if (r.error) throw fail(r.error); }
    };
  }
  window.claude = {
    use: async function (name) {
      if (name === 'db') return { collection: collection, doc: doc };
      if (name === 'user') return { can: function () { return isAdmin(); }, canEdit: function () { return isAdmin(); }, id: async function () { await isAdmin(); return session ? session.user.id : null; } };
      return null; // assets and downloads are not available here; the app falls back gracefully
    }
  };

  /* small admin sign-in, top right */
  function ui() {
    var a = document.createElement('button'); a.style.cssText = 'position:fixed;top:6px;right:8px;z-index:60;font:600 11px system-ui;opacity:.55;background:none;border:0;color:inherit;cursor:pointer;padding:6px';
    document.body.appendChild(a);
    isAdmin().then(function (ok) { a.textContent = session ? 'Sign out' : 'Admin'; });
    a.onclick = async function () {
      if (session) { await sb.auth.signOut(); location.reload(); return; }
      var bg = document.createElement('div'); bg.style.cssText = 'position:fixed;inset:0;z-index:70;background:rgba(0,0,0,.6);display:flex;align-items:center;justify-content:center';
      bg.innerHTML = '<form style="background:#141a21;color:#eef2f6;padding:18px;border-radius:14px;display:flex;flex-direction:column;gap:10px;width:min(320px,90vw);font:14px system-ui"><b>Admin sign in</b><input name="e" type="email" placeholder="Email" autocomplete="username" required style="padding:10px;border-radius:8px;border:1px solid #333;background:#1b232c;color:inherit"><input name="p" type="password" placeholder="Password" autocomplete="current-password" required style="padding:10px;border-radius:8px;border:1px solid #333;background:#1b232c;color:inherit"><div class="m" style="color:#ff6b6b;min-height:16px;font-size:12px"></div><div style="display:flex;gap:8px"><button type="submit" style="flex:1;padding:10px;border-radius:8px;border:0;background:#e10600;color:#fff;font-weight:700">Sign in</button><button type="button" class="c" style="padding:10px;border-radius:8px;border:1px solid #333;background:none;color:inherit">Cancel</button></div></form>';
      document.body.appendChild(bg); var f = bg.querySelector('form'); bg.querySelector('.c').onclick = function () { bg.remove(); };
      f.onsubmit = async function (ev) { ev.preventDefault(); var r = await sb.auth.signInWithPassword({ email: f.e.value, password: f.p.value }); if (r.error) { bg.querySelector('.m').textContent = r.error.message; return; } location.reload(); };
    };
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', ui); else ui();
})();
