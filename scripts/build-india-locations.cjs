const { Country, State, City } = require('country-state-city');
const { writeFileSync } = require('node:fs');

const states = State.getStatesOfCountry('IN').map(state => ({
  code: state.isoCode,
  name: state.name,
  cities: [...new Set(City.getCitiesOfState('IN', state.isoCode).map(city => city.name))].sort((a, b) => a.localeCompare(b)),
})).sort((a, b) => a.name.localeCompare(b.name));

writeFileSync('public/india-locations.json', JSON.stringify(states));
writeFileSync('public/countries.json', JSON.stringify(
  Country.getAllCountries().map(country => country.name).sort((a, b) => a.localeCompare(b))
));
console.log(`Wrote ${states.length} states and territories, ${states.reduce((n, s) => n + s.cities.length, 0)} city entries.`);
