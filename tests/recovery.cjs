// Local-only server deliberately returns gateway failures on navigation and API reads.
const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const root = path.resolve(process.argv[2] || "out");
assert.ok(
  fs.existsSync(path.join(root, "recovery.js")),
  "Build the hosted frontend first.",
);
let failures = 0,
  reads = 0,
  visits = 0,
  writes = 0;
const server = http.createServer((req, res) => {
  const { pathname } = new URL(req.url, "http://localhost");
  if (req.method !== "GET") {
    writes++;
    return res.writeHead(503).end();
  }
  if (pathname === "/") {
    visits++;
    if (failures > 0) {
      failures--;
      return res.writeHead(502).end("Gateway unavailable");
    }
  }
  if (pathname === "/api/state") {
    if (++reads === 1) return res.writeHead(503).end();
    return res
      .writeHead(401, { "Content-Type": "application/json" })
      .end(JSON.stringify({ detail: "Sign in to continue" }));
  }
  if (pathname === "/api/auth/options")
    return res
      .writeHead(200, { "Content-Type": "application/json" })
      .end(JSON.stringify({ allowSignup: true, emailCodes: true }));
  const file = path.resolve(
    root,
    "." + (pathname === "/" ? "/index.html" : pathname),
  );
  if (
    !file.startsWith(root + path.sep) ||
    !fs.existsSync(file) ||
    !fs.statSync(file).isFile()
  )
    return res.writeHead(404).end();
  const types = {
    ".html": "text/html",
    ".css": "text/css",
    ".js": "application/javascript",
    ".svg": "image/svg+xml",
    ".woff2": "font/woff2",
  };
  res.writeHead(200, {
    "Content-Type": types[path.extname(file)] || "application/octet-stream",
    "Cache-Control": "no-store",
  });
  fs.createReadStream(file).pipe(res);
});

(async () => {
  const browser = await chromium.launch({ channel: "chromium" });
  try {
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    const p = await browser.newPage();
    await p.goto("http://127.0.0.1:" + server.address().port);
    const create = p.getByRole("button", {
      name: "Create account",
      exact: true,
    });
    await create.waitFor();
    assert.equal(reads, 2);
    await p.waitForFunction(() => !!navigator.serviceWorker.controller);
    failures = 2;
    await p.reload();
    await create.waitFor();
    assert.equal(visits, 4);
    assert.equal(
      await p.evaluate(
        async () => (await fetch("/api/mock", { method: "POST" })).status,
      ),
      503,
    );
    assert.equal(writes, 1);
    assert.deepEqual(await p.evaluate(() => caches.keys()), []);
    console.log(
      "Recovered from two navigation 502s and a workspace 503. No cached data or replayed writes.",
    );
  } finally {
    await browser.close();
    server.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
