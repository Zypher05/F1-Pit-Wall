'use strict';
/* ===== boot ===== */
function boot() {
  buildShell(); loadPrefs();
  loadCore().then(function () {
    onDb(queueRender); onFc(queueRender); initDb(); var hs = location.hash.replace('#', ''); if (['now', 'forecast', 'season', 'profiles', 'admin'].indexOf(hs) >= 0) S.tab = hs; render(); showOnboarding();
    setInterval(tick, 1000); initSwipe();
    var idle = window.requestIdleCallback || function (f) { setTimeout(f, 1500); }; idle(function () { ensureYear(2024).catch(function () { }); ensureYear(2020).catch(function () { }); });
    window.addEventListener('hashchange', function () { var x = location.hash.replace('#', ''); if (['now', 'forecast', 'season', 'profiles', 'admin'].indexOf(x) >= 0 && x !== S.tab) { S.tab = x; S.sub = null; render(); } });
    window.addEventListener('online', queueRender); window.addEventListener('offline', queueRender);
    if (window.matchMedia) matchMedia('(prefers-color-scheme: light)').addEventListener && matchMedia('(prefers-color-scheme: light)').addEventListener('change', applyTheme);
  }).catch(function (e) { document.body.innerHTML = '<div style="padding:24px;font:16px system-ui;color:#eee;background:#0b0e12;min-height:100vh">Pit Wall could not read its built-in data: ' + esc(e.message) + '. Reload the page.</div>'; });
}
document.addEventListener('DOMContentLoaded', boot);
