import { useEffect, useState } from "react";
import { api, Job, useApp } from "./lib";

type Fit = {
  id: number;
  name: string;
  score: number | null;
  matched: string[];
  missing: string[];
  suggestions: string[];
};

export function ResumeComparison({
  job,
  onPick,
  source,
}: {
  job: Job;
  onPick?: (id: number | null) => void;
  source?: number | null;
}) {
  const { d, open } = useApp();
  const inputs = d.resumes.filter((r) => !r.generated);
  const ids = inputs.map((r) => r.id).join(",");
  const [matches, set] = useState<Fit[]>();
  const [error, fail] = useState("");
  useEffect(() => {
    set(undefined);
    fail("");
    if (!ids.includes(",") || !job.description.trim()) return;
    let closed = false;
    api("jobs/" + job.id + "/resumes")
      .then((rows) => {
        if (!closed) set(rows);
      })
      .catch((e) => {
        if (!closed) fail(e.message);
      });
    return () => {
      closed = true;
    };
  }, [job.id, job.description, job.title, job.sales, job.tailorKey, ids]);
  if (inputs.length < 2 || !job.description.trim()) return null;
  if (error) return <small className="warning">{error}</small>;
  if (!matches)
    return (
      <small>Comparing {inputs.length} resumes with the job description…</small>
    );
  const best = matches[0];
  if (!best) return null;
  const tie = matches.filter((row) => row.score === best.score).length > 1;
  return (
    <div className="resumeCompare">
      {onPick && (
        <small>
          Automatic tailoring combines relevant projects and skills from all
          original resumes. Choose a base for education and experience if
          needed.
        </small>
      )}
      <strong>
        {best.score === null
          ? "No readable resume evidence"
          : tie
            ? "Joint best fit · " + best.score + "%"
            : "Best upload · " + best.name + " · " + best.score + "%"}
      </strong>
      {best.score !== null && (
        <small>
          {best.matched.length
            ? "Matches " + best.matched.slice(0, 5).join(", ")
            : "Ranked by description similarity"}
          . Scores measure resume relevance, not hiring odds.
        </small>
      )}
      <details>
        <summary>Compare {matches.length} resumes and review changes</summary>
        {matches.map((r) => (
          <div className="fitRow" key={r.id}>
            <div>
              <strong>{r.score === null ? "Unscored" : r.score + "%"}</strong> ·{" "}
              <a className="link" href={"/api/resumes/" + r.id}>
                {r.name}
              </a>{" "}
              <small>#{r.id}</small>
            </div>
            {!!r.matched.length && (
              <small>Matches · {r.matched.join(", ")}</small>
            )}
            {!!r.missing.length && (
              <small>Check requirements · {r.missing.join(", ")}</small>
            )}
            <ul className="suggestions">
              {r.suggestions.map((t) => (
                <li key={t}>{t}</li>
              ))}
            </ul>
            {onPick && job.tailorKey && r.score !== null && (
              <button
                className="outline"
                disabled={source === r.id}
                onClick={() => onPick(r.id)}
              >
                {source === r.id ? "Selected base" : "Use as base"}
              </button>
            )}
          </div>
        ))}
        {onPick ? (
          <small>
            The base supplies education and experience. Projects and skills are
            ranked across your originals. Review the PDF before attaching it.
          </small>
        ) : (
          <button className="link" onClick={() => open(job)}>
            Open job to tailor a resume
          </button>
        )}
      </details>
      {onPick && source != null && (
        <div>
          Tailoring from {inputs.find((r) => r.id === source)?.name} ·{" "}
          <button className="link" onClick={() => onPick(null)}>
            Use saved profile as base
          </button>
        </div>
      )}
    </div>
  );
}
