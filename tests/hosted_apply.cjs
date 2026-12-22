// Exercise the packaged MV3 extension with a real click and an entirely local employer fixture.
// Run with node tests/hosted_apply.cjs <directory containing hosted index.html>
const { chromium } = require("playwright");
const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");
const { spawn } = require("node:child_process");
fs.mkdirSync(".local", { recursive: true });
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
const url = "https://job-boards.greenhouse.io/rubrik/jobs/8166537";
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
      "--enable-unsafe-extension-debugging",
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
    const create = p.getByRole("button", {
      name: "Create account",
      exact: true,
    });
    await create.click();
    await p.getByRole("heading", { name: "Create your account" }).waitFor();
    const signupEmail = "new-workspace@example.org";
    const signOut = p.getByRole("button", { name: "Sign out" });
    for (const action of ["register", "reset", "login"]) {
      if (action === "reset") {
        await p.getByRole("button", { name: "Forgot password?" }).click();
      }
      await p.fill("[name=email]", signupEmail);
      const password =
        action === "register"
          ? "new-fixture-password"
          : "changed-fixture-password";
      if (action !== "login") {
        await p.click("form .primary");
        await p.fill("[name=code]", "012345");
        assert.ok((await p.locator("[name=email]").isEditable()) === false);
        await p.fill("[name=password]", password);
        await p.fill("[name=confirm]", "deliberate-mismatch");
        await p.click("form .primary");
        await p.getByText("Passwords do not match.").waitFor();
        await p.fill("[name=confirm]", password);
      }
      await p.fill("[name=password]", password);
      for (const eye of await p.locator(".secretField button").all()) {
        const input = eye.locator("..").locator("input");
        await eye.click();
        assert.equal(await input.getAttribute("type"), "text");
        assert.equal(await input.inputValue(), password);
        await eye.click();
        assert.equal(await input.getAttribute("type"), "password");
      }
      const submitted = p.waitForResponse(
        (r) => r.url() === origin + "/api/auth/" + action,
      );
      await p.click("form .primary");
      assert.equal((await submitted).status(), 200);
      if (action === "reset") {
        await p.getByText(/Password updated/).waitFor();
        assert.equal(
          (await browser.request.get(origin + "/api/state")).status(),
          401,
        );
        continue;
      }
      await signOut.waitFor();
      const workspace = await (
        await browser.request.get(origin + "/api/state")
      ).json();
      assert.equal(workspace.email, signupEmail);
      assert.deepEqual(workspace.profile, {});
      assert.equal(workspace.defaults.cgpa, "");
      assert.deepEqual(workspace.jobs, []);
      await signOut.click();
      await create.waitFor();
    }
    console.log(
      "Hosted verified signup, workspace isolation, password reset and repeat login passed.",
    );
    await p.fill("[name=email]", "test@example.org");
    await p.fill("[name=password]", "fixture-password");
    await p.click("form .primary");
    await p.locator("aside button[title=Settings]").click();
    await p.getByRole("button", { name: "Show current password" }).click();
    assert.equal(await p.locator("#password").getAttribute("type"), "text");
    assert.equal(
      await p.locator("#newPassword").getAttribute("type"),
      "password",
    );
    await p.getByRole("button", { name: "Show new password" }).click();
    assert.equal(await p.locator("#newPassword").getAttribute("type"), "text");
    await p.locator("aside button[title=Applications]").click();
    await p
      .getByText("Software Engineering Intern", { exact: true })
      .first()
      .click();
    const panel = p.locator("dialog");
    await panel.getByText(/Technical resume ready/).waitFor();
    const apply = panel.getByRole("link", { name: "Apply", exact: true });
    assert.equal(await apply.getAttribute("data-orbit-request"), null);
    const opened = browser.waitForEvent("page", { timeout: 12000 });
    await apply.click();
    const target = await opened;
    await target.waitForURL(url);
    async function popup(page) {
      await page.bringToFront();
      const chrome = await browser.browser().newBrowserCDPSession();
      const { targetInfos } = await chrome.send("Target.getTargets", {
        filter: [{ type: "tab" }],
      });
      const targetInfo = targetInfos.find((t) => t.url === page.url());
      if (!targetInfo)
        throw Error(
          JSON.stringify(targetInfos.map((t) => [t.type, t.url.slice(0, 25)])),
        );
      const { extensions } = await chrome.send("Extensions.getExtensions");
      const ext = extensions.find((e) => e.name.includes("Orbit"));
      assert.equal(ext.version, "4.1.0");
      const previous = new Set(
        (await chrome.send("Target.getTargets")).targetInfos.map(
          (t) => t.targetId,
        ),
      );
      await chrome.send("Extensions.triggerAction", {
        id: ext.id,
        targetId: targetInfo.targetId,
      });
      // Chrome exposes toolbar popups as independent CDP targets.
      const pause = () => new Promise((resolve) => setTimeout(resolve, 100));
      let popup;
      for (let n = 0; n < 40 && !popup; n++) {
        await pause();
        popup = (await chrome.send("Target.getTargets")).targetInfos.find(
          (t) =>
            !previous.has(t.targetId) &&
            t.url === "chrome-extension://" + ext.id + "/popup.html",
        );
      }
      assert.ok(popup, "Orbit popup missing");
      const { sessionId } = await chrome.send("Target.attachToTarget", {
        targetId: popup.targetId,
      });
      let sequence = 0;
      const calls = new Map();
      chrome.on("Target.receivedMessageFromTarget", (event) => {
        if (event.sessionId !== sessionId) return;
        const msg = JSON.parse(event.message);
        calls.get(msg.id)?.(msg);
      });
      async function send(method, params) {
        const id = ++sequence;
        const reply = new Promise((resolve) => calls.set(id, resolve));
        await chrome.send("Target.sendMessageToTarget", {
          sessionId,
          message: JSON.stringify({ id, method, params }),
        });
        const msg = await reply;
        calls.delete(id);
        assert.ok(!msg.error, JSON.stringify(msg.error));
        return msg.result;
      }
      const evaluate = async (expression) =>
        (await send("Runtime.evaluate", { expression, returnByValue: true }))
          .result.value;
      async function wait(expression) {
        for (let i = 0; i < 40; i++) {
          if (await evaluate(expression)) return;
          await pause();
        }
        throw Error("Popup: " + (await evaluate("document.body.innerText")));
      }
      await wait("document.querySelector('#action:enabled')!=null");
      async function click(expected) {
        const point = await evaluate(
          "(()=>{const b=document.querySelector('#action').getBoundingClientRect();return {x:b.x+10,y:b.y+10}})()",
        );
        for (const type of ["mousePressed", "mouseReleased"])
          await send("Input.dispatchMouseEvent", {
            type,
            ...point,
            button: "left",
            clickCount: 1,
          });
        await wait(
          "document.querySelector('#status').innerText.includes(" +
            JSON.stringify(expected) +
            ")",
        );
      }
      return {
        evaluate,
        click,
        close: () =>
          chrome.send("Target.closeTarget", { targetId: popup.targetId }),
      };
    }
    assert.equal(await target.locator("#f0").inputValue(), "");
    const view = await popup(target);
    assert.equal(await target.locator("#f0").inputValue(), "");
    assert.equal(
      await view.evaluate("document.querySelector('#resume').value"),
      "",
    );
    await view.evaluate("document.querySelector('#resume').selectedIndex=1");
    await view.click("25 of 25 entries confirmed");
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
    await view.close().catch(() => {});
    await target.close();
    // Opening a listing has no effect on the stage. Recording it is explicit.
    await p.bringToFront();
    await panel.getByRole("button", { name: "Mark as applied" }).click();
    await p.getByText("Recorded in Applied jobs").waitFor();
    await p.reload();
    await p.locator('aside button[title="Technical jobs"]').click();
    await p.getByText("No jobs here yet.").waitFor();
    await p.locator('aside button[title="Applied jobs"]').click();
    await p
      .locator("main")
      .getByText("Software Engineering Intern", { exact: true })
      .click();
    assert.equal(
      await panel.getByLabel("Status", { exact: true }).inputValue(),
      "Applied",
    );
    await panel.getByLabel("Status", { exact: true }).selectOption("Interview");
    await p.getByText("Stage updated").waitFor();
    await p.keyboard.press("Escape");
    await p
      .locator("main .jobRow")
      .getByText("Interview", { exact: true })
      .waitFor();
    await p.locator('aside button[title="Technical jobs"]').click();
    await p.getByText("No jobs here yet.").waitFor();
    const external = "https://example.org/register";
    await browser.route(external, (r) =>
      r.fulfill({
        contentType: "text/html",
        body: '<main><input name="firstName"><input autocomplete="email"><label>Consent<input id="consent" type="checkbox"></label><input type="hidden" name="phone"><input type="file" id="resume"></main>',
      }),
    );
    const other = await browser.newPage();
    await other.goto(external);
    const v = await popup(other);
    assert.equal(await other.locator("input").first().inputValue(), "");
    await v.click("2 of 2 entries confirmed");
    assert.equal(
      await other.locator("[autocomplete=email]").inputValue(),
      "test@example.org",
    );
    assert.equal(await other.locator("#resume").inputValue(), "");
    assert.equal(await other.locator("#consent").isChecked(), false);
    await v.click("No matching empty fields");
    await v.close().catch(() => {});
    await other.setContent(`<form>
        <fieldset><legend>Phone</legend>
        <div class="select__control">
          <span class="select__single-value"></span>
          <div><input aria-label="Country" id="country" role="combobox" aria-controls="countries" aria-expanded="false"></div>
          <button aria-label="Toggle flyout" type="button">Open</button>
        </div>
        <input type="tel" aria-label="Phone" id="tel">
        </fieldset>
        <input aria-label="Graduation year" id="year">
        <div role="listbox" id="countries" hidden>
          <div role="option">British Indian Ocean Territory (+246)</div>
          <div role="option">India (+91)</div>
        </div>
        <div role="listbox"><div role="option">India (+91)</div></div>
        <script>
          const field=document.querySelector("#country"), box=document.querySelector("#countries");
          document.querySelector("button").onmouseup=()=>{
            box.hidden=false; field.setAttribute("aria-expanded","true")
          };
          box.onclick=e=>{
            document.querySelector(".select__single-value").textContent=e.target.innerText;
            box.hidden=true;field.value="";field.setAttribute("aria-expanded","false")
          };
        </script>
      </form>`);
    const split = await popup(other);
    await split.evaluate("document.querySelector('#background').checked=false");
    await split.click("2 of 2 entries confirmed");
    assert.equal(
      await other.locator(".select__single-value").innerText(),
      "India (+91)",
    );
    assert.equal(await other.locator("#tel").inputValue(), "8000011111");
    assert.equal(await other.locator("#year").inputValue(), "");
    await split.evaluate(
      "document.querySelector('#background').checked=true;document.querySelector('#contact').checked=false",
    );
    await split.click("1 of 1 entries confirmed");
    assert.equal(await other.locator("#year").inputValue(), "2027");
    await split.close().catch(() => {});
    await other.setContent(
      '<form><input name="email"><input type="password"></form>',
    );
    const safe = await popup(other);
    await safe.click("Stopped");
    assert.equal(await other.locator("[name=email]").inputValue(), "");
    assert.equal(forms, 1);
    assert.equal(attempts, 0);
    console.log(
      "Manual popup, 25 entries, PDF, external form, repeat click, password protection and zero submissions passed.",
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
