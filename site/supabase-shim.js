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
      /* Write only if the stored document still has the version we read (expect: its v/upd; null: only if it does not exist yet). Throws code 'conflict' otherwise. */
      setIf: async function (d, expect, field) {
        var conflict = function () { var e = new Error('Someone else changed this just now. The page has the latest version again; please repeat your change.'); e.code = 'conflict'; return e; };
        if (expect === undefined) { var u = await sb.from('docs').upsert({ path: path, col: colOf(path), data: d }); if (u.error) throw fail(u.error); return; }
        if (expect === null) { var i = await sb.from('docs').insert({ path: path, col: colOf(path), data: d }); if (i.error) { if (i.error.code === '23505') throw conflict(); throw fail(i.error); } return; }
        var r = await sb.from('docs').update({ data: d }).eq('path', path).filter('data->>' + (field || 'v'), 'eq', String(expect)).select('path');
        if (r.error) throw fail(r.error); if (!r.data || !r.data.length) throw conflict();
      },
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

  /* Sign-in is shown by the page itself, in the Admin tab of the bottom bar. */
  window.PW_AUTH = {
    ready: true,
    session: async function () { var s = (await sb.auth.getSession()).data.session; session = s; return s; },
    signIn: async function (email, password) { var r = await sb.auth.signInWithPassword({ email: email, password: password }); if (r.error) throw fail(r.error); },
    signOut: async function () { await sb.auth.signOut(); }
  };
})();
