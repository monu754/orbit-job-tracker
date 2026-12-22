import { createContext, useContext } from "react";
export type Profile = Record<string, string>;
export type AutofillAnswers = {
  customFields: { label: string; value: string }[];
  cgpa: string;
  gradeScale: string;
  codeforcesRating: string;
  codechefRating: string;
  currentEmployer: string;
  rubrikHistory: string;
  rubrikOnsite2027: string;
  school: string;
  degree: string;
  major: string;
  country: string;
  employer: string;
  title: string;
  eligibleIndia: string;
  sponsorIndia: string;
  deadline: string;
  start: string;
  resume: number | null;
};
export type Job = {
  expiredAt?: number | null;
  availability: string;
  verification?: {
    at: number;
    source: string;
    board: string;
    posting: string;
  } | null;
  sales: boolean;
  category?: "auto" | "sales" | "technical";
  applyUrl?: string;
  id: number;
  title: string;
  company: string;
  location: string;
  url: string;
  description: string;
  source: string;
  applied: string;
  deadline: string;
  salary: string;
  type: string;
  interview: string;
  followup: string;
  assessment: string;
  status: string;
  notes: string;
  recruiter: string;
  resume?: number;
  history: string[];
  created: string;
  match: {
    score: number | null;
    label: string;
    reason: string;
    advice: string;
    matched: string[];
    missing: string[];
    warnings: string[];
    potential: string;
    risk: boolean;
    years: number;
  };
};
export type Data = {
  preferences?: {
    roles?: "both" | "technical" | "sales";
    locations?: string[];
    level?: "early" | "all";
    boards?: { greenhouse: string[]; lever: string[] };
  };
  matchFeedback?: Record<string, "helpful" | "not-helpful">;
  defaults: AutofillAnswers;
  jobs: Job[];
  resumes: { id: number; name: string; created: string; generated: boolean }[];
  email: string;
  profile: Profile;
  auto: boolean;
  last: number;
  report: {
    new: number;
    unavailable: string[];
    found: number;
    newlyExpired?: number;
  };
  scanning: boolean;
  semantic: boolean;
  cloud: boolean;
  events: {
    id: number;
    kind: string;
    text: string;
    created: string;
    job: number;
  }[];
};
export const stages = [
  "Discovered",
  "Saved",
  "Interested",
  "Ready to Apply",
  "Applied",
  "Assessment",
  "Interview",
  "HR Discussion",
  "Offer",
  "Rejected",
  "Withdrawn",
];
export const day = (d = new Date()) =>
  [
    d.getFullYear(),
    String(d.getMonth() + 1).padStart(2, "0"),
    String(d.getDate()).padStart(2, "0"),
  ].join("-");
export function offset(n: number, s = day()) {
  const d = new Date(s + "T12:00");
  d.setDate(d.getDate() + n);
  return day(d);
}
export const fmt = (s: string) =>
  new Date(s.length === 10 ? s + "T12:00" : s).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
  });
export const expired = (j: Job & { inactive?: boolean }) =>
  !!j.inactive ||
  j.availability === "Closed" ||
  j.availability === "Expired" ||
  (!!j.deadline && j.deadline.slice(0, 10) < day());
export const verified = (j: Job) =>
  j.availability === "Verified" &&
  !!j.verification &&
  Date.now() < j.verification.at * 1000 + 21600000 &&
  !expired(j) &&
  !j.match.risk;
// A recorded application stays submitted through later stages, even when
// its employer listing is reverified or the job is moved on the board.
export const submitted = (j: Job) =>
  Boolean(j.applied) ||
  stages.slice(4, 10).includes(j.status) ||
  j.history.includes("Applied");
export const fresh = (j: Job) =>
  verified(j) && !submitted(j) && stages.slice(0, 4).includes(j.status);
export const responded = (j: Job, d: Data) =>
  j.history.some((s) => stages.slice(5, 10).includes(s)) ||
  d.events.some((e) => e.job === j.id && e.kind === "Recruiter response");
export const stats = (d: Data) => {
  const jobs = d.jobs,
    ap = jobs.filter(submitted),
    replies = ap.filter((j) => responded(j, d)),
    shortlist = jobs.filter((j) =>
      j.history.some((s) => stages.slice(5, 9).includes(s)),
    );
  return [
    jobs.filter(fresh).length,
    ap.length,
    jobs.filter((j) => !expired(j) && stages.slice(1, 4).includes(j.status))
      .length,
    shortlist.length,
    jobs.filter(
      (j) =>
        j.interview &&
        j.interview.slice(0, 10) >= day() &&
        !["Rejected", "Withdrawn"].includes(j.status),
    ).length,
    jobs.filter((j) => j.status === "Rejected").length,
    jobs.filter((j) => j.history.includes("Offer")).length,
    ap.length ? Math.round((100 * replies.length) / ap.length) + "%" : "—",
  ];
};
export const labels = [
  "Fresh jobs",
  "Applications sent",
  "Pending",
  "Shortlisted",
  "Interviews",
  "Rejected",
  "Offers received",
  "Response rate",
];
export function agenda(d: Data) {
  return d.jobs
    .filter((j) => !!j.applied)
    .map((j) => ({
      kind: "Applied",
      date: j.applied.slice(0, 10),
      j,
      key: "applied-" + j.id,
    }))
    .sort((a, b) => a.date.localeCompare(b.date) || a.j.id - b.j.id);
}
export function schedule(d: Data) {
  const entries: {
    kind: string;
    date: string;
    j: Job;
    key: string;
    detail?: string;
  }[] = [];
  for (const j of d.jobs) {
    const terminal = ["Withdrawn", "Rejected", "Offer"].includes(j.status);
    const auto =
      j.applied &&
      j.status === "Applied" &&
      !responded(j, d) &&
      !d.events.some((e) => e.job === j.id && e.kind === "Follow-up sent");
    const scheduled = terminal
      ? []
      : [
          ["Deadline", j.applied || expired(j) ? "" : j.deadline],
          ["Interview", j.interview],
          ["Assessment", j.assessment],
          ["Follow-up", j.followup || (auto ? offset(7, j.applied) : "")],
        ];
    for (const [kind, date] of scheduled) {
      if (date)
        entries.push({ kind, date, j, key: "scheduled-" + j.id + "-" + kind });
    }
  }
  return entries.sort(
    (a, b) => a.date.localeCompare(b.date) || a.key.localeCompare(b.key),
  );
}
export function rank(j: Job) {
  return (
    (j.match.score ?? -50) +
    (/intern|new grad|entry.level|fresher|graduate/i.test(j.title) ? 24 : 0) +
    (j.sales ||
    /software|backend|python|solutions|machine learning|\bai\b|pre.sales|product engineer|forward deployed|\bsde\b/i.test(
      j.title,
    )
      ? 12
      : 0) -
    j.match.warnings.length * 12 -
    (j.match.risk || expired(j) ? 200 : 0) +
    (j.salary && !/unpaid/i.test(j.salary) ? 5 : 0)
  );
}
export function personalRank(j: Job, d: Data) {
  const p = d.preferences;
  const location = j.location.toLowerCase();
  const preferredCity = p?.locations?.some((c) => {
    const normalized = c.toLowerCase().replace(/, india$/, "");
    return location.includes(normalized) || location.includes(normalized.split(",")[0].trim());
  });
  const preferredRole = p?.roles === (j.sales ? "sales" : "technical");
  const feedback = d.matchFeedback?.[String(j.id)];
  return rank(j) + (preferredCity ? 12 : 0) + (preferredRole ? 8 : 0) +
    (feedback === "helpful" ? 15 : feedback === "not-helpful" ? -1000 : 0);
}
async function readWorkspace(path: string, options: RequestInit) {
  // Only these read-only requests may be retried during a hosting cold start.
  for (const delay of [0, 1500, 3000, 6000, 10000]) {
    if (delay) await new Promise((resolve) => setTimeout(resolve, delay));
    try {
      const response = await fetch(path, {
        ...options,
        signal: AbortSignal.timeout(30000),
      });
      if (
        ![502, 503, 504].includes(response.status) &&
        (!response.ok ||
          response.headers.get("content-type")?.includes("application/json"))
      )
        return response;
    } catch {
      if (!navigator.onLine) break;
    }
  }
  throw Error("Orbit couldn’t connect. Check your connection and try again.");
}
export async function api(
  path: string,
  body?: unknown,
  method = body === undefined ? "GET" : "POST",
) {
  const file = body instanceof FormData;
  const request =
    method === "GET" && ["state", "auth/options"].includes(path)
      ? readWorkspace
      : fetch;
  const res = await request("/api/" + path, {
    method,
    headers: {
      "X-Orbit": "1",
      ...(!file && body !== undefined
        ? { "Content-Type": "application/json" }
        : {}),
    },
    body: file ? body : JSON.stringify(body),
    cache: "no-store",
  });
  const value = await res.json().catch(() => null);
  if (res.ok && path === "state" && !value?.jobs)
    throw Error("Workspace unavailable. Try again.");
  if (!res.ok)
    throw Error(
      Array.isArray(value?.detail)
        ? value.detail[0].loc.at(-1) + " · " + value.detail[0].msg
        : value?.detail || "Service unavailable. Check the API and try again.",
    );
  return value;
}
export type Context = {
  d: Data;
  go: (s: string) => void;
  open: (j: Partial<Job>, edit?: boolean) => void;
  modal: (s: string) => void;
  run: (fn: () => Promise<void>, msg?: string) => Promise<void>;
  reload: () => Promise<void>;
  busy: boolean;
  toast: (s: string) => void;
  save: (j: Partial<Job>) => Promise<number>;
  scan: () => void;
};
export const Store = createContext<Context>(null!);
export const useApp = () => useContext(Store);
export function download(d: Data, csv: boolean) {
  const keys = [
    "title",
    "company",
    "location",
    "status",
    "score",
    "source",
    "type",
    "salary",
    "url",
    "applied",
    "deadline",
    "assessment",
    "interview",
    "followup",
    "recruiter",
    "resume",
    "notes",
    "description",
  ];
  const rows = d.jobs.map((j) => {
    const row: Record<string, unknown> = {
      ...j,
      resume: d.resumes.find((r) => r.id === j.resume)?.name,
      score: j.match.score,
    };
    return keys
      .map(
        (k) =>
          '"' +
          String(row[k] ?? "")
            .replace(/^\s*[=+\-@]/, "'$&")
            .replaceAll('"', '""') +
          '"',
      )
      .join(",");
  });
  const a = document.createElement("a");
  a.download = "orbit-" + day() + (csv ? ".csv" : ".json");
  a.href = URL.createObjectURL(
    new Blob([
      csv ? [keys.join(","), ...rows].join("\r\n") : JSON.stringify(d, null, 2),
    ]),
  );
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
