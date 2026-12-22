# Orbit | Job application tracker

Orbit helps students and new graduates in India decide which roles to pursue, prepare a resume for each opening and keep track of what happens after they apply. It runs on your computer with a Next.js interface, a FastAPI backend and a local SQLite database.

[First-time setup](#first-time-setup) · [Daily startup](#daily-startup) · [User guide](docs/USER_GUIDE.md) · [Configuration and tests](docs/DEVELOPMENT.md) · [Publishing to GitHub](docs/GITHUB.md)

## Problem statement

A student looking for both software internships and sales roles might find the same job on several boards, save a link that closes the next day and lose track of which resume went to which recruiter. A spreadsheet can record the link, but the student still has to check the opening, compare job requirements with their experience, repeat application answers and remember when to follow up.

Orbit brings those decisions into one workspace, from the first search through the final outcome.

| Job search problem | How Orbit helps |
| --- | --- |
| Old listings compete with live opportunities | Checks configured Greenhouse and Lever feeds, hides unconfirmed results and moves closed or overdue roles to **Expired** while retaining history. |
| Technical and sales searches need different criteria | Separates the two feeds and highlights up to seven early-career matches per category with fit scores, eligibility warnings and pay when disclosed. |
| Different resumes suit different roles | Compares original resumes with a job description and lists evidence, gaps and suggested edits. |
| Application forms repeat the same questions | Reuses saved answers on compatible forms when desktop autofill is enabled. The applicant reviews the form and handles consent, signatures and submission. |
| Follow-ups and attachments get lost | Tracks stages, notes, resume versions and interview dates, and suggests a follow-up after seven days without a response. |

![Orbit's Applications board with fictional technical and sales roles organized by stage](docs/images/applications.png)

*Example workspace with fictional applications. Manually entered jobs without a confirmed posting are labeled Unverified.*

## First-time setup

Start in the project root, the folder containing `package.json` and `requirements.txt`. If you downloaded a ZIP, extract it first. If you cloned the repository, open a terminal inside the clone.

Use **Node.js 24 with npm** and **Python 3.14** to match the Windows test environment. The initial installation needs internet access. Leave ports **3000** and **8010** free. The default setup needs no cloud API key, external database or browser extension.

### Windows PowerShell

Check that `node --version`, `npm --version` and `python --version` work. If Windows uses the Python launcher, substitute `py -3.14` for `python` in the first command.

```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
npm ci
if (-not (Test-Path .env)) { Copy-Item .env.example .env }
npm run build
.\start-orbit.cmd
```

### macOS or Linux

Use the same versions with `python3` and the Unix virtual environment path. These commands are provided for portability. The installation was tested on Windows.

```bash
python3 -m venv .venv
.venv/bin/python -m pip install -r requirements.txt
npm ci
test -f .env || cp .env.example .env
npm run build
.venv/bin/python start_orbit.py
```

### Sign in and check your first application

1. Wait for the launcher to open [Orbit on port 3000](http://127.0.0.1:3000). Leave the terminal running. The API creates the database tables at startup.
2. Choose **Create account**. Enter your email and a password of 10–200 characters. Hosted Orbit checks your email with a six-digit code first. A fresh installation has no preset account.
3. Try **Add application** with company `Example Labs`, role `Software Engineering Intern` and description `Build a Python API and write SQL queries.` Leave the URL blank and choose **Save application**.
4. Open **Applications**. The example should appear as **Saved** and remain there after a browser refresh. Manual records without verification stay out of the verified feed. This check requires no employer account or submission.
5. In **My resumes**, upload a text-based PDF or DOCX, review the extracted details and choose **Save profile & recalculate**. Open the saved role to review the original resume recommendations and suggested changes.
6. To find real openings, go to **Technical jobs** or **Sales jobs** and choose **Refresh feeds**. Open a match to check the employer's requirements and compare your resumes.

### Profile and custom autofill

Open **Profile & resumes** in the sidebar. Use **Profile** to edit your details, **Resume library** to upload or delete saved files, and **Autofill** to manage application answers.

Under **Custom autofill fields**, choose **Add field**, enter the question label as it appears on the form and your answer, then save. Use the remove button and save to delete a field. Matching text fields and exact dropdown options can use these answers. NDA and consent questions remain manual. Install the latest Orbit extension from a job’s Apply panel, sign in to Orbit, open the intended form and click **Start filling**.

Hosted users can choose **Forgot password?** to recover an account by email. See [account recovery](docs/USER_GUIDE.md#accounts-and-recovery) and [email configuration](docs/DEVELOPMENT.md#email-codes).

## Daily startup

After setup, run **one** command from the project root.

| Platform | Command |
| --- | --- |
| Windows | `.\start-orbit.cmd` or double-click `start-orbit.cmd` |
| macOS or Linux | `.venv/bin/python start_orbit.py` |

The launcher starts both servers, opens the browser and stops both when you press **Ctrl+C** in its terminal. If Orbit is already running, reopen [the existing workspace](http://127.0.0.1:3000). Rebuild with `npm run build` after frontend changes or a change to `API_ORIGIN`. See [updating an installation](docs/DEVELOPMENT.md#updating-an-installation) for dependency changes.

## Search and review resumes

The first search publishes results as employer feeds finish and may take around five minutes or longer. Discovery and profile updates use fast keyword scoring. The India state and city selector uses the [Countries States Cities Database](https://github.com/dr5hn/countries-states-cities-database). See [data attribution and license](public/india-locations.LICENSE.txt). Regenerate the dataset with `node scripts/build-india-locations.cjs`.

Choose **Set preferences** on Overview to prioritize roles, locations and experience level. Optional feedback on a match changes its recommendation order. Discovery preferences also accept additional Greenhouse and Lever board identifiers. The default lists include sources such as [Enterpret](https://job-boards.greenhouse.io/enterpret), [DevRev](https://job-boards.greenhouse.io/devrev), [Wayground](https://jobs.lever.co/Wayground) and [Hevo Data](https://jobs.lever.co/hevodata). Server configuration can override the defaults.

Visitors can explore the public interactive preview before signing in. Job details show a compact resume recommendation with a link to the full advice. Match explanations, posting check dates and extension installation steps are available in the workspace.

The overview guides new users through profile setup, resume upload and job discovery. The sidebar keeps daily workflows visible and groups secondary pages under **More tools**. Job listings show available pay, matching skills and deadlines. The external board directory is expandable below the results.

1. Choose **Technical jobs** or **Sales jobs**. **Refresh feeds** checks public employer listings through Greenhouse and Lever. The default list now includes Datadog, Druva, Everpure (the purestorage board), HackerRank, Anthropic, Sumo Logic, Paytm and JumpCloud. Use **Search other job boards** for 20 external sites. Expand **Browse 10 more sites** for boards that require you to paste the keywords yourself. Confirm the employer posting before using **Import URL**. External results stay separate from the verified feed.
2. Open a saved job and select **Resume advice**. Orbit ranks your original uploads against the job description and suggests changes you can make. Edit your chosen file and upload it in **Resume library** when ready.
3. In hosted Orbit, **Apply** opens the employer site in a new tab. For optional autofill, [install the Chrome extension](docs/USER_GUIDE.md#hosted-orbit) and keep Orbit signed in. Check the site and account, select the field groups, and optionally choose an uploaded resume. **Start filling** is the only action that writes to the form. Review any missing answers before submitting.

Use the eye button next to any password field to check the value. Each field starts masked and toggles independently.

### After you apply

Use **Mark as applied** in the job details after sending the form yourself. **Applied jobs** lists submitted roles by application date and includes later stages, even when the listing closes. **Technical jobs**, **Sales jobs** and fresh recommendations skip them after each refresh. The **Applications** board remains available for managing all active stages. Opening a listing alone never records a submission.

## Optional features

| Feature | How to enable it |
| --- | --- |
| Local semantic matching | Run `.\.venv\Scripts\python.exe backend/model_setup.py` once and restart. Without the download, Orbit uses keyword and text overlap. |
| Desktop **Apply** | Run `npx playwright install chromium`, set `ORBIT_LOCAL_APPLY=1` in your local `.env` and restart. Review [what gets filled](docs/USER_GUIDE.md#apply-and-review) first. |

**Orbit never submits an application.** An employer site can save data as soon as a field is filled or a file is attached. Check the destination, resume, answers and permissions before using Apply. NDA signatures and consent remain manual.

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

**Flow:** The applicant uses Orbit to search employer feeds, review job matches and resume advice, and prepare a cover letter. Orbit stores workspace data in the configured database. The applicant reviews the employer form and controls submission.

The interface uses React, TypeScript, Tailwind CSS and Recharts. SQLAlchemy stores account data, job history and documents. Optional MiniLM inference runs locally through ONNX Runtime. Read [how scores are calculated](docs/USER_GUIDE.md#understanding-the-scores) before interpreting a match as an eligibility decision.

## Troubleshooting

| Symptom | What to check |
| --- | --- |
| The launcher says a port is occupied | Open the existing workspace first. If another program owns port 3000 or 8010, free that port before launching. |
| The launcher asks for a build | Run `npm ci` on a fresh clone, then `npm run build` in the project root. |
| The page opens but sign-in fails | Check the [API and proxy](docs/DEVELOPMENT.md#check-the-connection). Use the same hostname throughout your session. |
| The feed is empty | Refresh the feeds, check board errors and remove restrictive filters. Only recently verified openings appear. |
| A resume has missing text or Apply is unavailable | See [resume checks and autofill limits](docs/USER_GUIDE.md#troubleshooting). |

Hosted Orbit retries temporary gateway errors on return visits in supported browsers. The first visit after a free server goes idle can take about a minute. Wait and reload once if the hosting provider shows an error before the app opens. The recovery worker stores no account data and never replays form submissions.

## Privacy and project documentation

### Verify the interface locally

Run the Python tests with the project virtual environment activated, then build the hosted interface and run the browser smoke test. The browser test uses a temporary synthetic workspace on port 18012 and does not submit applications.

```powershell
python -m unittest discover -s tests
$env:NEXT_PUBLIC_ORBIT_HOSTED='1'
npm run build
npx playwright install chromium
npm run test:ui
Remove-Item Env:NEXT_PUBLIC_ORBIT_HOSTED
```

Set `ORBIT_TEST_PYTHON` to a Python executable if needed. Set `ORBIT_TEST_CHROME` to a Chrome executable to use an existing installation. On macOS or Linux, export the build variable before building and unset it afterward. The smoke test covers onboarding, navigation, search, job details, secondary tools and mobile navigation.

Keep `.env`, `orbit.db`, uploaded files and exported backups private. The database and exports can contain readable personal information. Use the [backup instructions](docs/USER_GUIDE.md#backup-and-restore) before moving or updating an installation.

- [User guide](docs/USER_GUIDE.md) covers discovery, expired roles, resume comparison, saved answers, application review and backups.
- [Development guide](docs/DEVELOPMENT.md) covers the project structure, environment variables, hot reload, tests and hosting requirements.
- [GitHub checklist](docs/GITHUB.md) covers reviewing the source, connecting an empty remote and pushing the first branch.
