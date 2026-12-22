const $ = (id) => document.getElementById(id);
const sources = chrome.runtime
  .getManifest()
  .host_permissions.map((url) => new URL(url).origin);
let source = sources[0];
const tell = (msg) => ($("status").textContent = msg);

// Chrome can block cross-site cookies. In that case, use only a tab of our
// own configured Orbit origin to perform the same authenticated, read-only GET.
async function readOrbit(base, path) {
  if (!/^\/api\/(?:extension\/profile|resumes\/\d+)$/.test(path)) return null;
  try {
    const res = await fetch(base + path, {
      credentials: "include",
      cache: "no-store",
      redirect: "error",
    });
    if (!res.ok) return null;
    if (path.endsWith("/profile")) return await res.json();
    const blob = await res.blob();
    return await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result).split(",")[1]);
      reader.onerror = reject;
      reader.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}
async function get(base, path) {
  const direct = await readOrbit(base, path);
  if (direct) return direct;
  const tabs = await chrome.tabs.query({ url: base + "/*" });
  const tab = tabs.find((t) => !t.discarded && new URL(t.url).origin === base);
  if (!tab) return null;
  const [r] = await chrome.scripting.executeScript({
    target: { tabId: tab.id },
    func: readOrbit,
    args: [base, path],
  });
  return r.result;
}

async function init() {
  $("orbit").href = source;
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.url) {
    $("site").textContent = "Unavailable";
    return tell("Open a form in a normal browser tab.");
  }
  const url = new URL(tab.url);
  $("site").textContent = url.hostname || "Unavailable";
  if (sources.includes(url.origin))
    return tell(
      "Open the form you want to fill, then click the Orbit extension there.",
    );
  if (
    url.protocol !== "https:" ||
    url.username ||
    url.password ||
    ["chromewebstore.google.com", "accounts.google.com"].includes(url.hostname)
  )
    return tell(
      "Open an HTTPS form outside browser settings and sign-in pages.",
    );
  let preview;
  for (const base of sources) {
    preview = await get(base, "/api/extension/profile");
    if (preview) {
      source = base;
      break;
    }
  }
  $("orbit").href = source;
  if (!preview)
    return tell(
      "Sign in to Orbit in this Chrome profile. Keep Orbit open and reopen this popup on the form.",
    );
  if (!preview.profile.name)
    return tell(
      "Save a profile in Orbit → My resumes, then reopen this popup.",
    );
  for (const f of preview.resumes)
    $("resume").add(new Option("#" + f.id + " · " + f.name, String(f.id)));
  $("settings").hidden = false;
  $("account").textContent = preview.profile.name + " · " + preview.account;
  for (const field of ["email", "phone"]) {
    const button = $("copy-" + field);
    button.disabled = !preview.profile[field];
    button.onclick = async (event) => {
      if (!event.isTrusted) return;
      try {
        await navigator.clipboard.writeText(preview.profile[field]);
        tell("Copied " + field + " to your clipboard.");
      } catch {
        tell("Clipboard unavailable. Copy the value from My resumes.");
      }
    };
  }
  tell("Ready to fill empty fields.");
  const action = $("action");
  action.disabled = false;
  action.onclick = async (event) => {
    if (!event.isTrusted || action.disabled) return;
    action.disabled = true;
    $("settings").disabled = true;
    tell("Checking this form…");
    try {
      const [active] = await chrome.tabs.query({
        active: true,
        currentWindow: true,
      });
      if (active?.id !== tab.id || active.url !== tab.url)
        return tell(
          "The active page changed. Reopen Orbit on the intended form.",
        );
      const target = { tabId: tab.id };
      const [snapshot] = await chrome.scripting.executeScript({
        target,
        func: () => ({
          url: location.href,
          loaded: typeof globalThis.orbitFill === "function",
        }),
      });
      if (!snapshot.documentId || snapshot.result?.url !== tab.url)
        return tell("Page changed. Reopen Orbit.");
      target.documentIds = [snapshot.documentId];
      if (!snapshot.result.loaded)
        await chrome.scripting.executeScript({
          target,
          files: ["fields.js", "autofill.js"],
        });
      const current = await get(source, "/api/extension/profile");
      if (
        current?.account !== preview.account ||
        current.profile.name !== preview.profile.name
      )
        return tell(
          "Your Orbit session changed. Sign in again and reopen the extension.",
        );
      const profile = {};
      const include = (keys) => {
        for (const key of keys)
          if (current.profile[key]) profile[key] = current.profile[key];
      };
      if ($("contact").checked)
        include(["name", "email", "phone", "country", "location"]);
      if ($("links").checked) include(["linkedin", "github", "portfolio"]);
      if ($("background").checked)
        include([
          "year",
          "school",
          "degree",
          "major",
          "employer",
          "title",
          "currentEmployer",
          "internship",
          "cgpa",
          "gradeScale",
          "codeforcesRating",
          "codechefRating",
        ]);
      if ($("answers").checked)
        include([
          "eligibleIndia",
          "sponsorIndia",
          "deadline",
          "start",
          "indiaRole",
          "customFields",
        ]);
      const payload = { url: tab.url, profile };
      // Only the exact employer and role may receive employer-specific answers.
      if ($("answers").checked && url.hostname === "job-boards.greenhouse.io") {
        const id =
          url.pathname.match(/^\/rubrik\/jobs\/(\d+)\/?$/)?.[1] ||
          (url.pathname === "/embed/job_app" &&
            url.searchParams.get("for") === "rubrik" &&
            url.searchParams.get("token"));
        if (id && /^\d+$/.test(id)) {
          payload.profile.rubrikHistory = current.rubrik.rubrikHistory;
          if (id === "8166537")
            payload.profile.rubrikOnsite2027 = current.rubrik.rubrikOnsite2027;
        }
      }
      if ($("resume").value) {
        const f = current.resumes.find(
          (r) => String(r.id) === $("resume").value,
        );
        const data = f && (await get(source, "/api/resumes/" + f.id));
        if (!data)
          return tell(
            "Resume unavailable. Reopen Orbit and choose another file.",
          );
        payload.resume = { name: f.name, data };
      }
      const [r] = await chrome.scripting.executeScript({
        target,
        func: (data) => globalThis.orbitFill(data),
        args: [payload],
      });
      const result = r.result;
      if (!result || result.reason === "blocked")
        return tell(
          "Stopped. Check the form, sign-in or verification prompt. Review any partial entries.",
        );
      if (result.reason === "multiple")
        return tell(
          "Several forms match. Click inside the intended form and reopen Orbit.",
        );
      const review = result.review?.length
        ? "\nCheck manually · " + result.review.join(", ")
        : "";
      tell(
        (result.filled.length
          ? result.confirmed.length +
            " of " +
            result.filled.length +
            " entries confirmed.\n" +
            result.filled.join(", ")
          : "No matching empty fields found. Open the form directly if it’s embedded.") +
          review,
      );
    } catch {
      tell(
        "Couldn’t finish on this page. Check for a restricted or embedded form and review any partial entries.",
      );
    } finally {
      action.disabled = false;
      $("settings").disabled = false;
    }
  };
}
init().catch(() =>
  tell(
    "Unable to connect. Open Orbit in this Chrome profile, sign in and try again.",
  ),
);
