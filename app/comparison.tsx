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
  onReview,
}: {
  job: Job;
  onPick?: (id: number | null) => void;
  source?: number | null;
  onReview?: () => void;
}) {
  const { d, open, go } = useApp();
  const ids = d.resumes
    .filter((r) => !r.generated)
    .map((r) => r.id)
    .join(",");
  const [matches, set] = useState<Fit[]>();
  const [error, fail] = useState("");
  useEffect(() => {
    set(undefined);
    fail("");
    if (!ids || !job.description.trim()) return;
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
  }, [job.id, job.description, job.title, ids]);
  if (!job.description.trim())
    return <small>Add a job description to compare original resumes.</small>;
  if (!ids)
    return (
      <div className="compactAdvice"><small>Upload an original resume to get recommendations.</small>
        <button className="outline" onClick={() => go("Resume library")}>Open resume library</button>
      </div>
    );
  if (error) return <small className="warning">{error}</small>;
  if (!matches)
    return <small>Comparing original resumes with the job description…</small>;
  const best = matches[0];
  if (!best) return <small>No original resumes could be compared.</small>;
  const tied = matches.filter((r) => r.score === best.score).length > 1;
  if (onReview) return (
    <div className="compactAdvice">
      <div><strong>{best.score === null ? "Resume evidence needs review" : (tied ? "Joint best fit · " : "Recommended · ") + best.name}</strong>
        <small>{best.score === null ? "Open advice to inspect the comparison." : best.score + "% resume relevance · Review suggestions before choosing a file."}</small></div>
      <button className="outline" onClick={onReview}>Review advice</button>
    </div>
  );
  return (
    <section className="resumeCompare">
      <strong>
        {best.score === null
          ? "No readable resume evidence"
          : tied
            ? "Joint best fit · " + best.score + "%"
            : "Best fit · " + best.name + " · " + best.score + "%"}
      </strong>
      <small>Scores estimate relevance to this description.</small>
      {matches.map((r, index) => (
        <div className="fitRow" key={r.id}>
          <strong>
            {index === 0 ? "Top-ranked · " : ""}
            {r.name} {r.score !== null && " · " + r.score + "%"}
          </strong>
          <a className="link" href={"/api/resumes/" + r.id}>
            Download original
          </a>
          {!!r.matched.length && (
            <small>Matches · {r.matched.join(", ")}</small>
          )}
          {!!r.missing.length && (
            <small>Requirements to review · {r.missing.join(", ")}</small>
          )}
          <ul className="suggestions">
            {r.suggestions.map((s) => (
              <li key={s}>{s}</li>
            ))}
          </ul>
          {onPick && r.score !== null && (
            <button
              className="outline"
              disabled={source === r.id}
              onClick={() => onPick(r.id)}
            >
              {source === r.id ? "Selected resume" : "Use this resume"}
            </button>
          )}
        </div>
      ))}
      {!onPick && (
        <button className="link" onClick={() => open(job)}>
          Open job details
        </button>
      )}
      <small>
        Make changes only where you have supporting experience, then upload your
        revised file.
      </small>
    </section>
  );
}
