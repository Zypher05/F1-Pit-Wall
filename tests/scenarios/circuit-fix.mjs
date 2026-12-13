const race = (round, name, circuit, lat, long, locality, country, date, time) => ({ round: String(round), raceName: name, date, time, Circuit: { circuitName: circuit, Location: { lat, long, locality, country } } });
// A round made earlier from the geocoder has slightly wrong coordinates; the circuits table corrects it. A new round gets the table's coordinates.
export default {
  store: { 's/2027': { y: 2027, v: 3, teams: [], drivers: [], rules: {}, testing: [], cal: [
    { n: 1, id: 'austrian-grand-prix', name: 'Austrian Grand Prix', circuitId: 'red-bull-ring', circuit: { name: 'Red Bull Ring', place: 'Spielberg', lat: 48.23, lon: 14.9, tz: 'Europe/Vienna' }, ctry: 'at', tz: 'Europe/Vienna', format: 'normal', sessions: { r: '2027-06-27T13:00Z' } }] } },
  external(u) {
    if (/ergast\/f1\/2027\.json/.test(u)) return { MRData: { RaceTable: { Races: [
      race(1, 'Austrian Grand Prix', 'Red Bull Ring', '47.2197', '14.7647', 'Spielberg', 'Austria', '2027-06-27', '13:00:00Z'),
      race(2, 'Belgian Grand Prix', 'Circuit de Spa-Francorchamps', '50.4372', '5.97139', 'Spa', 'Belgium', '2027-07-04', '13:00:00Z')] } } };
    if (/ergast\/f1\/2028\.json/.test(u)) return { MRData: { RaceTable: { Races: [] } } };
    if (/open-meteo|geocoding/.test(u)) return { timezone: 'Europe/Brussels', results: [{ latitude: 50.75, longitude: 5.9, timezone: 'Europe/Brussels', country_code: 'BE' }] };
    if (/openf1/.test(u)) return null;
  },
};
