'use strict';
/* ===== Pit Wall core: helpers, data layers, standings engine ===== */
var BUILD = 10; // bump with every release; the label shows the season F1 is in, e.g. 2027.1
function versionLabel() { var y; try { y = activeYear(); } catch (e) { } return (y || new Date().getFullYear()) + '.' + BUILD; }
var NOW = function () { return window.__NOW ? window.__NOW() : Date.now(); };
var $ = function (s, r) { return (r || document).querySelector(s); };
function h(tag, props) {
  var e = document.createElement(tag), i, k, v;
  for (k in (props || {})) { v = props[k]; if (v == null || (v === false && k.slice(0, 5) !== 'aria-')) continue; if (typeof v === 'boolean' && k.slice(0, 5) === 'aria-') v = String(v); if (k === 'class') e.className = v; else if (k === 'style') e.setAttribute('style', v); else if (k.slice(0, 2) === 'on') e.addEventListener(k.slice(2), v); else if (k === 'text') e.textContent = v; else e.setAttribute(k, v === true ? '' : v); }
  for (i = 2; i < arguments.length; i++) add(e, arguments[i]);
  return e;
}
function add(e, c) { if (c == null || c === false) return; if (Array.isArray(c)) c.forEach(function (x) { add(e, x); }); else e.appendChild(typeof c === 'object' ? c : document.createTextNode(String(c))); }
var LS = { get: function (k) { try { return localStorage.getItem(k); } catch (e) { return null; } }, set: function (k, v) { try { localStorage.setItem(k, v); return true; } catch (e) { return false; } }, del: function (k) { try { localStorage.removeItem(k); } catch (e) { } } };
function jparse(s, d) { try { return s ? JSON.parse(s) : d; } catch (e) { return d; } }
function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
function pad(n) { return n < 10 ? '0' + n : '' + n; }
function toast(msg) { var t = h('div', { class: 'toast', role: 'status', text: msg }); document.body.appendChild(t); setTimeout(function () { t.remove(); }, 2600); }
var SESS = { fp1: 'Practice 1', fp2: 'Practice 2', fp3: 'Practice 3', sq: 'Sprint qualifying', sp: 'Sprint', q: 'Qualifying', g: 'Starting grid', sg: 'Sprint starting grid', r: 'Race' };
var SESS_DUR = { fp1: 60, fp2: 60, fp3: 60, sq: 45, sp: 35, q: 60, r: 125 };
var NOSTART = { DNS: 1, DNQ: 1, DNPQ: 1, DNP: 1 };
function posLabel(p) { return typeof p === 'number' ? String(p) : (p === 'EX' ? 'DSQ' : p === 'DNPQ' ? 'DNQ' : p === 'NC' ? 'NC' : p); }
function fmtMs(ms) { if (ms == null) return ''; var m = Math.floor(ms / 60000), s = (ms % 60000) / 1000; return m ? m + ':' + (s < 10 ? '0' : '') + s.toFixed(3) : s.toFixed(3); }
function parseLap(t) { if (t == null || t === '') return null; var m = String(t).trim().match(/^(?:(\d+):)?(\d+(?:\.\d+)?)$/); if (!m) return null; return Math.round(((m[1] ? +m[1] : 0) * 60 + parseFloat(m[2])) * 1000); }
function pct(p, d) { if (p == null) return ''; var v = p * 100; return (v >= 99.5 && v < 100 ? '>99.5' : v > 0 && v < 0.5 ? '<1' : v.toFixed(d || 0)) + '%'; }

/* ===== time zones ===== */
function tzOffsetMin(tz, utcMs) { var f = new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' }).formatToParts(new Date(utcMs)), o = {}; f.forEach(function (p) { o[p.type] = +p.value; }); return (Date.UTC(o.year, o.month - 1, o.day, o.hour, o.minute, o.second) - Math.floor(utcMs / 1000) * 1000) / 60000; }
function zonedToUtc(y, mo, d, hh, mi, tz) { // local wall time in tz -> UTC ms
  var guess = Date.UTC(y, mo - 1, d, hh, mi), off = tzOffsetMin(tz, guess), t = guess - off * 60000, off2 = tzOffsetMin(tz, t);
  if (off2 !== off) t = guess - off2 * 60000; return t;
}
function utcToZonedParts(ms, tz) { var f = new Intl.DateTimeFormat('en-GB', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }).formatToParts(new Date(ms)), o = {}; f.forEach(function (p) { o[p.type] = p.value; }); return o; }
function isoMs(s) { if (!s) return null; if (s.length <= 10) return Date.parse(s + 'T12:00:00Z'); return Date.parse(s.replace(/Z?$/, 'Z')); }
function isoOf(ms) { return new Date(ms).toISOString().slice(0, 16) + 'Z'; }
var devTZ = (function () { try { return Intl.DateTimeFormat().resolvedOptions().timeZone; } catch (e) { return 'UTC'; } })();
function fmtDT(ms, o) { return new Intl.DateTimeFormat(undefined, o || { weekday: 'short', hour: '2-digit', minute: '2-digit' }).format(new Date(ms)); }
function fmtDay(ms) { return new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short' }).format(new Date(ms)); }
function fmtCD(ms) { if (ms <= 0) return '0:00'; var s = Math.floor(ms / 1000), d = Math.floor(s / 86400), hh = Math.floor(s % 86400 / 3600), m = Math.floor(s % 3600 / 60), ss = s % 60; return d ? d + 'd ' + pad(hh) + 'h ' + pad(m) + 'm' : hh ? hh + 'h ' + pad(m) + 'm ' + pad(ss) + 's' : m + 'm ' + pad(ss) + 's'; }
