# Orbit

**Find roles, compare your resumes, and keep applications organized.**

Orbit is a job search and application tracker for students and early-career job seekers. Search technical and sales roles, review job requirements against your original resumes, prepare a cover letter, and track each application through interviews and follow-ups.

Orbit runs locally on Windows, macOS, and Linux. It uses a Next.js interface, a FastAPI service, and SQLite by default.

[Get started](#get-started) · [How to use Orbit](#your-job-search-flow) · [Privacy and limitations](#privacy-and-what-orbit-does) · [Troubleshooting](#troubleshooting) · [User guide](docs/USER_GUIDE.md) · [Development guide](docs/DEVELOPMENT.md)

## What Orbit helps with

| When you need to… | Orbit can… |
| --- | --- |
| Find technical or sales opportunities | Check configured Greenhouse and Lever employer feeds and show recently verified openings. Browse links to other job sites or search HiringCafe from Orbit. |
| Decide which role to focus on | Compare job descriptions with your saved profile and show matched skills, gaps, eligibility notes, and disclosed pay. |
| Choose a resume | Compare each uploaded original resume with a job description and suggest changes to consider. |
| Prepare an application | Draft an editable cover letter from a selected resume or saved profile. Optionally autofill supported form fields with saved answers. |
| Keep your search manageable | Track applications, stages, notes, deadlines, interviews, follow-ups, and expired listings. |

![Orbit's Applications board with fictional technical and sales roles organized by stage](docs/images/applications.png)

*The image shows fictional applications. Jobs entered manually without a confirmed employer posting are labeled Unverified.*

## Get started

Open a terminal in the project folder, the folder containing `package.json` and `requirements.txt`. Install **Node.js 24** and **Python 3.14**. The first setup needs internet access. Keep ports **3000** and **8010** available.

### Windows

```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
npm ci
if (-not (Test-Path .env)) { Copy-Item .env.example .env }
npm run build
.\start-orbit.cmd
```

If `python` does not select Python 3.14, use `py -3.14` in the first command.

### macOS or Linux

```bash
python3 -m venv .venv
.venv/bin/python -m pip install -r requirements.txt
npm ci
test -f .env || cp .env.example .env
npm run build
.venv/bin/python start_orbit.py
```

The launcher starts the web app and API, opens Orbit in your browser, and keeps both services running. Stop them with **Ctrl+C** in the terminal.

### Create your account

1. Open [Orbit](http://127.0.0.1:3000) and choose **Create account**.
2. Add an application manually, or go to **Technical jobs** or **Sales jobs** and refresh employer feeds.
3. Open **Profile & resumes** to upload a text-based PDF or DOCX, review the extracted information, and save your profile.
4. Open a job to review its requirements and resume recommendations.

To check the tracker without an employer account, add a sample application with the company `Example Labs`, title `Software Engineering Intern`, and description `Build a Python API and write SQL queries.` Save it and open **Applications**. This sample remains unverified and is not an employer listing.

## Daily startup

After setup, run one command from the project folder:

| Platform | Command |
| --- | --- |
| Windows | `.\start-orbit.cmd` |
| macOS or Linux | `.venv/bin/python start_orbit.py` |

If Orbit is already running, open [the existing workspace](http://127.0.0.1:3000). See [updating an installation](docs/DEVELOPMENT.md#updating-an-installation) after changing dependencies or configuration.

## Your job search flow

### 1. Find roles

Use **Technical jobs** or **Sales jobs**, set your role and location preferences, then choose **Refresh feeds**. Orbit checks configured public Greenhouse and Lever boards. Results are saved as employer feeds finish. The first search may take around five minutes or longer.

External job sites appear below the results. Orbit includes links to sites such as HiringCafe, Glassdoor, LinkedIn, SimplyHired, Workopolis, CareerBuilder, Upwork, Jobboom, Eluta, and CareerJet. You can search HiringCafe inside Orbit. Other external links open the site or a keyword search. Listings found on other sites are not automatically verified in Orbit.

Check the employer’s own posting for current availability and eligibility. The verified feed is limited to configured supported employer boards and may not include every opening.

### 2. Compare your resumes

Open a job and choose **Resume advice**. Orbit compares your original uploaded resumes with the job description, then shows evidence, missing keywords, and suggested improvements. It does not silently replace or save a rewritten resume.

### 3. Prepare application materials

Use **Cover letter** on a job page to create an editable draft from your saved profile or one original resume. Review its wording and facts, then copy it or download it as text.

Use **Autofill** under **Profile & resumes** to save repeat answers and custom fields. Choose labels that resemble the employer’s questions. Keep details such as location, ratings, availability, and work authorization up to date.

### 4. Review and apply

On hosted Orbit, **Apply** opens the employer’s application page in a new tab. The optional Chrome extension can fill supported fields after you open the extension and click **Start filling**. Review the destination, every answer, and any attached resume.

**Orbit does not submit applications.** Employers may save information as soon as a field is filled or a file is attached. NDA signatures, consent, and final submission stay with you.

### 5. Track what happens

After submitting on the employer’s site, return to Orbit and mark the job as **Applied**. Use the **Applications** board or **Applied jobs** to update stages, add notes, and record interviews or follow-ups. Applied roles stay in the applied section after a feed refresh. Closed or expired roles appear in **Expired**, with their history retained.

## How it works

```mermaid
flowchart LR
    applicant["Applicant"] --> web["Orbit web app"]
    web --> api["Orbit API"]
    api --> database[("Workspace database")]
    api --> feeds["Verified employer feeds"]
    feeds --> api
    api --> matches["Job matching and resume advice"]
    api --> letters["Cover letter draft"]
    web --> review["Application review"]
    review --> employer["Employer application page"]
```

The applicant uses Orbit to search employer feeds, review job matches and resume advice, and prepare a cover letter. Orbit stores workspace data in the configured database. The applicant reviews the employer form and controls submission.

## Privacy and what Orbit does

- Local installations use a local SQLite database by default. Hosted Orbit uses its configured private PostgreSQL database.
- Keep `.env`, `orbit.db`, uploaded resumes, and backups private. They can contain personal information.
- Job matches are estimates based on available resume evidence and job text. A score does not confirm that you meet an employer’s eligibility requirements.
- Hosted search uses keyword scoring to keep resource use low. Optional local semantic matching is available after downloading the model.
- Cloud resume assistance is optional and uses an external service only when selected. Review the data handling described in the [development guide](docs/DEVELOPMENT.md#models-and-data-boundaries).
- Employer listings can close or change after a check. Review the live employer posting before applying.

For backups and account recovery, see the [user guide](docs/USER_GUIDE.md).

## Troubleshooting

| Problem | What to try |
| --- | --- |
| A port is already in use | Reopen the running Orbit workspace, or stop the other program using port 3000 or 8010. |
| The page opens but sign-in fails | Check the [API and proxy](docs/DEVELOPMENT.md#check-the-connection), then use the same hostname throughout your session. |
| No jobs appear | Refresh employer feeds, check unavailable-board messages, and clear restrictive filters. The external-site directory can broaden your search. |
| Resume information is missing | Use a text-based PDF or DOCX and check the extracted fields in **Profile & resumes**. Scanned PDFs may need OCR first. |
| Apply is unavailable | Check the posting’s verification, URL, and whether hosted or desktop Apply is configured. See [Apply and review](docs/USER_GUIDE.md#apply-and-review). |
| A free hosted service is waking up | Wait for it to start, then reload once. Cold starts can temporarily delay the first visit. |

## Run checks

From the project folder, run the Python tests, build the hosted interface, and run the browser flow:

```powershell
.\.venv\Scripts\python.exe -m unittest discover -s tests
$env:ORBIT_TEST_PYTHON='.venv/Scripts/python.exe'
$env:NEXT_PUBLIC_ORBIT_HOSTED='1'
npm run build
npx playwright install chromium
npm run test:ui
Remove-Item Env:NEXT_PUBLIC_ORBIT_HOSTED
Remove-Item Env:ORBIT_TEST_PYTHON
```

The browser flow uses a temporary synthetic workspace and does not submit an application. See the [development guide](docs/DEVELOPMENT.md#run-the-tests) for browser setup and environment options.

## Optional local features

| Feature | Setup |
| --- | --- |
| Semantic matching | Run `.\.venv\Scripts\python.exe backend/model_setup.py` once, then restart Orbit. Without the model, local matching uses keyword and text overlap. |
| Desktop Apply | Install Chromium with `npx playwright install chromium`, set `ORBIT_LOCAL_APPLY=1` in your local `.env`, then restart. Review [what Apply can fill](docs/USER_GUIDE.md#apply-and-review). |

## More documentation

- [User guide](docs/USER_GUIDE.md) explains accounts, job discovery, resume recommendations, saved answers, cover letters, applications, the extension, and backups.
- [Development guide](docs/DEVELOPMENT.md) covers the project structure, configuration, data boundaries, testing, and hosting.
- [GitHub guide](docs/GITHUB.md) covers reviewing and publishing the repository.
- [City data attribution](public/india-locations.LICENSE.txt) explains the source and license for the India location selector.
