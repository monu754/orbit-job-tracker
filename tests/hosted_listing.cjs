// Test the hosted UI without an extension. The API and employer stay local
// even if an optional deployment URL is supplied for the static frontend.
const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { spawn } = require("node:child_process");
const local = "http://127.0.0.1:18012";
const origin = process.argv[3] ? new URL(process.argv[3]).origin : local;
const site = path.resolve(process.argv[2] || "out");
const listing = "https://job-boards.greenhouse.io/rubrik/jobs/8166537";
const sales =
  "https://jobs.lever.co/sample/12345678-1234-1234-1234-123456789abc";
fs.mkdirSync(".local", { recursive: true });
const tmp = fs.mkdtempSync(path.resolve(".local", "orbit-apply-"));
const server = spawn(
  process.platform === "win32"
    ? ".venv/Scripts/python.exe"
    : ".venv/bin/python",
  ["-m", "tests.hosted_fixture", tmp, site],
  { stdio: "inherit" },
);
(async () => {
  const browser = await chromium.launch({ channel: "chromium" });
  try {
    for (let i = 0; i < 100; i++) {
      if (
        await fetch(local + "/healthz")
          .then((r) => r.ok)
          .catch(() => false)
      )
        break;
      await new Promise((resolve) => setTimeout(resolve, 200));
    }
    // Sign in to the synthetic fixture only.
    const fixture = await browser.newContext();
    const api = fixture.request;
    assert.ok(
      (
        await api.post(local + "/api/auth/login", {
          headers: { "X-Orbit": "1", Origin: local },
          data: { email: "test@example.org", password: "fixture-password" },
        })
      ).ok(),
    );
    const state = await (await api.get(local + "/api/state")).json();
    const draft = await (
      await api.post(
        local + "/api/tailor/" + state.jobs[0].id + "?details=true",
        {
          headers: { "X-Orbit": "1", Origin: local },
          data: {},
        },
      )
    ).json();
    let scenario,
      navigations = 0,
      unexpected = 0;
    const ctx = await browser.newContext({ serviceWorkers: "block" });
    await ctx.route("**/*", async (route) => {
      const req = route.request();
      const url = new URL(req.url());
      if (url.origin === origin && url.pathname === "/api/state") {
        const data = structuredClone(state);
        const j = data.jobs[0];
        if (scenario === "mobile") {
          data.profile = {};
          j.tailorKey = null;
          j.url = sales;
          j.applyUrl = sales + "/apply";
        }
        if (scenario === "stale") j.verification.at -= 22000;
        return route.fulfill({ json: data });
      }
      if (url.origin === origin && url.pathname.startsWith("/api/tailor/")) {
        if (scenario !== "failure") return route.fulfill({ json: draft });
        return route.fulfill({
          status: 503,
          json: { detail: "Test PDF unavailable" },
        });
      }
      if (
        url.origin === origin &&
        !url.pathname.startsWith("/api/") &&
        req.method() === "GET"
      )
        return route.continue();
      if (
        [listing, sales].includes(req.url()) &&
        req.method() === "GET" &&
        req.isNavigationRequest()
      ) {
        navigations++;
        assert.equal(req.headers().referer, undefined);
        return route.fulfill({
          contentType: "text/html",
          body: "<h1>Employer listing</h1>",
        });
      }
      unexpected++;
      return route.abort();
    });
    for (scenario of ["desktop", "failure", "mobile", "stale"]) {
      const p = await ctx.newPage();
      p.setDefaultTimeout(10000);
      if (scenario === "mobile")
        await p.setViewportSize({ width: 390, height: 844 });
      await p.goto(origin, { timeout: 90000 });
      if (scenario === "desktop" || scenario === "mobile") {
        assert.ok(
          await p.locator('link[rel="icon"][href="/orbit.svg"]').count(),
        );
        if (scenario === "mobile")
          await p.getByRole("button", { name: "Menu", exact: true }).click();
        await p
          .locator(
            'aside button[title="' +
              (scenario === "desktop" ? "Technical jobs" : "Sales jobs") +
              '"]',
          )
          .click();
        const keywords = p.getByLabel("Board keywords");
        assert.match(
          await keywords.inputValue(),
          scenario === "desktop" ? /Software/ : /Sales/,
        );
        await keywords.fill("C++ & AI");
        const boards = p.locator(".boards");
        await boards.locator("summary").click();
        const links = boards.locator("a[target=_blank]");
        assert.equal(await links.count(), 20);
        const targets = await links.evaluateAll((nodes) =>
          nodes.map((a) => a.href),
        );
        assert.equal(new Set(targets.map((t) => new URL(t).hostname)).size, 20);
        assert.ok(targets.every((t) => t.startsWith("https://")));
        for (const [name, param] of [
          ["Google Careers", "q"],
          ["Amazon Jobs", "base_query"],
          ["TimesJobs", "txtKeywords"],
        ]) {
          const url = new URL(
            await boards.getByText(name, { exact: true }).getAttribute("href"),
          );
          assert.equal(url.searchParams.get(param), "C++ & AI");
        }
        await boards.getByText("Weekday", { exact: true }).waitFor();
        await boards.getByText("Freshersworld", { exact: true }).waitFor();
        assert.equal(
          new URL(
            await boards
              .getByText("LinkedIn", { exact: true })
              .getAttribute("href"),
          ).searchParams.get("keywords"),
          "C++ & AI",
        );
        assert.equal(
          JSON.parse(
            new URL(
              await boards
                .getByText("HiringCafe", { exact: true })
                .getAttribute("href"),
            ).searchParams.get("searchState"),
          ).jobTitleQuery,
          "C++ & AI",
        );
        assert.ok(
          await p.evaluate(
            () => document.documentElement.scrollWidth <= window.innerWidth,
          ),
        );
      }
      if (scenario === "mobile") {
        await p.getByRole("button", { name: "Menu", exact: true }).click();
      }
      await p.locator("aside button[title=Applications]").click();
      await p
        .getByText("Software Engineering Intern", { exact: true })
        .first()
        .click();
      const panel = p.locator("dialog");
      await panel.waitFor();
      const apply = panel.getByText("Apply", { exact: true });
      if (scenario === "stale") {
        assert.equal(await apply.count(), 0);
      } else {
        if (scenario === "desktop")
          await panel.getByText(/Technical resume ready/).waitFor();
        if (scenario === "failure")
          await panel.getByText(/Test PDF unavailable/).waitFor();
        await apply.waitFor();
        assert.ok(await apply.isEnabled(), scenario + " Apply was disabled");
        const opened = ctx.waitForEvent("page", { timeout: 4500 });
        await apply.click();
        const target = await opened;
        await target.getByText("Employer listing").waitFor();
        assert.equal(target.url(), scenario === "mobile" ? sales : listing);
        assert.equal(await target.evaluate(() => window.opener === null), true);
        assert.equal(ctx.pages().length, 2);
        await target.close();
      }
      await p.close();
    }
    assert.equal(navigations, 3);
    assert.equal(unexpected, 0);
    console.log(
      "Hosted listing passed: desktop with/without PDF, mobile without profile, stale job blocked, exact links, zero autofill or submissions.",
    );
  } finally {
    await browser.close();
  }
})()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => server.kill());
