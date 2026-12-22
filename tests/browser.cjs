const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const path = require("node:path");
const { spawn } = require("node:child_process");
const fs = require("node:fs");
fs.mkdirSync(path.resolve(".local"), { recursive: true });
const tmp = fs.mkdtempSync(path.resolve(".local", "e2e-"));
const python =
  process.platform === "win32"
    ? ".venv/Scripts/python.exe"
    : ".venv/bin/python";
const api = spawn(
  python,
  ["-c", "import runpy;runpy.run_path('tests/browser_api.py')"],
  {
    env: {
      ...process.env,
      DATABASE_URL:
        "sqlite:///" + path.join(tmp, "test.db").replaceAll("\\", "/"),
      GREENHOUSE: "",
      LEVER: "",
      ALLOW_SIGNUP: "1",
      ORBIT_LOCAL_APPLY: "1",
    },
    stdio: "inherit",
  },
);
async function test() {
  const browser = await chromium.launch();
  try {
    const p = await browser.newPage({ viewport: { width: 1280, height: 860 } });
    p.setDefaultTimeout(6500);
    const errors = [];
    p.on("pageerror", (e) => errors.push(e.message));
    await p.setContent(
      '<form><label>Full name<input></label><input aria-label="Email" type=email><input aria-label="phone" value="keep"><input type=file aria-label="Resume"><input type=hidden name=year><button type=submit>Submit</button></form>',
    );
    await p.addScriptTag({ path: "extension/form.js" });
    await p.evaluate(() => {
      window.submitted = false;
      document.querySelector("form").onsubmit = (e) => {
        window.submitted = true;
        e.preventDefault();
      };
    });
    const fields = await p.evaluate(() => assist(null));
    assert.deepEqual(fields, ["full name", "email", "resume"]);
    await p.evaluate(
      (allowed) =>
        assist({
          allowed,
          origin: location.origin,
          profile: {
            name: "Test Person",
            email: "test@example.org",
            phone: "123",
          },
          file: "data:application/pdf;base64,JVBERi0=",
          name: "test.pdf",
        }),
      fields,
    );
    assert.equal(
      await p.locator("[type=email]").inputValue(),
      "test@example.org",
    );
    assert.equal(await p.locator("[aria-label=phone]").inputValue(), "keep");
    assert.equal(
      await p.evaluate(
        () => document.querySelector("[type=file]").files[0].name,
      ),
      "test.pdf",
    );
    assert.equal(await p.evaluate(() => window.submitted), false);
    await p.setContent(
      '<fieldset><legend>NDA</legend><label>Full name<input></label></fieldset><label>Full name<input name="consent_signature"></label>',
    );
    assert.deepEqual(await p.evaluate(() => assist(null)), []);
    await p.setContent("<input type=password>");
    assert.equal(
      await p.evaluate(() => assist(null).catch(() => false)),
      false,
    );
    console.log("Form helper passed");
    const { fill, allowed } = require("../backend/apply.cjs");
    const url = "https://job-boards.greenhouse.io/sample/jobs/123";
    const mock = await browser.newPage();
    await mock.route("**/*", (r) =>
      r.fulfill({
        contentType: "text/html",
        body: '<form><label>First Name*<input></label><label>Last Name*<input></label><label>Email*<input type=email></label><label>Phone<input type=tel value="existing"></label><input type=file id=resume hidden><input type=file id=cover_letter><button>Submit</button></form>',
      }),
    );
    await mock.goto(url);
    await mock.evaluate(() => {
      window.submits = 0;
      document.querySelector("form").onsubmit = (e) => {
        e.preventDefault();
        window.submits++;
      };
    });
    const data = {
      url,
      profile: { name: "Test Person", email: "test@example.org", phone: "123" },
      resume: { name: "Resume.pdf", data: "JVBERi0=" },
    };
    assert.equal(allowed(url + "4", url), false);
    assert.equal(await fill(mock, data), 4);
    assert.equal(await mock.locator("input").first().inputValue(), "Test");
    assert.equal(await mock.locator("[type=tel]").inputValue(), "existing");
    assert.equal(
      await mock.locator("#resume").evaluate((el) => el.files[0].name),
      "Resume.pdf",
    );
    assert.equal(
      await mock.locator("#cover_letter").evaluate((el) => el.files.length),
      0,
    );
    assert.equal(await mock.evaluate(() => window.submits), 0);
    assert.equal(await fill(mock, { ...data, url: url + "4" }), -1);
    await mock.setContent("<input autocomplete=one-time-code>");
    assert.equal(await fill(mock, data), -1);
    await mock.close();
    console.log("Automatic application helper passed");
    for (let i = 0; i < 60; i++) {
      try {
        if ((await fetch("http://127.0.0.1:18011/api/state")).status === 401)
          break;
      } catch {}
      await new Promise((r) => setTimeout(r, 200));
    }
    await p.route("**/api/**", async (route) => {
      const res = await route.fetch({
        url: route.request().url().replace(":3000/", ":18011/"),
      });
      if (res.status() >= 400 && res.status() !== 401)
        console.error(
          route.request().url(),
          res.status(),
          (await res.text()).slice(0, 300),
        );
      await route.fulfill({ response: res });
    });
    await p.goto("http://127.0.0.1:3000/");
    const click = (text) => p.getByText(text, { exact: true }).first().click();
    await click("Create account");
    await p.fill("[name=email]", "test@example.org");
    await p.fill("[name=password]", "test-test-test-1234");
    await p.click(".primary");
    await click("My resumes");
    await p.locator("main input").nth(1).fill("Test Person");
    await p.locator("main textarea").nth(3).fill("Python, SQL");
    await click("Save profile & recalculate");
    await p.getByRole("status").filter({ hasText: "Profile saved" }).waitFor();
    await p
      .locator(".savedAnswers")
      .screenshot({ path: path.join(tmp, "answers.png") });
    await p.getByLabel("CGPA / GPA").fill("8.75");
    await p.getByLabel("Grading scale").selectOption("4");
    assert.equal(
      await p
        .getByLabel("CGPA / GPA")
        .evaluate((el) => el.validity.rangeOverflow),
      true,
    );
    await p.getByLabel("Grading scale").selectOption("10");
    await p.getByLabel("Codeforces rating").fill("1350");
    await p.getByLabel("CodeChef rating").fill("Unrated");
    await p
      .getByLabel("Current employer", { exact: true })
      .fill("Example Labs");
    await p.getByLabel(/Have you ever worked for Rubrik/).selectOption("No");
    await p.getByLabel(/Available onsite/).selectOption("Yes");
    await click("Save answers");
    await p
      .getByRole("status")
      .filter({ hasText: "Application answers saved" })
      .waitFor();
    await p.getByLabel("Full-time availability").fill("Q2 2027");
    await p.getByLabel("Eligible to work in India").selectOption("Yes");
    await click("Save autofill answers");
    await p
      .getByRole("status")
      .filter({ hasText: "Autofill answers saved" })
      .waitFor();
    await p.reload();
    await click("My resumes");
    assert.equal(await p.getByLabel("CGPA / GPA").inputValue(), "8.75");
    assert.equal(await p.getByLabel("Codeforces rating").inputValue(), "1350");
    assert.equal(await p.getByLabel("CodeChef rating").inputValue(), "Unrated");
    assert.equal(await p.getByLabel(/Available onsite/).inputValue(), "Yes");
    assert.equal(
      await p.getByLabel("Full-time availability").inputValue(),
      "Q2 2027",
    );
    await p.locator("main input[type=file]").setInputFiles(
      ["Engineer.pdf", "Sales.pdf"].map((name) => ({
        name,
        mimeType: "application/pdf",
        buffer: fs.readFileSync(path.join(tmp, name)),
      })),
    );
    await p
      .getByText("Best resume by role")
      .waitFor()
      .catch(async (e) => {
        console.error(errors, await p.getByRole("status").allTextContents());
        throw e;
      });
    await click("Overview");
    await click("Add application");
    const dialog = p.locator("dialog");
    await dialog.getByLabel("Job title").fill("Python Engineer");
    await dialog.locator("input[type=url]").fill(url.replace("123", "456"));
    await dialog.getByLabel("Company").fill("Example");
    await dialog.getByLabel("Job description").fill("Python, SQL, Kubernetes");
    await dialog.getByLabel("Status").selectOption("Applied");
    await click("Save application");
    await p.waitForSelector("dialog", { state: "hidden" });
    await click("Applications");
    await click("Python Engineer");
    await click("Check posting");
    await dialog.getByText(/Verified via/).waitFor();
    await dialog.getByText("Matched skills").waitFor();
    await click("Prepare");
    await dialog.getByText("Technical resume ready").waitFor();
    await dialog.getByText(/Best upload · Engineer.pdf/).waitFor();
    await dialog
      .locator(".resumeNote")
      .getByText(/Check whether Kubernetes/)
      .waitFor();
    await dialog.getByText("Download selected").waitFor();
    await click("Drafts");
    await click("Generate draft");
    await p.waitForFunction(() =>
      document.querySelector("dialog textarea")?.value.includes("Example"),
    );
    await click("History");
    await dialog.locator("textarea").fill("Interview request");
    await click("Log interaction");
    await dialog.getByText(/Interview request/).waitFor();
    await p.keyboard.press("Escape");
    await click("Analytics");
    await p.waitForSelector(".recharts-wrapper");
    await p.click('[aria-label="Switch theme"]');
    await click("Calendar");
    await p.waitForSelector(".month");
    await click("Technical jobs");
    await click("Filters · 0");
    await p.getByLabel("Location").fill("Mumbai");
    await p.getByText("No jobs here yet.").waitFor();
    await click("Applied jobs");
    await p.locator("main").getByText("Python Engineer").waitFor();
    await p.getByLabel("Applied job category").selectOption("sales");
    await p.getByText("No applications recorded in this category.").waitFor();
    await click("Sales jobs");
    await click("Add application");
    await dialog
      .getByLabel("Job title")
      .fill("Sales Development Representative");
    await dialog.getByLabel("Company").fill("Mock");
    await dialog
      .getByLabel("Job description")
      .fill("Customer outreach and SQL reporting");
    await dialog.locator("input[type=url]").fill(url);
    await click("Save application");
    await p.waitForSelector("dialog", { state: "hidden" });
    assert.equal(
      await p
        .locator("main")
        .getByText("Sales Development Representative")
        .count(),
      0,
    );
    await click("Applications");
    await click("Sales Development Representative");
    assert.equal(
      await dialog.getByRole("button", { name: "Apply", exact: true }).count(),
      0,
    );
    await click("Check posting");
    await dialog.getByText(/Verified via/).waitFor();
    await dialog.getByText("Sales resume ready").waitFor();
    await dialog.getByText(/Best upload · Sales.pdf/).waitFor();
    await dialog.getByText(/Compare 2 resumes/).click();
    assert.equal(await dialog.locator(".fitRow").count(), 2);
    await dialog
      .getByText("Tailor this resume", { exact: true })
      .first()
      .click();
    await dialog.getByText(/Tailoring from Sales.pdf/).waitFor();
    await dialog.getByText("Sales resume ready").waitFor();
    assert.equal(
      await dialog.getByLabel("Resume to attach").inputValue(),
      "auto",
    );
    await click("Saved answers");
    await dialog.getByText(/Full-time start · Q2 2027/).waitFor();
    await dialog.getByText(/Codeforces rating · 1350/).waitFor();
    assert.equal(
      await dialog.getByText(/Rubrik employment or contract history/).count(),
      0,
    );
    let applyPayload;
    await p.route("**/api/jobs/*/apply", async (route) => {
      applyPayload = route.request().postDataJSON();
      await route.fallback();
    });
    await p.route("**/api/jobs/*/autofill", (route) =>
      route.fulfill({
        json: {
          pending: false,
          filled: ["Name", "Email"],
          review: ["School"],
          reason: "review",
        },
      }),
    );
    await dialog.getByRole("button", { name: "Apply", exact: true }).click();
    await p
      .getByRole("status")
      .filter({ hasText: "Autofill started" })
      .waitFor();
    await dialog.getByText("2 fields filled").waitFor();
    assert.equal(applyPayload.destination, url + "#app");
    assert.match(applyPayload.tailorKey, /^[a-f0-9]{64}$/);
    assert.ok(applyPayload.source > 0);
    assert.equal(Object.hasOwn(applyPayload, "resume"), false);
    assert.equal(await dialog.getByLabel("Status").inputValue(), "Saved");
    await p.keyboard.press("Escape");
    await click("My resumes");
    const compare = p.getByLabel("Compare for a verified job");
    await compare.selectOption({ index: 0 });
    await p.getByText(/Best upload · Engineer.pdf/).waitFor();
    await compare.selectOption({ index: 1 });
    await p.getByText(/Best upload · Sales.pdf/).waitFor();
    await p.getByText(/Compare 2 resumes/).click();
    assert.equal(await p.locator(".fitRow").count(), 2);
    assert.equal(await p.locator(".version").count(), 5);
    await click("Sales jobs");
    await p
      .locator("main")
      .getByText("Sales Development Representative")
      .waitFor();
    assert.equal(
      await p.locator("main").getByText("Python Engineer").count(),
      0,
    );
    await click("Technical jobs");
    await p.getByText("No jobs here yet.").waitFor();
    assert.equal(
      await p.locator("main").getByText("Python Engineer").count(),
      0,
    );
    assert.equal(
      await p
        .locator("main")
        .getByText("Sales Development Representative")
        .count(),
      0,
    );
    await click("Applications");
    await p.getByLabel("Job category").selectOption("sales");
    await p
      .locator("main")
      .getByText("Sales Development Representative")
      .waitFor();
    assert.equal(
      await p.locator("main").getByText("Python Engineer").count(),
      0,
    );
    await click("Sales jobs");
    await click("Refresh feeds");
    await p
      .locator("main")
      .getByText("No jobs here yet.")
      .waitFor({ timeout: 12000 });
    await click("Applied jobs");
    await p.locator("main").getByText("Python Engineer").waitFor();
    await click("Applications");
    assert.equal(
      await p
        .locator("main")
        .getByText("Sales Development Representative")
        .count(),
      0,
    );
    await click("Expired");
    await p
      .locator("main")
      .getByText("Sales Development Representative")
      .waitFor();
    await p.getByLabel("Expired job category").selectOption("technical");
    assert.equal(
      await p
        .locator("main")
        .getByText("Sales Development Representative")
        .count(),
      0,
    );
    await click("Python Engineer");
    assert.equal(
      await dialog.getByRole("button", { name: "Apply", exact: true }).count(),
      0,
    );
    assert.equal(await dialog.getByLabel("Status").inputValue(), "Applied");
    await p.keyboard.press("Escape");
    await p.getByLabel("Expired job category").selectOption("sales");
    await click("Refresh feeds");
    await p
      .getByText("No expired jobs in this category.")
      .waitFor({ timeout: 12000 });
    await click("Sales jobs");
    await p.setViewportSize({ width: 390, height: 844 });
    await click("Sales Development Representative");
    await dialog.getByText(/Compare 2 resumes/).click();
    assert.ok(
      await dialog.evaluate((node) => node.scrollWidth <= node.clientWidth + 1),
    );
    await p.keyboard.press("Escape");
    await p.waitForTimeout(400);
    assert.equal(
      await p.evaluate(() => document.documentElement.scrollWidth),
      390,
    );
    await p.click('[aria-label="Menu"]');
    await click("My resumes");
    await p.getByText(/Compare 2 resumes/).click();
    assert.equal(
      await p.evaluate(() => document.documentElement.scrollWidth),
      390,
    );
    await p.click('[aria-label="Menu"]');
    await click("Overview");
    await p.waitForTimeout(450);
    assert.equal(
      await p.evaluate(() => document.documentElement.scrollWidth),
      390,
    );
    assert.deepEqual(errors, []);
    console.log("Isolated browser workflow passed");
  } finally {
    await browser.close();
  }
}
test()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => {
    api.kill();
  });
