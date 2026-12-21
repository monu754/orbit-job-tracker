// Exercise the packaged MV3 extension with a real click and an entirely local employer fixture.
// Run with node tests/hosted_apply.cjs <directory containing hosted index.html>
const { chromium } = require("playwright");
const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");
const { spawn } = require("node:child_process");
fs.mkdirSync(".local", {recursive:true});
const temp = fs.mkdtempSync(path.resolve(".local", "orbit-apply-"));
const dir = path.join(temp, "extension");
const server = spawn(
  process.platform === "win32"
    ? ".venv/Scripts/python.exe"
    : ".venv/bin/python",
  ["-m", "tests.hosted_fixture", temp, path.resolve(process.argv[2] || "out")],
  { stdio: "inherit" },
);
const origin = "http://127.0.0.1:18012";
const url =
  "https://job-boards.greenhouse.io/rubrik/jobs/8166537";
const labels = [
  ["First name", "Test"],
  ["Last name", "Person"],
  ["Email", "test@example.org"],
  ["Phone", "+91 8000011111"],
  ["City", "Bengaluru"],
  ["School", "Test University"],
  ["Degree", "BSc"],
  ["Major", "Computer Science"],
  ["Last employer", "Test Co"],
  ["Last job title", "Engineering Intern"],
  ["Current employer", "Example Labs"],
  ["CGPA (out of 10)", "8.7"],
  ["Codeforces rating", "1500"],
  ["CodeChef rating", "1600"],
  ["Country of residence", "India"],
  ["Graduation year", "2027"],
  ["LinkedIn", "https://linkedin.com/in/example"],
  [
    "Do you have an active offer deadline or another recruiting-process deadline? Please share context.",
    "No active deadlines",
  ],
  ["Are you legally eligible to work in India?", "Yes"],
  [
    "Do you require visa sponsorship, now or in the future, to continue working in India?",
    "No",
  ],
  [
    "Are you currently or have you ever been employed by Rubrik or contracted to provide services to Rubrik?",
    "No",
  ],
  [
    "Will you be available to take up an onsite internship in the month of January 2027 to May 2027?",
    "Yes",
  ],
  ["Past internship", "Engineering Intern at Test Co"],
];
const html =
  '<form onsubmit="event.preventDefault();window.submits++">' +
  labels
    .map(
      ([l, v], i) =>
        "<label>" +
        l +
        (["Yes", "No"].includes(v)
          ? '<select id="f' +
            i +
            '"><option value="">Select</option><option>Yes</option><option>No</option></select>'
          : '<input id="f' +
            i +
            '" type="' +
            (i === 2 ? "email" : i === 12 ? "number" : "text") +
            '">') +
        "</label>",
    )
    .join("") +
  '<fieldset><legend>Available to start full-time</legend><label>Q2 2027 (April–June)<input id="quarter" type="checkbox"></label></fieldset>' +
  '<label>Resume<input type="file" id="resume"></label><label>NDA signature<input required id="nda"></label>' +
  '<label>Consent<input id="consent" type="checkbox" required></label><label>GPA out of 4<input id="wrong"></label>' +
  '<label>Portfolio<input id="existing" value="existing"></label><button type="submit">Submit</button></form><script>window.submits=0</script>';
(async () => {
  for (let n = 0; n < 100; n++) {
    try {
      if ((await fetch(origin + "/healthz")).ok) break;
    } catch {}
    await new Promise((r) => setTimeout(r, 200));
  }
  assert.ok(fs.existsSync(path.join(dir, "manifest.json")));
  const browser = await chromium.launchPersistentContext("", {
    channel: "chromium",
    headless: true,
    args: [
      "--disable-extensions-except=" + dir,
      "--load-extension=" + dir,
      "--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1",
    ],
  });
  try {
    let attempts = 0,
      forms = 0;
    await browser.route("**/*", (route) => {
      const req = route.request();
      if (new URL(req.url()).origin === origin) return route.continue();
      if (
        req.method() === "GET" &&
        req.url() === url &&
        req.isNavigationRequest()
      ) {
        forms++;
        return route.fulfill({ contentType: "text/html", body: html });
      }
      if (req.method() !== "GET") attempts++;
      return route.abort();
    });
    const p = await browser.newPage();
    p.setDefaultTimeout(13000);
    p.on("pageerror", (e) => console.warn(e.message.slice(0, 150)));
    await p.goto(origin);
    const create = p.getByRole("button", { name: "Create account", exact: true });
    await create.click();
    await p.getByRole("heading", { name: "Create your account" }).waitFor();
    const signupEmail = "new-workspace@example.org";
    const signOut = p.getByRole("button", { name: "Sign out" });
    for (const action of ["register", "reset", "login"]) {
      if (action === "reset") {
        await p.getByRole("button", { name: "Forgot password?" }).click();
      }
      await p.fill("[name=email]", signupEmail);
      const password = action === "register" ? "new-fixture-password" : "changed-fixture-password";
      if (action !== "login") {
        await p.click("form .primary");
        await p.fill("[name=code]", "012345");
        assert.ok(await p.locator("[name=email]").isEditable() === false);
        await p.fill("[name=password]", password);
        await p.fill("[name=confirm]", "deliberate-mismatch");
        await p.click("form .primary");
        await p.getByText("Passwords do not match.").waitFor();
        await p.fill("[name=confirm]", password);
      }
      await p.fill("[name=password]", password);
      const submitted = p.waitForResponse((r) => r.url() === origin + "/api/auth/" + action);
      await p.click("form .primary");
      assert.equal((await submitted).status(), 200);
      if (action === "reset") {
        await p.getByText(/Password updated/).waitFor();
        assert.equal((await browser.request.get(origin + "/api/state")).status(), 401);
        continue;
      }
      await signOut.waitFor();
      const workspace = await (await browser.request.get(origin + "/api/state")).json();
      assert.equal(workspace.email, signupEmail);
      assert.deepEqual(workspace.profile, {});
      assert.equal(workspace.defaults.cgpa, "");
      assert.deepEqual(workspace.jobs, []);
      await signOut.click();
      await create.waitFor();
    }
    console.log("Hosted verified signup, workspace isolation, password reset and repeat login passed.");
    await p.fill("[name=email]", "test@example.org");
    await p.fill("[name=password]", "fixture-password");
    await p.click("form .primary");
    await p.locator("aside button[title=Applications]").click();
    await p
      .getByText("Software Engineering Intern", { exact: true })
      .first()
      .click();
    const panel = p.locator("dialog");
    await panel.getByText(/Technical resume ready/).waitFor();
    await panel.getByText(/Orbit extension connected/).waitFor();
    const apply = panel.getByRole("link", { name: "Apply", exact: true });
    assert.equal(await apply.getAttribute("href"), url);
    const opened = browser.waitForEvent("page", { timeout: 15000 });
    await apply.click();
    const target = await opened;
    target.on("pageerror", (e) => console.log(e.message));
    await panel
      .getByText(/fields filled/)
      .waitFor({ timeout: 18000 })
      .catch(async (e) => {
        console.error(await panel.getByRole("status").allTextContents());
        throw e;
      });
    assert.equal(target.url(), url);
    await panel.getByText(/25 of 25 entries matched/).waitFor();
    for (let i = 0; i < labels.length; i++)
      assert.equal(
        await target.locator("#f" + i).inputValue(),
        labels[i][1],
        labels[i][0],
      );
    assert.ok(await target.locator("#quarter").isChecked());
    assert.equal(await target.locator("#nda").inputValue(), "");
    assert.equal(await target.locator("#consent").isChecked(), false);
    assert.equal(await target.locator("#wrong").inputValue(), "");
    assert.equal(await target.locator("#existing").inputValue(), "existing");
    assert.equal(await target.evaluate(() => window.submits), 0);
    const file = await target
      .locator("#resume")
      .evaluate(async (e) => [
        ...new Uint8Array(await e.files[0].arrayBuffer()),
      ]);
    const state = await (
      await browser.request.get(origin + "/api/state")
    ).json();
    const expected = await browser.request.get(
      origin + "/api/resumes/" + state.resumes.find((v) => v.generated).id,
    );
    assert.deepEqual(Buffer.from(file), await expected.body());
    assert.equal(state.jobs[0].status, "Saved");
    const request = JSON.parse(
      await apply.getAttribute("data-orbit-request"),
    ).request;
    for (const change of [{ destination: request.destination + "0" }, { tailorKey: "stale" }]) {
      const rejected = await browser.request.post(
        origin + "/api/jobs/1/apply",
        {
          headers: { Origin: origin, "X-Orbit": "1" },
          data: { ...request, ...change },
        },
      );
      assert.equal(rejected.status(), 409);
    }
    await target.close();
    await browser.route(url, (route) =>
      route.fulfill({
        contentType: "text/html",
        body: html.replace(
          "<form ",
          '<input autocomplete="one-time-code"><form ',
        ),
      }),
    );
    const stopped = browser.waitForEvent("page");
    await apply.click();
    const challenged = await stopped;
    await panel.getByText(/security check appeared/).waitFor();
    assert.equal(await challenged.locator("#f0").inputValue(), "");
    assert.equal(await challenged.evaluate(() => window.submits), 0);
    await challenged.close();
    // Even a failed server recheck must not prevent opening the career page.
    // Hold the response until the browser has opened the correct posting.
    const release = Promise.withResolvers();
    await browser.route(origin + "/api/jobs/*/apply", async (route) => {
      await release.promise;
      await route.fulfill({status:409,json:{detail:"Posting changed"}});
    });
    const manual = browser.waitForEvent("page", {timeout:10000});
    await apply.click();
    const listing = await manual;
    await listing.waitForURL(url);
    release.resolve();
    await panel.getByText(/Could not verify this posting/).waitFor();
    assert.equal(await listing.locator("#f0").inputValue(), "");
    assert.equal(await listing.evaluate(() => window.submits), 0);
    await listing.close();
    assert.equal(forms, 1);
    assert.equal(attempts, 0);
    console.log(
      "Hosted Apply passed. Matched",
      labels.length,
      "answers, start quarter and exact tailored PDF. NDA, consent and incompatible grade left manual. Zero submissions.",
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
