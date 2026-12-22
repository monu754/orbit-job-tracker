"use client";

import { useEffect, useId, useState } from "react";

type State = { code: string; name: string; cities: string[] };
let locations: Promise<State[]> | undefined;
let countries: Promise<string[]> | undefined;

export function CountrySelect({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const [items, setItems] = useState<string[]>([]);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let active = true;
    countries ??= fetch("/countries.json").then(r => {
      if (!r.ok) throw Error("Country list unavailable");
      return r.json();
    }).catch(e => { countries = undefined; throw e; });
    countries.then(rows => { if (active) setItems(rows); }).catch(() => { if (active) setFailed(true); });
    return () => { active = false; };
  }, []);
  return <label>Country of residence
    {failed ? <input value={value} onChange={e => onChange(e.target.value)} /> :
      <select aria-label="Country of residence" value={value} onChange={e => onChange(e.target.value)} disabled={!items.length}>
        <option value="">{items.length ? "Choose a country" : "Loading countries…"}</option>
        {value && !items.includes(value) && <option value={value}>{value}</option>}
        {items.map(c => <option key={c} value={c}>{c}</option>)}
      </select>}
  </label>;
}
function loadLocations() {
  if (!locations) locations = fetch("/india-locations.json").then(r => {
    if (!r.ok) throw Error("Locations unavailable");
    return r.json();
  }).catch(e => { locations = undefined; throw e; });
  return locations;
}

export function LocationSelect({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const id = useId();
  const [states, setStates] = useState<State[]>([]);
  const [state, setState] = useState("");
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let active = true;
    loadLocations().then(data => { if (active) setStates(data); }).catch(() => { if (active) setFailed(true); });
    return () => { active = false; };
  }, []);
  useEffect(() => {
    if (!states.length || state || !value) return;
    if (value === "Remote") { setState("remote"); return; }
    const found = states.find(s => s.cities.some(c => value === c || value.startsWith(c + ",")));
    setState(found?.code || "other");
  }, [states, state, value]);
  const selected = states.find(s => s.code === state);
  const city = selected?.cities.find(c => value === c || value === `${c}, ${selected.name}, India` || value.startsWith(c + ","));
  if (failed) return <label>Location<input value={value} onChange={e => onChange(e.target.value)} /><small>City list unavailable. Enter your location.</small></label>;
  return <div className="locationSelect">
    <div><label htmlFor={`${id}-state`}>State or territory</label><select id={`${id}-state`} value={state} disabled={!states.length} onChange={e => {
      const next = e.target.value;
      setState(next);
      onChange(next === "remote" ? "Remote" : "");
    }}>
      <option value="">{states.length ? "Choose a state or territory" : "Loading locations…"}</option>
      {states.map(s => <option key={s.code} value={s.code}>{s.name}</option>)}
      <option value="remote">Remote</option><option value="other">Other location</option>
    </select></div>
    {selected && <div><label htmlFor={`${id}-city`}>City</label><select id={`${id}-city`} value={city || ""} onChange={e => onChange(e.target.value ? `${e.target.value}, ${selected.name}, India` : "")}>
      <option value="">Choose a city</option>
      {selected.cities.map(c => <option key={c} value={c}>{c}</option>)}
    </select></div>}
    {state === "other" && <label>Location<input value={value} placeholder="City, state or country" onChange={e => onChange(e.target.value)} /></label>}
    <small>Location data from <a className="link" href="https://github.com/dr5hn/countries-states-cities-database" target="_blank" rel="noreferrer">Countries States Cities Database</a>.</small>
  </div>;
}
