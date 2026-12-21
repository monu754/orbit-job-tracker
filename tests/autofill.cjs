const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const { autofill, complete } = require("../backend/apply.cjs");

const url =
  "https://job-boards.greenhouse.io/embed/job_app?for=example&token=2345";
const data = {
  url,
  profile: {
    name: "Test Person",
    email: "test@example.org",
    phone: "+91 8000011111",
    location: "Bengaluru, Karnataka",
    country: "India",
    employer: "Example company",
    title: "Software Development Intern",
    linkedin: "https://linkedin.com/in/example",
    school: "Sample Institute of Technology",
    degree: "Bachelor’s Degree",
    start: "Q2 2027",
    eligibleIndia: "Yes",
    sponsorIndia: "No",
    deadline: "No active deadlines.",
  },
  resume: { name: "Resume.pdf", data: "JVBERi0=" },
};

const combo = (id, label, options) =>
  '<label for="' +
  id +
  '">' +
  label +
  '<span>*</span></label><div><div><input id="' +
  id +
  '" role="combobox" aria-expanded="false" data-options="' +
  options.join("|") +
  '"></div></div>';
const fixture =
  '<form><label for="first_name">First Name<span>*</span></label><input id="first_name"><label>Last Name*<input></label>' +
  '<input type="text" aria-label="Email" id="email"><fieldset><legend>Phone</legend>' +
  combo("dial", "Country", [
    "British Indian Ocean Territory +246",
    "India +91",
  ]) +
  '<input aria-label="Phone" type="tel"></fieldset>' +
  combo("city", "Location (City)", ["Bengaluru, Karnataka, India"]) +
  '<input hidden id="resume" type=file aria-label=Attach><input hidden id="cover_letter" type=file aria-label=Attach>' +
  combo("school", "School", ["Other", "Another College"]) +
  combo("degree", "Degree", ["Bachelor's Degree", "Master's Degree"]) +
  '<label>We are always aiming to keep our school list inclusive. If you do not see it, please choose "other" and let us know your school name here.<input id="other"></label>' +
  '<label>LinkedIn Profile, Github, Personal Website, or Portfolio<input id="social"></label>' +
  "<label>Do you have an active offer deadline or another recruiting-process deadline we should be aware of? If yes, please share the deadline date and any relevant context. *<textarea></textarea></label>" +
  "<fieldset><legend>When are you available to start full-time? *</legend><label>Q1 2027 (Jan - March)<input type=checkbox></label><label>Q2 2027 (April - June)<input id=q2 type=checkbox></label></fieldset>" +
  combo("work", "Are you currently eligible to work in India?", [
    "No, I am not currently eligible to work in the country where this role is based.",
    "Yes, I am currently eligible to work in the country where this role is based.",
  ]) +
  combo(
    "visa",
    "Do you require visa sponsorship, now or in the future, to continue working in India?",
    [
      "No, I do not require visa sponsorship now or in the future to continue working in the country where this role is based.",
      "Yes",
    ],
  ) +
  combo("country", "Please select the country where you currently reside.", [
    "India",
    "Indonesia",
  ]) +
  "<label>Who is your current or previous employer?*<input id=last></label><label>What is your current or previous job title?*<input id=jobtitle></label>" +
  '<label>Preferred Name<input id=preferred value="Keep me"></label><label>I accept all terms<input type=checkbox></label>' +
  "<button>Submit application</button></form>" +
  '<script>window.submitted=false;document.querySelector("form").onsubmit=e=>{e.preventDefault();window.submitted=true};' +
  'for(const el of document.querySelectorAll("[role=combobox]")){function close(){document.querySelector("[role=listbox]")?.remove();el.setAttribute("aria-expanded","false");el.value=""}' +
  'function show(){document.querySelector("[role=listbox]")?.remove();el.setAttribute("aria-expanded","true");const menu=document.createElement("div");menu.role="listbox";' +
  'for(const name of el.dataset.options.split("|").filter(o=>o.toLowerCase().includes(el.value.toLowerCase()))){const opt=document.createElement("div");opt.role="option";opt.textContent=name;opt.onclick=()=>{close();let s=document.createElement("span");s.className="select__single-value";s.textContent=name;el.parentElement.before(s)};menu.append(opt)}if(!menu.children.length)menu.textContent="No options";document.body.append(menu)}' +
  'el.onclick=show;el.oninput=show;el.onkeydown=e=>{if(e.key==="Escape")close()};}</script>';

async function test() {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    page.setDefaultTimeout(4000);
    await page.route("**/*", (route) =>
      route.fulfill({ contentType: "text/html", body: fixture }),
    );
    const result = await autofill(page, data);
    console.log(result);
    const selected = async (id) =>
      page
        .locator("#" + id)
        .evaluate(
          (el) =>
            el.parentElement.parentElement.querySelector("span")?.textContent,
        );
    assert.equal(await selected("dial"), "India +91");
    assert.equal(await page.locator("[type=tel]").inputValue(), "8000011111");
    assert.equal(await selected("school"), "Other");
    assert.equal(
      await page.locator("#other").inputValue(),
      data.profile.school,
    );
    assert.equal(await selected("degree"), "Bachelor's Degree");
    assert.equal(await selected("country"), "India");
    assert.equal(await selected("city"), "Bengaluru, Karnataka, India");
    assert.match(await selected("visa"), /^No,/);
    assert.match(await selected("work"), /^Yes,/);
    assert.equal(
      await page.locator("textarea").inputValue(),
      data.profile.deadline,
    );
    assert.equal(
      await page.locator("#jobtitle").inputValue(),
      data.profile.title,
    );
    assert.equal(
      await page.locator("#last").inputValue(),
      data.profile.employer,
    );
    assert.equal(
      await page.locator("#social").inputValue(),
      data.profile.linkedin,
    );
    assert.equal(await page.locator("#preferred").inputValue(), "Keep me");
    assert.equal(await page.locator("#q2").isChecked(), true);
    assert.equal(await page.locator(":checked").count(), 1);
    assert.equal(
      await page.locator("#resume").evaluate((el) => el.files.length),
      1,
    );
    assert.equal(
      await page.locator("#cover_letter").evaluate((el) => el.files.length),
      0,
    );
    assert.equal(await page.evaluate(() => window.submitted), false);
    assert.equal(result.filled.length, 18);
    await page.setContent(
      fixture
        .replaceAll('"school"', '"school--0"')
        .replace(
          "</form>",
          combo("discipline--0", "Discipline", [
            "Computer Science",
            "Economics",
          ]) + "</form>",
        ),
    );
    await page.locator("#resume").evaluate((input) => {
      input.onchange = () => {
        const text = document.createElement("span");
        const name = input.files[0].name;
        input.replaceWith(text);
        setTimeout(() => {
          text.textContent = name;
        }, 700);
      };
    });
    const expanded = await complete(page, {
      ...data,
      profile: {
        ...data.profile,
        major: "Computer Science and Engineering (Data Science)",
      },
    });
    assert.equal(await selected("discipline--0"), "Computer Science");
    assert.ok(expanded.confirmed.includes("Resume"));
    assert.ok(expanded.confirmed.includes("Major"));
    assert.equal(await page.evaluate(() => window.submitted), false);
    await page.setContent(
      '<form><label>First Name<input name=first></label><input aria-label=Email type=email><label>Phone<input type=tel value="existing"></label><label>Are you eligible to work in Canada?<select><option value="">Choose</option><option>Yes</option></select></label><label>Are you eligible to work in India?<select><option value="">Choose</option><option>Yes</option></select></label><label>Are you authorized to work in the country where this role is based?<select><option value="">Choose</option><option>Yes</option></select></label><button>Submit</button></form>',
    );
    await complete(page, data);
    assert.deepEqual(
      await page
        .locator("select")
        .evaluateAll((els) => els.map((e) => e.value)),
      ["", "Yes", ""],
    );
    assert.equal(await page.locator("[type=tel]").inputValue(), "existing");
    await page.setContent(
      '<form onsubmit="window.submitted=true;return false"><label>First Name<input required></label><input aria-label=Email type=email><label>University<input required></label><label>Past Internship<input required></label><label>What is the name of your current employer?<input required></label><label>CGPA/GPA<input required></label><label>Please Review the NDA and indicate your agreement by typing your full name below<input required></label><label>Codechef Rating<input required></label><label>Available onsite January to May?<select required><option value="">Choose</option><option>Yes</option></select></label><button>Submit</button></form>',
    );
    const rubrik = await complete(page, {
      ...data,
      profile: { ...data.profile, internship: "Developer Intern at Test Inc" },
    });
    assert.deepEqual(rubrik.confirmed, [
      "First name",
      "Email",
      "School",
      "Past internship",
    ]);
    assert.equal(rubrik.review.length, 5);
    assert.deepEqual(
      await page
        .locator("input:required")
        .evaluateAll((els) => els.slice(3).map((e) => e.value)),
      ["", "", "", ""],
    );
    assert.equal(await page.locator("select").inputValue(), "");
    assert.equal(await page.evaluate(() => window.submitted), false);
    const rubrikUrl =
      "https://job-boards.greenhouse.io/embed/job_app?for=rubrik&token=8166537";
    const answers = {
      ...data.profile,
      cgpa: "8.75",
      gradeScale: "10",
      codeforcesRating: "1350",
      codechefRating: "Unrated",
      currentEmployer: "Example Labs",
      rubrikHistory: "No",
      rubrikOnsite2027: "Yes",
    };
    const questionnaire = `<form onsubmit="window.submitted=true;return false">
      <label>First Name<input></label><input type=email aria-label="Email">
      <label>CGPA/GPA*<input id=grade></label>
      <label>Codeforces Rating*<input id=forces type=number></label>
      <label>Codechef Rating*<input id=chef></label>
      <label>What is the name of your current employer?*<input id=employed></label>
      <label>Are you currently or have you ever been employed by Rubrik or contracted to provide services to Rubrik?*<select id=prior><option value="">Choose</option><option>Yes</option><option>No</option></select></label>
      <label>Will you be available to take up an ONSITE internship in the month of January 2027 to May 2027?*<select id=onsite><option value="">Choose</option><option>Yes</option><option>No</option></select></label>
      <label>Please Review the NDA and indicate your agreement by typing your full name below<input aria-label="Full name" id=nda required></label>
      <fieldset><legend>Non-disclosure agreement</legend><label>Full name<input id=signature></label></fieldset>
      <label>I acknowledge the candidate privacy notice<select id=ack required><option value="">Choose</option><option>Yes</option></select></label>
      <label>Consent<input id=consent type=checkbox required></label>
      <button>Submit</button>
    </form>`;
    // All URLs here are served by the local fixture route above.
    await page.goto(rubrikUrl);
    await page.setContent(questionnaire);
    const saved = await complete(page, { url: rubrikUrl, profile: answers });
    assert.equal(saved.confirmed.length, 8);
    for (const [id, value] of Object.entries({
      grade: "8.75",
      forces: "1350",
      chef: "Unrated",
      employed: "Example Labs",
      prior: "No",
      onsite: "Yes",
      nda: "",
      signature: "",
      ack: "",
    }))
      assert.equal(await page.locator("#" + id).inputValue(), value, id);
    assert.equal(await page.locator("#consent").isChecked(), false);
    assert.ok(saved.review.some((s) => s.includes("NDA")));
    assert.ok(saved.review.some((s) => s.includes("Consent")));
    assert.equal(await page.evaluate(() => window.submitted), false);
    await page.goto(url);
    await page.setContent(
      questionnaire
        .replace("CGPA/GPA", "GPA (4.0 scale)")
        .replace("Codeforces Rating", "Maximum Codeforces Rating")
        .replace("id=chef", "id=chef value=1234"),
    );
    await complete(page, { url, profile: answers });
    for (const id of [
      "grade",
      "forces",
      "prior",
      "onsite",
      "nda",
      "signature",
      "ack",
    ])
      assert.equal(await page.locator("#" + id).inputValue(), "", id);
    assert.equal(await page.locator("#chef").inputValue(), "1234");
    await page.setContent(
      questionnaire
        .replace("CGPA/GPA", "CGPA (out of 10)")
        .replace("id=chef", "id=chef type=number"),
    );
    await complete(page, { url, profile: answers });
    assert.equal(await page.locator("#grade").inputValue(), "8.75");
    assert.equal(await page.locator("#chef").inputValue(), "");
    const badge =
      '<div class="grecaptcha-badge"><iframe style="border:0" title="reCAPTCHA" width="256" height="60" src="https://www.recaptcha.net/recaptcha/enterprise/anchor?size=invisible"></iframe></div>';
    await page.setContent(
      badge +
        '<form><label>First Name<input></label><input aria-label=Email type=email><label>School<input id="school--0"></label><label>University *<input></label><label>End date year*<input id="end-year--0" type=number></label></form>',
    );
    const edu = await complete(page, {
      ...data,
      profile: { ...data.profile, year: "2027" },
    });
    assert.deepEqual(edu.confirmed, [
      "First name",
      "Email",
      "School",
      "University",
      "Graduation year",
    ]);
    await page.setContent(
      badge + '<iframe title="reCAPTCHA challenge"></iframe>',
    );
    assert.equal((await complete(page, data)).reason, "blocked");
    await page.setContent(badge.replace("invisible", "normal"));
    assert.equal((await complete(page, data)).reason, "blocked");
    await page.setContent("<input type=password><input type=email>");
    assert.equal((await complete(page, data)).reason, "blocked");
    assert.equal(
      (await complete(page, { ...data, url: url + "1" })).reason,
      "blocked",
    );
    console.log("All autofill checks passed.");
  } finally {
    await browser.close();
  }
}
test().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
