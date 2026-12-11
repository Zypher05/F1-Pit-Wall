const race = (round, name, circuit, lat, long, locality, country, date, time, extra = {}) => ({ round: String(round), raceName: name, date, time, Circuit: { circuitName: circuit, Location: { lat, long, locality, country } }, ...extra });
export default {
  store: { 's/2027': { y: 2027, v: 3, teams: [], drivers: [], rules: {}, testing: [], cal: [
    { n: 1, id: 'aus', name: 'My Custom Name GP', circuitId: 'albert-park', circuit: { name: 'Albert Park', place: 'Melbourne', lat: -37.8, lon: 144.9, tz: 'Australia/Melbourne' }, ctry: 'au', tz: 'Australia/Melbourne', format: 'normal', sessions: { fp1: '2027-03-05T01:30Z', r: '2027-03-07T04:00Z' }, laps: 58 },
    { n: 9, id: 'gone', name: 'Cancelled GP', circuit: {}, format: 'normal', sessions: {} }] } },
  external(u) {
    if (/ergast\/f1\/2027\.json/.test(u)) return { MRData: { RaceTable: { Races: [
      race(1, 'Australian Grand Prix', 'Albert Park', '-37.8497', '144.968', 'Melbourne', 'Australia', '2027-03-07', '03:00:00Z', { FirstPractice: { date: '2027-03-05', time: '01:30:00Z' }, Qualifying: { date: '2027-03-06', time: '05:00:00Z' } }),
      race(2, 'Chinese Grand Prix', 'Shanghai International Circuit', '31.3389', '121.22', 'Shanghai', 'China', '2027-03-14', '07:00:00Z', { FirstPractice: { date: '2027-03-12', time: '03:30:00Z' }, SprintQualifying: { date: '2027-03-12', time: '07:30:00Z' }, Sprint: { date: '2027-03-13', time: '03:00:00Z' }, Qualifying: { date: '2027-03-13', time: '07:00:00Z' } })] } } };
    if (/ergast\/f1\/2028\.json/.test(u)) return { MRData: { RaceTable: { Races: [] } } };
    if (/open-meteo|geocoding/.test(u)) return { timezone: 'Asia/Shanghai' };
    if (/openf1/.test(u)) return null;
  },
};
