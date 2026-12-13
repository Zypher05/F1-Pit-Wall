import test from 'node:test';
import assert from 'node:assert/strict';
import { runSync } from './helpers/run.mjs';

test('calendar from Jolpica keeps your edits, updates official times, adds new rounds', () => {
  const r = runSync('jolpica-calendar', ['--calendar']), cal = r.store['s/2027'].cal, by = n => cal.find(x => x.n === n);
  assert.equal(r.status, 0, r.err);
  assert.equal(by(1).name, 'My Custom Name GP');           // your rename survives
  assert.equal(by(1).laps, 58);                            // so do your laps
  assert.equal(by(1).sessions.r, '2027-03-07T03:00Z');     // the official time wins
  assert.equal(by(2).format, 'sprint');                    // sprint weekend detected
  assert.ok(by(2).sessions.sq && by(2).sessions.sp);
  assert.ok(by(9));                                        // a round missing from the source is left, not deleted
  assert.match(r.log, /Cancelled GP.*not in the Jolpica calendar/);
});

test('an edit made while the sync runs is not lost', () => {
  const r = runSync('conflict', ['--calendar']), doc = r.store['s/2027'];
  assert.equal(r.status, 0, r.err);
  assert.ok(doc.drivers.some(d => d.id === 'admin-added'), 'admin edit survived');
  assert.ok(doc.cal.some(x => x.n === 2), 'sync change applied on the fresh copy');
  assert.equal(doc.v, 5);                                  // 3 -> 4 (admin) -> 5 (sync, second attempt)
  assert.match(r.log, /was changed while the sync ran/);
});

test('a sync logs only the parts it changed', () => {
  const r = runSync('jolpica-calendar', ['--calendar']), logs = Object.entries(r.store).filter(([k]) => k.startsWith('log/')).map(([, v]) => v), e = logs.find(x => x.path === 's/2027');
  assert.ok(e && e.part === 1, 'partial entry');
  assert.deepEqual(e.keys, ['cal']);
  assert.ok(!('drivers' in JSON.parse(e.after)));
});

test('the circuits table corrects old coordinates and supplies exact ones for new rounds', () => {
  const r = runSync('circuit-fix', ['--calendar']), cal = r.store['s/2027'].cal, by = n => cal.find(x => x.n === n);
  assert.equal(r.status, 0, r.err);
  assert.ok(Math.abs(by(1).circuit.lat - 47.2197) < 0.01, 'Spielberg fixed: ' + by(1).circuit.lat);
  assert.ok(Math.abs(by(2).circuit.lat - 50.4372) < 0.01, 'Spa from the table, not the geocoder: ' + by(2).circuit.lat);
});
