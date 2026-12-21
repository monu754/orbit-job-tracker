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

const rules = [
  [/^(?:first|given) name$/i, "first"],
  [/^(?:last name|family name|surname)$/i, "last"],
  [/^(?:full |legal |your )?name$/i, "name"],
  [/^(?:personal |your )?e ?mail( address)?$/i, "email"],
  [/^(?:your |mobile )?(phone|mobile|telephone)( number)?$/i, "phone"],
  [
    /^(?:linkedin|linked in)( profile)?( url| link)?$|^linkedin profile, github, personal website, or portfolio$/i,
    "linkedin",
  ],
  [/^github( profile)?( url| link)?$/i, "github"],
  [/^(?:personal website|website|portfolio)( url| link)?$/i, "portfolio"],
  [
    /^(?:year of graduation|graduation year|expected graduation year)$/i,
    "year",
  ],
  [/^(?:location \(city\)|city|current city|city of residence)$/i, "city"],
  [/^(?:current location|location|city and state)$/i, "location"],
  [
    /^(?:please select the country where you currently reside\.?|country of residence|current country|country of residence \(current\))$/i,
    "country",
  ],
  [/^(country|phone country|country code|dial code)$/i, "dial"],
  [
    /^(school|university|institution|college|school name|college name|university name|school or university|college or university)$/i,
    "school",
  ],
  [
    /^we are always aiming to keep our school list.*other.*school name|^(?:other school|school \(other\)|if other, please specify your school)/i,
    "otherSchool",
  ],
  [/^(degree|degree type|highest degree|education level)$/i, "degree"],
  [/^(major|discipline|field of study|specialization)$/i, "major"],
  [/^past internship$/i, "internship"],
  [
    /^(?:what is (?:the name of )?your |your )?current (?:employer|company)(?: name)?\??$/i,
    "currentEmployer",
  ],
  [
    /^(?:(?:what is |enter |please enter )?(?:your )?(?:current )?)code\s*forces (?:current )?rating\??$/i,
    "codeforcesRating",
  ],
  [
    /^(?:(?:what is |enter |please enter )?(?:your )?(?:current )?)code\s*chef (?:current )?rating\??$/i,
    "codechefRating",
  ],
  [
    /^are you currently or have you ever been employed by rubrik or contracted to provide services to rubrik\??$/i,
    "rubrikHistory",
  ],
  [
    /^will you be available to take up an onsite internship in the month of january 2027 to may 2027\??$/i,
    "rubrikOnsite2027",
  ],
  [
    /^(?:who is your current or previous employer\??|current or previous employer|last employer|most recent (?:company|employer)|previous employer|last company)$/i,
    "employer",
  ],
  [
    /^(?:what is your current or previous job title\??|current or previous job title|last job title|most recent (?:job )?title|previous job title)$/i,
    "title",
  ],
  [
    /^do you have an active offer deadline or another recruiting.process deadline.*context\.?$/i,
    "deadline",
  ],
  [
    /^(?:are you (?:currently |legally )?(?:eligible|authorized|authorised) to work in india|do you have the (?:legal )?right to work in india)\??$/i,
    "eligibleIndia",
  ],
  [
    /^(?:do you require visa sponsorship, now or in the future, to continue working in india|will you (?:now or in the future )?require (?:visa )?sponsorship (?:to work )?in india)\??$/i,
    "sponsorIndia",
  ],
];
const titles = {
  first: "First name",
  last: "Last name",
  name: "Name",
  email: "Email",
  phone: "Phone",
  dial: "Calling code",
  city: "City",
  country: "Residence",
  location: "Location",
  school: "School",
  university: "University",
  otherSchool: "School name",
  degree: "Degree",
  major: "Major",
  internship: "Past internship",
  currentEmployer: "Current employer",
  cgpa: "CGPA / GPA",
  codeforcesRating: "Codeforces rating",
  codechefRating: "CodeChef rating",
  rubrikHistory: "Rubrik employment or contract history",
  rubrikOnsite2027: "Rubrik onsite availability (January–May 2027)",
  year: "Graduation year",
  employer: "Employer",
  title: "Job title",
  eligibleIndia: "India work eligibility",
  sponsorIndia: "India sponsorship",
  deadline: "Recruiting deadline",
  start: "Start quarter",
  linkedin: "LinkedIn",
  github: "GitHub",
  portfolio: "Portfolio",
  file: "Resume",
};

function normalize(s) {
  return s
    .replace(/[*:✱]/g, "")
    .replace(/[_-]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}
function manualOnly(row) {
  return /\b(?:NDA|non\s*disclosure|confidentiality agreement|consent|agree(?:ment)?|accept(?:ance)?|acknowledge(?:ment)?|acknowledgment|signature|privacy (?:notice|policy)|terms (?:and|of)|attest|certify|electronic sign|sign here)\b/i.test(
    normalize([row.label, row.group, row.context, row.id, row.name].join(" ")),
  );
}
function gradeField(label, row, p) {
  const grade = label.match(
    /^(?:(?:what is |please enter |enter )?(?:your )?(?:current |cumulative |overall )?)(cgpa\s*\/\s*gpa|gpa\s*\/\s*cgpa|cgpa|gpa)(?:\s*\(?\s*(?:on (?:a )?|out of |\/\s*)?(4|5|10)(?:\.0+)?(?:\s*(?:point )?scale)?\s*\)?)?\??$/i,
  );
  if (!grade) return false;
  const scale = p.gradeScale;
  if (grade[2] && grade[2] !== scale) return false;
  if (
    row.max &&
    [4, 5, 10].includes(Number(row.max)) &&
    Number(row.max) !== Number(scale)
  )
    return false;
  const hint = row.hint?.match(
    /(?:out of\s*|\/\s*|on (?:a )?)(4|5|10)(?:\.0+)?\b|\b(4|5|10)(?:\.0+)?\s*(?:point )?scale/i,
  );
  if (hint && (hint[1] || hint[2]) !== scale) return false;
  // A bare GPA question does not establish that a ten-point grade is accepted.
  if (
    /^gpa$/i.test(grade[1]) &&
    !grade[2] &&
    !hint &&
    !row.max &&
    scale !== "4"
  )
    return false;
  return true;
}
function keyFor(row, p) {
  const label = normalize(row.label);
  if (manualOnly(row)) return null;
  if (row.type === "file")
    return /^(?:resume|cv|resume\s*\/\s*cv)(?: file)?$/i.test(label) ||
      /^(?:resume|cv)$/i.test(row.id || row.name)
      ? "file"
      : null;
  if (row.type === "checkbox") {
    return p.start &&
      label.startsWith(p.start + " ") &&
      /available to start full.time/i.test(row.group)
      ? "start"
      : null;
  }
  if (gradeField(label, row, p)) return "cgpa";
  let key = rules.find(([re]) => re.test(label))?.[1];
  if (
    label.toLowerCase() === "university" &&
    !row.combo &&
    row.type === "text" &&
    p.separateUniversity
  )
    return "university";
  if (
    row.id === "end-year--0" &&
    /^end date year$/i.test(label) &&
    p.educationForm
  )
    return "year";
  if (key === "dial" && label.toLowerCase() === "country" && !row.phoneGroup)
    return null;
  if (!key && p.indiaRole) {
    if (
      /^are you (?:legally )?(?:authorized|eligible) to work in (?:the country where this (?:job|role) is based|the country of employment)\??$/i.test(
        label,
      )
    )
      key = "eligibleIndia";
    if (
      /^will you (?:now or in the future )?require (?:visa )?sponsorship(?: now or in the future)?\??$/i.test(
        label,
      )
    )
      key = "sponsorIndia";
  }
  return key;
}

// Inspect the actual control each time. Dynamic lists can remount while the form is being filled.
function inspect(e) {
  const labelled = (e.getAttribute("aria-labelledby") || "")
    .split(/\s+/)
    .map((id) => document.getElementById(id)?.innerText)
    .filter(Boolean)
    .join(" ");
  const group = e.closest("fieldset,[role=group]"),
    wrapper = e.closest("label");
  const groupTitle = group
    ?.getAttribute("aria-labelledby")
    ?.split(" ")
    .map((id) => document.getElementById(id)?.innerText)
    .join(" ");
  const labelNode = e.labels?.[0] || wrapper;
  const description = (e.getAttribute("aria-describedby") || "")
    .split(/\s+/)
    .map((id) => document.getElementById(id)?.innerText || "")
    .join(" ");
  const text = labelNode?.childNodes.length
    ? Array.from(labelNode.childNodes)
        .filter((n) => n.nodeType === 3)
        .map((n) => n.textContent)
        .join(" ")
        .trim()
    : "";
  const label =
    e.getAttribute("aria-label") ||
    labelled ||
    (text && text !== "*" ? text : labelNode?.innerText) ||
    e.closest(".application-question")?.querySelector(".application-label")
      ?.innerText ||
    e.placeholder ||
    e.name ||
    e.id ||
    "";
  const combo = e.getAttribute("role") === "combobox";
  const scope = combo ? e.parentElement?.parentElement : null;
  const selected = scope?.querySelector(
    '[class*="single-value" i],[class*="singleValue"],[class*="multi-value"]',
  );
  const groupLabel =
    group?.getAttribute("aria-label") ||
    groupTitle ||
    group?.querySelector("legend")?.innerText ||
    group?.innerText?.split("\n")[0] ||
    "";
  return {
    id: e.id,
    name: e.name,
    type: e.type,
    label,
    context: [
      labelNode?.innerText,
      labelled,
      description,
      e.closest(".application-question")?.querySelector(".application-label")
        ?.innerText,
    ].join(" "),
    hint: [e.placeholder, description].join(" "),
    max: e.max,
    combo,
    group: groupLabel,
    phoneGroup: /phone/i.test(groupLabel) || /phone|dial_code/i.test(e.id),
    value: e.value || selected?.innerText || "",
    invalid:
      e.getAttribute("aria-invalid") === "true" || e.validity?.valid === false,
    checked: e.checked,
    readonly: e.readOnly,
    disabled: e.disabled,
    required:
      e.required ||
      e.getAttribute("aria-required") === "true" ||
      /[*✱]/.test(labelNode?.innerText || label),
    alreadyChecked:
      e.type === "checkbox" &&
      !!group?.querySelector("input[type=checkbox]:checked"),
  };
}

function matches(key, option, wanted, p) {
  const label = option
      .toLowerCase()
      .trim()
      .replace(/’/g, "'")
      .replace(/\s+/g, " "),
    v = wanted.toLowerCase().trim().replace(/’/g, "'");
  if (!v) return false;
  if (key === "dial")
    return /^(?:🇮🇳\s*)?(?:india\s*)?(?:\+91|\(\+91\))$/.test(label);
  if (key === "city" || key === "location")
    return [
      p.city,
      p.location,
      [p.location, p.country].filter(Boolean).join(", "),
    ]
      .filter(Boolean)
      .some((s) => s.toLowerCase() === label);
  if (key === "eligibleIndia" || key === "sponsorIndia") {
    if (label === v) return true;
    const positive = v === "yes";
    if (key === "eligibleIndia")
      return (
        label ===
        (positive
          ? "yes, i am currently eligible"
          : "no, i am not currently eligible") +
          " to work in the country where this role is based."
      );
    return (
      label ===
      (positive ? "yes, i will require" : "no, i do not require") +
        " visa sponsorship now or in the future to continue working in the country where this role is based."
    );
  }
  return label === v;
}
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
