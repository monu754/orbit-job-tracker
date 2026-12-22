// One field policy for the desktop runner and the isolated browser extension.
const rules = [
  [/^(?:first|given) name$/i, "first"],
  [/^(?:last name|family name|surname)$/i, "last"],
  [
    /^(?:(?:your |applicant |candidate )?(?:full |legal )?name|name as per resume)$/i,
    "name",
  ],
  [/^(?:personal |your )?e ?mail( address)?$/i, "email"],
  [
    /^(?:your |mobile |contact )?(phone|mobile|telephone)( number| no\.?)?$|^contact (?:number|no\.?)$/i,
    "phone",
  ],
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
    /^(?:please select the country where you currently reside\.?|country of residence|current country|country of residence \(current\)|what is your current country of residence\??)$/i,
    "country",
  ],
  [
    /^please choose the country in which you are located\.?$/i,
    "locationCountry",
  ],
  [
    /^(country|phone country|country code|(?:phone |country )?(?:calling|dial|dialing) code|phone country code)$/i,
    "dial",
  ],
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
  locationCountry: "Location country",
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
    return "country";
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
  if (
    !key &&
    [
      "text",
      "textarea",
      "email",
      "number",
      "url",
      "tel",
      "select-one",
    ].includes(row.type)
  ) {
    const canonical = (text) =>
      normalize(text).toLowerCase().replace(/\?$/, "").trim();
    const index = (p.customFields || []).findIndex(
      (field) => canonical(field.label) === canonical(label),
    );
    if (index >= 0) {
      key = "custom:" + index;
      p[key] = p.customFields[index].value;
      titles[key] = p.customFields[index].label;
    }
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
    e.closest('[role="listitem"]')?.querySelector('[role="heading"]')
      ?.innerText ||
    e.placeholder ||
    {
      "given-name": "First name",
      "family-name": "Last name",
      name: "Full name",
      email: "Email",
      tel: "Phone",
      "address-level2": "City",
      "country-name": "Country",
      organization: "Current employer",
    }[e.autocomplete?.split(" ").pop()] ||
    (
      e.name ||
      e.id ||
      (e.type === "tel" ? "phone" : e.type === "email" ? "email" : "")
    ).replace(/([a-z])([A-Z])/g, "$1 $2");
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
    phoneGroup:
      /phone/i.test(groupLabel) ||
      /phone|dial_code/i.test(e.id) ||
      !!e.closest('.phone-input, .iti, [class*="phone-input"]'),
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
    return (
      /^(?:🇮🇳\s*)?(?:india\s*)?(?:\+91|\(\+91\))$/.test(
        label.replace(/[\u200e\u200f]/g, ""),
      ) && v === "+91"
    );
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

if (typeof module !== "undefined")
  module.exports = { titles, normalize, manualOnly, keyFor, inspect, matches };
