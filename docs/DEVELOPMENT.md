# Developing and testing Orbit

[README](../README.md) · [User guide](USER_GUIDE.md) · [Publishing to GitHub](GITHUB.md)

Complete the dependency and environment steps in [first-time setup](../README.md#first-time-setup). Run commands from the project root. The examples below use PowerShell. On macOS or Linux, replace `.\.venv\Scripts\python.exe` with `.venv/bin/python`.

## Project structure

| Path | Responsibility |
| --- | --- |
| `app/` | Next.js App Router, workspace views, forms, charts, shared data types and API client |
| `next.config.mjs` | Routes browser requests under `/api/*` to FastAPI |
| `backend/main.py`, `backend/db.py` | Authentication, endpoints, session and account data, jobs, events and files |
| `backend/discovery.py`, `verification.py`, `service.py` | Public feeds, posting checks and refresh logic |
| `backend/resume.py`, `matching.py`, `comparison.py`, `tailoring.py`, `resume_layout.py` | Extraction, scoring, source selection, ranking and PDF layout |
| `backend/assistant.py`, `answers.py` | Drafts and reusable application answers |
| `backend/apply.py`, `apply.cjs` | Posting validation and local Playwright automation |
| `extension/` | Optional Chrome helper for manual transfers |
| `tests/` | API tests, synthetic data, browser workflows and form fixtures |
| `start_orbit.py`, `start-orbit.cmd` | Local launcher and Windows shortcut |

When changing the PDF template, increment `RENDER_VERSION` in `backend/tailoring.py` to avoid reusing a previously rendered file. Only generated versions support inline preview. Use synthetic profiles in tests. Keep real documents, private screenshots and downloaded extension bundles outside Git.

With a hosted build, run `node tests/recovery.cjs out` to simulate temporary gateway errors on a local server. It checks recovery from failed document and workspace requests and confirms that the service worker never caches account data or replays writes. The worker runs only for the hosted build and handles only root-page navigation. The first visit requires a successful page load before the browser can install it.

## Development servers

Stop the daily launcher first to free ports 8010 and 3000. Start two terminals in the same project directory.

**Terminal 1 — FastAPI**

```powershell
.\.venv\Scripts\python.exe -m uvicorn backend.main:app --host 127.0.0.1 --port 8010 --reload
```

**Terminal 2 — Next.js**

```powershell
npm run dev
```

Open [http://127.0.0.1:3000](http://127.0.0.1:3000). Stop each terminal with **Ctrl+C**. The `npm run api` and `npm test` shortcuts use the shell's `python`, so activate the virtual environment first if using those shortcuts. `npm start` starts only the production frontend and requires a build.

## Check the connection

Run these with both services active. Use `curl` on macOS or Linux.

```powershell
curl.exe -i http://127.0.0.1:8010/api/state
curl.exe -i http://127.0.0.1:3000/api/state
```

An unauthenticated request to each URL should return **401** with `Sign in to continue`. This confirms the API responds and the frontend can reach it. If only the first succeeds, check `API_ORIGIN` and rebuild the production frontend. If neither succeeds, check the API terminal for dependency, port or database errors.

## Configuration

Copy [.env.example](../.env.example) to `.env` once. Keep existing settings when upgrading. Restart after edits. Keep keys and database credentials on the server and out of Git.

| Variable | Local default | Purpose |
| --- | --- | --- |
| `DATABASE_URL` | `sqlite:///orbit.db` | Local SQLite file. An optional PostgreSQL connection uses `postgresql+psycopg://user:password@host:5432/orbit`. |
| `API_ORIGIN` | `http://127.0.0.1:8010` | FastAPI origin used by Next.js rewrites. Set it before `npm run build`. |
| `ORIGINS` | `http://127.0.0.1:3000,http://localhost:3000` | Comma-separated allowed browser origins. |
| `ALLOW_SIGNUP` | Local `1`, hosted `0` | Set to `1` to show **Create account** and allow new accounts. Set to `0` for an existing-account-only deployment. |
| `ORBIT_AUTH_URL` | Empty | Server-side Neon Auth base URL. Required for hosted registration and email recovery. |
| `SECURE_COOKIE` | `0` | Use `1` with HTTPS. Keep `0` on local HTTP. |
| `ORBIT_LOCAL_APPLY` | `0` | Set to `1` only on a personal desktop with Playwright Chromium installed. |
| `GREENHOUSE`, `LEVER` | Built-in board lists | Use comma-separated public board identifiers without spaces. Leave commented for defaults. An empty value disables that provider. |
| `LLM_API_KEY` | Empty | Optional private key for cloud assistance. |
| `LLM_MODEL` | `gpt-4.1-mini` | Model name sent to the configured service. |
| `LLM_URL` | `https://api.openai.com/v1/chat/completions` | Compatible chat completions endpoint. |

For a smaller feed, edit the two provider lines in `.env`, restart the API and choose **Refresh feeds**. These are example board identifiers. Openings change over time.

```dotenv
GREENHOUSE=stripe,rubrik,gitlab
LEVER=meesho,zeta,cred
```

### Models and data boundaries

- **Local matching** works without a model download. To add semantic similarity, run `.\.venv\Scripts\python.exe backend/model_setup.py`. It downloads the tokenizer and quantized ONNX weights for `Xenova/all-MiniLM-L6-v2` from Hugging Face into `.models/`. Restart the API.
- **Local drafts** use profile excerpts, retrieval, counts and templates. Cloud assistance requires a key and a per-use opt-in. The configured provider may receive resume text for classification or profile and job details for drafting. General cloud questions can include up to 30 listings. Review the provider before enabling it.
- **Desktop Apply** runs on the machine hosting the backend. Employer pages may store data before submission. See [Apply and review](USER_GUIDE.md#apply-and-review).
- **Account data** is scoped to its owner. Passwords use Argon2 and sessions use HTTP-only cookies with a seven-day expiry. Protect database files, stored resumes and exports separately.

## Run the tests

Use an isolated checkout for validation. The standard tests need no employer credentials, model weights or cloud keys.

### Dependencies, backend and frontend

```powershell
.\.venv\Scripts\python.exe -m pip check
.\.venv\Scripts\python.exe -m unittest discover -s tests
npx tsc --noEmit
npm run build
```

The Python tests use a temporary database and mocked feeds. They cover verification, expiry, saved answers, tailoring, backups, account isolation and application safeguards. A successful run ends with `OK`. The TypeScript check and production build should exit successfully.

### Browser and autofill

Install Chromium once. Start the built frontend in terminal 1 if it is not already running.

```powershell
npx playwright install chromium
npm start
```

With port 18011 free, run the following in terminal 2.

```powershell
node tests/autofill.cjs
node tests/browser.cjs
```

Expect `All autofill checks passed.` and `Isolated browser workflow passed`. The browser suite starts a separate local API on port 18011 and redirects test requests to it. It uses temporary files under `.local/`, synthetic resumes and mock forms to test discovery, comparison, PDF selection, stages, mobile layout and autofill without submitting real applications. Stop the test frontend with **Ctrl+C** when finished.

## Updating an installation

1. Stop Orbit and [back up your database](USER_GUIDE.md#backup-and-restore).
2. Update the source. Preserve `.env` and compare it with `.env.example` for new settings.
3. Run `npm ci` if the Node dependencies changed and `.\.venv\Scripts\python.exe -m pip install -r requirements.txt` for Python dependency changes. Refresh Chromium with `npx playwright install chromium` if Playwright changed.
4. Run `npm run build` and use the [daily launcher](../README.md#daily-startup).

## Hosting considerations

The Dockerfile builds a static Next.js export with `NEXT_PUBLIC_ORBIT_HOSTED=1` and runs one FastAPI process serving both the UI and API. Set the private PostgreSQL connection in `DATABASE_URL` and provide the exact HTTPS site origin through `RENDER_EXTERNAL_URL` or `ORBIT_PUBLIC_URL`. This mode requires TLS, disables local process launches, and serves a site-specific browser extension to signed-in users at `/api/extension`. The health endpoint is `/healthz`.

### Email codes

1. Enable [Neon Auth email OTP](https://neon.com/docs/auth/guides/plugins/email-otp) for the correct branch. Enable email sign-in and signup, choose OTP verification and add the exact HTTPS site origin to the trusted domains. For development with email, trust the first entry in `ORIGINS` too.
2. Set `ORBIT_AUTH_URL` in the service environment to the branch's full Auth base URL ending in `/auth`. Use a dedicated SMTP sender for sustained production traffic. The shared sender is for testing. Keep provider settings out of Git.
3. Set `ALLOW_SIGNUP=1` and redeploy. Check `GET /api/auth/options` for `emailCodes` and `allowSignup`. Disabling signup keeps reset available. Without a provider URL, hosted signup and reset are disabled and existing users can sign in. Desktop signup works offline.

Orbit uses the provider's sign-in OTP to verify inbox ownership even for existing Orbit accounts. Neon receives the address and code and can create an email identity. Passwords remain in Orbit as Argon2 hashes. No provider session goes to the browser. Orbit binds each request to an email, purpose and random ticket. Reset and registration requests return the same ticket format regardless of account existence. A successful reset revokes Orbit sessions.

Run one worker. Restarts discard pending tickets and in-memory rate limits. Codes last up to five minutes with five guesses. Requests are limited to one per address per minute, ten per client and 100 total per five minutes. Users share compute, storage and mail quotas. For multiple workers move tickets and limits to shared storage first.

The Python tests use a simulated mail transport. The hosted Chromium test also exercises verified signup, mismatched passwords, recovery and login using a synthetic inbox. For a delivery check, request a code for an account you control and check the inbox. Provider acceptance alone does not confirm delivery.

Build the hosted frontend. With port 18012 free, run `node tests/hosted_listing.cjs out` and then `node tests/hosted_apply.cjs out`. The first accepts an optional deployed frontend URL after `out`. The second runs Playwright Chromium with extension debugging in a disposable profile only. It triggers the packaged toolbar popup against local fixtures. It checks passive Apply navigation, deliberate activation, a separate third-party form, resume bytes, saved answers, existing values, sensitive fields and zero submissions. Neither suite needs a live account.

Pushing to GitHub shares source code. The working application needs a Next.js server, a persistent FastAPI process and a database. A static GitHub Pages site cannot run the backend.

For a separate Next.js server and API, use HTTPS, set `SECURE_COOKIE=1`, restrict `ORIGINS` and disable registration after provisioning. Keep `ORBIT_LOCAL_APPLY=0`. Set `API_ORIGIN` before building. Use one scheduler instance and include DejaVu fonts and any optional model files on the server. Review upload limits, access controls and backup protection before storing personal data.
