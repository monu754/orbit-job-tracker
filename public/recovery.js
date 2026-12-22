// Retry only top-level visits to Orbit. Never persist or replay API traffic.
self.addEventListener("activate", (event) =>
  event.waitUntil(self.clients.claim()),
);
self.addEventListener("fetch", (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (
    request.method !== "GET" ||
    request.mode !== "navigate" ||
    url.origin !== self.location.origin ||
    url.pathname !== "/"
  )
    return;
  event.respondWith(openWorkspace(request));
});

async function openWorkspace(request) {
  for (const delay of [0, 1500, 3000, 6000, 10000]) {
    if (delay) await new Promise((resolve) => setTimeout(resolve, delay));
    try {
      const response = await fetch(request, { cache: "no-store" });
      if (![502, 503, 504].includes(response.status)) return response;
    } catch {
      if (request.signal.aborted) break;
    }
  }
  return new Response(
    `<!doctype html><html lang="en"><meta charset="utf-8">
    <meta name="viewport" content="width=device-width,initial-scale=1">
    <title>Reconnecting · Orbit</title>
    <style>body{max-width:28rem;margin:20vh auto;padding:24px;font:16px/1.6 system-ui;background:#eff8f4;color:#123b34}
    a{display:inline-block;background:#075649;color:white;padding:10px 18px;border-radius:10px;text-decoration:none}</style>
    <main><b>Orbit</b><h1>Still connecting</h1><p>Check your connection or give the server a minute to start, then try again.</p>
    <a href="/">Try again</a></main></html>`,
    {
      status: 503,
      headers: {
        "Content-Type": "text/html; charset=utf-8",
        "Cache-Control": "no-store",
        "Content-Security-Policy":
          "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'",
      },
    },
  );
}
