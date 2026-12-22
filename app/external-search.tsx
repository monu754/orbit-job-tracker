import { useState } from "react";
import { api, Job, useApp } from "./lib";

type Card = { id: string; title: string; company: string; url: string; meta: string[] };

export function HiringCafeSearch({ query }: { query: string }) {
  const { open } = useApp();
  const [location, setLocation] = useState("India");
  const [results, setResults] = useState<Card[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function search() {
    setBusy(true);
    setError("");
    setResults(null);
    try {
      setResults(await api("external/hiringcafe/search", { query, location }));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Search unavailable.");
    } finally {
      setBusy(false);
    }
  }

  async function review(card: Card) {
    setBusy(true);
    setError("");
    try {
      const job: Partial<Job> = await api("external/hiringcafe/" + card.id);
      open(job, true);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Job details unavailable.");
    } finally {
      setBusy(false);
    }
  }

  return <div className="siteDirectory stack">
    <strong>Search HiringCafe in Orbit</strong>
    <small>Search public listings on demand. Review the employer’s posting before saving a result.</small>
    <div className="row wrap">
      <label>Search region
        <select aria-label="HiringCafe search region" value={location} onChange={e => {
          setLocation(e.target.value); setResults(null);
        }}>
          <option>India</option><option>Worldwide</option>
        </select>
      </label>
      <button className="outline" disabled={busy || query.trim().length < 2} onClick={() => void search()}>
        {busy ? "Searching…" : "Search HiringCafe"}
      </button>
    </div>
    {error && <p role="alert">{error}</p>}
    {results && !results.length && <small>No results returned. Try different keywords or a wider region.</small>}
    {results?.map(card => <article className="fitRow" key={card.id}>
      <strong>{card.title} · {card.company}</strong>
      <small>{card.meta.join(" · ")}</small>
      <div className="row wrap">
        <a className="link" href={card.url} target="_blank" rel="noreferrer">View on HiringCafe</a>
        <button className="outline" disabled={busy} onClick={() => void review(card)}>Review and save</button>
      </div>
    </article>)}
  </div>;
}
