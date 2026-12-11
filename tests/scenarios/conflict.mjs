import base from './jolpica-calendar.mjs';
// While the sync is about to write, an admin edit lands (version goes up, a driver is added). The sync must not lose it.
export default { ...base, beforePatch(store, path, n) { if (n === 1 && path === 's/2027') { store[path].v += 1; store[path].drivers.push({ id: 'admin-added', first: 'Admin', last: 'Added', code: 'ADD', number: 99, team: '', nat: '' }); } } };
