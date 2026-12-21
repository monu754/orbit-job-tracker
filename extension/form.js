// Runs only after a user gesture in the current top-level tab.
async function assist(payload) {
  if (
    document.querySelector(
      'iframe[src*="captcha" i],input[autocomplete="one-time-code"],input[type="password"]',
    )
  ) {
    throw Error("Complete authentication or security checks manually.");
  }
  const rules = [
    [/^(?:legal |your )?(?:full )?name$/, "name"],
    [/^(?:first|given) name$/, "first"],
    [/^(?:last name|family name|surname)$/, "last"],
    [/^(?:personal |your )?e ?mail( address)?$/, "email"],
    [/^(?:your |mobile )?(?:phone|mobile|telephone)( number)?$/, "phone"],
    [/^linkedin( profile)?( url| link)?$/, "linkedin"],
    [/^github( profile)?( url| link)?$/, "github"],
    [/^(?:portfolio|website|personal website)( url| link)?$/, "portfolio"],
    [/^(?:graduation year|year of graduation)$/, "year"],
    [/^(?:resume|cv)( file)?$/, "file"],
  ];
  const targets = [];
  for (const el of document.querySelectorAll("input")) {
    if (
      !["text", "email", "tel", "url", "number", "file"].includes(el.type) ||
      el.disabled ||
      el.readOnly ||
      el.value ||
      !el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }) ||
      !el.getClientRects().length
    )
      continue;
    const label = (
      el.labels?.[0]?.innerText ||
      el.getAttribute("aria-label") ||
      el.placeholder ||
      el.name
    )
      .toLowerCase()
      .replace(/[_-]/g, " ")
      .replace(/[*:]/g, "")
      .trim();
    const key = rules.find(([re]) => re.test(label))?.[1];
    const context = [
      label,
      el.id,
      el.name,
      el.getAttribute("aria-label"),
      el.closest("fieldset")?.querySelector("legend")?.innerText,
      ...["aria-labelledby", "aria-describedby"].flatMap((attr) =>
        (el.getAttribute(attr) || "")
          .split(/\s+/)
          .map((id) => document.getElementById(id)?.innerText),
      ),
    ]
      .join(" ")
      .replace(/[_-]/g, " ");
    if (
      /\b(?:nda|non\s*disclosure|consent|privacy|agree(?:ment)?|acknowledg(?:e|ement|ment)|signature|attest|certify|sign here)\b/i.test(
        context,
      )
    )
      continue;
    if (!key || (key === "file") !== (el.type === "file")) continue;
    targets.push({ el, key, label });
  }
  if (!payload) return targets.map(({ label }) => label);
  if (location.origin !== payload.origin) throw Error("Page changed");
  const p = payload.profile,
    parts = p.name.trim().split(/\s+/);
  p.first = parts[0];
  p.last = parts.length > 1 ? parts.at(-1) : "";
  const filled = [];
  for (const { el, key, label } of targets) {
    if (!payload.allowed.includes(label) || el.value) continue;
    if (key === "file" && payload.file) {
      const blob = await (await fetch(payload.file)).blob();
      const files = new DataTransfer();
      files.items.add(new File([blob], payload.name, { type: blob.type }));
      el.files = files.files;
    } else if (key !== "file" && p[key]) {
      Object.getOwnPropertyDescriptor(
        HTMLInputElement.prototype,
        "value",
      ).set.call(el, p[key]);
    } else continue;
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
    filled.push(label);
  }
  return filled;
}
