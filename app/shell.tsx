"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Landing } from "./landing";
import { sectionPath, Section } from "./routes";
import { useEffect, useState, useRef } from "react";
import {
  LayoutDashboard,
  Archive,
  Compass,
  Handshake,
  PanelsTopLeft,
  Send,
  CalendarDays,
  ChartNoAxesCombined,
  Files,
  Sparkles,
  Settings,
  LogOut,
  Search,
  Bell,
  Moon,
  Sun,
  ChevronsUpDown,
  Menu,
  X,
  ChevronRight,
  Eye,
  EyeOff,
  ArrowRight,
  LoaderCircle,
  History,
  PanelLeft,
  Check,
  Plus,
  ArrowUpRight,
  CalendarClock,
} from "lucide-react";
import {
  verified,
  submitted,
  fresh,
  expired,
  api,
  Data,
  Store,
  Job,
  schedule,
  fmt,
  day,
  offset,
  personalRank,
  stats,
  labels,
  download,
  useApp,
} from "./lib";
import {
  Jobs,
  JobPanel,
  Rows,
  Pipeline,
  ExpiredJobs,
  AppliedJobs,
} from "./jobs";
import { Analytics, Calendar, Resumes, Week, Activity } from "./workspace";
import { DiscoverySettings } from "./discovery-settings";

const nav = [
  ["Overview", LayoutDashboard],
  ["My resumes", Files],
  ["Technical jobs", Compass],
  ["Sales jobs", Handshake],
  ["Applications", PanelsTopLeft],
  ["Applied jobs", Send],
  ["Calendar", CalendarDays],
  ["Expired", Archive],
  ["Analytics", ChartNoAxesCombined],
  ["Activity", History],
  ["Settings", Settings],
] as const;
function Brand() {
  return (
    <div className="brand">
      <img alt="" width="35" height="35" src="/orbit.svg" />
      Orbit
    </div>
  );
}
function PasswordInput({
  label,
  ...props
}: React.InputHTMLAttributes<HTMLInputElement> & { label: string }) {
  const [shown, setShown] = useState(false);
  const action = (shown ? "Hide " : "Show ") + label.toLowerCase();
  return (
    <div className="secretField">
      <label htmlFor={props.name}>{label}</label>
      <div>
        <input {...props} id={props.name} type={shown ? "text" : "password"} />
        <button
          type="button"
          title={action}
          aria-label={action}
          aria-pressed={shown}
          onClick={() => setShown(!shown)}
        >
          {shown ? <EyeOff /> : <Eye />}
        </button>
      </div>
    </div>
  );
}
function Login({ onSuccess, initialMode, onBack }: { onSuccess: () => Promise<void>; initialMode: "login" | "register"; onBack: () => void }) {
  type Mode = "login" | "register" | "reset";
  const [mode, setMode] = useState<Mode>(initialMode);
  const [options, setOptions] = useState<{
    allowSignup: boolean;
    emailCodes: boolean;
  }>();
  const [email, setEmail] = useState("");
  const [ticket, setTicket] = useState("");
  const [wait, setWait] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const login = mode === "login";
  const reset = mode === "reset";
  const request = !login && options?.emailCodes && !ticket;
  useEffect(() => {
    let active = true;
    api("auth/options")
      .then((value) => {
        if (active) setOptions(value);
      })
      .catch(() => {
        if (active)
          setError("Could not load account options. Refresh to retry.");
      });
    return () => {
      active = false;
    };
  }, []);
  useEffect(() => {
    if (!wait) return;
    const timer = window.setTimeout(() => setWait(wait - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [wait]);
  function change(next: Mode) {
    setMode(next);
    setTicket("");
    setWait(0);
    setError("");
    setNotice("");
  }
  async function submit(form?: FormData) {
    if (busy) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      if (request || !form) {
        const response = await api("auth/request-code", {
          email,
          purpose: mode,
        });
        setTicket(response.ticket);
        setWait(60);
        return;
      }
      const password = form.get("password");
      if (ticket && password !== form.get("confirm"))
        throw Error("Passwords do not match.");
      await api("auth/" + mode, {
        email,
        password,
        ticket,
        code: form.get("code") || "",
      });
      if (reset) {
        change("login");
        setNotice("Password updated. Sign in with your new password.");
      } else await onSuccess();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className="login">
      <div className="authSide">
        <Brand />
        <button className="link authBack" type="button" onClick={onBack}>← Back to Orbit</button>
        <form
          key={mode + ticket}
          onSubmit={(e) => {
            e.preventDefault();
            void submit(new FormData(e.currentTarget));
          }}
        >
          <h1>
            {login
              ? "Welcome back"
              : reset
                ? ticket
                  ? "Set a new password"
                  : "Forgot password?"
                : ticket
                  ? "Verify your email"
                  : "Create your account"}
          </h1>
          <p aria-live="polite">
            {notice ||
              (ticket
                ? reset
                  ? "If this address has an account, check your inbox for a six-digit code."
                  : "Check your inbox for a six-digit code. Already registered? Sign in instead."
                : login
                  ? "Sign in to your job search workspace."
                  : reset
                    ? "Enter your account email to request a reset code."
                    : request
                      ? "Verify your email to open a private workspace."
                      : "Start with your own private job search workspace.")}
          </p>
          <label>
            Email address
            <input
              name="email"
              type="email"
              maxLength={254}
              autoComplete="email"
              placeholder="you@example.com"
              required
              readOnly={!!ticket || busy}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </label>
          {ticket && (
            <label>
              Email code
              <input
                name="code"
                inputMode="numeric"
                pattern="[0-9]{6}"
                maxLength={6}
                autoComplete="one-time-code"
                placeholder="6-digit code"
                required
                autoFocus
              />
              <small>
                The email may call it a sign-in code. It expires in five
                minutes.
              </small>
            </label>
          )}
          {!request && (
            <PasswordInput
              label={reset ? "New password" : "Password"}
              name="password"
              minLength={10}
              maxLength={200}
              placeholder="At least 10 characters"
              autoComplete={login ? "current-password" : "new-password"}
              required
            />
          )}
          {ticket && (
            <PasswordInput
              label="Confirm password"
              name="confirm"
              minLength={10}
              maxLength={200}
              autoComplete="new-password"
              required
            />
          )}
          {error && <div role="alert">{error}</div>}
          <button disabled={busy} className="primary" type="submit">
            {busy
              ? "Please wait…"
              : request
                ? reset
                  ? "Send reset code"
                  : "Send verification code"
                : login
                  ? "Sign in"
                  : reset
                    ? "Reset password"
                    : "Create account"}{" "}
            <ArrowRight />
          </button>
          {login && options?.emailCodes && (
            <button
              type="button"
              className="link"
              disabled={busy}
              onClick={() => change("reset")}
            >
              Forgot password?
            </button>
          )}
          {ticket && (
            <button
              type="button"
              className="link"
              disabled={busy || wait > 0}
              onClick={() => void submit()}
            >
              {wait ? "Resend code in " + wait + "s" : "Resend code"}
            </button>
          )}
          {(!login || options?.allowSignup) && (
            <button
              type="button"
              className="outline"
              disabled={busy}
              onClick={() => change(login ? "register" : "login")}
            >
              {login ? "Create account" : "Back to sign in"}
            </button>
          )}
        </form>
      </div>
      <div className="authArt">
        <div>
          <div className="eyebrow">
            <Sparkles /> Your job search workspace
          </div>
          <h1>
            Find your next
            <br />
            opportunity.
          </h1>
          <p>
            Job discovery, tailored resumes and application tracking in one
            place.
          </p>
        </div>
      </div>
    </main>
  );
}
function Overview() {
  const { d, go, open, scan } = useApp();
  const [sales, setSales] = useState(d.preferences?.roles === "sales");
  const destination = sales ? "Sales jobs" : "Technical jobs";
  const name = d.profile.name?.split(" ")[0],
    values = stats(d);
  const picks = d.jobs
    .filter(
      (j) =>
        ["Discovered", "Saved"].includes(j.status) &&
        fresh(j) &&
        !j.match.risk &&
        j.sales === sales &&
        d.matchFeedback?.[String(j.id)] !== "not-helpful" &&
        (d.preferences?.level === "all" || (!j.match.warnings.some((w) => /graduation/.test(w)) && j.match.years <= 1)),
    )
    .sort((a, b) => personalRank(b, d) - personalRank(a, d));
  const next = schedule(d).filter(
    (a) => a.date >= day() || a.kind === "Follow-up",
  );
  const setup = [
    { title: "Add your profile", done: !!d.profile.name, page: "My resumes" },
    { title: "Upload a resume", done: !!d.resumes.length, page: "Resume library" },
    { title: "Find your first job", done: d.jobs.some(fresh), page: "Technical jobs" },
  ];
  const completed = setup.filter((step) => step.done).length;
  return (
    <div className="overviewPage">
      <section className="hero">
        <div className="eyebrow">
          <CalendarDays size={15} />
          {new Date().toLocaleDateString("en-US", {
            weekday: "long",
            month: "long",
            day: "numeric",
            year: "numeric",
          })}
        </div>
        <h1>
          {name ? "Welcome back, " + name : "Welcome to Orbit"}
          <span>.</span>
        </h1>
        <p>
          {!name ? (
            "Upload your resume to start matching with jobs."
          ) : picks.length ? (
            <>
              {picks.length} {sales ? "sales" : "technical"} {picks.length === 1 ? "role" : "roles"} to explore
              based on your profile and preferences.
            </>
          ) : (
            "Your job search at a glance."
          )}
        </p>
        <div className="row">
          <button className="primary" onClick={() => go(!name ? "My resumes" : !d.resumes.length ? "Resume library" : destination)}>
            <Compass />
            {!name ? "Set up profile" : !d.resumes.length ? "Upload resume" : "Explore jobs"}
          </button>
          <button
            className="white"
            onClick={() => name && d.resumes.length ? open({}, true) : go(destination)}
          >
            {name && d.resumes.length ? "Add application" : "Explore jobs"}
            <ArrowUpRight />
          </button>
        </div>
      </section>
      {completed < setup.length && (
        <section className="panel pad setupPanel" aria-label="Getting started">
          <div className="panelTitle">
            <div>
              <div className="setupEyebrow">Getting started</div>
              <h2>Set up your job search</h2>
            </div>
            <span className="score">{completed} of {setup.length} complete</span>
          </div>
          <div className="setupSteps">
            {setup.map((step, i) => (
              <button key={step.title} disabled={i === 2 && d.scanning} onClick={() => {
                if (i === 2 && !step.done) scan();
                go(step.page);
              }}>
                <i className={step.done ? "complete" : ""}>{step.done ? <Check /> : i + 1}</i>
                <span>{step.title}<small>{step.done ? "Completed" : i === 2 ? "Refresh employer feeds" : "Open step"}</small></span>
                <ChevronRight />
              </button>
            ))}
          </div>
        </section>
      )}
      {!d.preferences?.roles && <section className="panel pad preferencePrompt">
        <div><h2>Personalize your matches</h2><p>Choose role types, locations and experience level to prioritize relevant openings.</p></div>
        <button className="outline" onClick={() => go("Discovery preferences")}>Set preferences <ArrowRight /></button>
      </section>}
      <div className="sectionTitle">
        <h2>Search overview</h2>
        <button className="link" onClick={() => go("Analytics")}>
          View analytics <ChevronRight />
        </button>
      </div>
      <div className="stats">
        {[0, 1, 4, 7].map((i, k) => {
          const Icon = [
            Compass,
            PanelsTopLeft,
            CalendarClock,
            ChartNoAxesCombined,
          ][k];
          return (
            <button
              className="panel metric"
              key={i}
              onClick={() =>
                go([destination, "Applied jobs", "Calendar", "Analytics"][k])
              }
            >
              <i className={"tone t" + k}>
                <Icon />
              </i>
              <div>
                <small>{labels[i]}</small>
                <strong>{values[i]}</strong>
              </div>
            </button>
          );
        })}
      </div>
      <div className="cols home">
        <section className="panel">
          <div className="panelTitle">
            <h2>
              <Sparkles className="accent" />
              Top job matches
            </h2>
            <button className="link" onClick={() => go(destination)}>
              View all <ArrowRight />
            </button>
          </div>
          <div className="tabs matchTabs">
            {["Technical", "Sales"].map((label, i) => (
              <button
                key={label}
                aria-pressed={sales === !!i}
                className={sales === !!i ? "selected" : ""}
                onClick={() => setSales(!!i)}
              >
                {label}
              </button>
            ))}
          </div>
          {picks.length ? (
            <Rows jobs={picks.slice(0, 7)} />
          ) : (
            <div className="empty">
              <Compass />
              <div>No recommendations yet.<small>Refresh employer feeds or explore all available roles.</small></div>
              <div className="row wrap">
                <button className="outline" disabled={d.scanning} onClick={scan}>Refresh feeds</button>
                <button className="link" onClick={() => go(destination)}>Explore jobs <ArrowRight /></button>
              </div>
            </div>
          )}
        </section>
        <div className="stack">
          <section className="panel">
            <div className="panelTitle">
              <h2>Upcoming</h2>
              <button
                className="icon"
                aria-label="Open calendar"
                onClick={() => go("Calendar")}
              >
                <CalendarDays />
              </button>
            </div>
            <Week />
            {next.length ? (
              next.slice(0, 3).map((a) => (
                <button key={a.key} className="event" onClick={() => open(a.j)}>
                  {fmt(a.date)} · {a.kind} · {a.j.company}
                </button>
              ))
            ) : (
              <div className="quiet">No upcoming events</div>
            )}
          </section>
          <section className="panel">
            <div className="panelTitle">
              <h2>Recent activity</h2>
              <button className="link" onClick={() => go("Activity")}>
                View all <ArrowRight />
              </button>
            </div>
            <Activity max={3} />
          </section>
        </div>
      </div>
    </div>
  );
}
function SettingsPage() {
  const { d, run, reload } = useApp();
  return (
    <div className="cols">
      <div className="stack">
        <DiscoverySettings />
        <section className="panel pad">
          <h2>Job discovery</h2>
          <p>
            {d.last
              ? "Last checked " + new Date(d.last * 1000).toLocaleString()
              : "No scan yet"}
          </p>
          <button
            className="outline"
            onClick={() =>
              run(async () => {
                await api("auto", {});
                await reload();
              })
            }
          >
            {d.auto ? (
              <>
                <Check />
                Auto-discovery on
              </>
            ) : (
              "Enable auto-discovery"
            )}
          </button>
          <p>
            Scans employer feeds every six hours while the API is running.
            Prioritizes Bengaluru, Hyderabad, Pune, Mumbai and Gurgaon, then
            other India locations.
          </p>
          <h3>Match engine</h3>
          <p>
            {d.semantic
              ? "MiniLM · on-device semantic matching"
              : "Keyword scoring · model unavailable"}{" "}
            · {d.cloud ? "Cloud drafting configured" : "Local drafting"}
          </p>
        </section>
        <section className="panel pad">
          <h2>Export workspace</h2>
          <p>
            Download your listings as CSV or back up profile, jobs, version
            metadata and activity as JSON. The ZIP also includes all resume
            files.
          </p>
          <div className="row wrap">
            <button className="outline" onClick={() => download(d, true)}>
              Export CSV
            </button>
            <button className="outline" onClick={() => download(d, false)}>
              Back up JSON
            </button>
            <a className="outline" href="/api/backup">
              Full ZIP
            </a>
          </div>
        </section>
      </div>
      <form
        className="panel pad stack"
        onSubmit={(e) => {
          e.preventDefault();
          const f = e.currentTarget;
          run(async () => {
            await api("auth/change", {
              email: d.email,
              ...Object.fromEntries(new FormData(f)),
            });
            f.reset();
          }, "Password updated");
        }}
      >
        <h2>Account</h2>
        {d.email}
        <PasswordInput
          label="Current password"
          autoComplete="current-password"
          name="password"
          required
        />
        <PasswordInput
          label="New password"
          autoComplete="new-password"
          minLength={10}
          name="newPassword"
          required
        />
        <button className="primary">Update password</button>
      </form>
    </div>
  );
}
export default function Shell({
  initialPage = "Overview",
}: {
  initialPage?: Section;
}) {
  const router = useRouter();
  const page = initialPage;
  const [d, setD] = useState<Data | null>(),
    [mode, modal] = useState(""),
    [sel, setSel] = useState<Partial<Job>>({}),
    [msg, toast] = useState(""),
    [busy, setBusy] = useState(false),
    [dark, setDark] = useState(false),
    [menu, setMenu] = useState(false),
    [query, setQuery] = useState(""),
    [moreNav, setMoreNav] = useState(["Expired", "Analytics", "Activity", "Settings"].includes(initialPage)),
    [collapsed, collapse] = useState(false);
  const [authMode, setAuthMode] = useState<"login" | "register" | null>(null);
  const [allowSignup, setAllowSignup] = useState(false);
  useEffect(() => {
    let active = true;
    api("auth/options").then((options) => {
      if (active) setAllowSignup(!!options.allowSignup);
    }).catch(() => {});
    return () => { active = false; };
  }, []);
  const dlg = useRef<HTMLDialogElement>(null);
  const [routeJob, setRouteJob] = useState<number | null>(null);
  const [disconnected, setDisconnected] = useState(false);
  const stateRequest = useRef(0);
  useEffect(() => {
    if (["Expired", "Analytics", "Activity", "Settings"].includes(page)) setMoreNav(true);
  }, [page]);
  async function reload() {
    const id = ++stateRequest.current;
    try {
      const data = await api("state");
      if (id !== stateRequest.current) return;
      setD(data);
      setDisconnected(false);
    } catch (e) {
      if (id !== stateRequest.current) return;
      if ((e as Error).message === "Sign in to continue") {
        setD(null);
        setDisconnected(false);
      } else {
        setDisconnected(true);
        throw e;
      }
    }
  }
  async function run(fn: () => Promise<void>, msg?: string) {
    if (busy) return;
    setBusy(true);
    try {
      await fn();
      if (msg) toast(msg);
    } catch (e) {
      toast((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    const readJob = () => {
      const id = Number(new URLSearchParams(window.location.search).get("job"));
      setRouteJob(Number.isSafeInteger(id) && id > 0 ? id : null);
    };
    readJob();
    window.addEventListener("popstate", readJob);
    return () => window.removeEventListener("popstate", readJob);
  }, [page]);
  useEffect(() => {
    if (
      process.env.NEXT_PUBLIC_ORBIT_HOSTED === "1" &&
      "serviceWorker" in navigator
    ) {
      navigator.serviceWorker
        .register("/recovery.js", { updateViaCache: "none" })
        .catch(() => {});
    }
    setDark(localStorage.theme === "dark");
    reload().catch((e) => toast(e.message));
    const key = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === "k") {
        e.preventDefault();
        modal("Search");
      }
    };
    document.addEventListener("keydown", key);
    return () => document.removeEventListener("keydown", key);
  }, []);
  useEffect(() => {
    if (msg) {
      const t = setTimeout(() => toast(""), 4500);
      return () => clearTimeout(t);
    }
  }, [msg]);
  useEffect(() => {
    if (!d) return;
    const t = setInterval(
      () => {
        if (!document.hidden && !busy) reload().catch(() => {});
      },
      d.scanning ? 2500 : 60000,
    );
    return () => clearInterval(t);
  }, [d, busy]);
  useEffect(() => {
    if (mode) {
      dlg.current?.showModal();
      dlg.current?.scrollTo(0, 0);
    } else dlg.current?.close();
  }, [mode]);
  function go(s: string) {
    router.push(sectionPath(s));
    setMenu(false);
    modal("");
    window.scrollTo(0, 0);
  }
  function open(j: Partial<Job>, edit = false) {
    if (j.id && !edit) {
      setRouteJob(j.id);
      modal("");
      router.push("/job?job=" + j.id);
      return;
    }
    setSel(j);
    modal(edit ? "Edit" : "Job");
  }
  async function save(j: Partial<Job>) {
    const id = await api("jobs/" + (j.id || 0), j);
    await reload();
    return id;
  }
  function scan() {
    run(async () => {
      await api("scan", {});
      setD((v) => (v ? { ...v, scanning: true } : v));
    }, "Checking employer feeds…");
  }
  const notices = d
    ? schedule(d).filter(
        (a) =>
          a.date.slice(0, 10) <= offset(7) &&
          (a.date >= day() || a.kind === "Follow-up"),
      )
    : [];
  const alert = msg ? (
    <div className="toast" role="status">
      {msg}
    </div>
  ) : null;
  const loading = busy ? (
    <div className="loading">
      <LoaderCircle className="spin" />
      Working…
    </div>
  ) : null;
  if (!d)
    return (
      <div className={dark ? "dark" : ""}>
        {authMode ? (
          <Login initialMode={authMode} onBack={() => setAuthMode(null)} onSuccess={async () => {
            await reload();
            setAuthMode(null);
          }} />
        ) : d === undefined && page === "Overview" ? (
          <>
            <Landing allowSignup={allowSignup} onSignIn={() => setAuthMode("login")} onRegister={() => setAuthMode("register")} />
            {disconnected && <div className="connectionNotice" role="status">Workspace connection is taking longer than expected. <button className="link" onClick={() => void run(reload)}>Retry connection</button></div>}
          </>
        ) : d === undefined ? (
          <div className="empty" role="status">
            {disconnected ? (
              <>
                <p>Orbit couldn’t reach the server.</p>
                <button
                  className="primary"
                  onClick={() => {
                    setDisconnected(false);
                    void run(reload);
                  }}
                >
                  Try again
                </button>
              </>
            ) : (
              <>
                <LoaderCircle className="spin" />
                <p>
                  Connecting to Orbit… The server can take a minute to wake up.
                </p>
              </>
            )}
          </div>
        ) : (
          <Landing allowSignup={allowSignup} onSignIn={() => setAuthMode("login")} onRegister={() => setAuthMode("register")} />
        )}
        {alert}
        {loading}
      </div>
    );
  const job = d.jobs.find((j) => j.id === sel.id) ?? sel;
  return (
    <Store.Provider
      value={{ d, go, open, modal, run, reload, busy, toast, save, scan }}
    >
      <div
        className={
          "shell " + (dark ? "dark " : "") + (collapsed ? "compact" : "")
        }
      >
        {menu && (
          <button
            aria-label="Close menu"
            className="shade"
            onClick={() => setMenu(false)}
          />
        )}
        <aside className={menu ? "show" : ""}>
          <Brand />
          <nav className="sidebarNav" aria-label="Workspace">
            {nav.map(([s, Icon]) => {
              const secondary = ["Expired", "Analytics", "Activity", "Settings"].includes(s);
              const showMore = moreNav;
              return (
              <div key={s}>
                {s === "Expired" && (
                  <button className="moreNav" aria-expanded={showMore} onClick={() => setMoreNav(!showMore)}>
                    <span>More tools</span><ChevronRight className={showMore ? "expanded" : ""} />
                  </button>
                )}
                {(!secondary || showMore) && <>
                {["Overview", "Technical jobs"].includes(s) && (
                  <small>
                    {s === "Overview"
                      ? "Workspace"
                      : s === "Technical jobs"
                        ? "Job search"
                        : "Account"}
                  </small>
                )}
                <Link
                  href={sectionPath(s)}
                  className={
                    page === s ||
                    (s === "My resumes" &&
                      ["Resume library", "Autofill"].includes(page))
                      ? "active"
                      : ""
                  }
                  title={s === "My resumes" ? "Profile & resumes" : s}
                  aria-label={s === "My resumes" ? "Profile & resumes" : s}
                  aria-current={page === s ? "page" : undefined}
                  onClick={() => {
                    setMenu(false);
                    modal("");
                  }}
                >
                  <Icon />
                  <span>{s === "My resumes" ? "Profile & resumes" : s}</span>
                  {s === "Technical jobs" && (
                    <b>{d.jobs.filter((j) => !j.sales && fresh(j)).length}</b>
                  )}
                  {s === "Sales jobs" && (
                    <b>{d.jobs.filter((j) => j.sales && fresh(j)).length}</b>
                  )}
                  {s === "Applied jobs" && (
                    <b>{d.jobs.filter(submitted).length}</b>
                  )}
                  {s === "Expired" && <b>{d.jobs.filter(expired).length}</b>}
                </Link>
                </>}
              </div>
              );
            })}
          </nav>
          <div className="bottom">
            <button
              onClick={() =>
                run(async () => {
                  await api("logout", {});
                  stateRequest.current++;
                  setDisconnected(false);
                  setD(null);
                  setAuthMode(null);
                  setMenu(false);
                  setSel({});
                  setQuery("");
                })
              }
            >
              <LogOut />
              <span>Sign out</span>
            </button>
            <button className="account" onClick={() => go("My resumes")}>
              <i className="avatar">
                {(d.profile.name || d.email)
                  .split(" ")
                  .map((s) => s[0])
                  .join("")
                  .toUpperCase()
                  .slice(0, 2)}
              </i>
              <span>
                {d.profile.name || "My profile"}
                <em>
                  {d.profile.year
                    ? "Class of " + d.profile.year
                    : "Edit profile"}
                </em>
              </span>
              <ChevronsUpDown />
            </button>
          </div>
        </aside>
        <div className="content">
          <header>
            <button
              className="mobile icon"
              aria-label="Menu"
              onClick={() => setMenu(true)}
            >
              <Menu />
            </button>
            <button
              className="desktop icon"
              aria-label="Toggle sidebar"
              onClick={() => collapse(!collapsed)}
            >
              <PanelLeft />
            </button>
            <div className="crumb">
              Workspace <ChevronRight />
            </div>
            <b>{page}</b>
            <button className="search" onClick={() => modal("Search")}>
              <Search />
              <span>Search anything...</span>
              <kbd>Ctrl K</kbd>
            </button>
            <button
              className="icon"
              aria-label="Switch theme"
              onClick={() => {
                localStorage.theme = dark ? "light" : "dark";
                setDark(!dark);
              }}
            >
              {dark ? <Sun /> : <Moon />}
            </button>
            <button
              className="icon bell"
              aria-label="Notifications"
              onClick={() => modal("Notifications")}
            >
              <Bell />
              {!!notices.length && <i />}
            </button>
          </header>
          <main key={page}>
            {disconnected && (
              <div className="warning" role="status">
                Connection interrupted. Displaying your last loaded workspace.{" "}
                <button className="link" onClick={() => void run(reload)}>
                  Reconnect
                </button>
              </div>
            )}
            {page !== "Overview" && (
              <div className="heading">
                <h1>{page}</h1>
                {["Technical jobs", "Applications", "Sales jobs"].includes(
                  page,
                ) && (
                  <button className="primary" onClick={() => open({}, true)}>
                    <Plus />
                    Add application
                  </button>
                )}
              </div>
            )}
            {page === "Overview" ? (
              <Overview />
            ) : page === "Technical jobs" ? (
              <Jobs />
            ) : page === "Sales jobs" ? (
              <Jobs sales />
            ) : page === "Applications" ? (
              <Pipeline />
            ) : page === "Applied jobs" ? (
              <AppliedJobs />
            ) : page === "Expired" ? (
              <ExpiredJobs />
            ) : page === "Analytics" ? (
              <Analytics />
            ) : page === "Calendar" ? (
              <Calendar />
            ) : ["My resumes", "Resume library", "Autofill"].includes(page) ? (
              <Resumes section={page === "My resumes" ? "Profile" : page} />
            ) : page === "Activity" ? (
              <div className="panel">
                <Activity />
              </div>
            ) : page === "Job details" ? (
              (() => {
                const selected = d.jobs.find((j) => j.id === routeJob);
                return selected ? (
                  <JobPanel key={selected.id} job={selected} edit={false} />
                ) : (
                  <div className="empty">
                    Job not found. Open a job from your workspace.
                  </div>
                );
              })()
            ) : page === "Discovery preferences" ? (
              <DiscoverySettings />
            ) : page === "Settings" ? (
              <SettingsPage />
            ) : null}
          </main>
        </div>
        <dialog
          ref={dlg}
          onCancel={() => modal("")}
          onClick={(e) => {
            if (e.target === dlg.current) modal("");
          }}
        >
          <div className="dialogBody">
            <div className="panelTitle">
              <h2>
                {mode === "Edit"
                  ? sel.id
                    ? "Edit application"
                    : "Add application"
                  : mode === "Job"
                    ? "Job details"
                    : mode}
              </h2>
              <button
                className="icon"
                aria-label="Close"
                onClick={() => modal("")}
              >
                <X />
              </button>
            </div>
            {mode === "Search" ? (
              <>
                <input
                  autoFocus
                  placeholder="Search by job, company, skill, notes or source"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                />
                <Rows
                  jobs={d.jobs
                    .filter(verified)
                    .filter((j) =>
                      [
                        j.title,
                        j.company,
                        j.location,
                        j.description,
                        j.notes,
                        j.source,
                        j.status,
                      ]
                        .join(" ")
                        .toLowerCase()
                        .includes(query.toLowerCase()),
                    )}
                />
              </>
            ) : mode === "Notifications" ? (
              <>
                {notices.map((a) => (
                  <button
                    className="event"
                    key={a.kind + a.j.id}
                    onClick={() => open(a.j)}
                  >
                    {fmt(a.date)} · {a.kind} · {a.j.company}
                  </button>
                ))}
                {!notices.length && (
                  <p>You’re all caught up for the next 7 days.</p>
                )}
                <Activity max={4} />
              </>
            ) : (
              mode && (
                <JobPanel
                  key={mode + job.id}
                  job={job}
                  edit={mode === "Edit"}
                />
              )
            )}
            {mode && alert}
            {mode && loading}
          </div>
        </dialog>
        {!mode && alert}
        {!mode && loading}
      </div>
    </Store.Provider>
  );
}
