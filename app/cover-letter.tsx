import { useState } from "react";
import { Copy, Download, FileText } from "lucide-react";
import { api, Job, useApp } from "./lib";

export function CoverLetter({ job }: { job: Job }) {
  const { d, toast } = useApp();
  const [source, setSource] = useState("");
  const [recipient, setRecipient] = useState("");
  const [letter, setLetter] = useState("");
  const [original, setOriginal] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function create() {
    if (letter !== original && !window.confirm("Replace your edited draft?")) return;
    setBusy(true);
    setError("");
    try {
      const result = await api("jobs/" + job.id + "/cover-letter", {
        resume: source ? Number(source) : null,
        recipient,
      });
      setLetter(result.text);
      setOriginal(result.text);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not create the letter.");
    } finally {
      setBusy(false);
    }
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(letter);
      toast("Cover letter copied");
    } catch {
      setError("Clipboard unavailable. Select the draft text and copy it manually.");
    }
  }

  function saveFile() {
    const url = URL.createObjectURL(new Blob([letter], { type: "text/plain;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = ("cover-letter-" + job.company + "-" + job.title)
      .replace(/[^a-zA-Z0-9-]+/g, "-").slice(0, 120) + ".txt";
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  return (
    <section className="panel pad coverLetter">
      <div className="row">
        <FileText size={20} />
        <h3>Cover letter</h3>
      </div>
      <p>Create a draft for {job.title} at {job.company} using your saved profile or an original resume.</p>
      <div className="coverLetterFields">
        <label>
          Source for letter
          <select value={source} onChange={(e) => setSource(e.target.value)}>
            <option value="">Saved profile</option>
            {d.resumes.filter((r) => !r.generated).map((r) =>
              <option key={r.id} value={r.id}>{r.name}</option>
            )}
          </select>
        </label>
        <label>
          Recipient (optional)
          <input value={recipient} maxLength={100} placeholder="Hiring Team"
            onChange={(e) => setRecipient(e.target.value)} />
        </label>
      </div>
      {!job.description.trim() && <small>Add a job description to create a relevant letter.</small>}
      <button className="outline" disabled={busy || !job.description.trim()} onClick={() => void create()}>
        {busy ? "Creating…" : letter ? "Regenerate draft" : "Create cover letter"}
      </button>
      {error && <p role="alert">{error}</p>}
      {letter && <>
        <label>
          Edit your cover letter
          <textarea rows={14} value={letter} onChange={(e) => setLetter(e.target.value)} />
        </label>
        <small>Review all statements before using this draft. It stays in this page until you leave or refresh.</small>
        <div className="row wrap">
          <button className="outline" onClick={() => void copy()}><Copy size={16} /> Copy</button>
          <button className="outline" onClick={saveFile}><Download size={16} /> Download text</button>
        </div>
      </>}
    </section>
  );
}
