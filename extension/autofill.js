// Injected into one document only after a trusted Start filling click.
// Field labels, eligibility, grade-scale rules and option matching are shared
// with the local Playwright runner in fields.js.
(() => {
  const visible = (el) =>
    el &&
    el.isConnected &&
    el.getClientRects().length &&
    el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true });
  const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const controls = (form) => [
    ...form.querySelectorAll("input,textarea,select"),
  ];
  const allowed = (url) =>
    location.href === url &&
    window === top &&
    ![
      ...document.querySelectorAll(
        'input[type=password],input[autocomplete="one-time-code"],input[autocomplete*="cc-" i],iframe[src*="captcha" i],iframe[title*="captcha" i],iframe[title*="challenge" i]',
      ),
    ].some((el) => {
      if (!visible(el)) return false;
      // A passive attribution badge is not an interactive challenge.
      if (
        el.tagName !== "IFRAME" ||
        !el.closest(".grecaptcha-badge") ||
        el.title !== "reCAPTCHA" ||
        el.offsetWidth !== 256 ||
        el.offsetHeight !== 60
      )
        return true;
      const src = new URL(el.src);
      return (
        src.origin !== "https://www.recaptcha.net" ||
        !/^\/recaptcha\/(?:api2|enterprise)\/anchor$/.test(src.pathname) ||
        src.searchParams.get("size") !== "invisible"
      );
    });
  function application(profile) {
    const groups = new Map();
    for (const el of controls(document)) {
      if (!visible(el) || el.disabled) continue;
      const key = keyFor(inspect(el), profile);
      if (!key || (!profile[key] && key !== "file")) continue;
      const owner = el.form || el.closest('[role="form"]') || document.body;
      if (!groups.has(owner)) groups.set(owner, new Set());
      groups.get(owner).add(key);
    }
    const focused = document.activeElement;
    const selected = focused?.form || focused?.closest('[role="form"]');
    if (groups.has(selected)) return selected;
    const ranked = [...groups].sort((a, b) => b[1].size - a[1].size);
    if (ranked.length > 1 && ranked[0][1].size === ranked[1][1].size)
      return null;
    return ranked[0]?.[0] || document.body;
  }

  function change(el, value, property = "value") {
    Object.getOwnPropertyDescriptor(
      Object.getPrototypeOf(el),
      property,
    ).set.call(el, value);
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
  }

  async function choose(el, key, value, p, safe) {
    const row = inspect(el);
    if (row.type === "select-one") {
      const options = [...el.options].filter(
        (o) => !o.disabled && matches(key, o.text, value, p),
      );
      if (options.length !== 1) return false;
      change(el, options[0].value);
      return el.selectedOptions[0] === options[0];
    }
    if (!row.combo || el.tagName !== "INPUT") return false;
    el.focus();
    el.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
    el.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "ArrowDown",
        keyCode: 40,
        bubbles: true,
      }),
    );
    const search =
      !row.readonly &&
      ![
        "eligibleIndia",
        "sponsorIndia",
        "rubrikHistory",
        "rubrikOnsite2027",
      ].includes(key);
    if (search)
      change(
        el,
        key === "dial"
          ? "India"
          : key === "degree"
            ? value.split(/['’]/)[0]
            : value,
      );
    try {
      for (let retry = 0; retry < 22; retry++) {
        await delay(100);
        if (!safe() || !el.isConnected) return false;
        const lists = [...document.querySelectorAll('[role="listbox"]')].filter(
          visible,
        );
        if (lists.length !== 1) continue;
        const id = el.getAttribute("aria-controls");
        if (id && id !== lists[0].id) continue;
        const options = [
          ...lists[0].querySelectorAll('[role="option"]'),
        ].filter(
          (o) =>
            visible(o) &&
            !o.closest("a,button,[aria-disabled=true]") &&
            matches(key, o.innerText, value, p),
        );
        if (options.length !== 1) continue;
        options[0].click();
        await delay(110);
        return (
          matches(key, inspect(el).value, value, p) &&
          el.getAttribute("aria-expanded") !== "true"
        );
      }
      return false;
    } finally {
      if (el.isConnected) {
        el.dispatchEvent(
          new KeyboardEvent("keydown", {
            key: "Escape",
            keyCode: 27,
            bubbles: true,
          }),
        );
        el.blur();
      }
    }
  }

  globalThis.orbitFill = async (data) => {
    if (!allowed(data.url)) return { reason: "blocked" };
    const p = { ...data.profile },
      resume = data.resume;
    const parts = p.name.trim().split(/\s+/);
    p.first = parts[0];
    if (parts.length > 1) p.last = parts.slice(1).join(" ");
    p.city = p.location?.split(",")[0].trim();
    p.dial = /^\+91[ -]?\d/.test(p.phone || "") ? "+91" : "";
    const form = application(p);
    if (!form) return { reason: "multiple" };
    const safe = () => form.isConnected && allowed(data.url);
    const belongs = (el) =>
      (el.form || el.closest('[role="form"]') || document.body) === form;
    p.educationForm = !!form.querySelector('[id="school--0"]');
    p.separateUniversity =
      p.educationForm &&
      controls(form).some((el) =>
        /^university$/i.test(normalize(inspect(el).label)),
      );
    if (p.separateUniversity) p.university = p.school;
    const used = new Set(),
      todo = new Set(),
      confirmed = new Set(),
      selections = [];
    const priority = { dial: 1, phone: 2, otherSchool: 3, file: 4 };
    const items = controls(form)
      .filter(belongs)
      .map((el) => ({ el, key: keyFor(inspect(el), p) }))
      .filter((i) => i.key)
      .sort((a, b) => (priority[a.key] || 0) - (priority[b.key] || 0));
    const report = (reason) => ({
      reason,
      filled: [...used].map((k) => titles[k]),
      confirmed: [...confirmed].map((k) => titles[k]),
      review: [...todo],
      selections,
    });
    for (const { el, key } of items) {
      if (!safe()) return report("blocked");
      const row = inspect(el);
      if (
        used.has(key) ||
        row.disabled ||
        !el.isConnected ||
        keyFor(row, p) !== key ||
        !belongs(el) ||
        row.type === "hidden"
      )
        continue;
      if (key === "start" && (row.checked || row.alreadyChecked)) continue;
      if (key !== "start" && row.value) {
        if (key === "dial" && row.value.includes("+91")) p.dialSelected = true;
        if (key === "school" && row.value === "Other") p.otherSchool = p.school;
        continue;
      }
      if (key !== "file" && !visible(el)) continue;
      const value = p[key];
      try {
        if (key === "file") {
          if (!resume || el.files.length) continue;
          const transfer = new DataTransfer();
          const type = resume.name.endsWith(".pdf")
            ? "application/pdf"
            : "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
          const bytes = Uint8Array.from(atob(resume.data), (c) =>
            c.charCodeAt(0),
          );
          transfer.items.add(new File([bytes], resume.name, { type }));
          change(el, transfer.files, "files");
        } else if (!value) continue;
        else if (
          row.type === "number" &&
          /Rating$/.test(key) &&
          !/^\d+$/.test(value)
        ) {
          todo.add(titles[key]);
          continue;
        } else if (row.combo || row.type === "select-one") {
          if (await choose(el, key, value, p, safe)) {
            if (key === "dial") p.dialSelected = true;
          } else if (
            safe() &&
            key === "school" &&
            items.some((i) => ["otherSchool", "university"].includes(i.key)) &&
            (await choose(el, key, "Other", p, safe))
          ) {
            p.otherSchool = p.school;
            selections.push("School · Other");
          } else if (
            safe() &&
            key === "major" &&
            row.id === "discipline--0" &&
            p.educationForm &&
            /^computer science and engineering(?:\s*\([^()]+\))?$/i.test(
              value,
            ) &&
            (await choose(el, key, "Computer Science", p, safe))
          ) {
            p.major = "Computer Science";
            selections.push("Discipline · Computer Science");
          } else {
            todo.add(titles[key]);
            continue;
          }
        } else if (key === "start" && row.type === "checkbox") {
          change(el, true, "checked");
        } else {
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
            todo.add(titles[key]);
            continue;
          }
          change(
            el,
            key === "phone" && p.dialSelected
              ? value.replace(/^\+91\s*/, "")
              : value,
          );
        }
        used.add(key);
      } catch {
        todo.add(titles[key]);
      }
    }
    await delay(350);
    if (!safe()) return report("blocked");
    for (const el of controls(form)) {
      if (!belongs(el)) continue;
      const row = inspect(el),
        key = keyFor(row, p);
      if (row.disabled || row.type === "hidden") continue;
      if (visible(el) && manualOnly(row) && !row.checked) {
        todo.add(
          /NDA|non[\s-]*disclosure/i.test(
            row.label + " " + row.context + " " + row.group,
          )
            ? "NDA · review manually"
            : "Consent or acknowledgment · review manually",
        );
      } else if (used.has(key) && !row.invalid) {
        const value =
          row.type === "select-one"
            ? el.selectedOptions[0]?.text || ""
            : row.value;
        const digits = (s) =>
          (s || "").replace(/\D/g, "").replace(/^91(?=\d{10}$)/, "");
        if (
          key === "file"
            ? el.files?.[0]?.name === resume?.name
            : key === "start"
              ? row.checked
              : key === "phone"
                ? digits(value) === digits(p.phone)
                : (key === "school" && p.otherSchool && value === "Other") ||
                  matches(key, value, p[key], p)
        )
          confirmed.add(key);
      } else if (
        visible(el) &&
        row.required &&
        !row.checked &&
        (!row.value || row.type === "checkbox" || row.type === "radio")
      ) {
        todo.add(titles[key] || "Additional required question");
      }
    }
    if (used.has("file") && resume && form.innerText.includes(resume.name))
      confirmed.add("file");
    for (const k of used) if (!confirmed.has(k)) todo.add(titles[k]);
    return report(used.size ? "review" : "empty");
  };
})();
