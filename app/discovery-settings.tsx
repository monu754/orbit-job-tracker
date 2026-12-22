"use client";

import { useState } from "react";
import { api, useApp } from "./lib";
import { LocationSelect } from "./location-select";

const split = (value: string) => value.split(",").map((s) => s.trim()).filter(Boolean);

export function DiscoverySettings() {
  const { d, run, reload, scan, busy } = useApp();
  const p = d.preferences;
  const [roles, setRoles] = useState(p?.roles || "both");
  const [level, setLevel] = useState(p?.level || "early");
  const [locations, setLocations] = useState<string[]>(p?.locations || []);
  const [location, setLocation] = useState("");
  const [pickerKey, setPickerKey] = useState(0);
  const [greenhouse, setGreenhouse] = useState(p?.boards?.greenhouse?.join(", ") || "");
  const [lever, setLever] = useState(p?.boards?.lever?.join(", ") || "");
  return (
    <form className="panel pad stack discoverySettings" onSubmit={(e) => {
      e.preventDefault();
      void run(async () => {
        await api("discovery/preferences", { roles, level, locations, boards: { greenhouse: split(greenhouse), lever: split(lever) } });
        await reload();
      }, "Discovery preferences saved");
    }}>
      <h2>Discovery preferences</h2>
      <p>Personalize recommendation order. Location preferences give matching roles a boost and keep other locations available.</p>
      <div className="gridFields">
        <label>Preferred roles<select value={roles} onChange={(e) => setRoles(e.target.value as typeof roles)}>
          <option value="both">Technical and sales</option><option value="technical">Technical</option><option value="sales">Sales</option>
        </select></label>
        <label>Experience level<select value={level} onChange={(e) => setLevel(e.target.value as typeof level)}>
          <option value="early">Early career</option><option value="all">All levels</option>
        </select></label>
      </div>
      <fieldset className="locationPreferences"><legend>Preferred locations</legend>
        <small>Add up to 8 cities or Remote.</small>
        <LocationSelect key={pickerKey} value={location} onChange={setLocation} />
        <button type="button" className="outline" disabled={!location.trim() || locations.length >= 8 || locations.includes(location)} onClick={() => {
          setLocations([...locations, location.trim()]); setLocation(""); setPickerKey(pickerKey + 1);
        }}>Add location</button>
        <div className="row wrap">{locations.map(l => <button type="button" className="outline" key={l} onClick={() => setLocations(locations.filter(x => x !== l))} aria-label={`Remove ${l}`}>{l} ×</button>)}</div>
      </fieldset>
      <details className="installGuide">
        <summary>Add employer job boards</summary>
        <p>Expand supported discovery with public Greenhouse or Lever board identifiers. The identifier is the company part of its board URL. Up to five per provider.</p>
        <div className="gridFields">
          <label>Greenhouse identifiers<input value={greenhouse} maxLength={410} placeholder="company, anothercompany" onChange={(e) => setGreenhouse(e.target.value)} /></label>
          <label>Lever identifiers<input value={lever} maxLength={410} placeholder="company, anothercompany" onChange={(e) => setLever(e.target.value)} /></label>
        </div>
      </details>
      <div className="row wrap"><button className="primary" disabled={busy}>Save preferences</button>
        <button type="button" className="outline" disabled={d.scanning || busy} onClick={scan}>Refresh saved feeds</button></div>
    </form>
  );
}
