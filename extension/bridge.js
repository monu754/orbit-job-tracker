// Only runs on the Orbit origin that packaged this extension.
document.documentElement.dataset.orbitApply = "3";
let active = false;
document.addEventListener(
  "click",
  async (event) => {
    const link = event.target.closest("a[data-orbit-request]");
    if (
      !link ||
      !event.isTrusted ||
      event.defaultPrevented ||
      active ||
      event.button !== 0 ||
      event.ctrlKey ||
      event.metaKey ||
      event.shiftKey ||
      event.altKey ||
      window !== top ||
      !chrome.runtime?.id
    )
      return;
    const { job, request } = JSON.parse(link.dataset.orbitRequest);
    if (!Number.isSafeInteger(job) || job <= 0) return;
    const listing = link.href;
    let opening;
    try {
      // Take over navigation only if the worker can receive the request.
      opening = chrome.runtime.sendMessage({
        type: "open",
        listing,
        destination: request.destination,
      });
    } catch {
      return;
    }
    event.preventDefault();
    active = true;
    let opened = false;
    let result = { reason: "interrupted" };
    try {
      const tabId = await opening;
      if (!Number.isInteger(tabId)) return;
      opened = true;
      const res = await fetch("/api/jobs/" + job + "/apply", {
        method: "POST",
        credentials: "same-origin",
        redirect: "error",
        cache: "no-store",
        headers: { "Content-Type": "application/json", "X-Orbit": "1" },
        body: JSON.stringify(request),
      });
      if (!res.ok) {
        result = { reason: res.status === 401 ? "login" : "changed" };
        return;
      }
      const payload = await res.json();
      if (payload.url !== request.destination) return;
      result =
        (await chrome.runtime.sendMessage({ type: "fill", tabId, payload })) ||
        result;
    } catch {
      // Leave an already opened listing available for manual completion.
    } finally {
      if (!opened) window.open(listing, "_blank", "noopener,noreferrer");
      active = false;
      window.dispatchEvent(
        new CustomEvent("orbit:result", {
          detail: JSON.stringify({ job, result }),
        }),
      );
    }
  },
  true,
);
