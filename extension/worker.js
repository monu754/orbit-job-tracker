chrome.alarms.onAlarm.addListener(async () => {
  const { data } = await chrome.storage.session.get("data");
  if (data && data.expires <= Date.now()) await chrome.storage.session.clear();
});

// No persistent application payload or listeners on employer pages. Inject
// only in the new tab we created, after checking its final location.
async function startApplication(payload) {
  const target = payload.url;
  if (
    !/^https:\/\/(?:job-boards\.greenhouse\.io\/embed\/job_app\?for=[\w-]+&token=\d+|jobs\.lever\.co\/[\w-]+\/[a-f0-9-]{36}\/apply)$/.test(
      target,
    )
  )
    return { reason: "blocked" };
  const { id: tabId } = await chrome.tabs.create({
    url: "about:blank",
    active: true,
  });
  await chrome.tabs.update(tabId, { url: target });
  const deadline = Date.now() + 60000;
  let installed = false;
  while (Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, 450));
    const tab = await chrome.tabs.get(tabId);
    if (tab.status !== "complete") continue;
    if (!tab.url && tab.pendingUrl === target) continue;
    if (tab.url !== target) return { reason: "blocked" };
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
      args: [payload],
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
    message?.type !== "apply"
  )
    return;
  startApplication(message.payload).then(reply, () =>
    reply({ reason: "interrupted" }),
  );
  return true;
});
