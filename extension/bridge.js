// Installed only on the Orbit HTTPS origin that produced this extension.
document.documentElement.dataset.orbitApply = "2";
let active = false;
document.addEventListener(
  "click",
  async (event) => {
    const button = event.target.closest("button[data-orbit-request]");
    if (
      !button ||
      !event.isTrusted ||
      button.disabled ||
      active ||
      window !== top
    )
      return;
    const { job, request } = JSON.parse(button.dataset.orbitRequest);
    if (!Number.isSafeInteger(job) || job <= 0) return;
    active = true;
    let result = { reason: "interrupted" };
    try {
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
      // Keep answers and document bytes in isolated extension contexts.
      result =
        (await chrome.runtime.sendMessage({ type: "apply", payload })) ||
        result;
    } catch {
      // The user may have closed the form or reloaded the extension.
    } finally {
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
