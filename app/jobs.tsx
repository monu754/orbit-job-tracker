import { useEffect, useState } from "react";
import { ResumeComparison } from "./comparison";
import {
  ArrowUpRight,
  Bookmark,
  MapPin,
  RefreshCw,
  SlidersHorizontal,
  Search,
  Trash2,
  Plus,
  FileText,
  Columns3,
  List,
  Copy,
  Sparkles,
  Send,
  Download,
  ShieldCheck,
  Link,
  BriefcaseBusiness,
} from "lucide-react";
import {
  api,
  day,
  expired,
  verified,
  fmt,
  Job,
  rank,
  stages,
  useApp,
  download,
} from "./lib";

function Logo({ company: c }: { company: string }) {
  const color = ["#114639", "#e05b3b", "#4267e3", "#7e51dc", "#bd4b64"][
    c.charCodeAt(0) % 5
  ];
  if (c.startsWith("Stripe"))
    return (
      <i className="logo" style={{ background: "#665bff" }}>
        s
      </i>
    );
  if (c.startsWith("Rubrik"))
    return (
      <i className="logo" style={{ background: "#0bafbd" }}>
        R
      </i>
    );
  if (c === "GitLab")
    return (
      <i className="logo" style={{ background: "#fff1eb" }}>
        <svg viewBox="0 0 40 40">
          <path fill="#e24329" d="M3 21 9 3l5 13h12l5-13 6 18-17 15Z" />
          <path fill="#fc6d26" d="m3 21 11-5 6 20 6-20 11 5-17 15Z" />
        </svg>
      </i>
    );
  return (
    <i className="logo" style={{ background: color }}>
      {c[0]}
    </i>
  );
}
export function Rows({ jobs }: { jobs: Job[] }) {
  const { open, run, save } = useApp();
  return (
    <div className="rows">
      {jobs.map((j) => (
        <div className="jobRow" key={j.id}>
          <button className="jobMain" onClick={() => open(j)}>
            <Logo company={j.company} />
            <div className="truncate">
              <h3>{j.title}</h3>
              <small>
                {j.company.replace(" Job Board", "")} <span>·</span>{" "}
                {j.location || j.source} · {j.availability}
                {expired(j) &&
                  (j.availability === "Closed"
                    ? j.expiredAt
                      ? " · Detected " +
                        new Date(j.expiredAt * 1000).toLocaleDateString()
                      : ""
                    : j.deadline
                      ? " · Deadline " + fmt(j.deadline)
                      : "")}
              </small>
            </div>
            <span
              className={
                "score " +
                (j.match.risk || expired(j)
                  ? "warn"
                  : (j.match.score || 0) < 50
                    ? "muted"
                    : "")
              }
            >
              {expired(j)
                ? j.sales
                  ? "Sales"
                  : "Technical"
                : j.match.risk
                  ? "Check"
                  : j.match.score == null
                    ? "Unscored"
                    : j.match.score + "% match"}
            </span>
          </button>
          {!expired(j) && ["Discovered", "Saved"].includes(j.status) ? (
            <button
              className="icon"
              aria-label={j.status === "Saved" ? "Unsave" : "Save job"}
              onClick={() =>
                run(
                  async () => {
                    await save({
                      ...j,
                      status: j.status === "Saved" ? "Discovered" : "Saved",
                    });
                  },
                  j.status === "Saved" ? "Removed from saved" : "Job saved",
                )
              }
            >
              <Bookmark fill={j.status === "Saved" ? "currentColor" : "none"} />
            </button>
          ) : (
            <small>{j.status}</small>
          )}
        </div>
      ))}
      {!jobs.length && <div className="empty">No jobs here yet.</div>}
    </div>
  );
}
const sources = [
  "LinkedIn",
  "Naukri",
  "Indeed",
  "Wellfound",
  "Internshala",
  "Cutshort",
  "Foundit",
];
function Filters({ jobs }: { jobs: Job[] }) {
  const [f, set] = useState<Record<string, string>>({}),
    [show, toggle] = useState(false);
  const field = (k: string) => ({
    value: f[k] || "",
    onChange: (e: React.ChangeEvent<HTMLSelectElement | HTMLInputElement>) =>
      set({ ...f, [k]: e.target.value }),
  });
  const has = (s: string, k: string) =>
    !f[k] || s.toLowerCase().includes(f[k].toLowerCase());
  const list = jobs.filter(
    (j) =>
      has(j.title + " " + j.company + " " + j.description, "q") &&
      has(
        j.location
          .replace(/bangalore/i, "Bengaluru Bangalore")
          .replace(/gurugram/i, "Gurgaon Gurugram"),
        "city",
      ) &&
      has(j.salary, "pay") &&
      has(j.description, "skill") &&
      (!f.type || j.type === f.type) &&
      (!f.stage || j.status === f.stage) &&
      (!f.min || (j.match.score ?? 0) >= Number(f.min)) &&
      (!f.max || j.match.years <= Number(f.max)) &&
      (!f.deadline || (j.deadline && j.deadline <= f.deadline)) &&
      (!f.safe || (!j.match.warnings.length && !expired(j))) &&
      (!f.source || j.source === f.source),
  );
  list.sort((a, b) =>
    f.sort === "Latest"
      ? b.id - a.id
      : f.sort === "Match score"
        ? (b.match.score || 0) - (a.match.score || 0)
        : f.sort === "Deadline"
          ? (a.deadline || "z").localeCompare(b.deadline || "z")
          : rank(b) - rank(a),
  );
  return (
    <div className="panel">
      <div className="filter row">
        <label className="searchBox">
          <Search />
          <input placeholder="Search jobs or companies" {...field("q")} />
        </label>
        <select aria-label="Sort" {...field("sort")}>
          {["Recommended", "Latest", "Match score", "Deadline"].map((s) => (
            <option key={s}>{s}</option>
          ))}
        </select>
        <button className="outline" onClick={() => toggle(!show)}>
          <SlidersHorizontal />
          Filters · {list.length}
        </button>
      </div>
      {show && (
        <div className="gridFields pad">
          {[
            ["city", "Location"],
            ["skill", "Keyword"],
            ["pay", "Salary / stipend contains"],
            ["min", "Minimum match %", "number"],
            ["max", "Max years required", "number"],
            ["deadline", "Deadline by", "date"],
          ].map(([key, label, type]) => (
            <label key={key}>
              {label}
              <input type={type || "text"} {...field(key)} />
            </label>
          ))}
          {(["status", "type", "source"] as const).map((k) => (
            <label key={k}>
              {k}
              <select {...field(k === "status" ? "stage" : k)}>
                <option value="">All</option>
                {Array.from(new Set(jobs.map((j) => j[k]))).map((x) => (
                  <option key={x}>{x}</option>
                ))}
              </select>
            </label>
          ))}
          <label>
            Eligibility
            <select {...field("safe")}>
              <option value="">All</option>
              <option>No detected flags</option>
            </select>
          </label>
          <button className="link" onClick={() => set({})}>
            Clear filters
          </button>
        </div>
      )}
      <Rows jobs={list} />
    </div>
  );
}
export function Jobs({ sales = false }: { sales?: boolean }) {
  const { d, scan, open, go } = useApp(),
    [q, set] = useState(
      sales
        ? "Sales development representative Bengaluru"
        : "Software engineer intern Bengaluru",
    );
  const jobs = d.jobs.filter((j) => j.sales === sales && verified(j));
  const term = encodeURIComponent(q),
    slug = encodeURIComponent(q.toLowerCase().replaceAll(" ", "-"));
  const links = [
    "www.linkedin.com/jobs/search/?keywords=" + term,
    "www.naukri.com/" + slug + "-jobs",
    "in.indeed.com/jobs?q=" + term,
    "wellfound.com/jobs",
    "internshala.com/internships/",
    "cutshort.io/jobs",
    "www.foundit.in/search/" + slug + "-jobs",
  ];
  return (
    <div className="stack">
      <div className="row wrap">
        <button className="outline" disabled={d.scanning} onClick={scan}>
          <RefreshCw className={d.scanning ? "spin" : ""} />
          {d.scanning ? "Scanning…" : "Refresh feeds"}
        </button>
        <button className="outline" onClick={() => open({}, true)}>
          <Link />
          Import URL
        </button>
        <small>
          {d.last
            ? jobs.length +
              " verified in this section · Last scan " +
              new Date(d.last * 1000).toLocaleString()
            : "Run your first scan"}
        </small>
      </div>
      {!!d.report.unavailable?.length && (
        <p className="warning">
          Unavailable feeds · {d.report.unavailable.join(", ")}
        </p>
      )}
      <small>
        Only verified employer postings appear here.{" "}
        <button className="link" onClick={() => go("Expired")}>
          View expired jobs
          {d.report.newlyExpired
            ? " · " + d.report.newlyExpired + " added in the last refresh"
            : ""}
        </button>
      </small>
      <details className="panel pad">
        <summary>Search other job boards</summary>
        <p>
          Open the board, then import its job URL and paste the description.
          Some sites require a manual search.
        </p>
        <input
          aria-label="Board keywords"
          value={q}
          onChange={(e) => set(e.target.value)}
        />
        <div className="row wrap">
          {sources.map((s, i) => (
            <a
              key={s}
              className="link"
              href={"https://" + links[i]}
              target="_blank"
              rel="noreferrer"
            >
              {s}
              <ArrowUpRight />
            </a>
          ))}
        </div>
      </details>
      {sales && (
        <p>
          Sales development, account executives, business development, technical
          sales and solutions roles. Check experience requirements before
          applying.
        </p>
      )}
      <Filters jobs={jobs} />
    </div>
  );
}
export function ExpiredJobs() {
  const { d, scan } = useApp();
  const [category, setCategory] = useState("all");
  const all = d.jobs.filter(expired);
  const jobs = all.filter(
    (j) => category === "all" || j.sales === (category === "sales"),
  );
  return (
    <div className="stack">
      <div className="row wrap">
        <button className="outline" disabled={d.scanning} onClick={scan}>
          <RefreshCw className={d.scanning ? "spin" : ""} />
          {d.scanning ? "Refreshing…" : "Refresh feeds"}
        </button>
        <select
          className="roleFilter"
          aria-label="Expired job category"
          value={category}
          onChange={(e) => setCategory(e.target.value)}
        >
          <option value="all">All roles · {all.length}</option>
          <option value="technical">
            Technical · {all.filter((j) => !j.sales).length}
          </option>
          <option value="sales">
            Sales · {all.filter((j) => j.sales).length}
          </option>
        </select>
      </div>
      <p>
        Jobs move here when a deadline passes or an employer removes the
        listing. Your notes and application stages stay intact. Reopened jobs
        return to their original section after verification.
      </p>
      {jobs.length ? (
        <Filters jobs={jobs} />
      ) : (
        <div className="panel empty">No expired jobs in this category.</div>
      )}
    </div>
  );
}
export function Pipeline() {
  const { d, open, save, run } = useApp(),
    [board, set] = useState(true),
    [category, setCategory] = useState("all");
  const jobs = d.jobs.filter(
    (j) =>
      !expired(j) &&
      j.status !== "Discovered" &&
      (category === "all" || j.sales === (category === "sales")),
  );
  return (
    <div className="stack">
      <div className="row wrap">
        <button
          className={board ? "primary" : "outline"}
          onClick={() => set(true)}
        >
          <Columns3 />
          Board
        </button>
        <button
          className={!board ? "primary" : "outline"}
          onClick={() => set(false)}
        >
          <List />
          List & filters
        </button>
        <select
          className="roleFilter"
          aria-label="Job category"
          value={category}
          onChange={(e) => setCategory(e.target.value)}
        >
          <option value="all">All roles</option>
          <option value="technical">Technical</option>
          <option value="sales">Sales</option>
        </select>
        <button
          className="outline"
          onClick={() => download({ ...d, jobs }, true)}
        >
          <Download />
          CSV
        </button>
      </div>
      {board ? (
        <div className="board">
          {stages.slice(1).map((s, i) => {
            const part = jobs.filter((j) => j.status === s);
            return (
              <section
                key={s}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  const j = jobs.find(
                    (j) =>
                      j.id === Number(e.dataTransfer.getData("text/plain")),
                  );
                  if (j)
                    run(async () => {
                      await save({ ...j, status: s });
                    });
                }}
              >
                <h3>
                  <i className={"tone t" + (i % 4)} />
                  {s} · {part.length}
                </h3>
                {part.map((j) => (
                  <button
                    draggable
                    onDragStart={(e) =>
                      e.dataTransfer.setData("text/plain", String(j.id))
                    }
                    className="panel pad"
                    key={j.id}
                    onClick={() => open(j)}
                  >
                    <Logo company={j.company} />
                    <h3>{j.title}</h3>
                    <small>{j.company}</small>
                    <p>
                      {j.sales ? "Sales" : "Technical"} ·{" "}
                      {verified(j) ? j.match.label : j.availability}
                    </p>
                  </button>
                ))}
                <button
                  className="link"
                  onClick={() => open({ status: s }, true)}
                >
                  <Plus />
                  Add job
                </button>
              </section>
            );
          })}
        </div>
      ) : (
        <Filters jobs={jobs} />
      )}
    </div>
  );
}
const fields = [
  "title",
  "company",
  "location",
  "salary",
  "type",
  "source",
  "recruiter",
  "applied",
  "deadline",
  "followup",
  "interview",
  "assessment",
  "description",
  "notes",
];
const names = [
  "Job title",
  "Company",
  "Location",
  "Salary / stipend",
  "Job type",
  "Source",
  "Recruiter details",
  "Application date",
  "Deadline",
  "Follow-up date",
  "Interview",
  "Assessment",
  "Job description",
  "Notes and feedback",
];
function Editor({ job }: { job: Partial<Job> }) {
  const { d, run, save, modal, busy } = useApp(),
    [v, set] = useState<Partial<Job>>(job);
  const prop = (key: string) => ({
    value: String(v[key as keyof Job] ?? ""),
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
      set({ ...v, [key]: e.target.value }),
  });
  return (
    <form
      className="stack"
      onSubmit={(e) => {
        e.preventDefault();
        run(async () => {
          await save(v);
          modal("");
        }, "Saved to workspace");
      }}
    >
      <label>
        Job URL
        <div className="row">
          <input type="url" placeholder="https://…" {...prop("url")} />
          <button
            type="button"
            disabled={!v.url}
            className="outline"
            onClick={() =>
              run(async () => {
                const result = await api("import", { url: v.url });
                set({ ...v, ...result });
              }, "Link imported. Review the fields below.")
            }
          >
            Import
          </button>
        </div>
      </label>
      <small>
        Greenhouse and Lever public links can fill the listing. For other sites,
        paste the description below.
      </small>
      <div className="gridFields">
        {fields.map((k, i) => (
          <label className={i >= 12 ? "full" : ""} key={k}>
            {names[i]}
            {i >= 12 ? (
              <textarea rows={5} {...prop(k)} />
            ) : (
              <input
                required={i < 2}
                type={i >= 10 ? "datetime-local" : i >= 7 ? "date" : "text"}
                {...prop(k)}
              />
            )}
          </label>
        ))}
        <label>
          Status
          <select
            value={v.status || "Saved"}
            onChange={(e) => set({ ...v, status: e.target.value })}
          >
            {stages.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        </label>
        <label>
          Recorded resume
          <select
            value={v.resume || ""}
            onChange={(e) =>
              set({ ...v, resume: Number(e.target.value) || undefined })
            }
          >
            <option value="">None</option>
            {d.resumes.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name}
              </option>
            ))}
          </select>
        </label>
        <label className="full">
          Job category
          <select
            value={v.category ?? "auto"}
            onChange={(e) =>
              set({ ...v, category: e.target.value as Job["category"] })
            }
          >
            <option value="auto">Automatic by title</option>
            <option value="technical">Technical</option>
            <option value="sales">Sales</option>
          </select>
        </label>
      </div>
      <button className="primary" disabled={busy}>
        Save application
      </button>
    </form>
  );
}
const hosted = process.env.NEXT_PUBLIC_ORBIT_HOSTED === "1";
type FillReport = {
  selections?: string[];
  confirmed?: string[];
  pending: boolean;
  filled?: string[];
  review?: string[];
  reason?: string;
};
function FillSummary({ report }: { report: FillReport }) {
  const reasons: Record<string, string> = {
    changed:
      "Could not verify this posting or attachment. Refresh and review before retrying.",
    login: "Sign in again to prepare this application.",
    blocked:
      "The page changed, access was restricted or a security check appeared. Continue manually.",
    missing:
      "No matching application form appeared. Continue manually on the employer page.",
    empty:
      "No supported empty fields could be filled. Review the form in the browser.",
    closed: "The browser closed before sending a result.",
    launch:
      "Chromium could not start. Check the local Playwright installation.",
    interrupted: "Autofill stopped. Verify any partial entries in the browser.",
    unknown: "Could not check the result. Review the browser window.",
  };
  if (report.pending)
    return (
      <small role="status">
        Looking for application fields… If the site hides its form, open it in
        the new window within one minute.
      </small>
    );
  const count = report.filled?.length || 0;
  return (
    <div className="stack" role="status">
      {count > 0 && (
        <div>
          <strong>{count} fields filled</strong>
          <p>{report.filled?.join(" · ")}</p>
          {!!report.selections?.length && (
            <p>{report.selections.join(" · ")}</p>
          )}
          {report.confirmed && (
            <small>
              Checked on the form · {report.confirmed.length} of {count} entries
              matched
            </small>
          )}
        </div>
      )}
      {!!report.review?.length && (
        <div className="warning">
          Check manually · {report.review.join(", ")}
        </div>
      )}
      <small>
        {reasons[report.reason || ""] ||
          "Review every answer and attachment in the browser. Submit manually."}
      </small>
    </div>
  );
}
type TailoredInfo = {
  baseKey: string;
  source: number | null;
  suggestions: string[];
  id: number;
  name: string;
  revision: string;
  highlights: {
    track: string;
    skills: string[];
    projects: string[];
    lead: string;
  };
};
export function JobPanel({ job, edit }: { job: Partial<Job>; edit: boolean }) {
  const { d, go, open, run, modal, reload, save, busy, toast } = useApp(),
    [tab, set] = useState("Match"),
    [source, setSource] = useState<number | null>(null),
    [choice, choose] = useState(
      job.tailorKey && !(job.applied && job.resume)
        ? "auto"
        : String(job.resume ?? d.defaults.resume ?? ""),
    ),
    [draft, setDraft] = useState<TailoredInfo>(),
    [problem, setProblem] = useState(""),
    [attempt, retry] = useState(0),
    [connected, connect] = useState(false),
    [report, setReport] = useState<FillReport | null>(null);
  useEffect(() => {
    if (!hosted || edit || !job.id) return;
    const check = () =>
      connect(document.documentElement.dataset.orbitApply === "3");
    check();
    const observer = new MutationObserver(check);
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-orbit-apply"],
    });
    const receive = (event: Event) => {
      const { job: id, result } = JSON.parse((event as CustomEvent).detail);
      if (id !== job.id) return;
      setReport({ ...result, pending: false });
      void reload().catch((e) => toast(e.message));
    };
    window.addEventListener("orbit:result", receive);
    return () => {
      observer.disconnect();
      window.removeEventListener("orbit:result", receive);
    };
  }, [edit, job.id]);
  useEffect(() => {
    if (!hosted || !report?.pending) return;
    const timer = setTimeout(
      () => setReport({ pending: false, reason: "unknown" }),
      110000,
    );
    return () => clearTimeout(timer);
  }, [report?.pending]);
  useEffect(() => {
    if (edit || !job.id || !job.tailorKey) return;
    let stopped = false;
    setProblem("");
    api(
      "tailor/" +
        job.id +
        "?details=true" +
        (source ? "&source=" + source : ""),
      {},
    )
      .then((info: TailoredInfo) => {
        if (stopped) return;
        if (info.baseKey !== job.tailorKey) {
          setProblem("The job changed. Reopen it to review the new PDF.");
        } else {
          setDraft(info);
        }
        if (
          info.baseKey !== job.tailorKey ||
          !d.resumes.some((r) => r.id === info.id)
        )
          void reload().catch((e) => toast(e.message));
      })
      .catch((e) => {
        if (!stopped) setProblem(e.message);
      });
    return () => {
      stopped = true;
    };
  }, [edit, job.id, job.tailorKey, attempt, source]);
  useEffect(() => {
    if (hosted || edit || !job.id || !job.applyUrl) return;
    let stopped = false,
      timer: ReturnType<typeof setTimeout>;
    const poll = async () => {
      try {
        const result = await api("jobs/" + job.id + "/autofill");
        if (stopped) return;
        if (result) setReport(result);
        else if (report?.pending)
          setReport({ pending: false, reason: "unknown" });
        if (result?.pending) timer = setTimeout(poll, 1300);
      } catch {
        if (!stopped && report?.pending)
          setReport({ pending: false, reason: "unknown" });
      }
    };
    if (report?.pending) timer = setTimeout(poll, 1200);
    else if (!report) void poll();
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [edit, job.id, job.applyUrl, report?.pending]);
  if (edit) return <Editor job={job} />;
  const j = job as Job,
    m = j.match;
  const tailored =
    draft?.baseKey === j.tailorKey && draft?.source === source
      ? draft
      : undefined;
  const auto = choice === "auto" && !!j.tailorKey;
  const version = auto ? tailored?.id : Number(choice) || undefined;
  const file = auto ? tailored : d.resumes.find((r) => r.id === version);
  const waiting = auto && !tailored;
  const canApply = verified(j) && !!(hosted ? j.url : j.applyUrl);
  const ready = connected && !!d.profile.name && !waiting && !report?.pending;
  const supportedListing =
    hosted &&
    canApply &&
    ["https://job-boards.greenhouse.io", "https://jobs.lever.co"].includes(
      new URL(j.url).origin,
    );
  const applyRequest = {
    ...(auto
      ? { tailorKey: tailored?.revision, source }
      : { resume: file?.id ?? null }),
    destination: j.applyUrl,
  };
  // A real link works on mobile, with an older extension, or if the
  // extension was disabled since the last render. Only v3 intercepts it.
  function applyLink(url: string, assist: boolean, label: string) {
    return (
      <a
        className={label === "Apply" ? "primary" : "outline"}
        target="_blank"
        rel="noopener noreferrer"
        href={url}
        data-orbit-request={
          assist && ready && j.applyUrl
            ? JSON.stringify({ job: j.id, request: applyRequest })
            : undefined
        }
        onClick={(event) => {
          if (event.defaultPrevented) setReport({ pending: true });
        }}
      >
        <ArrowUpRight />
        {label}
      </a>
    );
  }
  async function prepare() {
    const data = file
      ? await fetch("/api/resumes/" + file.id).then((r) => {
          if (!r.ok) throw Error("Resume unavailable");
          return r.blob();
        })
      : null;
    const encoded = data
      ? await new Promise<string>((resolve) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result));
          reader.readAsDataURL(data);
        })
      : "";
    const node = document.getElementById("orbit-transfer")!;
    node.textContent = JSON.stringify({
      profile: d.profile,
      file: encoded,
      name: file?.name,
      url: j.url,
    });
    setTimeout(() => {
      node.textContent = "";
    }, 120000);
    toast("Ready for the Orbit extension. Click it here within 2 minutes.");
  }
  return (
    <div className="stack">
      <div className="row">
        <Logo company={j.company} />
        <div>
          <h2>{j.title}</h2>
          <small>
            {[
              j.company,
              j.sales ? "Sales" : "Technical",
              j.location,
              j.salary || "Pay undisclosed",
              j.type,
              j.source,
            ]
              .filter(Boolean)
              .join(" · ")}
          </small>
        </div>
      </div>
      <div className="row wrap">
        <select
          aria-label="Status"
          value={j.status}
          onChange={(e) =>
            run(async () => {
              await save({ ...j, status: e.target.value });
            }, "Stage updated")
          }
        >
          {stages.map((s) => (
            <option key={s}>{s}</option>
          ))}
        </select>
        <button className="outline" onClick={() => open(j, true)}>
          Edit
        </button>
        {j.url && (
          <a
            className={
              hosted || j.applyUrl || !verified(j) ? "outline" : "primary"
            }
            target="_blank"
            rel="noreferrer"
            href={j.url}
          >
            {hosted || j.applyUrl || !verified(j)
              ? "Open listing"
              : "Apply manually"}{" "}
            <ArrowUpRight />
          </a>
        )}
        <button
          className="icon"
          title="Delete"
          onClick={() => {
            if (confirm("Delete this job and its activity?"))
              run(async () => {
                await api("jobs/" + j.id, undefined, "DELETE");
                modal("");
                await reload();
              }, "Job deleted");
          }}
        >
          <Trash2 />
        </button>
      </div>
      {verified(j) ? (
        <small>
          Verified via {j.verification?.source} ·{" "}
          {new Date(j.verification!.at * 1000).toLocaleString()}
        </small>
      ) : (
        <div className="warning">
          {j.availability === "Verified" ? "Stale" : j.availability} · Hidden
          from search. Autofill is disabled until the employer posting can be
          confirmed.
          {j.url && !m.risk && (
            <button
              className="link"
              disabled={busy}
              onClick={() =>
                run(async () => {
                  const check = await api("jobs/" + j.id + "/verify", {});
                  await reload();
                  toast(
                    check.availability === "Verified"
                      ? "Posting verified"
                      : check.availability +
                          " · Check the employer link or reimport the listing.",
                  );
                })
              }
            >
              Check posting
            </button>
          )}
        </div>
      )}
      {m.warnings.map((w) => (
        <div key={w} className="warning">
          {w}
        </div>
      ))}
      <section className="applyBox">
        <ResumeComparison
          job={j}
          source={source}
          onPick={(id) => {
            setSource(id);
            choose("auto");
          }}
        />
        {!j.tailorKey ? (
          <small>
            {!j.description.trim()
              ? "Add a job description in Edit to tailor your resume automatically."
              : "Save your name and resume details in My resumes to enable automatic tailoring."}
          </small>
        ) : problem ? (
          <div className="warning">
            {problem}{" "}
            <button className="link" onClick={() => retry((n) => n + 1)}>
              Retry
            </button>
          </div>
        ) : tailored ? (
          <div className="resumeNote">
            <div className="row wrap">
              <strong>{tailored.highlights.track} resume ready</strong>
              <a className="link" href={"/api/resumes/" + tailored.id}>
                <FileText />
                Download tailored PDF
              </a>
            </div>
            {tailored.highlights.skills.length > 0 && (
              <small>{tailored.highlights.skills.join(" · ")}</small>
            )}
            <details open={tab === "Prepare"}>
              <summary>
                Suggested resume changes · {tailored.suggestions.length}
              </summary>
              <ul className="suggestions">
                {tailored.suggestions.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
              <button className="link" onClick={() => go("My resumes")}>
                Edit profile evidence
              </button>
            </details>
          </div>
        ) : (
          <small aria-live="polite">
            Tailoring your resume to this job description…
          </small>
        )}
        <div className="row wrap">
          <label>
            Resume to attach
            <select
              value={auto ? "auto" : version || ""}
              onChange={(e) => choose(e.target.value)}
            >
              {j.tailorKey && (
                <option value="auto">
                  {source
                    ? "Tailored from upload #" + source
                    : "Automatic · Tailored from saved profile"}
                </option>
              )}
              <option value="">No attachment</option>
              {d.resumes
                .filter(
                  (r) => r.id !== tailored?.id || (r.id === version && !auto),
                )
                .map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.id === j.resume ? "Recorded · " : ""}
                    {r.name}
                  </option>
                ))}
            </select>
          </label>
          {canApply &&
            (hosted ? (
              applyLink(j.url, supportedListing, "Apply")
            ) : (
              <button
                className="primary"
                disabled={
                  busy || waiting || !!report?.pending || !d.profile.name
                }
                onClick={() =>
                  run(async () => {
                    try {
                      const result = await api(
                        "jobs/" + j.id + "/apply",
                        applyRequest,
                      );
                      setReport(result);
                    } finally {
                      await reload();
                    }
                  }, "Autofill started. Review the browser before submitting.")
                }
              >
                <ShieldCheck />
                Apply
              </button>
            ))}
        </div>
        {canApply && j.applyUrl && (
          <>
            {hosted && (!ready || !supportedListing) && !report?.pending && (
              <small>
                Apply opens the employer’s career page in a new tab without
                sharing your answers or resume.
              </small>
            )}
            {hosted &&
              (connected ? (
                <small>
                  Orbit extension connected
                  {ready && " · Ready for browser autofill"}
                  {waiting &&
                    !problem &&
                    " · Wait for your PDF to finish for autofill."}
                </small>
              ) : (
                <div className="resumeNote">
                  <strong>Set up Orbit autofill</strong>
                  <p>
                    Use desktop Chrome or Edge. Disable older Orbit extensions.
                    Extract the ZIP, enable Developer mode in Extensions, then
                    choose Load unpacked and select the extracted folder.
                    Refresh Orbit once.
                  </p>
                  <a className="link" href="/api/extension" download>
                    Download Orbit extension v3
                  </a>
                  <p>On mobile, download your PDF and attach it manually.</p>
                </div>
              ))}
            {hosted &&
              ready &&
              (!supportedListing || report?.reason) &&
              applyLink(
                j.applyUrl,
                true,
                "Autofill on " + j.verification?.source,
              )}
            {(!hosted || ready || !d.profile.name) && (
              <small>
                {d.profile.name
                  ? (hosted && !supportedListing
                      ? "Autofill opens "
                      : "Apply opens ") +
                    new URL(j.applyUrl).hostname +
                    " and fills matching fields with your contact information, education, work history, saved answers and chosen resume. Use only where permitted. Sites may save entries immediately. You submit manually."
                  : "Save a candidate profile to enable autofill."}
              </small>
            )}
            <details>
              <summary>Saved answers</summary>
              <p>
                {[
                  d.profile.name,
                  d.profile.location,
                  d.defaults.school,
                  d.defaults.degree,
                  d.defaults.major,
                  d.defaults.title,
                  d.defaults.employer,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
              <p>
                Work eligibility in India ·{" "}
                {d.defaults.eligibleIndia || "Manual"}
                <br />
                Visa sponsorship in India ·{" "}
                {d.defaults.sponsorIndia || "Manual"}
                <br />
                Full-time start · {d.defaults.start || "Manual"}
                <br />
                Deadlines · {d.defaults.deadline || "Manual"}
              </p>
              <p>
                CGPA / GPA ·{" "}
                {d.defaults.cgpa
                  ? d.defaults.cgpa + " / " + d.defaults.gradeScale
                  : "Manual"}
                <br />
                Codeforces rating · {d.defaults.codeforcesRating || "Manual"}
                <br />
                CodeChef rating · {d.defaults.codechefRating || "Manual"}
                <br />
                Current employer · {d.defaults.currentEmployer || "Manual"}
                {j.verification?.board === "rubrik" && (
                  <>
                    <br />
                    Rubrik employment or contract history ·{" "}
                    {d.defaults.rubrikHistory || "Manual"}
                    {j.verification.posting === "8166537" && (
                      <>
                        <br />
                        Onsite January–May 2027 ·{" "}
                        {d.defaults.rubrikOnsite2027 || "Manual"}
                      </>
                    )}
                  </>
                )}
              </p>
              <small>NDA signatures and consent are always manual.</small>
              <button className="link" onClick={() => go("My resumes")}>
                Edit autofill answers
              </button>
            </details>
            {report && <FillSummary report={report} />}
          </>
        )}
      </section>
      {!j.applyUrl && j.url && verified(j) && (
        <small>
          {hosted
            ? "Apply opens the original posting in a new tab. Complete this form manually."
            : "Automatic filling is unavailable for this listing. Open the employer page to apply yourself."}
        </small>
      )}
      <div className="tabs">
        {["Match", "Prepare", "Drafts", "History"].map((t) => (
          <button
            className={tab === t ? "selected" : ""}
            key={t}
            onClick={() => set(t)}
          >
            {t}
          </button>
        ))}
      </div>
      {tab === "Match" ? (
        <>
          <section className="summary">
            <h2>
              {m.score != null ? m.score + "% · " : ""}
              {m.label}
            </h2>
            <h3>{m.advice}</h3>
            <p>{m.reason}</p>
            <small>
              Shortlist potential · {m.potential}. This is a heuristic, not a
              probability.
            </small>
          </section>
          <h3>Matched skills</h3>
          <div className="row wrap">
            {m.matched.map((s) => (
              <span className="score" key={s}>
                {s}
              </span>
            ))}
            {!m.matched.length && "None identified"}
          </div>
          <h3>Keywords absent from your profile</h3>
          <p>
            {m.missing.join(", ") || "None detected"}. Check which ones are
            mandatory. Only add skills you can verify.
          </p>
          <h3>Job description</h3>
          <p className="pre">
            {j.description || "Edit to add the full description."}
          </p>
        </>
      ) : tab === "Prepare" ? (
        <>
          <h3>Resume review</h3>
          {tailored && (
            <div className="resumeNote">
              <p>
                Orbit ranked your saved skills and experience against the{" "}
                {j.title} description. Review the PDF before use.
              </p>
              {!!tailored.highlights.projects.length && (
                <p>
                  <strong>Selected projects</strong> ·{" "}
                  {tailored.highlights.projects.join(" · ")}
                </p>
              )}
              {tailored.highlights.lead && (
                <p>
                  <strong>Highlighted experience</strong> ·{" "}
                  {tailored.highlights.lead}
                </p>
              )}
              {!auto && (
                <button className="outline" onClick={() => choose("auto")}>
                  Use tailored PDF
                </button>
              )}
            </div>
          )}
          {file && (
            <div className="row wrap">
              <a className="link" href={"/api/resumes/" + version}>
                Download selected
              </a>
              <button
                className="link"
                onClick={() =>
                  run(async () => {
                    await save({ ...j, resume: version });
                  }, "Version recorded")
                }
              >
                Record as used
              </button>
            </div>
          )}
          <h3>{hosted ? "Manual transfer" : "Optional Chrome extension"}</h3>
          {process.env.NEXT_PUBLIC_ORBIT_HOSTED === "1" && (
            <p>
              <a href="/api/extension" download>
                Download the Orbit extension
              </a>{" "}
              for desktop Chrome and extract the ZIP. The extension helps with
              basic contact fields and your resume. Review remaining answers,
              signatures and consent on the employer site.
            </p>
          )}
          <p>
            Load the extension folder in Chrome’s developer mode. Confirm this
            listing allows assistance and check the destination. Preparing
            shares your profile and selected file with the extension when you
            click it here. Click it again on the application form to review and
            fill. Submit manually.
          </p>
          <button
            className="primary"
            disabled={waiting || !j.url || !verified(j) || !d.profile.name}
            onClick={() => run(prepare)}
          >
            <ShieldCheck />
            Prepare autofill
          </button>
          <div hidden id="orbit-transfer" />
        </>
      ) : tab === "Drafts" ? (
        <Assistant job={j} />
      ) : (
        <>
          <p className="pre">
            {[
              "recruiter",
              "applied",
              "deadline",
              "assessment",
              "interview",
              "followup",
              "notes",
            ]
              .map((k) =>
                j[k as keyof Job]
                  ? names[fields.indexOf(k)] + " · " + j[k as keyof Job] + "\n"
                  : "",
              )
              .join("")}
            Resume · {d.resumes.find((r) => r.id === j.resume)?.name || "None"}
          </p>
          <form
            className="stack"
            onSubmit={(e) => {
              e.preventDefault();
              const f = e.currentTarget;
              run(async () => {
                await api(
                  "events/" + j.id,
                  Object.fromEntries(new FormData(f)),
                );
                f.reset();
                await reload();
              });
            }}
          >
            <select name="kind">
              {[
                "Recruiter response",
                "Follow-up sent",
                "LinkedIn",
                "Email",
                "Feedback",
                "Note",
              ].map((t) => (
                <option key={t}>{t}</option>
              ))}
            </select>
            <textarea required name="text" placeholder="What happened?" />
            <button className="primary">Log interaction</button>
          </form>
          {d.events
            .filter((e) => e.job === j.id)
            .map((e) => (
              <p key={e.id}>
                {fmt(e.created)} · {e.kind}
                <br />
                {e.text}
              </p>
            ))}
        </>
      )}
    </div>
  );
}
export function Assistant({ job }: { job?: Job }) {
  const { d, run, busy } = useApp(),
    [question, ask] = useState(""),
    [kind, set] = useState(job ? "Cover letter" : "Search"),
    [answer, show] = useState(""),
    [cloud, toggle] = useState(false);
  const suggest = [
    "Which jobs should I prioritize?",
    "What skills am I missing?",
    "How many applications have I submitted?",
  ];
  return (
    <section className={job ? "stack" : "panel pad stack"}>
      <h2>
        <Sparkles className="accent" />
        {job ? "Application drafts" : "Ask Orbit"}
      </h2>
      {job ? (
        <select
          value={kind}
          onChange={(e) => {
            set(e.target.value);
            show("");
          }}
        >
          {[
            "Cover letter",
            "JD review",
            "Recruiter message",
            "Application answer",
            "Follow-up email",
            "LinkedIn follow-up",
          ].map((k) => (
            <option key={k}>{k}</option>
          ))}
        </select>
      ) : (
        <div className="row wrap">
          {suggest.map((s) => (
            <button className="outline" key={s} onClick={() => ask(s)}>
              {s}
            </button>
          ))}
        </div>
      )}
      {(!job || kind === "Application answer") && (
        <textarea
          placeholder="Enter your question"
          value={question}
          onChange={(e) => ask(e.target.value)}
        />
      )}
      {d.cloud && (
        <label className="row">
          <input
            type="checkbox"
            checked={cloud}
            onChange={() => toggle(!cloud)}
          />
          Share profile and job context with configured AI provider
        </label>
      )}
      <button
        className="primary"
        disabled={
          busy || ((!job || kind === "Application answer") && !question.trim())
        }
        onClick={() =>
          run(async () =>
            show(await api("ask", { job: job?.id, kind, question, cloud })),
          )
        }
      >
        {job ? "Generate draft" : "Ask Orbit"}
        <Sparkles />
      </button>
      <small>
        {cloud
          ? "Cloud generation"
          : "Local mode · resume extracts, templates and job search"}
        . Review all text. Nothing is sent to employers.
      </small>
      {answer && (
        <>
          <textarea
            rows={13}
            value={answer}
            onChange={(e) => show(e.target.value)}
          />
          <button
            className="outline"
            onClick={() =>
              run(() => navigator.clipboard.writeText(answer), "Copied")
            }
          >
            <Copy />
            Copy text
          </button>
        </>
      )}
    </section>
  );
}
