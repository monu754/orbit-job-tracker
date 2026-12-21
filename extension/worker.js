chrome.alarms.onAlarm.addListener(async () => {
  const { data } = await chrome.storage.session.get("data");
  if (data && data.expires <= Date.now()) await chrome.storage.session.clear();
});

// Keep only a short-lived tab binding while Orbit rechecks the posting.
const pending = new Map();
function matchesPosting(listing, destination) {
  const gh =
    /^https:\/\/job-boards\.greenhouse\.io\/embed\/job_app\?for=([\w-]+)&token=(\d+)$/.exec(
      destination,
    );
  const lever =
    /^https:\/\/jobs\.lever\.co\/[\w-]+\/[a-f0-9-]{36}\/apply$/.test(
      destination,
    );
  if (!gh && !lever) return false;
  if (listing === destination) return true;
  const u = new URL(listing);
  if (u.username || u.password || u.protocol !== "https:") return false;
  const path = u.origin + u.pathname.replace(/\/$/, "");
  if (gh)
    return (
      path === "https://job-boards.greenhouse.io/" + gh[1] + "/jobs/" + gh[2]
    );
  return path === destination || path + "/apply" === destination;
}

async function openListing({ listing, destination }, sender) {
  if (!matchesPosting(listing, destination)) return null;
  const { id } = await chrome.tabs.create({ url: "about:blank", active: true });
  await chrome.tabs.update(id, { url: listing });
  pending.set(id, {
    source: sender.documentId,
    destination,
    expires: Date.now() + 60000,
  });
  setTimeout(() => pending.delete(id), 60000);
  return id;
}

async function startApplication({ tabId, payload }, sender) {
  const ticket = pending.get(tabId);
  if (
    !ticket ||
    ticket.source !== sender.documentId ||
    ticket.destination !== payload.url ||
    ticket.expires <= Date.now()
  )
    return { reason: "blocked" };
  pending.delete(tabId);
  const deadline = Date.now() + 60000;
  let installed = false;
  while (Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, 450));
    const tab = await chrome.tabs.get(tabId);
    if (tab.status !== "complete") continue;
    if (tab.pendingUrl) continue;
    const target = tab.url;
    if (!target || !matchesPosting(target, payload.url))
      return { reason: "blocked" };
    // Lever exposes the form after the user follows the job's Apply link.
    if (
      target.startsWith("https://jobs.lever.co/") &&
      !new URL(target).pathname.replace(/\/$/, "").endsWith("/apply")
    )
      continue;
    if (!installed) {
      await chrome.scripting.executeScript({
        target: { tabId },
        files: ["fields.js", "autofill.js"],
      });
      installed = true;
    }
    const [probe] = await chrome.scripting.executeScript({
      target: { tabId },
      func: (url) => globalThis.orbitProbe?.(url),
      args: [target],
    });
    if (probe?.result === "waiting") continue;
    if (probe?.result !== "ready" || !probe.documentId)
      return { reason: "blocked" };
    const [report] = await chrome.scripting.executeScript({
      target: { tabId, documentIds: [probe.documentId] },
      func: (data) => globalThis.orbitFill(data),
      args: [{ ...payload, url: target, destination: payload.url }],
    });
    return report?.result || { reason: "interrupted" };
  }
  return { reason: "missing" };
}

chrome.runtime.onMessage.addListener((message, sender, reply) => {
  const source = chrome.runtime.getManifest().content_scripts?.[0]?.matches[0];
  if (
    sender.id !== chrome.runtime.id ||
    !sender.tab ||
    sender.frameId !== 0 ||
    !source ||
    sender.origin + "/*" !== source ||
    !["open", "fill"].includes(message?.type)
  )
    return;
  const open = message.type === "open";
  const task = open ? openListing : startApplication;
  task(message, sender).then(reply, () =>
    reply(open ? null : { reason: "interrupted" }),
  );
  return true;
});
