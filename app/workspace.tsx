import { useState } from "react";
import Link from "next/link";
import { sectionPath } from "./routes";
import { CountrySelect, LocationSelect } from "./location-select";
import { FirstSearchNotice } from "./search-notice";
import { ResumeComparison } from "./comparison";
import {
  ChevronLeft,
  ChevronRight,
  Upload,
  Download,
  FileText,
  Compass,
  History,
  CalendarDays,
  ShieldCheck,
  Trash2,
  Plus,
} from "lucide-react";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  CartesianGrid,
  XAxis,
  YAxis,
  Tooltip,
} from "recharts";
import {
  useApp,
  Profile,
  day,
  fmt,
  offset,
  agenda,
  schedule,
  api,
  labels,
  stats,
  Job,
  responded,
  verified,
  rank,
} from "./lib";

export function Activity({ max }: { max?: number }) {
  const { d, open } = useApp();
  return (
    <div className="activities">
      {d.events.slice(0, max).map((e) => {
        const j = d.jobs.find((j) => j.id === e.job),
          Icon =
            e.kind === "Resume"
              ? FileText
              : e.kind === "Discovery"
                ? Compass
                : History;
        return (
          <button key={e.id} disabled={!j} onClick={() => j && open(j)}>
            <i className={"tone t" + (e.kind === "Resume" ? 1 : 0)}>
              <Icon />
            </i>
            <div>
              {e.text}
              <small>
                {e.kind} ·{" "}
                {new Date(e.created).toLocaleString("en-GB", {
                  day: "numeric",
                  month: "short",
                  hour: "numeric",
                  minute: "2-digit",
                })}
              </small>
            </div>
          </button>
        );
      })}
      {!d.events.length && (
        <p className="empty">Activity appears here as you work.</p>
      )}
    </div>
  );
}
export function Week() {
  const { go, d } = useApp(),
    today = day(),
    start = (new Date().getDay() + 6) % 7;
  return (
    <div className="week">
      {"MTWTFSS".split("").map((letter, i) => {
        const date = offset(i - start);
        return (
          <button onClick={() => go("Calendar")} key={i}>
            <small>{letter}</small>
            <b
              className={
                (date === today ? "today " : "") +
                (agenda(d).some((a) => a.date.startsWith(date)) ? "marked" : "")
              }
            >
              {Number(date.slice(-2))}
            </b>
          </button>
        );
      })}
    </div>
  );
}
export function Calendar() {
  const { d, open, go } = useApp(),
    [date, set] = useState(new Date()),
    [selectedDay, selectDay] = useState(""),
    all = agenda(d),
    first = new Date(date.getFullYear(), date.getMonth(), 1);
  const move = (n: number) => {
    set(new Date(date.getFullYear(), date.getMonth() + n, 1));
    selectDay("");
  };
  return (
    <div className="stack">
      <div className="panel pad">
        <div className="row">
          <button
            className="icon"
            aria-label="Previous month"
            onClick={() => move(-1)}
          >
            <ChevronLeft />
          </button>
          <h2>
            {date.toLocaleDateString("en-US", {
              month: "long",
              year: "numeric",
            })}
          </h2>
          <button
            className="icon"
            aria-label="Next month"
            onClick={() => move(1)}
          >
            <ChevronRight />
          </button>
          <button
            className="link"
            onClick={() => {
              set(new Date());
              selectDay("");
            }}
          >
            Today
          </button>
        </div>
        <div className="month">
          {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => (
            <small key={d}>{d}</small>
          ))}
          {Array.from({ length: 42 }, (_, i) => {
            const key = offset(i - ((first.getDay() + 6) % 7), day(first));
            const count = all.filter((a) => a.date === key).length;
            return (
              <div
                key={key}
                className={
                  key === selectedDay || (!selectedDay && key === day())
                    ? "selected"
                    : key.slice(0, 7) !== day(first).slice(0, 7)
                      ? "other"
                      : ""
                }
              >
                {+key.slice(-2)}
                {!!count && (
                  <button
                    onClick={() => selectDay(key)}
                    aria-label={count + " applications on " + key}
                  >
                    {count} applied
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </div>
      <section className="panel pad">
        <div className="row wrap">
          <h2>
            {selectedDay
              ? fmt(selectedDay) + " applications"
              : "Monthly applications"}
          </h2>
          {selectedDay && (
            <button className="link" onClick={() => selectDay("")}>
              Show month
            </button>
          )}
        </div>
        <p>Counts include jobs marked as applied on each date.</p>
        {!all.some((a) => selectedDay ? a.date === selectedDay : a.date.startsWith(day(first).slice(0, 7))) && (
          <div className="empty resultEmpty calendarEmpty">
            <CalendarDays />
            <strong>No applications recorded for this period.</strong>
            <small>Mark a job as applied after submitting it to see it here.</small>
            <button className="outline" onClick={() => go("Applied jobs")}>View applied jobs</button>
          </div>
        )}
        {all
          .filter((a) =>
            selectedDay
              ? a.date === selectedDay
              : a.date.startsWith(day(first).slice(0, 7)),
          )
          .map((a) => (
            <button
              className="event"
              key={a.key}
              title={a.j.title}
              onClick={() => open(a.j)}
            >
              {a.date.replace("T", " ")} · {a.kind} · {a.j.company}
            </button>
          ))}
      </section>
    </div>
  );
}
function ApplicationAnswers() {
  const { d, busy, run, reload } = useApp();
  const [a, update] = useState(d.defaults);
  const extra = {
    cgpa: a.cgpa,
    gradeScale: a.gradeScale,
    codeforcesRating: a.codeforcesRating,
    codechefRating: a.codechefRating,
    currentEmployer: a.currentEmployer,
    rubrikHistory: a.rubrikHistory,
    rubrikOnsite2027: a.rubrikOnsite2027,
  };
  const submit =
    (additional: boolean) => (event: React.FormEvent<HTMLFormElement>) => {
      event.preventDefault();
      const values = additional
        ? extra
        : Object.fromEntries(
            Object.entries(a).filter(
              ([k]) => !(k in extra) && k !== "customFields",
            ),
          );
      run(
        async () => {
          await api("autofill", values);
          await reload();
        },
        additional ? "Application answers saved" : "Autofill answers saved",
      );
    };
  return (
    <>
      <form className="panel pad stack savedAnswers" onSubmit={submit(true)}>
        <h2>Saved answers</h2>
        <p>
          Apply fills matching questions using these answers. Clear a value and
          save to answer it manually.
        </p>
        <div className="gridFields">
          <label>
            CGPA / GPA
            <input
              type="number"
              inputMode="decimal"
              placeholder="Grade"
              min="0"
              max={a.gradeScale}
              step="0.001"
              value={a.cgpa}
              onChange={(e) => update({ ...a, cgpa: e.target.value })}
            />
          </label>
          <label>
            Grading scale
            <select
              value={a.gradeScale}
              onChange={(e) => update({ ...a, gradeScale: e.target.value })}
            >
              {["10", "5", "4"].map((value) => (
                <option key={value} value={value}>
                  Out of {value}
                </option>
              ))}
            </select>
          </label>
          {(
            [
              ["codeforcesRating", "Codeforces rating"],
              ["codechefRating", "CodeChef rating"],
            ] as const
          ).map(([key, label]) => (
            <label key={key}>
              {label}
              <input
                value={a[key]}
                pattern="[0-9]{1,5}|Unrated|N/A"
                title="Use a whole number, Unrated or N/A"
                placeholder="Optional"
                maxLength={7}
                onChange={(e) => update({ ...a, [key]: e.target.value })}
              />
            </label>
          ))}
        </div>
        <small>
          Use your current ratings, “Unrated” or “N/A”. Orbit skips conflicting
          grade scales and never converts scores.
        </small>
        <label>
          Current employer
          <input
            value={a.currentEmployer}
            maxLength={180}
            placeholder="Leave blank to answer manually"
            onChange={(e) => update({ ...a, currentEmployer: e.target.value })}
          />
        </label>
        <fieldset className="stack">
          <legend>Rubrik only</legend>
          {(
            [
              [
                "rubrikHistory",
                "Have you ever worked for Rubrik as an employee or contractor?",
              ],
              [
                "rubrikOnsite2027",
                "Available onsite from January to May 2027 for the Rubrik winter internship?",
              ],
            ] as const
          ).map(([key, label]) => (
            <label key={key}>
              {label}
              <select
                value={a[key]}
                onChange={(e) => update({ ...a, [key]: e.target.value })}
              >
                <option value="">Answer manually</option>
                <option>Yes</option>
                <option>No</option>
              </select>
            </label>
          ))}
        </fieldset>
        <div className="manualReview">
          <ShieldCheck size={18} />
          <span>
            NDA signatures, privacy acknowledgments and consent always require
            your review.
          </span>
        </div>
        <button className="primary" disabled={busy}>
          Save answers
        </button>
      </form>
      <form className="panel pad stack" onSubmit={submit(false)}>
        <h2>Application autofill</h2>
        <p>
          Apply uses your contact details and the answers below. Keep
          time-sensitive answers current. Leave a field blank to answer it
          yourself.
        </p>
        <label>
          Fallback resume
          <select
            value={a.resume ?? ""}
            onChange={(e) =>
              update({ ...a, resume: Number(e.target.value) || null })
            }
          >
            <option value="">No default attachment</option>
            {d.resumes.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name}
              </option>
            ))}
          </select>
        </label>
        <small>
          Used when a job has no description or your profile lacks resume
          details. You can change the attachment before applying.
        </small>
        {(
          [
            ["country", "Country of residence"],
            ["school", "School or university"],
            ["degree", "Degree level"],
            ["major", "Field of study"],
            ["employer", "Most recent employer"],
            ["title", "Most recent job title"],
          ] as const
        ).map(([k, label]) => k === "country" ? (
          <CountrySelect key={k} value={a.country} onChange={country => update({ ...a, country })} />
        ) : (
          <label key={k}>
            {label}
            <input
              value={a[k]}
              maxLength={180}
              onChange={(e) => update({ ...a, [k]: e.target.value })}
            />
          </label>
        ))}
        {(
          [
            ["eligibleIndia", "Eligible to work in India"],
            ["sponsorIndia", "Need Indian visa sponsorship now or later"],
          ] as const
        ).map(([k, label]) => (
          <label key={k}>
            {label}
            <select
              value={a[k]}
              onChange={(e) => update({ ...a, [k]: e.target.value })}
            >
              <option value="">Answer manually</option>
              <option>Yes</option>
              <option>No</option>
            </select>
          </label>
        ))}
        <label>
          Full-time availability
          <input
            placeholder="Q2 2027"
            pattern="Q[1-4] 20[0-9][0-9]"
            title="Enter a quarter and year, for example Q2 2027"
            value={a.start}
            onChange={(e) => update({ ...a, start: e.target.value })}
          />
        </label>
        <label>
          Current recruiting deadlines
          <input
            maxLength={180}
            value={a.deadline}
            onChange={(e) => update({ ...a, deadline: e.target.value })}
          />
        </label>
        <button className="primary" disabled={busy}>
          Save autofill answers
        </button>
      </form>
    </>
  );
}
function CustomAnswers() {
  const { d, run, reload, busy } = useApp();
  const [fields, setFields] = useState(d.defaults.customFields || []);
  const change = (i: number, key: "label" | "value", value: string) =>
    setFields(fields.map((f, n) => (n === i ? { ...f, [key]: value } : f)));
  return (
    <form
      className="panel pad stack"
      onSubmit={(e) => {
        e.preventDefault();
        void run(async () => {
          await api("autofill", { customFields: fields });
          await reload();
        }, "Custom autofill fields saved");
      }}
    >
      <div className="sectionTitle customTitle">
        <div>
          <h2>Custom autofill fields</h2>
          <p>Save a question label and the answer you want filled.</p>
        </div>
        <button
          type="button"
          className="outline"
          disabled={fields.length >= 40}
          onClick={() => setFields([...fields, { label: "", value: "" }])}
        >
          <Plus /> Add field
        </button>
      </div>
      <small>
        Use the exact label shown on the form. Matching text fields and dropdown
        options can be filled when you start the extension. Consent and NDA
        questions remain manual.
      </small>
      {fields.map((field, i) => (
        <div className="customFieldRow" key={i}>
          <label>
            Question label
            <input
              required
              minLength={2}
              maxLength={120}
              value={field.label}
              placeholder="e.g. Preferred work location"
              onChange={(e) => change(i, "label", e.target.value)}
            />
          </label>
          <label>
            Saved answer
            <input
              required
              maxLength={1000}
              value={field.value}
              placeholder="Your answer"
              onChange={(e) => change(i, "value", e.target.value)}
            />
          </label>
          <button
            type="button"
            className="icon deleteResume"
            title="Remove field"
            aria-label={"Remove field " + (field.label || i + 1)}
            onClick={() => setFields(fields.filter((_, n) => n !== i))}
          >
            <Trash2 />
          </button>
        </div>
      ))}
      {!fields.length && <div className="empty">No custom fields yet.</div>}
      <button className="primary" disabled={busy}>
        Save custom fields
      </button>
    </form>
  );
}

export function Resumes({ section }: { section: string }) {
  const { d, run, reload, busy, toast } = useApp(),
    [selected, setSelected] = useState(0),
    [p, set] = useState<Profile>(d.profile),
    [review, mark] = useState(false),
    [cloud, toggle] = useState(false);
  const jobs = d.jobs.filter(verified).sort((a, b) => rank(b) - rank(a));
  const job = jobs.find((j) => j.id === selected) ?? jobs[0];
  const upload = (files: File[]) => {
    if (!files.length) return;
    void run(
      async () => {
        let first = true;
        const failed: string[] = [];
        for (const file of files) {
          const fd = new FormData();
          fd.append("file", file);
          try {
            const result = await api("parse?cloud=" + cloud, fd);
            if (first && section === "Profile") {
              set(result);
              mark(true);
              first = false;
            }
          } catch (e) {
            failed.push(file.name + " · " + (e as Error).message);
          }
        }
        await reload();
        if (failed.length) throw Error(failed.join(" · "));
      },
      section === "Profile"
        ? "Uploads saved. Review extracted details in Profile."
        : "Resumes saved to library",
    );
  };
  const uploadButton = (
    <label className="outline upload">
      <Upload /> Upload resumes · PDF or DOCX
      <input
        type="file"
        multiple
        accept=".pdf,.docx"
        hidden
        onChange={(e) => {
          upload(Array.from(e.target.files ?? []));
          e.target.value = "";
        }}
      />
    </label>
  );
  return (
    <div className="profileWorkspace">
      <div className="profileNav" aria-label="Profile sections">
        {["Profile", "Resume library", "Autofill"].map((name) => (
          <Link
            key={name}
            className={section === name ? "selected" : ""}
            aria-current={section === name ? "page" : undefined}
            href={sectionPath(name === "Profile" ? "My resumes" : name)}
          >
            {name}
          </Link>
        ))}
      </div>
      {section === "Profile" && (
        <div className="profileEditor">
          <form
            className="panel pad stack"
            onSubmit={(e) => {
              e.preventDefault();
              run(async () => {
                await api("profile", p);
                if (!d.last && !d.scanning) {
                  try {
                    await api("scan", {});
                  } catch {
                    await reload();
                    mark(false);
                    toast("Profile saved. Start a search from Technical jobs or Sales jobs.");
                    return;
                  }
                }
                await reload();
                mark(false);
                toast("Profile saved. Your matches are being updated.");
              });
            }}
          >
            <h2>Candidate profile</h2>
            <p>
              Check extracted details before saving. Only include claims you can
              verify.
            </p>
            {d.cloud && (
              <label className="row">
                <input
                  type="checkbox"
                  checked={cloud}
                  onChange={(e) => toggle(e.target.checked)}
                />
                Share resume text with the configured AI provider to classify
                sections
              </label>
            )}
            {uploadButton}
            {review && (
                <div className="reviewNotice" role="status">
                  Resume details are ready to review. Check the fields below and save your profile when ready.
              </div>
            )}
            {!d.last && <FirstSearchNotice />}
            <div className="profileSections">
              {[
                [
                  "Contact details",
                  "name",
                  "year",
                  "email",
                  "phone",
                  "location",
                  "portfolio",
                  "linkedin",
                  "github",
                ],
                ["Professional summary", "summary"],
                ["Education", "education"],
                ["Experience", "experience"],
                ["Skills", "skills"],
                ["Projects", "projects"],
                ["Achievements", "achievements"],
                ["Certifications", "certifications"],
              ].map(([title, ...keys], index) => (
                <details
                  key={title}
                  open={index === 0}
                  className="profileSection"
                >
                  <summary>
                    <span>{title}</span>
                    <small>
                      {keys.some((k) => !!p[k]?.trim()) ? "Added" : "Empty"}
                    </small>
                  </summary>
                  <div className="gridFields">
                    {keys.map((k) => {
                      if (k === "location") return <div className="full" key={k}>
                        <LocationSelect value={p.location || ""} onChange={location => set({ ...p, location })} />
                      </div>;
                      const long = index > 0;
                      const props = {
                        value: p[k] || "",
                        onChange: (
                          e: React.ChangeEvent<
                            HTMLInputElement | HTMLTextAreaElement
                          >,
                        ) => set({ ...p, [k]: e.target.value }),
                      };
                      return (
                        <label className={long ? "full" : ""} key={k}>
                          {k === "year"
                            ? "Graduation year"
                            : k === "linkedin"
                              ? "LinkedIn"
                              : k === "github"
                                ? "GitHub"
                                : k}
                          {long ? (
                            <textarea rows={5} {...props} />
                          ) : (
                            <input required={k === "name"} {...props} />
                          )}
                        </label>
                      );
                    })}
                  </div>
                </details>
              ))}
            </div>
            <button className="primary" disabled={busy}>
              Save profile & recalculate
            </button>
          </form>
        </div>
      )}
      {section === "Resume library" && (
        <div className="stack profileEditor">
          {d.resumes.filter((r) => !r.generated).length > 1 && (
            <section className="panel pad stack">
              <h2>Best resume by role</h2>
              {job ? (
                <>
                  <label>
                    Compare for a verified job
                    <select
                      value={job.id}
                      onChange={(e) => setSelected(Number(e.target.value))}
                    >
                      {["Technical", "Sales"].map((track) => (
                        <optgroup key={track} label={track}>
                          {jobs
                            .filter((j) => j.sales === (track === "Sales"))
                            .map((j) => (
                              <option value={j.id} key={j.id}>
                                {j.company} · {j.title} · {j.location} #{j.id}
                              </option>
                            ))}
                        </optgroup>
                      ))}
                    </select>
                  </label>
                  <ResumeComparison key={job.id} job={job} />
                </>
              ) : (
                <small>
                  Refresh feeds to compare your uploads against verified roles.
                </small>
              )}
            </section>
          )}
          <section className="panel pad stack">
            <h2>Resume library</h2>
            {uploadButton}
            <p>
              Open a job to compare original resumes and review suggested
              improvements. Upload a revised file after editing it.
            </p>
            {d.resumes.map((r) => (
              <div className="resumeVersionRow" key={r.id}>
                <a className="version" href={"/api/resumes/" + r.id}>
                  <FileText />
                  <div>
                    {r.name}
                    <small>
                      {r.generated ? "Previously generated" : "Original"} #
                      {r.id} · {fmt(r.created)}
                    </small>
                  </div>
                  <Download />
                </a>
                <button
                  className="icon deleteResume"
                  aria-label={"Delete " + r.name}
                  title="Delete resume"
                  disabled={busy}
                  onClick={() => {
                    if (
                      !window.confirm(
                        "Delete " +
                          r.name +
                          "? This removes the saved file and clears references to it.",
                      )
                    )
                      return;
                    void run(async () => {
                      await api("resumes/" + r.id, undefined, "DELETE");
                      await reload();
                    }, "Resume deleted");
                  }}
                >
                  <Trash2 />
                </button>
              </div>
            ))}
            {!d.resumes.length && <small>No saved resumes yet.</small>}
          </section>
        </div>
      )}
      {section === "Autofill" && (
        <div className="stack profileEditor">
          <CustomAnswers />
          <ApplicationAnswers />
        </div>
      )}
    </div>
  );
}
function Chart({
  title,
  data,
}: {
  title: string;
  data: { name: string; value: number }[];
}) {
  return (
    <section className="panel pad">
      <h2>{title}</h2>
      {data.length ? (
        <div className="chart">
          <ResponsiveContainer width="100%" height={205}>
            <BarChart data={data} margin={{ left: -22, top: 16, right: 8 }}>
              <CartesianGrid
                vertical={false}
                strokeDasharray="4 4"
                stroke="var(--line)"
              />
              <XAxis
                dataKey="name"
                tick={{ fontSize: 10, fill: "var(--soft)" }}
                tickFormatter={(v) =>
                  v.length > 13 ? v.slice(0, 11) + "…" : v
                }
              />
              <YAxis
                allowDecimals={false}
                tick={{ fontSize: 11, fill: "var(--soft)" }}
              />
              <Tooltip
                cursor={{ fill: "var(--pale)" }}
                contentStyle={{
                  background: "var(--panel)",
                  borderRadius: 10,
                  border: "1px solid var(--line)",
                }}
              />
              <Bar fill="#139678" dataKey="value" radius={[5, 5, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      ) : (
        <div className="empty">No records yet</div>
      )}
    </section>
  );
}
export function Analytics() {
  const { d, go } = useApp(),
    values = stats(d),
    [month, set] = useState(false);
  const submitted = d.jobs.filter((j) => j.applied),
    interviews = submitted.filter((j) => j.history.includes("Interview")),
    offers = interviews.filter((j) => j.history.includes("Offer"));
  function group(jobs: Job[], key: (j: Job) => string, avg = false) {
    const map = new Map<string, number[]>();
    jobs.forEach((j) => {
      const k = key(j);
      map.set(k, [...(map.get(k) || []), j.match.score || 0]);
    });
    return Array.from(map, ([name, a]) => ({
      name,
      value: avg
        ? Math.round(a.reduce((v, w) => v + w, 0) / a.length)
        : a.length,
    }))
      .sort((a, b) => b.value - a.value)
      .slice(0, 8);
  }
  const buckets = Array.from({ length: month ? 6 : 8 }, (_, i) => {
    const now = new Date(),
      from = month
        ? day(new Date(now.getFullYear(), now.getMonth() - 5 + i, 1))
        : offset((i - 7) * 7 - ((now.getDay() + 6) % 7));
    return {
      name: month ? fmt(from).slice(2) : fmt(from),
      value: submitted.filter((j) =>
        month
          ? j.applied.startsWith(from.slice(0, 7))
          : j.applied >= from && j.applied < offset(7, from),
      ).length,
    };
  });
  const rate = (n: number, m: number) =>
    m ? Math.round((n * 100) / m) + "%" : "—";
  const gaps = group(
    d.jobs.filter((j) => j.match.score != null),
    (j) =>
      /intern/i.test(j.title)
        ? "Internships"
        : /AI\b|ML\b|machine learning/i.test(j.title)
          ? "AI / ML"
          : /software|developer/i.test(j.title)
            ? "Software"
            : /solutions|sales/i.test(j.title)
              ? "Solutions"
              : "Other",
    true,
  );
  return (
    <div className="stack">
      <div className="stats">
        {labels.map((l, i) => (
          <div className="metric panel" key={l}>
            <div>
              <small>{l}</small>
              <strong>{values[i]}</strong>
            </div>
          </div>
        ))}
      </div>
      {!submitted.length && <section className="panel pad analyticsIntro">
        <h2>Your insights start with an application</h2>
        <p>Mark a role as applied after submitting it. Your trends and conversion rates will appear as you record outcomes.</p>
        <button className="outline" onClick={() => go("Technical jobs")}>Explore jobs</button>
      </section>}
      <div className="panel pad stack">
        <h2>Conversion</h2>
        <div>
          Applied → interview <b>{rate(interviews.length, submitted.length)}</b>
          　 Interview → offer <b>{rate(offers.length, interviews.length)}</b>
        </div>
        <p>
          {gaps.length
            ? "Review " +
              gaps[0].name +
              " roles first. They have your highest average match at " +
              gaps[0].value +
              "%. "
            : ""}
          {
            schedule(d).filter((a) => a.kind === "Follow-up" && a.date <= day())
              .length
          }{" "}
          follow-ups due.{" "}
          {submitted.length < 5
            ? "Log stages and resume versions to compare outcomes."
            : ""}
        </p>
        <small>
          Pending covers saved through ready. Shortlisted counts assessment
          through offer. Response rate includes logged replies, shortlist stages
          and rejections.
        </small>
      </div>
      {!!submitted.length && <>
      <button className="outline" onClick={() => set(!month)}>
        Group by {month ? "week" : "month"}
      </button>
      <div className="charts">
        <Chart
          title={"Applications per " + (month ? "month" : "week")}
          data={buckets}
        />
        <Chart title="Average match by category (%)" data={gaps} />
        <Chart
          title="Responses by company"
          data={group(
            submitted.filter((j) => responded(j, d)),
            (j) => j.company,
          )}
        />
        <Chart
          title="Interviews by resume"
          data={group(
            interviews,
            (j) =>
              d.resumes.find((r) => r.id === j.resume)?.name || "Unspecified",
          )}
        />
        <Chart
          title="Interviews by source"
          data={group(interviews, (j) => j.source)}
        />
        <Chart
          title="Salary or stipend by listed range"
          data={group(d.jobs, (j) => j.salary || "Undisclosed")}
        />
      </div>
      </>}
      {!submitted.length && !!gaps.length && <Chart title="Average match by category (%)" data={gaps} />}
    </div>
  );
}
