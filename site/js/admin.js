'use strict';
/* ===== Admin: season setup, validation, one result-entry component ===== */
S.adminYear = null;
function adminYears() { return Object.keys(DB.seasons).map(Number).sort(function (a, b) { return a - b; }); }
function validateSeason(doc) {
  var out = [], nums = {}, codes = {}, tnames = {}, tids = {};
  (doc.teams || []).forEach(function (t) { tids[t.id] = 1; var k = (t.name || '').trim().toLowerCase(); if (!k) out.push({ l: 'error', m: 'A team has no name.' }); else if (tnames[k]) out.push({ l: 'error', m: 'Team name used twice: ' + t.name }); tnames[k] = 1; if (!/^#[0-9a-fA-F]{6}$/.test(t.color || '')) out.push({ l: 'error', m: 'Team ' + t.name + ' needs a colour like #FF8000.' }); });
  (doc.drivers || []).forEach(function (d) { var nm = ((d.first || '') + ' ' + (d.last || '')).trim(); if (!nm) out.push({ l: 'error', m: 'A driver has no name.' }); if (d.active === false) return; var c = (d.code || '').toUpperCase(); if (!/^[A-Z]{3}$/.test(c)) out.push({ l: 'error', m: nm + ': the code must be three letters.' }); else if (codes[c]) out.push({ l: 'error', m: 'Driver code used twice: ' + c }); codes[c] = 1; if (d.number == null || d.number === '' || !(d.number >= 0 && d.number <= 999)) out.push({ l: 'error', m: nm + ' needs a car number.' }); else if (nums[d.number]) out.push({ l: 'error', m: 'Car number used twice: ' + d.number }); nums[d.number] = 1; if (!d.team || !tids[d.team]) out.push({ l: 'error', m: nm + ' has no team.' }); });
  var prevEnd = null, prevRound = null;
  (doc.cal || []).slice().sort(function (a, b) { return a.n - b.n; }).forEach(function (r) {
    var order = r.format === 'sprint' ? ['fp1', 'sq', 'sp', 'q', 'r'] : ['fp1', 'fp2', 'fp3', 'q', 'r'], last = null, lastK = null; var s = r.sessions || {};
    if (!s.r) out.push({ l: 'warn', m: r.name + ': no race start time yet.' });
    order.forEach(function (k) { if (!s[k]) { if (k !== 'r') out.push({ l: 'warn', m: r.name + ': ' + SESS[k] + ' has no start time.' }); return; } var t = isoMs(s[k]); if (last != null) { if (t < last) out.push({ l: 'error', m: r.name + ': ' + SESS[k] + ' starts before ' + SESS[lastK] + '.' }); else if (t < last + 0 + SESS_DUR[lastK] * 60000) out.push({ l: 'error', m: r.name + ': ' + SESS[k] + ' overlaps ' + SESS[lastK] + '.' }); } last = t; lastK = k; });
    if (!r.tz && !(r.circuit && r.circuit.tz)) out.push({ l: 'warn', m: r.name + ': no circuit time zone.' });
    var rt = s.r ? isoMs(s.r) : null; if (rt != null) { if (prevEnd != null && rt <= prevEnd) out.push({ l: 'error', m: r.name + ' is not after the previous round.' }); prevEnd = rt; }
    if (r.circuit && r.circuit.lat != null && (Math.abs(r.circuit.lat) > 90 || Math.abs(r.circuit.lon) > 180)) out.push({ l: 'error', m: r.name + ': coordinates out of range.' });
  });
  var R = doc.rules || {}; [['race', 'Race points'], ['sprint', 'Sprint points']].forEach(function (k) { var a = R[k[0]] || []; for (var i = 1; i < a.length; i++) if (a[i] > a[i - 1]) out.push({ l: 'error', m: k[1] + ' must not increase down the order.' }); });
  return out;
}
async function saveSeason(y, mutate, what) {
  var doc = JSON.parse(JSON.stringify(DB.seasons[y] || { y: y, teams: [], drivers: [], cal: [], testing: [], rules: { race: DEFAULT_RULES.race, sprint: DEFAULT_RULES.sprint, flPoint: false, shortFactor: 0.5 }, v: 0 })); mutate(doc); doc.v = (doc.v || 0) + 1; doc.upd = NOW();
  var errs = validateSeason(doc).filter(function (x) { return x.l === 'error'; }); var before = validateSeason(DB.seasons[y] || {}).filter(function (x) { return x.l === 'error'; }).map(function (x) { return x.m; });
  var fresh = errs.filter(function (e) { return before.indexOf(e.m) < 0; }); if (fresh.length) throw new Error(fresh[0].m);
  await writeDoc('s/' + y, doc, what); toast('Saved: ' + what);
}
function guard(p) { return p.catch(function (e) { toast(e && e.message || 'Could not save'); throw e; }); }
function slug(s) { return String(s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || uid(); }
function countrySelect(val, onch) { var sel = h('select', { onchange: function () { onch && onch(sel.value); } }, h('option', { value: '' }, '—')); var ct = BAKED.dict.CT; Object.keys(ct).sort(function (a, b) { return ct[a][1].localeCompare(ct[b][1]); }).forEach(function (k) { sel.appendChild(h('option', { value: k, selected: k === val ? '' : null }, ct[k][1])); }); return sel; }
function fld(label, input) { return h('label', { class: 'field' }, h('span', { text: label }), input); }
/* ----- Admin screen ----- */
function adminSignIn(v) {
  var msg = h('div', { class: 'small', style: 'color:var(--bad);min-height:18px;margin-bottom:8px', role: 'alert' }), em = h('input', { type: 'email', autocomplete: 'username', placeholder: 'Email', required: '' }), pw = h('input', { type: 'password', autocomplete: 'current-password', placeholder: 'Password', required: '' }), go = h('button', { class: 'btn pri', type: 'submit', style: 'width:100%' }, 'Sign in');
  var f = h('form', { class: 'card', onsubmit: async function (ev) { ev.preventDefault(); go.disabled = true; msg.textContent = ''; try { await window.PWDB.signIn(em.value.trim(), pw.value); location.hash = 'admin'; location.reload(); } catch (e) { msg.textContent = e && e.message || 'Could not sign in'; go.disabled = false; } } }, h('h2', { text: 'Admin sign in' }), h('label', { class: 'field' }, 'Email', em), h('label', { class: 'field' }, 'Password', pw), msg, go);
  v.appendChild(f); v.appendChild(h('div', { class: 'small muted', text: 'Only the owner can edit. Everyone else uses the read-only app.' }));
}
function adminSignOut(v) {
  if (!window.PWDB) return;
  v.appendChild(h('button', { class: 'btn', style: 'width:100%;margin-top:16px', onclick: async function () { try { await window.PWDB.signOut(); } catch (e) { } location.hash = 'now'; location.reload(); } }, 'Sign out'));
}
function renderAdmin(v) {
  v.appendChild(topBar('Admin'));
  if (!DB.admin) {
    if (!window.PWDB) { v.appendChild(h('div', { class: 'msg', text: 'Only the owner can edit. Viewers get the read-only app.' })); return; }
    var box = h('div'); v.appendChild(box);
    window.PWDB.session().then(function (s) { if (s) { box.appendChild(h('div', { class: 'msg', text: 'You are signed in, but this account is not an admin.' })); adminSignOut(box); } else adminSignIn(box); }, function () { adminSignIn(box); });
    return;
  }
  renderAdminPanel(v); adminSignOut(v);
}
async function runAdminSync(steps, say) {
  var mod = await import(new URL('sync-core.mjs', document.baseURI).href), who = 'admin'; try { who = (await DB.db.userId()) || 'admin'; } catch (e) { }
  var io = { by: who, loadJson: function (n) { return fetch(n).then(function (r) { return r.json(); }); }, del: dbDel, say: say || function () { }, now: NOW, sleep: function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); }, fetch: function (u) { return fetch(u); },
    get: function (col) { return DB.db.list(col); },
    getOne: function (p) { return DB.db.get(p); },
    put: function (p, d) { return dbSet(p, d); },
    putIf: async function (p, d, expect, field) { try { await DB.db.setIf(p, JSON.parse(JSON.stringify(d)), expect, field); return true; } catch (e) { if (e && e.code === 'conflict') return false; throw e; } } };
  return mod.runSync(io, { steps: steps });
}
function adminSyncRun(steps, label) { toast('Updating ' + label.toLowerCase() + '…'); return runAdminSync(steps).then(function (r) { toast(r.errors.length ? 'Updated with errors: ' + r.errors[0] : (r.changes ? label + ' updated (' + r.changes + ' change' + (r.changes > 1 ? 's' : '') + ')' : label + ' already up to date')); render(); }, function (e) { toast('Update failed: ' + (e && e.message || e)); }); }
function syncCard() {
  var st = syncStatus(), out = h('pre', { id: 'synclog', class: 'small', style: 'white-space:pre-wrap;margin:10px 0 0;max-height:240px;overflow:auto;color:var(--mute);display:' + (S.syncLog ? 'block' : 'none') }, S.syncLog || '');
  var info = h('div', { class: 'small muted', text: st ? 'Last automatic update ' + fmtDT(st.at, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) + (st.by === 'sync' ? ' (scheduled job)' : ' (you)') + ' · ' + (st.changes ? st.changes + ' change' + (st.changes > 1 ? 's' : '') : 'nothing changed') + (st.errors && st.errors.length ? ' · problems: ' + st.errors.join(' | ') : '') : 'The scheduled job has not run yet. Press Update everything to fill it in now.' });
  var notes = st && st.notes && st.notes.length ? h('div', { class: 'small', style: 'margin-top:6px;color:var(--mute)' }, st.notes.map(function (n) { return h('div', { text: n.replace(/^! /, '⚠ ') }); })) : null;
  /* the log lives in S so it survives the redraws that the update's own writes cause */
  function log(t) { S.syncLog += t; var el = $('#synclog') || out; el.style.display = 'block'; el.textContent = S.syncLog; el.scrollTop = el.scrollHeight; }
  function run(steps) { if (S.syncBusy) return; S.syncBusy = true; S.syncLog = ''; log('Updating…\n'); runAdminSync(steps, function (l) { log(l + '\n'); }).then(function (r) { log(r.errors.length ? 'Finished with problems.' : 'Finished.'); }, function (e) { log('Failed: ' + (e && e.message || e) + '\nA browser may block the data sources; the scheduled job still works.'); }).then(function () { S.syncBusy = false; }); }
  function b(label, steps, cls) { var x = h('button', { class: 'btn ' + (cls || 'sm'), onclick: function () { run(steps); } }, label); return x; }
  return h('div', { class: 'card' }, h('h2', { text: 'Automatic updates' }), h('div', { class: 'small muted', style: 'margin-bottom:8px', text: 'Calendar, session times, teams, drivers, pre-season testing, results and weather update by themselves (about every 30 minutes Friday to Monday, every 6 hours otherwise). Use these buttons to update right now. Your own edits to names, laps and similar details are kept; official times, entries and results overwrite older values.' }), info,
    h('div', { class: 'row', style: 'margin-top:10px;gap:8px;flex-wrap:wrap' }, b('Update everything', ['calendar', 'roster', 'testing', 'results', 'weather'], 'pri'), b('Calendar', ['calendar']), b('Teams and drivers', ['roster']), b('Testing', ['testing']), b('Results', ['results']), b('Weather', ['weather'])), out, notes || h("span"));
}
function renderAdminPanel(v) {
  if (!DB.db) { v.appendChild(h('div', { class: 'msg err', text: DB.err || 'The page database is not available, so nothing can be saved.' })); return; }
  v.appendChild(syncCard());
  var ys = adminYears(), y = S.adminYear; if (y == null || (ys.indexOf(y) < 0 && ys.length)) y = S.adminYear = ys[ys.length - 1];
  var bar = h('div', { class: 'row', style: 'margin-bottom:12px;flex-wrap:wrap' }); ys.forEach(function (yy) { bar.appendChild(h('button', { class: 'btn' + (yy === y ? ' pri' : ''), onclick: function () { S.adminYear = yy; render(); } }, String(yy))); });
  var next = ys.length ? ys[ys.length - 1] + 1 : FIRST_EDITABLE; bar.appendChild(h('button', { class: 'btn ghost', onclick: function () { createSeason(next); } }, '+ Start ' + next + (ys.length ? ' from ' + (next - 1) : ' from ' + BAKED.last))); v.appendChild(bar);
  if (!ys.length) { v.appendChild(h('div', { class: 'msg', text: 'No season is set up yet. Start ' + next + ' to copy the ' + BAKED.last + ' teams and drivers, then add the calendar.' })); return; }
  var doc = DB.seasons[y], errs = validateSeason(doc), ne = errs.filter(function (x) { return x.l === 'error'; }).length;
  function acc(title, open, body, badge) { var d = h('details', { class: 'acc', open: open || S['acc' + title] ? '' : null, ontoggle: function () { S['acc' + title] = d.open; } }, h('summary', null, title, badge ? h('span', { class: 'tag', style: 'margin-left:8px', text: badge }) : null), h('div', null, body)); return d; }
  v.appendChild(acc('Checks', ne > 0, h('div', null, errs.length ? errs.map(function (e) { return h('div', { class: 'small', style: 'padding:4px 0;color:' + (e.l === 'error' ? 'var(--bad)' : 'var(--warn)') }, (e.l === 'error' ? '✕ ' : '! ') + e.m); }) : h('div', { class: 'muted', text: 'All checks pass.' })), ne ? ne + ' to fix' : errs.length + ' notes'));
  v.appendChild(acc('Teams', false, teamsAdmin(y, doc), String((doc.teams || []).length)));
  v.appendChild(acc('Drivers', false, driversAdmin(y, doc), String((doc.drivers || []).length)));
  v.appendChild(acc('Calendar and sessions', true, h('div', null, h('div', { class: 'small muted', style: 'margin-bottom:8px', text: 'Rounds and session times are fetched automatically from the official calendar (via Jolpica). Official times overwrite edits to session times; names, laps and other details you change are kept.' }), calAdmin(y, doc)), String((doc.cal || []).length)));
  v.appendChild(acc('Results', true, resultsAdmin(y, doc)));
  v.appendChild(acc('Scoring rules', false, rulesAdmin(y, doc)));
  v.appendChild(acc('Pre-season testing', false, testAdmin(y, doc), String((doc.testing || []).length)));
  v.appendChild(acc('Weather snapshot', false, weatherAdmin(y, doc)));
  v.appendChild(h('div', { class: 'small muted', style: 'margin-top:8px', text: 'Seasons up to ' + BAKED.last + ' are built in and cannot be edited by anyone.' }));
}
async function createSeason(y) {
  var from = y - 1, teams = [], drivers = [];
  if (DB.seasons[from]) { teams = JSON.parse(JSON.stringify(DB.seasons[from].teams || [])); drivers = JSON.parse(JSON.stringify(DB.seasons[from].drivers || [])); }
  else { var s = getSeason(BAKED.last), st = computeStandings(s), tin = {}; seasonRoster(s).forEach(function (r) { var d = driverInfo(r.id); if (!tin[r.team]) { var t = teamInfo(r.team); tin[r.team] = 1; teams.push({ id: r.team, name: t.name, color: /^#/.test(t.color) ? t.color : '#888888', nat: t.nat }); } drivers.push({ id: r.id, first: d.first, last: d.last, code: d.code, number: r.num != null ? r.num : d.num, nat: d.nat, team: r.team }); }); }
  try { await guard(writeDoc('s/' + y, { y: y, teams: teams, drivers: drivers, cal: [], testing: [], rules: { race: DEFAULT_RULES.race, sprint: DEFAULT_RULES.sprint, flPoint: false, shortFactor: 0.5 }, v: 1, upd: NOW() }, 'Start ' + y + ' from ' + from)); S.adminYear = y; render(); adminSyncRun(['calendar', 'roster', 'testing'], 'Season ' + y); } catch (e) { }
}
function listAdmin(items, rowFn, addLabel, onAdd) { var d = h('div'); items.forEach(function (it, i) { d.appendChild(rowFn(it, i)); }); d.appendChild(h('button', { class: 'btn', style: 'margin-top:10px', onclick: onAdd }, addLabel)); return d; }
function teamsAdmin(y, doc) {
  return listAdmin(doc.teams || [], function (t) { return h('div', { class: 'row', style: 'min-height:46px;border-bottom:1px solid var(--line)' }, h('span', { class: 'bar', style: 'background:' + (t.color || '#888') }), h('span', { class: 'grow', text: t.name }), h('button', { class: 'btn sm', onclick: function () { teamForm(y, t); } }, 'Edit')); }, '+ Add team', function () { teamForm(y, null); });
}
function teamForm(y, t) {
  var m = Object.assign({ color: '#808080' }, t || {}), body = h('div');
  var name = h('input', { value: m.name || '' }), col = h('input', { type: 'color', value: m.color }), hex = h('input', { value: m.color, maxlength: 7 }); col.oninput = function () { hex.value = col.value; }; hex.oninput = function () { if (/^#[0-9a-fA-F]{6}$/.test(hex.value)) col.value = hex.value; };
  var nat = countrySelect(m.nat);
  body.appendChild(fld('Name', name)); body.appendChild(h('div', { class: 'grid2' }, fld('Official colour', col), fld('Hex', hex))); body.appendChild(fld('Country', nat));
  var row = h('div', { class: 'row', style: 'margin-top:12px' }, h('button', { class: 'btn pri', onclick: function () { guard(saveSeason(y, function (doc) { var rec = { id: m.id || slug(name.value), name: name.value.trim(), color: hex.value, nat: nat.value }; var i = doc.teams.findIndex(function (x) { return x.id === rec.id; }); if (i >= 0) doc.teams[i] = rec; else doc.teams.push(rec); }, (t ? 'Edit team ' : 'Add team ') + name.value)).then(function () { bg._close(); render(); }, function () { }); } }, 'Save'));
  if (t) row.appendChild(h('button', { class: 'btn', onclick: function () { guard(saveSeason(y, function (doc) { if (doc.drivers.some(function (d) { return d.team === t.id && d.active !== false; })) throw new Error('Move or remove its drivers first.'); doc.teams = doc.teams.filter(function (x) { return x.id !== t.id; }); }, 'Remove team ' + t.name)).then(function () { bg._close(); render(); }, function () { }); } }, 'Remove')); body.appendChild(row);
  var bg = sheet(t ? 'Edit team' : 'Add team', body);
}
function driversAdmin(y, doc) {
  return listAdmin(doc.drivers || [], function (d) { return h('div', { class: 'row', style: 'min-height:46px;border-bottom:1px solid var(--line);opacity:' + (d.active === false ? .5 : 1) }, h('span', { class: 'bar', style: 'background:' + ((doc.teams.filter(function (t) { return t.id === d.team; })[0] || {}).color || '#888') }), h('span', { class: 'code', style: 'width:44px', text: d.code }), h('span', { class: 'grow', text: d.first + ' ' + d.last + (d.number != null ? '  #' + d.number : '') }), h('button', { class: 'btn sm', onclick: function () { driverForm(y, d); } }, 'Edit')); }, '+ Add driver', function () { driverForm(y, null); });
}
function driverForm(y, d) {
  var m = Object.assign({ active: true }, d || {}), doc = DB.seasons[y], body = h('div'), first = h('input', { value: m.first || '' }), last = h('input', { value: m.last || '' }), code = h('input', { value: m.code || '', maxlength: 3, style: 'text-transform:uppercase' }), num = h('input', { type: 'number', value: m.number == null ? '' : m.number }), nat = countrySelect(m.nat), team = h('select', null, h('option', { value: '' }, '— team —'), doc.teams.map(function (t) { return h('option', { value: t.id, selected: t.id === m.team ? '' : null }, t.name); })), act = h('input', { type: 'checkbox', checked: m.active !== false ? '' : null }), lockd = h('input', { type: 'checkbox', checked: m.lock ? '' : null });
  body.appendChild(h('div', { class: 'grid2' }, fld('First name', first), fld('Last name', last))); body.appendChild(h('div', { class: 'grid3' }, fld('Code (3 letters)', code), fld('Number', num), fld('Country', nat))); body.appendChild(fld('Team', team)); body.appendChild(h('label', { class: 'row', style: 'min-height:40px' }, act, h('span', { text: 'On the grid this season' }))); body.appendChild(h('label', { class: 'row', style: 'min-height:40px' }, lockd, h('span', { text: 'Lock: automatic updates leave this driver alone' })));
  body.appendChild(h('div', { class: 'row', style: 'margin-top:12px' }, h('button', { class: 'btn pri', onclick: function () { guard(saveSeason(y, function (dc) { var rec = { id: m.id || slug(first.value + '-' + last.value), first: first.value.trim(), last: last.value.trim(), code: code.value.toUpperCase(), number: num.value === '' ? null : +num.value, nat: nat.value, team: team.value, active: act.checked }; var edited = d && (rec.active !== (d.active !== false) || rec.team !== d.team || rec.number !== (d.number == null ? null : d.number)), untouched = lockd.checked === !!m.lock; if (lockd.checked || (edited && untouched)) rec.lock = true; var i = dc.drivers.findIndex(function (x) { return x.id === rec.id; }); if (i >= 0) dc.drivers[i] = rec; else dc.drivers.push(rec); }, (d ? 'Edit driver ' : 'Add driver ') + code.value.toUpperCase())).then(function () { bg._close(); render(); }, function () { }); } }, 'Save')));
  var bg = sheet(d ? 'Edit driver' : 'Add driver', body);
}
function allTZ() { try { return Intl.supportedValuesOf('timeZone'); } catch (e) { return ['UTC', 'Europe/London', 'Europe/Brussels', 'America/New_York', 'Asia/Tokyo', 'Australia/Melbourne', 'Asia/Dubai']; } }
function calAdmin(y, doc) {
  return listAdmin((doc.cal || []).slice().sort(function (a, b) { return a.n - b.n; }), function (r) { var t = r.sessions && r.sessions.r ? isoMs(r.sessions.r) : null; return h('div', { class: 'row', style: 'min-height:48px;border-bottom:1px solid var(--line)' }, h('span', { class: 'pos', style: 'width:26px', text: String(r.n) }), h('span', { class: 'flag' }, flagEl(r.ctry)), h('span', { class: 'grow' }, h('div', { text: r.name }), h('div', { class: 'small muted', text: (r.format === 'sprint' ? 'Sprint weekend' : 'Normal weekend') + (t ? ' · ' + fmtDT(t, { day: 'numeric', month: 'short' }) : '') })), h('button', { class: 'btn sm', onclick: function () { raceForm(y, r); } }, 'Edit')); }, '+ Add race', function () { raceForm(y, null); });
}
function CT_dem(cid) { var c = BAKED.dict.CT[cid]; return c ? (c[2] || c[1]) : ''; }
function raceForm(y, r) {
  var doc = DB.seasons[y], m = JSON.parse(JSON.stringify(r || { n: (doc.cal.reduce(function (a, b) { return Math.max(a, b.n); }, 0)) + 1, format: 'normal', sessions: {}, circuit: {}, tz: '' })); m.circuit = m.circuit || {};
  var body = h('div'), name = h('input', { value: m.name || '' }), cname = h('input', { value: m.circuit.name || '' }), place = h('input', { value: m.circuit.place || '' }), lat = h('input', { type: 'number', step: 'any', value: m.circuit.lat == null ? '' : m.circuit.lat }), lon = h('input', { type: 'number', step: 'any', value: m.circuit.lon == null ? '' : m.circuit.lon }), tz = h('input', { list: 'tzlist', value: m.tz || m.circuit.tz || '' }), ctry = countrySelect(m.ctry), laps = h('input', { type: 'number', value: m.laps || '' }), round = h('input', { type: 'number', value: m.n }), lockr = h('input', { type: 'checkbox', checked: m.lock ? '' : null }), fmt = h('select', null, ['normal', 'sprint'].map(function (f) { return h('option', { value: f, selected: f === m.format ? '' : null }, f === 'sprint' ? 'Sprint weekend (no practice 2 and 3)' : 'Normal weekend'); }));
  var dl = h('datalist', { id: 'tzlist' }, allTZ().map(function (z) { return h('option', { value: z }); }));
  var autoName = ''; var pre = h('select', { onchange: function () { var c = BAKED.dict.CI[pre.value]; if (!c) return; cname.value = c[0]; place.value = c[1]; ctry.value = c[2]; lat.value = c[3]; lon.value = c[4]; tz.value = c[5]; m.circuitId = pre.value; if (!name.value || name.value === autoName) { name.value = c[7] || (CT_dem(c[2]) + ' Grand Prix'); autoName = name.value; } } }, h('option', { value: '' }, '— pick a known circuit to fill in —'), Object.keys(BAKED.dict.CI).filter(function (k) { return BAKED.dict.CI[k][6] >= 2010 || (m.circuitId === k); }).sort(function (a, b) { return BAKED.dict.CI[a][0].localeCompare(BAKED.dict.CI[b][0]); }).map(function (k) { return h('option', { value: k }, BAKED.dict.CI[k][0] + ' (' + BAKED.dict.CI[k][1] + ')'); }));
  var sessBox = h('div'); var inputs = {};
  function drawSess() { sessBox.innerHTML = ''; var order = fmt.value === 'sprint' ? ['fp1', 'sq', 'sp', 'q', 'r'] : ['fp1', 'fp2', 'fp3', 'q', 'r']; sessBox.appendChild(h('div', { class: 'small muted', style: 'margin:6px 0', text: 'Type start times in circuit local time; they are stored as UTC.' })); order.forEach(function (k) { var cur = m.sessions[k] && m.sessions[k].length > 10 ? utcToZonedParts(isoMs(m.sessions[k]), tz.value || 'UTC') : null; var d = h('input', { type: 'date', value: cur ? cur.year + '-' + cur.month + '-' + cur.day : '' }), t = h('input', { type: 'time', value: cur ? cur.hour + ':' + cur.minute : '' }); inputs[k] = [d, t]; d.dataset.auto = cur ? '' : '1'; d.onchange = function () { d.dataset.auto = ''; cascadeDates(k); }; sessBox.appendChild(h('div', { class: 'grid2', style: 'align-items:end' }, fld(SESS[k] + ' date', d), fld('Local time', t))); }); }
  /* after a date is typed, the following sessions are filled in: second session the same day, third and fourth the next day, the race the day after that; anything typed by hand stays */
  function cascadeDates(from) { var order = Object.keys(inputs), dayOf = fmt.value === 'sprint' ? { fp1: 0, sq: 0, sp: 1, q: 1, r: 2 } : { fp1: 0, fp2: 0, fp3: 1, q: 1, r: 2 }, v = inputs[from][0].value; if (!v) return; var p = v.split('-').map(Number), base = Date.UTC(p[0], p[1] - 1, p[2]) - dayOf[from] * 864e5; order.forEach(function (k) { if (k === from || !inputs[k]) return; var d = inputs[k][0]; if (d.value && d.dataset.auto !== '1') return; var dt = new Date(base + dayOf[k] * 864e5); d.value = dt.getUTCFullYear() + '-' + pad(dt.getUTCMonth() + 1) + '-' + pad(dt.getUTCDate()); d.dataset.auto = '1'; }); }
  fmt.onchange = drawSess; tz.onchange = drawSess; drawSess();
  body.appendChild(dl); body.appendChild(fld('Circuit preset', pre)); body.appendChild(h('div', { class: 'grid2' }, fld('Round', round), fld('Race name (e.g. Belgian Grand Prix)', name))); body.appendChild(h('div', { class: 'grid2' }, fld('Circuit', cname), fld('Place', place))); body.appendChild(h('div', { class: 'grid3' }, fld('Country', ctry), fld('Latitude', lat), fld('Longitude', lon))); body.appendChild(h('div', { class: 'grid2' }, fld('Circuit time zone', tz), fld('Race laps (optional)', laps))); body.appendChild(fld('Weekend format', fmt)); body.appendChild(sessBox); body.appendChild(h('label', { class: 'row', style: 'min-height:40px' }, lockr, h('span', { text: 'Lock: automatic updates leave this race alone' })));
  var row = h('div', { class: 'row', style: 'margin-top:12px' }, h('button', { class: 'btn pri', onclick: function () {
    var zone = tz.value || 'UTC', sessions = {}; try { Object.keys(inputs).forEach(function (k) { var d = inputs[k][0].value, t = inputs[k][1].value; if (d && t) { var p = d.split('-').map(Number), q = t.split(':').map(Number); sessions[k] = isoOf(zonedToUtc(p[0], p[1], p[2], q[0], q[1], zone)); } }); } catch (e) { toast('That time zone is not valid.'); return; }
    guard(saveSeason(y, function (dc) { var rec = { n: +round.value, id: m.id || slug(name.value), name: name.value.trim(), circuitId: m.circuitId || slug(cname.value), circuit: { name: cname.value.trim(), place: place.value.trim(), lat: lat.value === '' ? null : +lat.value, lon: lon.value === '' ? null : +lon.value, tz: zone }, ctry: ctry.value, tz: zone, format: fmt.value, sessions: sessions, laps: laps.value ? +laps.value : null }; if (lockr.checked) rec.lock = true; if (!rec.name) throw new Error('Give the race a name.'); var i = dc.cal.findIndex(function (x) { return x.n === (r ? r.n : rec.n); }); if (i >= 0) dc.cal[i] = rec; else { if (dc.cal.some(function (x) { return x.n === rec.n; })) throw new Error('Round ' + rec.n + ' already exists.'); dc.cal.push(rec); } }, (r ? 'Edit race ' : 'Add race ') + name.value)).then(function () { bg._close(); render(); }, function () { }); } }, 'Save'));
  if (r) row.appendChild(h('button', { class: 'btn', onclick: function () { guard(saveSeason(y, function (dc) { dc.cal = dc.cal.filter(function (x) { return x.n !== r.n; }); }, 'Remove race ' + r.name)).then(function () { bg._close(); render(); }, function () { }); } }, 'Remove')); body.appendChild(row);
  var bg = sheet(r ? 'Edit race' : 'Add race', body);
}
function resultsAdmin(y, doc) {
  var season = getSeason(y), d = h('div'); if (!season || !season.races.length) { d.appendChild(h('div', { class: 'muted', text: 'Add races to the calendar first.' })); return d; }
  season.races.forEach(function (r) { var kinds = r.fmt === 'sprint' ? ['fp1', 'sq', 'sg', 'sp', 'q', 'g', 'r'] : ['fp1', 'fp2', 'fp3', 'q', 'g', 'r']; var row = h('div', { style: 'padding:8px 0;border-bottom:1px solid var(--line)' }, h('div', { style: 'font-weight:600;margin-bottom:6px', text: r.n + '. ' + r.name })); var b = h('div', { class: 'row', style: 'flex-wrap:wrap;gap:6px' }); kinds.forEach(function (k) { var has = r.res[k] && r.res[k].length; b.appendChild(h('button', { class: 'btn sm' + (has ? '' : ' ghost'), onclick: function () { openEditor(season, r, k); } }, (has ? '✓ ' : '') + SESS[k].replace('Practice ', 'P').replace('Sprint qualifying', 'SQ').replace('Sprint starting grid', 'Sprint grid'))); }); if (r.res.r && r.res.r.length) b.appendChild(h('label', { class: 'row small', style: 'min-height:40px' }, h('input', { type: 'checkbox', checked: r.short_race ? '' : null, onchange: function (e) { var on = e.target.checked; var rd = JSON.parse(JSON.stringify(DB.races[r.key] || { y: y, n: r.n, res: r.res })); rd.short = on; guard(writeDoc('r/' + r.key, rd, 'Round ' + r.n + (on ? ': shortened race' : ': full distance'))); } }), h('span', { text: 'Shortened (reduced points)' }))); row.appendChild(b); d.appendChild(row); }); return d;
}
function rulesAdmin(y, doc) {
  var R = doc.rules || {}, rp = h('input', { value: (R.race || []).join(', ') }), sp = h('input', { value: (R.sprint || []).join(', ') }), fl = h('input', { type: 'checkbox', checked: R.flPoint ? '' : null }), sf = h('input', { type: 'number', step: '0.05', value: R.shortFactor == null ? 0.5 : R.shortFactor });
  var parse = function (s) { return s.split(/[ ,]+/).filter(Boolean).map(Number); };
  return h('div', null, h('div', { class: 'small muted', style: 'margin-bottom:8px', text: 'Defaults are the current rules. Changing them re-scores this season only.' }), fld('Race points, P1 first', rp), fld('Sprint points, P1 first', sp), h('label', { class: 'row', style: 'min-height:40px' }, fl, h('span', { text: 'Point for the fastest lap (top 10 finishers)' })), fld('Share of points for a shortened race', sf), h('button', { class: 'btn pri', onclick: function () { guard(saveSeason(y, function (dc) { dc.rules = { race: parse(rp.value), sprint: parse(sp.value), flPoint: fl.checked, shortFactor: +sf.value }; if (dc.rules.race.some(isNaN) || dc.rules.sprint.some(isNaN)) throw new Error('Points must be numbers.'); }, 'Edit scoring rules')); } }, 'Save rules'));
}
function testAdmin(y, doc) {
  var d = h('div'); d.appendChild(h('div', { class: 'small muted', style: 'margin-bottom:8px', text: 'Testing days are fetched automatically (dates, times and best laps). They also feed the round 1 forecast, and are dropped from it once round 1 has a result. Everything can be edited here.' }));
  (doc.testing || []).forEach(function (t, i) {
    d.appendChild(h('div', { class: 'row', style: 'min-height:46px;border-bottom:1px solid var(--line)' }, h('span', { class: 'flag' }, flagEl(t.ctry)), h('span', { class: 'grow' }, h('div', { text: t.label || ('Day ' + (i + 1)) }), h('div', { class: 'small muted', text: (t.start ? fmtDT(isoMs(t.start), { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) + ' · ' : '') + (t.rows || []).length + ' drivers' })), h('button', { class: 'btn sm', onclick: function () { testDetails(y, i); } }, 'Details'), h('button', { class: 'btn sm', style: 'margin-left:6px', onclick: function () { openEditor(getSeason(y), { n: 0, key: 'test' + i, name: t.label || 'Testing', res: {}, testIndex: i }, 'test'); } }, 'Laps')));
  });
  d.appendChild(h('div', { class: 'row', style: 'margin-top:10px;gap:8px;flex-wrap:wrap' },
    h('button', { class: 'btn', onclick: function () { guard(saveSeason(y, function (dc) { dc.testing = dc.testing || []; dc.testing.push({ label: 'Testing day ' + (dc.testing.length + 1), rows: [] }); }, 'Add testing day')).then(function () { testDetails(y, DB.seasons[y].testing.length - 1); }, function () { }); } }, '+ Add testing day'),
    h('button', { class: 'btn', onclick: function () { adminSyncRun(['testing'], 'Testing'); } }, 'Fetch testing now')));
  var w = h('input', { type: 'number', step: '0.05', min: '0', max: '1', value: doc.testWeight == null ? CFG_TESTW : doc.testWeight }); d.appendChild(h('div', { class: 'row', style: 'margin-top:10px' }, fld('Testing weight (0–1, small by default: no history to fit)', w), h('button', { class: 'btn sm', onclick: function () { guard(saveSeason(y, function (dc) { dc.testWeight = +w.value; }, 'Testing weight ' + w.value)); } }, 'Save'))); return d;
}
function testDetails(y, i) {
  var t = JSON.parse(JSON.stringify(DB.seasons[y].testing[i] || {})), body = h('div');
  var label = h('input', { value: t.label || '' }), start = h('input', { type: 'datetime-local', value: t.start ? String(t.start).slice(0, 16) : '' }), end = h('input', { type: 'datetime-local', value: t.end ? String(t.end).slice(0, 16) : '' }), place = h('input', { value: t.place || '' }), ctry = countrySelect(t.ctry), lockt = h('input', { type: 'checkbox', checked: t.lock ? '' : null });
  body.appendChild(fld('Name', label)); body.appendChild(h('div', { class: 'grid2' }, fld('Start (UTC)', start), fld('End (UTC)', end))); body.appendChild(h('div', { class: 'grid2' }, fld('Place', place), fld('Country', ctry))); body.appendChild(h('label', { class: 'row', style: 'min-height:40px' }, lockt, h('span', { text: 'Lock: automatic updates leave this day alone' })));
  var bg; body.appendChild(h('div', { class: 'row', style: 'margin-top:12px' },
    h('button', { class: 'btn pri', onclick: function () { guard(saveSeason(y, function (dc) { var x = dc.testing[i]; x.label = label.value.trim() || x.label; x.start = start.value ? start.value.slice(0, 16) + 'Z' : null; x.end = end.value ? end.value.slice(0, 16) + 'Z' : null; x.place = place.value.trim(); x.ctry = ctry.value; if (lockt.checked) x.lock = true; else delete x.lock; dc.testing.sort(function (a, b) { return String(a.start || '9').localeCompare(String(b.start || '9')); }); }, 'Edit ' + (label.value || 'testing day'))).then(function () { bg._close(); render(); }, function () { }); } }, 'Save'),
    h('button', { class: 'btn', onclick: function () { guard(saveSeason(y, function (dc) { dc.testing.splice(i, 1); }, 'Remove testing day')).then(function () { bg._close(); render(); }, function () { }); } }, 'Remove')));
  bg = sheet('Testing day', body);
}
var CFG_TESTW = 0.2;
function weatherAdmin(y, doc) {
  var d = h('div'); d.appendChild(h('div', { class: 'small muted', style: 'margin-bottom:8px', text: 'The automatic update fills in weather from Open-Meteo. To correct it by hand, pick the race and fill in °C and Rain % per session; the next update overwrites your numbers. The prediction model uses the Rain % of Qualifying and Race (temperature is only shown). Without it, it uses a climate estimate for the circuit.' }));
  var next = (doc.cal || []).slice().sort(function (a, b) { return a.n - b.n; }); if (!next.length) return d.appendChild(h('div', { class: 'muted', text: 'Add races first.' })), d;
  var sel = h('select', null, next.map(function (r) { return h('option', { value: r.n }, r.n + '. ' + r.name); })), src = h('input', { value: 'manual entry', placeholder: 'e.g. BBC Weather, Meteoblue or my own estimate', 'aria-label': 'Where the forecast comes from' }), box = h('div'); d.appendChild(h('div', { class: 'small muted', style: 'margin-bottom:8px', text: 'Source: just say where these numbers come from, for example “BBC Weather” or “own estimate”. It is printed under the weather on the Now tab. Leave “manual entry” if you do not care.' }));
  function draw() { box.innerHTML = ''; var r = next.filter(function (x) { return x.n === +sel.value; })[0], keys = Object.keys(r.sessions || {}).sort(function (a, b) { return r.sessions[a] < r.sessions[b] ? -1 : 1; }), cur = DB.weather[y + '_' + pad(r.n)], ins = {}; if (!keys.some(function (k) { return r.sessions[k].length > 10; })) box.appendChild(h('div', { class: 'msg', text: 'This race has no session start times yet. Add them under Races (edit the race) first; the weather rows appear per session once a time is set.' })); keys.sort(function (a, b) { return (a === 'q' || a === 'r' ? 0 : 1) - (b === 'q' || b === 'r' ? 0 : 1) || (r.sessions[a] < r.sessions[b] ? -1 : 1); }); keys.forEach(function (k) { if (r.sessions[k].length <= 10) return; var hr = cur && cur.hours && cur.hours.filter(function (x) { return x.k === k; })[0]; var t = h('input', { type: 'number', value: hr ? hr.temp : '' }), p = h('input', { type: 'number', min: 0, max: 100, value: hr ? hr.pp : '' }); ins[k] = [t, p]; box.appendChild(h('div', { class: 'grid3', style: 'align-items:end' }, h('b', { text: SESS[k] + (k === 'q' || k === 'r' ? ' · used by the model' : '') }), fld('°C', t), fld('Rain %', p))); }); box.appendChild(h('button', { class: 'btn pri', onclick: function () { var hours = []; keys.forEach(function (k) { if (!ins[k]) return; var tv = ins[k][0].value, pv = ins[k][1].value; if (tv === '' && pv === '') return; hours.push({ k: k, t: r.sessions[k], temp: tv === '' ? null : +tv, pp: pv === '' ? null : +pv }); }); guard(writeDoc('w/' + y + '_' + pad(r.n), { at: NOW(), source: src.value, hours: hours }, 'Weather snapshot, round ' + r.n)); } }, 'Save forecast')); }
  sel.onchange = draw; d.appendChild(fld('Race', sel)); d.appendChild(fld('Source', src)); d.appendChild(box); draw(); return d;
}
async function saveResult(season, race, kind, rows, fl, short, pole) {
  var key = race.key, cur = JSON.parse(JSON.stringify(DB.races[key] || { y: season.y, n: race.n, res: {} })); cur.res = cur.res || {}; if (rows.length) cur.res[kind] = rows; else delete cur.res[kind]; if (kind === 'r') cur.fl = fl || null; if (short != null) cur.short = short; if (pole) cur.pole = pole; cur.upd = NOW();
  await writeDoc('r/' + key, cur, 'Round ' + race.n + ' ' + SESS[kind] + (rows.length ? ' result' : ' cleared'));
}
/* ----- single result-entry component (every session type, every editable season) ----- */
var EDIT = { open: false };
function serialize(kind, items, roster, race) {
  var team = {}; roster.forEach(function (r) { team[r.id] = r; }); var out = [], pos = 0, grid = {}, gsrc = kind === 'sp' ? (race.res.sg && race.res.sg.length ? race.res.sg : race.res.sq) : (race.res.g && race.res.g.length ? race.res.g : race.res.q); (gsrc || []).forEach(function (x) { grid[x[1]] = x[0]; }); var fromG = !!(kind === 'sp' ? race.res.sg && race.res.sg.length : race.res.g && race.res.g.length);
  var fin = items.filter(function (i) { return i.status === 'FIN'; }), rest = items.filter(function (i) { return i.status !== 'FIN'; });
  fin.concat(rest).forEach(function (it) { var p = it.status === 'FIN' ? ++pos : it.status, t = (team[it.id] || {}).team || '', num = (team[it.id] || {}).num; var lap = parseLap(it.lap), laps = it.laps ? +it.laps : null;
    if (kind === 'r' || kind === 'sp') out.push([p, it.id, t, (!fromG && it.grid !== '' && it.grid != null && +it.grid >= 0 ? +it.grid : (typeof grid[it.id] === 'number' ? grid[it.id] : null)), laps, null, null, it.reason || null, num]);
    else if (kind === 'q' || kind === 'sq') out.push([p, it.id, t, null, null, null, lap, num]);
    else out.push([p, it.id, t, lap, laps, num]); });
  return out;
}
function itemsFrom(rows, kind) { return (rows || []).map(function (x) { var st = typeof x[0] === 'number' ? 'FIN' : (x[0] === 'EX' ? 'DSQ' : x[0] === 'NC' ? 'DNF' : x[0]); var lap = (kind === 'q' || kind === 'sq') ? x[6] : (kind === 'r' || kind === 'sp') ? null : x[3]; return { id: x[1], status: ['FIN', 'DNF', 'DNS', 'DSQ'].indexOf(st) >= 0 ? st : 'DNF', lap: lap ? fmtMs(lap) : '', laps: (kind === 'r' || kind === 'sp' ? x[4] : (kind === 'test' ? x[4] : x[4])) || '', reason: x[7] || '', grid: (kind === 'r' || kind === 'sp') && x[3] != null ? x[3] : '' }; }); }
/* ----- starting-grid screen: start/finish line on top, staggered boxes, data below each driver's name ----- */
function openGridEditor(season, race, kind) {
  var roster = rosterForRace(season, race), draftKey = 'pw.draft.' + season.y + '.' + race.key + '.' + kind, qrows = (kind === 'g' ? race.res.q : race.res.sq) || [], qpos = {};
  qrows.forEach(function (x) { if (typeof x[0] === 'number') qpos[x[1]] = x[0]; });
  function fromQ() { return qrows.filter(function (x) { return typeof x[0] === 'number'; }).sort(function (a, b) { return a[0] - b[0]; }).map(function (x) { return { id: x[1], pit: false, note: '' }; }); }
  var ex = race.res[kind], st = { items: ex && ex.length ? ex.slice().sort(function (a, b) { return a[0] - b[0]; }).map(function (x) { return { id: x[1], pit: !!x[4], note: x[7] || '' }; }) : fromQ(), pole: race.pole || 'L' };
  var dr = jparse(LS.get(draftKey), null), restored = false; if (dr && dr.items && dr.items.length && JSON.stringify(dr) !== JSON.stringify(st)) { st = dr; restored = true; }
  var root = h('div', { class: 'full' }), body = h('div', { class: 'wrap', style: 'padding-top:12px' }); root.appendChild(body); layer(root); EDIT.open = true;
  function draft() { LS.set(draftKey, JSON.stringify(st)); }
  function close() { EDIT.open = false; document.removeEventListener('keydown', keyh); $('#layer').innerHTML = ''; render(); }
  var keyh = function (e) { if (e.key === 'Escape' && !$('#layer .sheet-bg')) close(); }; document.addEventListener('keydown', keyh);
  function ordered() { return st.items.filter(function (x) { return !x.pit; }).concat(st.items.filter(function (x) { return x.pit; })); }
  function idxOf(it) { return st.items.indexOf(it); }
  function moveBy(it, d) { var o = ordered(), i = o.indexOf(it), j = i + d; if (j < 0 || j >= o.length || o[j].pit !== it.pit) return; o.splice(i, 1); o.splice(j, 0, it); st.items = o; draft(); draw(); }
  function box(it, slot) {
    var di = driverInfo(it.id), t = (roster.filter(function (r) { return r.id === it.id; })[0] || {}).team, q = qpos[it.id], gridPos = it.pit ? null : st.items.filter(function (x) { return !x.pit; }).indexOf(it) + 1, delta = q != null && gridPos ? q - gridPos : null;
    var b = h('div', { class: 'gbox' + (it.pit ? ' pit' : '') });
    b.appendChild(h('div', { class: 'gh', 'aria-label': it.pit ? 'Pit lane' : 'Grid position ' + gridPos }, h('b', { text: it.pit ? 'PIT' : 'P' + gridPos }), teamBar(t || ''), h('span', { class: 'code', text: di.code })));
    b.appendChild(h('div', { class: 'gname', text: di.last }));
    b.appendChild(h('div', { class: 'gdata small' }, q != null ? h('span', { class: 'muted', text: 'Quali P' + q }) : h('span', { class: 'muted', text: 'No quali' }), delta ? h('span', { style: 'color:' + (delta > 0 ? 'var(--good, #2fbf71)' : '#e5484d') + ';font-weight:600', text: (delta > 0 ? '▲' : '▼') + Math.abs(delta) }) : null));
    b.appendChild(h('input', { class: 'gnote', placeholder: 'Penalty / note', 'aria-label': 'Note for ' + di.last + ', for example a 3-place penalty', value: it.note || '', onchange: function (e) { it.note = e.target.value.trim(); draft(); } }));
    b.appendChild(h('div', { class: 'gbtn' }, h('button', { class: 'btn sm kb', 'aria-label': 'Move forward one place', onclick: function () { moveBy(it, -1); } }, '↑'), h('button', { class: 'btn sm kb', 'aria-label': 'Move back one place', onclick: function () { moveBy(it, 1); } }, '↓'), h('button', { class: 'btn sm kb', 'aria-pressed': it.pit ? 'true' : 'false', title: 'Start from the pit lane', onclick: function () { it.pit = !it.pit; st.items = ordered(); draft(); draw(); } }, 'Pit'), h('button', { class: 'btn sm kb', 'aria-label': 'Take off the grid', title: 'Not starting', onclick: function () { st.items.splice(idxOf(it), 1); draft(); draw(); } }, '✕')));
    return b;
  }
  function draw() {
    var scroll = root.scrollTop; body.innerHTML = ''; st.items = ordered();
    body.appendChild(h('div', { class: 'top' }, h('button', { class: 'btn', onclick: close }, icon('back'), 'Back'), h('h1', { style: 'font-size:20px', text: race.name + ' · ' + SESS[kind] }), h('button', { class: 'btn pri', onclick: save }, 'Save')));
    if (restored) body.appendChild(h('div', { class: 'msg', text: 'Restored your unsaved draft.' }));
    body.appendChild(h('div', { class: 'small muted', style: 'margin-bottom:8px', text: 'Fill in who really starts where: it starts as the ' + (kind === 'g' ? 'qualifying' : 'sprint qualifying') + ' order. Move drivers for penalties, send them to the pit lane, or take them off if they do not start. The forecast uses this order.' }));
    body.appendChild(h('div', { class: 'row', style: 'flex-wrap:wrap;gap:6px;margin-bottom:10px' }, h('span', { class: 'small muted', text: 'Pole position is on the' }), h('div', { class: 'seg' }, ['L', 'R'].map(function (s) { return h('button', { 'aria-pressed': st.pole === s ? 'true' : 'false', onclick: function () { st.pole = s; draft(); draw(); } }, s === 'L' ? 'Left' : 'Right'); })), h('span', { class: 'small muted', text: 'as seen from behind the grid. Set it per circuit; I have no verified list.' })));
    body.appendChild(h('div', { class: 'row', style: 'flex-wrap:wrap;gap:6px;margin-bottom:10px' }, h('button', { class: 'btn sm', title: qrows.length ? '' : 'Enter the ' + (kind === 'g' ? 'qualifying' : 'sprint qualifying') + ' result first', onclick: function () { if (!qrows.length) { toast('Enter the ' + (kind === 'g' ? 'qualifying' : 'sprint qualifying') + ' result first.'); return; } st.items = fromQ(); draft(); draw(); } }, 'Start from qualifying'), h('button', { class: 'btn sm', onclick: function () { st.items = []; draft(); draw(); } }, 'Clear')));
    var gridItems = st.items.filter(function (x) { return !x.pit; }), pitItems = st.items.filter(function (x) { return x.pit; });
    var wrap = h('div', { class: 'gridwrap card' }); wrap.appendChild(h('div', { class: 'sfline' }, h('span', { text: 'START / FINISH' })));
    var poleC = h('div', { class: 'gcol' }), otherC = h('div', { class: 'gcol off' }); gridItems.forEach(function (it, i) { (i % 2 === 0 ? poleC : otherC).appendChild(box(it, i)); });
    if (!gridItems.length) wrap.appendChild(h('div', { class: 'muted', style: 'padding:14px', text: 'No drivers on the grid yet. Add them from the list below.' }));
    wrap.appendChild(h('div', { class: 'gcols' }, st.pole === 'L' ? poleC : otherC, st.pole === 'L' ? otherC : poleC));
    if (pitItems.length) { var pr = h('div', { class: 'pitrow' }, h('div', { class: 'small muted', text: 'Pit lane' })); var pw = h('div', { class: 'gcols' }); pitItems.forEach(function (it, i) { pw.appendChild(box(it, i)); }); pr.appendChild(pw); wrap.appendChild(pr); }
    body.appendChild(wrap);
    var rest = roster.filter(function (r) { return !st.items.some(function (x) { return x.id === r.id; }); }), pool = h('div', { class: 'card pool', style: 'padding:10px;margin-top:10px' }, h('h2', { text: 'Not on the grid' }));
    if (!rest.length) pool.appendChild(h('div', { class: 'muted small', text: 'Everyone is on the grid.' })); var pg = h('div', { class: 'pick' }); rest.forEach(function (r) { var di = driverInfo(r.id); pg.appendChild(h('button', { onclick: function () { st.items.push({ id: r.id, pit: false, note: '' }); draft(); draw(); } }, teamBar(r.team), h('b', { text: di.code }), h('span', { class: 'muted small', text: di.last }))); }); pool.appendChild(pg); body.appendChild(pool);
    body.appendChild(h('div', { class: 'small muted', style: 'margin-top:10px', text: 'Use the arrows to move a driver. Drafts save automatically on this device.' })); root.scrollTop = scroll;
  }
  async function save() {
    var o = ordered(), n = 0, rows = o.map(function (it) { var team = (roster.filter(function (r) { return r.id === it.id; })[0] || {}); n++; return [n, it.id, team.team || '', qpos[it.id] != null ? qpos[it.id] : null, it.pit ? 1 : null, null, null, it.note || null, team.num]; });
    try { await guard(saveResult(season, race, kind, rows, null, null, st.pole)); LS.del(draftKey); close(); } catch (e) { }
  }
  draw();
}
function openEditor(season, race, kind) {
  if (kind === 'g' || kind === 'sg') return openGridEditor(season, race, kind);
  var roster = rosterForRace(season, race), ids = roster.map(function (r) { return r.id; }), isTest = kind === 'test', draftKey = 'pw.draft.' + season.y + '.' + race.key + '.' + kind;
  var existing = isTest ? ((DB.seasons[season.y].testing[race.testIndex] || {}).rows || []).map(function (x) { return [1, x.driver, '', x.lap, x.laps]; }) : race.res[kind], st = { items: itemsFrom(existing, kind), fl: race.fl || null };
  var dr = jparse(LS.get(draftKey), null); var restored = false; if (dr && dr.items && dr.items.length && JSON.stringify(dr.items) !== JSON.stringify(st.items)) { st = dr; restored = true; }
  var root = h('div', { class: 'full' }), body = h('div', { class: 'wrap', style: 'padding-top:12px' }); root.appendChild(body); layer(root); EDIT.open = true;
  var showLap = kind === 'q' || kind === 'sq' || kind === 'fp1' || kind === 'fp2' || kind === 'fp3' || isTest, showStatus = kind === 'r' || kind === 'sp', showFL = kind === 'r', showLaps = isTest || kind.indexOf('fp') === 0;
  function draft() { LS.set(draftKey, JSON.stringify(st)); }
  function close() { EDIT.open = false; $('#layer').innerHTML = ''; render(); }
  var keyh = function (e) { if (e.key === 'Escape' && !$('#layer .sheet-bg')) { document.removeEventListener('keydown', keyh); close(); } }; document.addEventListener('keydown', keyh);
  function move(i, d) { var j = i + d; if (j < 0 || j >= st.items.length) return; var t = st.items[i]; st.items[i] = st.items[j]; st.items[j] = t; draft(); draw(); }
  function rem(i) { st.items.splice(i, 1); draft(); draw(); }
  function addId(id) { if (st.items.some(function (x) { return x.id === id; })) return; st.items.push({ id: id, status: 'FIN', lap: '', laps: '', grid: '' }); draft(); }
  var listEl; function qPosOf(id) { var rows = kind === 'sp' ? race.res.sq : race.res.q, f = (rows || []).filter(function (x) { return x[1] === id; })[0]; return f && typeof f[0] === 'number' ? f[0] : null; }
  function rowEl(it, i) {
    var di = driverInfo(it.id), t = (roster.filter(function (r) { return r.id === it.id; })[0] || {}).team, fin = it.status === 'FIN', posn = fin ? st.items.slice(0, i).filter(function (x) { return x.status === 'FIN'; }).length + 1 : posLabel(it.status);
    var row = h('div', { class: 'erow' }, h('div', { class: 'h', 'aria-label': 'Position ' + posn, text: String(posn) }), teamBar(t || ''), h('span', { class: 'code', style: 'width:42px', text: di.code }));
    row.appendChild(h('span', { class: 'grow small muted', text: di.last }));
    if (showStatus) row.appendChild(h('select', { 'aria-label': 'Status', style: 'min-height:40px;border-radius:8px;border:1px solid var(--line);background:var(--panel2)', onchange: function (e) { it.status = e.target.value; draft(); draw(); } }, ['FIN', 'DNF', 'DNS', 'DSQ'].map(function (s) { return h('option', { value: s, selected: s === it.status ? '' : null }, s); })));
    if (showFL && fin) row.appendChild(h('button', { class: 'btn sm', 'aria-pressed': st.fl === it.id ? 'true' : 'false', title: 'Fastest lap', style: st.fl === it.id ? 'background:#8a2be2;color:#fff' : '', onclick: function () { st.fl = st.fl === it.id ? null : it.id; draft(); draw(); } }, 'FL'));
    if (showLap) row.appendChild(h('input', { placeholder: '1:23.456', title: 'Lap time as minutes:seconds.thousandths, for example 1:23.456', inputmode: 'decimal', 'aria-label': 'Lap time, minutes:seconds.thousandths, for example 1:23.456', value: it.lap, style: 'width:96px;min-height:40px;border-radius:8px;border:1px solid var(--line);background:var(--panel2);padding:0 6px', onchange: function (e) { var v = e.target.value.trim(), ms = parseLap(v.replace(',', '.')); if (v && ms == null) { e.target.style.borderColor = '#e5484d'; e.target.title = 'Not a valid time. Use 1:23.456 (minutes:seconds.thousandths).'; toast('Lap time looks wrong. Use 1:23.456'); } else { e.target.style.borderColor = ''; if (ms != null) { it.lap = fmtMs(ms); e.target.value = it.lap; } else it.lap = ''; } draft(); } }));
    if (showLaps) row.appendChild(h('input', { placeholder: 'laps', 'aria-label': 'Laps driven', type: 'number', value: it.laps || '', style: 'width:56px;min-height:40px;border-radius:8px;border:1px solid var(--line);background:var(--panel2);padding:0 6px', onchange: function (e) { it.laps = e.target.value; draft(); } }));
    row.appendChild(h('button', { class: 'btn sm kb', 'aria-label': 'Move up', disabled: i === 0, onclick: function () { move(i, -1); } }, '↑')); row.appendChild(h('button', { class: 'btn sm kb', 'aria-label': 'Move down', disabled: i === st.items.length - 1, onclick: function () { move(i, 1); } }, '↓')); row.appendChild(h('button', { class: 'btn sm kb', 'aria-label': 'Remove', onclick: function () { rem(i); } }, '✕'));
    return row;
  }
  function draw() {
    var scroll = root.scrollTop; body.innerHTML = '';
    body.appendChild(h('div', { class: 'top' }, h('button', { class: 'btn', onclick: function () { document.removeEventListener('keydown', keyh); close(); } }, icon('back'), 'Back'), h('h1', { style: 'font-size:20px', text: (isTest ? race.name : race.name + ' · ' + SESS[kind]) }), h('button', { class: 'btn pri', onclick: save }, 'Save')));
    if (restored) body.appendChild(h('div', { class: 'msg', text: 'Restored your unsaved draft.' })); body.appendChild(h('div', { class: 'row', style: 'flex-wrap:wrap;margin-bottom:10px;gap:6px' }, kind === 'r' && race.res.q && race.res.q.length ? h('button', { class: 'btn sm', onclick: function () { st.items = itemsFrom(race.res.q.filter(function (x) { return typeof x[0] === 'number'; }), 'q').map(function (x) { return { id: x.id, status: 'FIN', lap: '', laps: '', grid: '' }; }); draft(); draw(); } }, 'Start from qualifying') : null, !isTest ? h('button', { class: 'btn sm', onclick: fromForecast }, 'Start from the forecast') : null, h('button', { class: 'btn sm', onclick: function () { st.items = []; draft(); draw(); } }, 'Clear')));
    if (showLap) body.appendChild(h('div', { class: 'small muted', style: 'margin-bottom:8px', text: 'Lap time format: minutes:seconds.thousandths, for example 1:23.456 (use 59.874 for under a minute). Optional. The order below is what counts; lap times never re-sort it.' + (kind === 'q' || kind === 'sq' ? ' Grid penalties go in the Starting grid screen.' : '') }));
    var ed = h('div', { class: 'ed' }); listEl = h('div', { class: 'card', style: 'padding:6px' }, h('h2', { style: 'padding:6px 8px 0', text: 'Classification' })); if (!st.items.length) listEl.appendChild(h('div', { class: 'muted', style: 'padding:14px', text: 'Tap a driver to add them.' })); st.items.forEach(function (it, i) { listEl.appendChild(rowEl(it, i)); });
    var poolEl = h('div', { class: 'card pool', style: 'padding:10px' }, h('h2', { text: 'Drivers' })); var rest = roster.filter(function (r) { return !st.items.some(function (x) { return x.id === r.id; }); }); if (!rest.length) poolEl.appendChild(h('div', { class: 'muted small', text: 'Everyone is in the list.' })); var pg = h('div', { class: 'pick' }); rest.forEach(function (r) { var di = driverInfo(r.id); pg.appendChild(h('button', { onclick: function () { addId(r.id); draw(); } }, teamBar(r.team), h('b', { text: di.code }), h('span', { class: 'muted small', text: di.last }))); }); poolEl.appendChild(pg); poolEl.appendChild(h('button', { class: 'btn sm', style: 'margin-top:8px', disabled: !rest.length, onclick: function () { rest.forEach(function (r) { addId(r.id); }); draw(); } }, 'Add all remaining'));
    ed.appendChild(listEl); ed.appendChild(poolEl); body.appendChild(ed); body.appendChild(h('div', { class: 'small muted', style: 'margin-top:10px', text: 'Drafts save automatically on this device.' })); root.scrollTop = scroll;
  }
  async function fromForecast() { try { toast('Running the forecast…'); await ensureForecast(season, race); var t0 = Date.now(); while ((!FC.cur || !FC.cur.res) && Date.now() - t0 < 15000) await new Promise(function (r) { setTimeout(r, 150); }); var res = FC.cur && FC.cur.res; if (!res) throw new Error('no forecast'); var ord = res.drivers.slice().sort(function (a, b) { return a.ePos - b.ePos; }); st.items = ord.filter(function (d) { return ids.indexOf(d.id) >= 0; }).map(function (d) { return { id: d.id, status: 'FIN', lap: '', laps: '' }; }); draft(); draw(); } catch (e) { toast('The forecast is not ready yet.'); } }
  async function save() {
    var rows = serialize(kind, st.items, roster, race);
    try { if (isTest) { await guard(saveSeason(season.y, function (dc) { dc.testing[race.testIndex].rows = st.items.map(function (x) { return { driver: x.id, lap: parseLap(x.lap), laps: x.laps ? +x.laps : null }; }); }, race.name + ' saved')); } else await guard(saveResult(season, race, kind, rows, st.fl, null)); LS.del(draftKey); document.removeEventListener('keydown', keyh); close(); } catch (e) { }
  }
  draw();
}
window.renderAdmin = renderAdmin; window.EDIT = EDIT;
