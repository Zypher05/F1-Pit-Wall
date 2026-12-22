/* Pit Wall: the Supabase connection. Defines window.PWDB, or nothing when Supabase is unavailable (the page then runs on its built-in data). */
(function () {
  var cfg = window.PITWALL_CONFIG || {};
  if (!cfg.url || !cfg.anonKey || /YOUR-/.test(cfg.url + cfg.anonKey) || !window.supabase) { console.warn('Pit Wall: Supabase is not available, running on built-in data only.'); return; }
  var sb = window.supabase.createClient(cfg.url, cfg.anonKey), adminP = null, runners = [];
  function check(r) { if (r.error) { var e = new Error(r.error.message || 'Database error'); e.code = r.error.code || r.error.status || 'error'; throw e; } return r; }
  function colOf(path) { return String(path).split('/')[0]; }
  function idOf(path) { return String(path).split('/').slice(1).join('/'); }
  function conflict() { var e = new Error('Someone else changed this just now. The page has the latest version again; please repeat your change.'); e.code = 'conflict'; return e; }
  async function session() { return (await sb.auth.getSession()).data.session; }
  async function list(col) { return check(await sb.from('docs').select('path,data').eq('col', col)).data; }
  async function upsert(path, data) { check(await sb.from('docs').upsert({ path: path, col: colOf(path), data: data })); }

  window.PWDB = {
    list: list,
    get: async function (path) { var r = check(await sb.from('docs').select('data').eq('path', path).maybeSingle()); return r.data ? r.data.data : null; },
    set: upsert,
    /* Write only if the stored document still has the version we read (expect: its v/upd; null: only if it does not exist yet). Throws code 'conflict' otherwise. */
    setIf: async function (path, data, expect, field) {
      if (expect === undefined) return upsert(path, data);
      if (expect === null) { var i = await sb.from('docs').insert({ path: path, col: colOf(path), data: data }); if (i.error && i.error.code === '23505') throw conflict(); check(i); return; }
      var r = check(await sb.from('docs').update({ data: data }).eq('path', path).filter('data->>' + (field || 'v'), 'eq', String(expect)).select('path'));
      if (!r.data || !r.data.length) throw conflict();
    },
    del: async function (path) { check(await sb.from('docs').delete().eq('path', path)); },
    /* Calls cb with { id: data } now, after every change in the database, and on reload(). */
    watch: function (col, cb, errCb) {
      var timer = null;
      function run() { return list(col).then(function (rows) { var m = {}; rows.forEach(function (x) { m[idOf(x.path)] = x.data; }); cb(m); return true; }, function (e) { if (errCb) errCb(e); return false; }); }
      runners.push(run); run();
      sb.channel('pw-' + col + '-' + Math.random().toString(36).slice(2)).on('postgres_changes', { event: '*', schema: 'public', table: 'docs', filter: 'col=eq.' + col }, function () { clearTimeout(timer); timer = setTimeout(run, 200); }).subscribe();
    },
    /* Fetches everything watched again; resolves to false if any part failed. */
    reload: function () { return Promise.all(runners.map(function (r) { return r(); })).then(function (ok) { return ok.every(Boolean); }); },
    isAdmin: function () {
      if (!adminP) adminP = (async function () { var s = await session(); if (!s) return false; var r = await sb.from('admins').select('user_id').eq('user_id', s.user.id).maybeSingle(); return !!(r && r.data); })();
      return adminP;
    },
    userId: async function () { var s = await session(); return s ? s.user.id : null; },
    session: session,
    signIn: async function (email, password) { check(await sb.auth.signInWithPassword({ email: email, password: password })); },
    signOut: async function () { await sb.auth.signOut(); }
  };
})();
