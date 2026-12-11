import test from 'node:test';
import assert from 'node:assert/strict';
import { applyEntries, sanity } from '../site/sync-core.mjs';

const mk = () => ({ y: 2027, teams: [{ id: 'mclaren', name: 'McLaren', color: '#ff8000' }, { id: 'haas', name: 'Haas', color: '#b6babd' }], drivers: [
  { id: 'lando-norris', first: 'Lando', last: 'Norris', code: 'NOR', number: 1, team: 'mclaren' },
  { id: 'esteban-ocon', first: 'Esteban', last: 'Ocon', code: 'OCO', number: 31, team: 'haas', active: false },
  { id: 'locked-guy', first: 'Locked', last: 'Guy', code: 'LOK', number: 7, team: 'haas', lock: true }] , cal: [], testing: [] });
const E = (last, code, team, number) => ({ first: 'X', last, code, teamName: team, number });

test('a locked driver is left alone', () => {
  const d = mk(); applyEntries(d, [E('Guy', 'LOK', 'McLaren', 99)], false);
  const g = d.drivers.find(x => x.id === 'locked-guy'); assert.equal(g.team, 'haas'); assert.equal(g.number, 7);
});
test('the pre-season list never reactivates an inactive driver', () => {
  const d = mk(); applyEntries(d, [E('Ocon', 'OCO', 'Haas', 31)], true);
  assert.equal(d.drivers.find(x => x.id === 'esteban-ocon').active, false);
});
test('a real race entry list does reactivate', () => {
  const d = mk(); applyEntries(d, [E('Ocon', 'OCO', 'Haas', 31)], false);
  assert.notEqual(d.drivers.find(x => x.id === 'esteban-ocon').active, false);
});
test('sanity finds bad data', () => {
  const d = mk(); assert.deepEqual(sanity(d), []);
  d.cal = [{ n: 1, id: 'a', sessions: { fp1: '2027-03-05T10:00Z', r: '2027-03-04T10:00Z' } }, { n: 1, id: 'b', sessions: { q: 'soon' } }];
  d.drivers[0].team = 'nope';
  const e = sanity(d).join('|'); assert.match(e, /duplicate round 1/); assert.match(e, /before an earlier/); assert.match(e, /bad time/); assert.match(e, /unknown team/);
});
