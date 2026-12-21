// Only the Apply button starts a session. No submit, next, consent or send actions.
const { chromium } = require("playwright");
const fs = require("node:fs");

const boards = {
  "www.databricks.com": "databricks",
  "www.okta.com": "okta",
  "www.coinbase.com": "coinbase",
  "careers.airbnb.com": "airbnb",
  "www.mongodb.com": "mongodb",
  "www.samsara.com": "samsara",
  "jobs.elastic.co": "elastic",
};

function allowed(url, target) {
  const u = new URL(url),
    t = new URL(target);
  if (u.origin !== t.origin) return false;
  if (boards[t.hostname]) {
    const id = t.searchParams.get("gh_jid");
    return (
      !!id &&
      (u.searchParams.get("gh_jid") === id ||
        u.pathname.endsWith("/" + id) ||
        u.pathname.endsWith("-" + id)) &&
      (u.pathname.replace(/\/$/, "") === t.pathname.replace(/\/$/, "") ||
        (u.pathname.startsWith("/company/careers/") &&
          u.pathname.endsWith("-" + id)))
    );
  }
  return u.pathname === t.pathname && u.search === t.search;
}

function trustedFrame(page, target) {
  const root = new URL(target),
    board = boards[root.hostname];
  if (!board) return page;
  const id = root.searchParams.get("gh_jid");
  const frame = page.frames().find((frame) => {
    const u = new URL(frame.url());
    return (
      u.origin === "https://job-boards.greenhouse.io" &&
      ((u.pathname === "/embed/job_app" &&
        u.searchParams.get("for") === board &&
        u.searchParams.get("token") === id) ||
        u.pathname === "/" + board + "/jobs/" + id)
    );
  });
  return frame || page;
}

async function blocked(frame) {
  const guard =
    'input[type=password]:visible,input[autocomplete="one-time-code"]:visible,iframe[src*="captcha" i]:visible,iframe[title*="captcha" i]:visible,iframe[title*="challenge" i]:visible';
  // Greenhouse displays a persistent notice on the blank form. Never interact
  // with that frame. Any interactive widget, challenge or unknown indicator stops filling.
  return frame.locator(guard).evaluateAll((nodes) =>
    nodes.some((node) => {
      if (
        node.tagName !== "IFRAME" ||
        !node.closest(".grecaptcha-badge") ||
        node.title !== "reCAPTCHA" ||
        node.offsetWidth !== 256 ||
        node.offsetHeight !== 60
      )
        return true;
      const src = new URL(node.src, document.baseURI);
      return (
        src.origin !== "https://www.recaptcha.net" ||
        !/^\/recaptcha\/(?:api2|enterprise)\/anchor$/.test(src.pathname) ||
        src.searchParams.get("size") !== "invisible"
      );
    }),
  );
}

const { titles, normalize, manualOnly, keyFor, inspect, matches } =
  require("../extension/fields.js");
async function selectField(frame, el, row, key, wanted, p) {
  if (row.type === "select-one") {
    const values = await el.evaluate((e) =>
      Array.from(e.options, (o) => ({
        text: o.text.trim(),
        value: o.value,
        disabled: o.disabled,
      })),
    );
    const choices = values.filter(
      (o) => !o.disabled && matches(key, o.text, wanted, p),
    );
    if (choices.length !== 1) return false;
    await el.selectOption({ value: choices[0].value }, { timeout: 1600 });
    return (await el.inputValue()) === choices[0].value;
  }
  await el.click({ timeout: 1800 });
  const search =
    key === "dial"
      ? "India"
      : key === "degree"
        ? wanted.split(/['’]/)[0]
        : wanted;
  if (
    !row.readonly &&
    ![
      "eligibleIndia",
      "sponsorIndia",
      "rubrikHistory",
      "rubrikOnsite2027",
    ].includes(key)
  )
    await el.fill(search, { timeout: 1500 });
  try {
    const list = frame.locator("[role=listbox]:visible");
    await list
      .locator("[role=option]:visible")
      .first()
      .waitFor({ state: "visible", timeout: 2300 });
    if ((await list.count()) !== 1) return false;
    const options = list.locator("[role=option]:visible");
    const labels = await options.allInnerTexts();
    const found = labels.filter((label) => matches(key, label, wanted, p));
    if (found.length !== 1) return false;
    const opt = options.nth(labels.indexOf(found[0]));
    if (
      (await opt.innerText()).trim() !== found[0].trim() ||
      (await blocked(frame))
    )
      return false;
    await opt.click({ timeout: 1800 });
    await list.waitFor({ state: "hidden", timeout: 1800 });
    return (await el.getAttribute("aria-expanded")) !== "true";
  } catch {
    return false;
  } finally {
    if (
      (await el
        .getAttribute("aria-expanded", { timeout: 500 })
        .catch(() => null)) === "true"
    )
      await el.press("Escape", { timeout: 600 }).catch(() => {});
  }
}

async function readBack(el, row, key, p, resume) {
  if (key === "file")
    return el.evaluate((e, name) => e.files?.[0]?.name === name, resume?.name);
  if (row.invalid) return false;
  if (key === "start")
    return row.checked && normalize(row.label).startsWith(p.start + " ");
  if (key === "phone") {
    const digits = (s) => s.replace(/\D/g, "").replace(/^91(?=\d{10}$)/, "");
    return !!row.value && digits(row.value) === digits(p.phone);
  }
  if (row.combo || row.type === "select-one") {
    const selected =
      row.type === "select-one"
        ? await el.evaluate((e) => e.selectedOptions[0]?.text || "")
        : row.value;
    return (
      matches(key, selected, p[key], p) ||
      (key === "school" && p.otherSchool && selected === "Other")
    );
  }
  return row.value.trim() === p[key]?.trim();
}
async function complete(page, data) {
  const result = { filled: [], review: [], reason: "waiting" };
  const frame = trustedFrame(page, data.url);
  const safe = async () =>
    allowed(page.url(), data.url) &&
    trustedFrame(page, data.url) === frame &&
    !(await blocked(page)) &&
    (frame === page || !(await blocked(frame)));
  if (!(await safe())) return { ...result, reason: "blocked" };
  const p = { ...data.profile };
  const target = new URL(data.url);
  if (
    target.origin !== "https://job-boards.greenhouse.io" ||
    target.pathname !== "/embed/job_app" ||
    target.searchParams.get("for") !== "rubrik"
  ) {
    delete p.rubrikHistory;
    delete p.rubrikOnsite2027;
  } else if (target.searchParams.get("token") !== "8166537")
    delete p.rubrikOnsite2027;
  const parts = p.name.trim().split(/\s+/);
  if (parts.length === 2) [p.first, p.last] = parts;
  p.city = p.location?.split(",")[0].trim();
  p.dial = /^\+91[ -]?\d/.test(p.phone || "") ? "+91" : "";
  const forms = frame.locator("form:visible").filter({
    has: frame.locator(
      'input[type=email],input[name*="email" i],input[id=email],input[autocomplete=email]',
    ),
  });
  if ((await forms.count()) !== 1) return result;
  const form = forms.first();
  p.educationForm = (await form.locator('[id="school--0"]').count()) === 1;
  const broadDiscipline =
    p.educationForm &&
    (await form.locator('[id="discipline--0"]').count()) === 1 &&
    /^computer science and engineering(?:\s*\([^()]+\))?$/i.test(p.major || "");
  p.separateUniversity =
    p.educationForm &&
    (await form.getByLabel(/^University\s*\*?\s*$/i).count()) === 1;
  if (p.separateUniversity) p.university = p.school;
  const controls = form.locator("input,textarea,select");
  const items = [];
  for (const el of await controls.elementHandles()) {
    const row = await el.evaluate(inspect);
    const key = keyFor(row, p);
    if (key && row.type !== "hidden") items.push({ el, row, key });
  }
  if (
    !items.some(({ key }) => key === "email") ||
    !items.some(({ key }) => key === "name" || key === "first")
  )
    return result;
  const used = new Set();
  const todo = new Set();
  const priority = (key) =>
    ({ dial: 1, phone: 2, otherSchool: 3, file: 4 })[key] || 0;
  items.sort((a, b) => priority(a.key) - priority(b.key));
  for (const item of items) {
    const { el, key } = item;
    if (used.has(key)) continue;
    if (!(await safe()))
      return {
        ...result,
        reason: "blocked",
        filled: [...used].map((k) => titles[k]),
      };
    try {
      const row = await el.evaluate(inspect);
      if (keyFor(row, p) !== key || row.disabled) continue;
      if (key === "start" && (row.checked || row.alreadyChecked)) continue;
      if (key !== "start" && row.value) {
        if (key === "dial" && row.value.includes("+91")) p.dialSelected = true;
        if (key === "school" && row.value === "Other") p.otherSchool = p.school;
        continue;
      }
      if (row.type === "file") {
        if (!data.resume) {
          todo.add("Resume");
          continue;
        }
        const { name, data: encoded } = data.resume;
        await el.setInputFiles(
          {
            name,
            mimeType: name.endsWith(".pdf")
              ? "application/pdf"
              : "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
            buffer: Buffer.from(encoded, "base64"),
          },
          { timeout: 4500 },
        );
        used.add(key);
        continue;
      }
      if (!(await el.isVisible())) continue;
      const wanted = p[key];
      if (!wanted) {
        if (row.required) todo.add(titles[key]);
        continue;
      }
      if (
        row.type === "number" &&
        /Rating$/.test(key) &&
        !/^\d+$/.test(wanted)
      ) {
        todo.add(titles[key]);
        continue;
      }
      if (row.combo || row.type === "select-one") {
        if (await selectField(frame, el, row, key, wanted, p)) {
          used.add(key);
          if (key === "dial") p.dialSelected = true;
        } else if (
          key === "major" &&
          broadDiscipline &&
          row.id === "discipline--0" &&
          (await safe()) &&
          !(await el.evaluate(inspect)).value &&
          (await selectField(frame, el, row, key, "Computer Science", p))
        ) {
          p.major = "Computer Science";
          used.add(key);
        } else if (
          key === "school" &&
          items.some(
            (i) => i.key === "otherSchool" || i.key === "university",
          ) &&
          (await safe()) &&
          (await selectField(frame, el, row, key, "Other", p))
        ) {
          p.otherSchool = p.school;
          used.add("school");
        } else todo.add(titles[key]);
        continue;
      }
      if (key === "start") {
        await el.check({ timeout: 1500 });
        if (await el.isChecked()) used.add(key);
        continue;
      }
      if (
        row.readonly ||
        !["text", "textarea", "email", "number", "url", "tel"].includes(
          row.type,
        )
      )
        continue;
      if (
        key === "phone" &&
        items.some((i) => i.key === "dial") &&
        !p.dialSelected
      ) {
        todo.add("Phone");
        continue;
      }
      const value =
        key === "phone" && p.dialSelected
          ? wanted.replace(/^\+91\s*/, "")
          : wanted;
      await el.fill(value, { timeout: 1800 });
      if (await el.inputValue()) used.add(key);
      else todo.add(titles[key]);
    } catch {
      todo.add(titles[key]);
    }
  }
  if (!(await safe()))
    return {
      ...result,
      reason: "blocked",
      filled: [...used].map((k) => titles[k]),
    };
  // Read back the final state after the form has processed edits and the attachment.
  const confirmed = new Set();
  for (const el of await controls.elementHandles()) {
    const row = await el.evaluate(inspect);
    const key = keyFor(row, p);
    if (key && used.has(key) && (await readBack(el, row, key, p, data.resume)))
      confirmed.add(key);
    if (
      manualOnly(row) &&
      !row.disabled &&
      !row.checked &&
      (await el.isVisible())
    ) {
      todo.add(
        /NDA|non[\s-]*disclosure/i.test(
          row.label + " " + row.context + " " + row.group,
        )
          ? "NDA · review manually"
          : "Consent or acknowledgment · review manually",
      );
      continue;
    }
    if (
      !row.required ||
      row.disabled ||
      row.type === "hidden" ||
      row.value ||
      row.checked ||
      !(await el.isVisible())
    )
      continue;
    if (key && !used.has(key)) todo.add(titles[key]);
    if (!key && row.label.trim() && !["checkbox", "radio"].includes(row.type))
      todo.add(row.label.replace(/[*✱]/g, "").trim().slice(0, 90));
  }
  if (used.has("file") && !confirmed.has("file")) {
    // Greenhouse replaces its file input while the upload is in progress.
    const attachment = form
      .getByText(data.resume.name, { exact: false })
      .filter({ visible: true })
      .first();
    await attachment
      .waitFor({ state: "visible", timeout: 12000 })
      .catch(() => {});
    if (await attachment.isVisible()) confirmed.add("file");
  }
  for (const key of used) if (!confirmed.has(key)) todo.add(titles[key]);
  if (p.otherSchool && !used.has("otherSchool") && !confirmed.has("university"))
    todo.add("School name");
  return {
    filled: [...used].map((k) => titles[k]),
    confirmed: [...confirmed].map((k) => titles[k]),
    selections: [
      p.otherSchool && confirmed.has("school") ? "School · Other" : null,
      confirmed.has("major") ? "Discipline · " + p.major : null,
    ].filter(Boolean),
    review: [...todo],
    reason: used.size ? "review" : "empty",
  };
}

async function fill(page, data) {
  const report = await complete(page, data);
  return report.reason === "blocked" ? -1 : report.filled.length;
}
async function autofill(page, data) {
  const failure = (reason) => ({ reason, filled: [], review: [] });
  try {
    const response = await page.goto(data.url, {
      waitUntil: "domcontentloaded",
      timeout: 30000,
    });
    if (!response?.ok() || !allowed(page.url(), data.url))
      return failure("blocked");
    const original = page.url().split("#")[0];
    if (new URL(original).hostname === "job-boards.greenhouse.io")
      await page.waitForLoadState("load", { timeout: 8500 }).catch(() => {});
    const until = Date.now() + 60000;
    while (Date.now() < until && !page.isClosed()) {
      if (page.url().split("#")[0] !== original) return failure("blocked");
      const report = await complete(page, data);
      if (report.reason !== "waiting") return report;
      await page.waitForTimeout(650);
    }
    return failure("missing");
  } catch {
    return failure("interrupted");
  }
}
async function run() {
  const data = JSON.parse(fs.readFileSync(0, "utf8"));
  const browser = await chromium.launch({ headless: false });
  const page = await browser.newPage({ viewport: null });
  page.on("close", () => browser.close().catch(() => {}));
  const report = await autofill(page, data);
  process.stdout.write(JSON.stringify(report) + "\n");
}
module.exports = { allowed, fill, complete, autofill };
if (require.main === module)
  run().catch(() => {
    process.stdout.write(
      JSON.stringify({ reason: "launch", filled: [], review: [] }) + "\n",
    );
    process.exitCode = 1;
  });
