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
    // React Select changes focus, menu state and the search input in
    // separate renders. Let each update settle before the next event.
    await delay(60);
    if (!safe() || !el.isConnected) return false;
    const trigger = el
      .closest(".select__control")
      ?.querySelector('button[type="button"][aria-label="Toggle flyout"]');
    if (trigger && el.getAttribute("aria-expanded") !== "true") {
      // Greenhouse binds its flyout to the release, not the click alone.
      for (const type of ["mousedown", "mouseup"])
        trigger.dispatchEvent(
          new MouseEvent(type, {
            bubbles: true,
            cancelable: true,
            button: 0,
            view: window,
          }),
        );
      await delay(120);
      if (el.getAttribute("aria-expanded") !== "true") trigger.click();
    }
    if (!trigger && el.getAttribute("aria-expanded") !== "true") {
      el.dispatchEvent(
        new MouseEvent("mousedown", {
          bubbles: true,
          cancelable: true,
          button: 0,
        }),
      );
      await delay(80);
    }
    if (!trigger && el.getAttribute("aria-expanded") !== "true")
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
    await delay(80);
    if (!safe() || !el.isConnected) return false;
    const query =
      key === "dial"
        ? "India"
        : key === "degree"
          ? value.split(/['’]/)[0]
          : value;
    if (search) change(el, query);
    let picked = false;
    try {
      for (let retry = 0; retry < 22; retry++) {
        await delay(100);
        if (!safe() || !el.isConnected) return false;
        const id =
          el.getAttribute("aria-controls") || el.getAttribute("aria-owns");
        const lists = [...document.querySelectorAll('[role="listbox"]')].filter(
          (list) => visible(list) && (!id || id.split(/\s+/).includes(list.id)),
        );
        if (lists.length !== 1) continue;
        const options = [
          ...lists[0].querySelectorAll('[role="option"]'),
        ].filter(
          (o) =>
            visible(o) &&
            !o.closest("a,button,[aria-disabled=true]") &&
            matches(key, o.innerText, value, p),
        );
        if (options.length !== 1) continue;
        const opt = options[0];
        picked = true;
        opt.scrollIntoView({ block: "nearest" });
        opt.dispatchEvent(
          new MouseEvent("mousedown", {
            bubbles: true,
            cancelable: true,
            button: 0,
          }),
        );
        if (opt.isConnected)
          opt.dispatchEvent(
            new MouseEvent("mouseup", {
              bubbles: true,
              cancelable: true,
              button: 0,
            }),
          );
        if (opt.isConnected && visible(opt)) opt.click();
        for (let n = 0; n < 12; n++) {
          await delay(60);
          if (!safe() || !el.isConnected) return false;
          if (
            el.getAttribute("aria-expanded") !== "true" &&
            matches(key, inspect(el).value, value, p)
          )
            return true;
        }
        return false;
      }
      return false;
    } finally {
      if (el.isConnected) {
        if (!picked && search && el.value === query && safe()) change(el, "");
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
    const parts = (p.name || "").trim().split(/\s+/);
    p.first = parts[0];
    if (parts.length > 1) p.last = parts.slice(1).join(" ");
    p.city = p.location?.split(",")[0].trim();
    p.locationCountry = p.country;
    const compact = (p.phone || "").replace(/[\s().-]/g, "");
    const national =
      compact.match(/^(?:\+91|0091|91)(\d{10})$/)?.[1] ||
      (/^india$/i.test(p.country || "") && /^\d{10}$/.test(compact)
        ? compact
        : "");
    p.dial = national ? "+91" : "";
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
        if (
          key === "dial" &&
          matches(
            "dial",
            row.type === "select-one"
              ? el.selectedOptions[0]?.text || ""
              : row.value,
            p.dial,
            p,
          )
        )
          p.dialSelected = true;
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
          change(el, key === "phone" && p.dialSelected ? national : value);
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
          (s || "").replace(/\D/g, "").replace(/^(?:00)?91(?=\d{10}$)/, "");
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
