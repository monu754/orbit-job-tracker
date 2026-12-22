# Using Orbit

[Setup and startup](../README.md) · [Configuration](DEVELOPMENT.md) · [Apply and review](#apply-and-review) · [Backup and restore](#backup-and-restore)

## Accounts and recovery

On a hosted installation, choose **Create account**, enter your email and select **Send verification code**. Keep the tab open. Enter the six-digit code and choose a password of 10–200 characters. Orbit creates your workspace only after verification.

To recover an existing account, select **Forgot password?**, enter the account email and choose **Send reset code**. Enter the code in the same tab and confirm your new password. Changing the password signs out existing sessions. Sign in again to access the same workspace.

The email may describe the code as a sign-in code. Never share it. Check spam if the message is missing. After one minute you can request another code. Only the latest request works. A code expires after five minutes or five failed guesses. If you refresh the page, start again. Ignore unexpected codes. Requesting one does not change your password.

Local desktop installs without an email provider use direct signup and have no email recovery option.

## Build your profile

Saving a new profile starts the first search if no scan has completed. The first search may take around five minutes or longer when a feed is slow. Results appear as individual feeds finish. Choose a state and city in the profile or discovery preferences, or use **Other location** for a location outside the list.

Open **My resumes** and select one or more text-based PDF or DOCX files. Each file can be up to 8 MB. Use OCR on image scans before upload. Review the first readable file and choose **Save profile & recalculate** only when you want to replace the active profile. The other uploads remain available for comparison. Check names, links, dates, degree, skills, bullet breaks and section headings.

In **My resumes**, keep the source files you want to compare, such as an engineering resume and a sales resume. Review the active profile before using it for matching or autofill. Uploading another version does not make its contact details the source of your application answers.

## Find and track jobs

Use **Overview → Set preferences** to prioritize technical or sales roles, locations and experience levels. Preferred locations and roles boost recommendation order. Early career limits the Overview recommendations. Other roles remain available in the job lists.

Under **Discovery preferences**, optionally add up to five public board identifiers per provider. For example, the company part of a Greenhouse or Lever board URL is its identifier. Save, then choose **Refresh saved feeds**. Supported discovery focuses on India roles. Global defaults can be changed with `GREENHOUSE` and `LEVER` in the server configuration.

On a job’s **Match** tab, mark a recommendation helpful or not helpful if you wish. Helpful roles move up in recommendation order. Not helpful roles are removed from Overview recommendations and move down in the default job sort. Clear feedback to restore normal ranking.

1. Open **Technical jobs** or **Sales jobs** and choose **Refresh feeds**. The app searches configured public Greenhouse and Lever boards for relevant India openings. Configure comma-separated board names with `GREENHOUSE` and `LEVER` in `.env`. Restart after changing settings. Pay stays undisclosed when the employer gives no figure.
2. Edit **Board keywords** to search HiringCafe, Glassdoor, LinkedIn, Indeed, Naukri, Foundit, Shine, TimesJobs, Google Careers or Amazon Jobs. For Wellfound, Internshala, Cutshort, YC Startups, Unstop, Freshersworld, Apna, Weekday, Hirist or iimjobs, choose **Copy**, expand **Browse 10 more sites** and paste the keywords on the site. Some sites reset filters or require sign-in. Use **Import URL** with the employer link. Enter the description and details manually for unsupported sites. Only supported employer feeds can verify an opening automatically.
3. Bookmark a job to move it into Applications. Open it to change stages, use Edit for dates, recruiter, pay and notes, or log responses in History. Stage changes only update your records. They never submit anything. Calendar suggests a follow-up seven days after an application without a recorded response. Notifications are in-app. Find closed postings in **Expired**.
4. Open a role and choose **Resume advice** to compare original uploads and review suggested edits. Record the file actually used in the application.

## Applied jobs

After submitting on an employer site, open the role and select **Mark as applied**, or choose **Applied** in the status menu. Orbit records the application date and removes the role from fresh Technical and Sales results. Use **Applied jobs** to search those records, sort by application date, and filter by category or stage. An interview, rejection, expired posting or reopened listing does not put the application back in the fresh feed.

**Apply** only opens the listing in hosted Orbit. Closing the employer tab or starting autofill does not prove that you sent an application.

## Search, verification and history

Each role appears in one category. Titles containing sales, business development, account executive, presales and solutions engineering usually go to Sales. Other relevant engineering and technical titles go to Technical. For hybrids use **Edit → Job category**. The Overview tabs show up to seven new early-career matches per category. The main sections include verified roles at other experience levels. Check eligibility warnings and use the years filter. **Applications** has separate Technical and Sales filters as well as a combined board. The CSV export respects the selected category.

| Status | Search and Apply behavior |
| --- | --- |
| Verified | Listed in the employer's public hiring feed or confirmed by its posting endpoint within six hours, with a posting ID, HTTPS destination and description. Eligible for discovery. |
| Closed | Missing from a successful feed refresh, explicitly closed or returned as unavailable by the employer. Hidden. |
| Expired | The saved deadline or detected employer expiry has passed. Date-only deadlines use India time. Hidden. |
| Stale or Unverified | No recent confirmation, failed feed, changed vacancy details or unsupported link. Hidden. |
| Flagged | Potentially risky posting detected by the content checks. Hidden. |


Search and Overview recommendations use verified roles. The tracker retains saved applications, manual records, notes and past stages. New manual entries default to Saved. Find them under **Applications**, then choose **Check posting**. For supported links use **Edit → Import** to retrieve the employer’s title, company, location, URL and description.

Leave the app running with automatic discovery enabled to renew checks shortly before the six-hour window ends. If results are empty, refresh the feeds and check unavailable board names. A posting may close between scans. Deadlines written in unusual formats, employer hiring freezes and eligibility rules cannot always be detected. Verify the original employer page. Before desktop autofill Orbit requests the individual posting again and stops on missing, changed or unconfirmed details. A listing's availability does not guarantee personal eligibility.

### What happens when a role closes

Choose **Refresh feeds** in Technical jobs, Sales jobs or Expired. The **Expired** section collects jobs removed from a successfully refreshed board and jobs past their deadline. It includes previously saved applications. Active lists and the Applications board exclude these jobs. Open an expired record to review notes, the original stage, dates and attachment history. Existing interview and follow-up reminders are preserved. Filter by Technical or Sales to narrow the archive.

A failed feed check hides affected openings from recommendations until the next successful check. It does not establish a closure. An opening already marked closed stays in Expired during an outage. A reopened, verified posting can return to the active lists with its previous stage. User-entered deadlines are preserved when they differ from the feed. Use **Edit** to correct a personal deadline.

## Understanding the scores

Discovery and profile updates use keyword similarity for faster results. Resume comparisons can use the optional local MiniLM model.

**Job match** estimates how well an opening fits your active profile. When the optional MiniLM model is available, Orbit compares chunks of the posting with resume evidence locally.

| Factor | Points |
| --- | ---: |
| Keyword coverage | 30 |
| Keyword similarity in discovery | 30 |
| Junior suitability | 20 |
| Location | 10 |
| Role preference | 10 |

If no keywords are recognized, the keyword component receives 15 points. Without the model, keyword coverage also supplies the similarity component. Scores of 85 and above are Excellent, 70–84 Strong, 50–69 Moderate and below 50 Low. Recommendations also consider early-career titles, warnings, compensation disclosure and posting activity.

**Resume fit** compares your source documents for one job. It uses 60% keyword coverage and 40% text similarity, or only similarity when no terms are recognized. Word overlap substitutes for MiniLM when the model is absent. A missing keyword may be an alternative tool or an optional requirement. Check the listing before adding evidence you can substantiate.

Neither score predicts a hiring decision. Check graduation dates, work authorization, location and eligibility on the employer page.

## Choosing a resume

Open a job with a description and choose **Resume advice**. Orbit compares your original uploads and ranks them by relevance. Review each file’s matching evidence, missing requirements and suggested changes.

Choose **Use this resume** to select an original for the application. Edit the file yourself and upload the revised version in **Resume library** if you want to use it. Orbit does not generate a new PDF.

## Apply and review

### Hosted Orbit

**Apply** and **Open listing** open the employer page in a new tab. Neither button starts autofill. The Chrome extension also works on forms you open outside Orbit.

1. Sign in to Orbit in your regular desktop Chrome profile. Under a verified job, click **Download Orbit for Chrome · v4.2**. Extract the ZIP to a folder you will keep. To update an existing unpacked extension, replace its files in the same folder and click **Reload** on its card in Chrome Extensions. Refresh any form tab before starting work if it still has the previous version active.
2. Visit `chrome://extensions`, disable older versions of Orbit, enable Developer mode, choose **Load unpacked** and select the folder containing `manifest.json`. Pin **Orbit · Review & Fill** from Chrome’s Extensions menu.
3. Save your contact details and application answers in **My resumes**. Use Resume advice to compare original files before selecting an attachment.
4. Open a form on an HTTPS site you trust. Click the Orbit toolbar icon and check the site and account. Clear any groups you want to skip. Education and work includes CGPA and coding ratings. Job answers includes availability and eligibility. Select a resume by number only if you want to share it. **No attachment** is the default. **Copy phone** and **Copy email** put only that value on the system clipboard.
5. Choose **Start filling**. Orbit fills recognized empty fields once on the active page. Review the results and complete remaining questions manually. On a new page or later form step, open Orbit and choose **Start filling** again.

The extension never submits. Websites may save fields or files immediately. Only use it where permitted. Existing values, consent, signatures and NDA acknowledgments stay manual. Password and verification screens, embedded forms, browser settings and unusual controls may be unsupported. Open an embedded form directly if the site provides a link. If Chrome blocks access to your session, keep a signed-in Orbit tab open in the same browser profile and retry.

For split Indian phone fields, save the number with +91 or save India and ten national digits. Orbit checks the calling code before entering the national number. If the code is ambiguous or a custom dropdown cannot be confirmed, inspect both fields manually. Type-ahead menus and controls inside frames vary by site.

### Local Orbit

**Desktop autofill is optional and disabled by default.** On your own computer, run `npx playwright install chromium`, set `ORBIT_LOCAL_APPLY=1` in `.env` and restart Orbit. Leave it disabled on hosted servers. Greenhouse, Lever and selected employer sites are supported. Forms and redirect paths can change.

### Save repeat answers

In **My resumes → Saved answers**, enter your CGPA or GPA and select a 10-, 5- or 4-point scale. Enter your current Codeforces and CodeChef ratings as whole numbers. You can also save “Unrated” or “N/A” for text fields. Use **Current employer** for your present employer only. Choose **Save answers**. To stop using an answer, clear it or choose **Answer manually**, then save again.

Orbit's desktop Apply button fills compatible empty fields. It skips questions that ask for a different scale, a maximum rating or a missing answer. A bare GPA question with no scale is left for review unless you saved a 4-point grade. Orbit does not convert grades or supply a numeric rating for an unrated profile. Check **Saved answers** in job details before starting autofill. The optional extension remains limited to basic contact and resume fields.

In **My resumes → Application autofill**, save your school, degree, most recent employer and title, country of residence, India work authorization and sponsorship answers, start quarter and deadline response. Update time-sensitive answers whenever your plans change. The two panels save independently. These settings are private to the account and kept separate from resume matching and cloud assistant prompts. Backups contain the settings.

### Review the employer form

Open a verified listing and review its requirements and **Saved answers**. Change or remove the attachment before pressing **Apply**. Choose an original resume or no attachment. Apply opens a local Chromium window and fills recognized blank fields. Only use where permitted. The employer site may save information immediately. Keep the window open, review every field and attachment and submit personally. If a separate form is hidden on the same page, open it within one minute. Authentication, verification, unsupported forms, restricted sites and remaining questions require manual action.

The job panel shows autofill progress and a summary of the most recent attempt for up to ten minutes. Orbit reads back the fields after filling. The confirmation count reflects visible form state and selected attachments. It cannot guarantee employer acceptance. Orbit logs a preparation event and never marks the job applied automatically.

### Rubrik-specific questions

**Rubrik** uses the employer's Greenhouse form. Orbit checks the board, posting number, careers path and job ID before enabling Apply. It can fill a past internship when your saved internship title and employer appear together in your profile. In **Saved answers → Rubrik only**, you can save previous Rubrik employment or contract history. The onsite availability answer applies only to Rubrik's January–May 2027 winter internship (posting 8166537). It is independent of the full-time start quarter. NDA signatures, privacy acknowledgments and consent always require manual review.

## Local Chrome extension

For a locally running Orbit, load the repository’s **extension** folder in Chrome. The hosted ZIP instead uses the exact Orbit site that produced it. Both variants use the same **Start filling** workflow. Only the configured Orbit site has a persistent host permission. Form access uses Chrome’s active tab grant. The extension has no background worker, automatic content scripts or saved profile cache.

## Backup and restore

Use **Settings** to export application data as CSV or JSON, or download a ZIP with resume files. Check the selected category before exporting CSV. Treat these files as private. A workspace backup can include saved answers and contact details.

For a complete backup with the default SQLite configuration, stop both services with **Ctrl+C** and copy `orbit.db` to protected storage outside the repository. To restore, stop both services, preserve a copy of the current database, replace `orbit.db` with the backed-up database and start Orbit again. Use database-native backups for PostgreSQL. The ZIP export is for accessing your records and documents. The database copy is the restore path.

## Cover letters

Open a job and find **Cover letter**. Choose your saved profile or an original resume, optionally enter a recipient, and select **Create cover letter**. The draft uses the job title, company, description and supported skills from the selected source. Edit the text, then copy it or download a text file. Review the wording and facts before using it. Drafts are kept only on the current page and are never submitted automatically.

## Location selectors

In Profile and the application editor, choose a state or territory and then a city. Remote and Other location are available for locations outside the India city list. In Discovery preferences, add multiple locations using the same selectors. Job filters offer a dropdown of locations present in the current results and allow multiple selections. Country of residence in autofill uses a country dropdown.

## Managing a growing application list

**Applied jobs** supports role and stage filters, search and sorting. Lists show 12 jobs per page with Previous and Next controls. The **Applications** board shows up to five cards per stage initially. Use Show more to expand a stage or switch to List & filters for a paginated view.

## External job sites

The Technical and Sales pages include links for SimplyHired, Welcome to the Jungle, Workopolis, CareerBuilder, My Job Hunter, Upwork, Jobboom, Eluta and CareerJet. **Search pages** opens a Google site-specific search using the current board keywords. Some sites focus on Canada, freelance work or other regions. Indexed results can be incomplete or outdated.

Use **Search HiringCafe** to query its public connector inside Orbit. Choose India or Worldwide. Results show the location supplied by HiringCafe. **Review and save** opens the application editor with the returned description and link. Saved external listings remain unverified until an employer posting is independently supported and checked. Search results do not enter the verified fresh feed automatically.

CareerJet’s publisher API requires an approved account and has restrictions on building a separate job database. Other directory links do not provide automatic listing ingestion in Orbit.

Technical and Sales jobs both show **Search other job boards** with links to HiringCafe, Glassdoor, LinkedIn, Indeed and other sites. Change the keywords to update supported search links. Browse links open the site's directory and may require pasting the copied keywords. These external searches are not automatically verified Orbit listings. Check the employer's posting before importing it.

## Hosted memory usage

The hosted container uses keyword matching and resume comparison. Local installations can still use the optional MiniLM model. Hosted discovery processes one account scan at a time, with up to two employer feeds fetched concurrently. Results appear as feeds finish. The service keeps at most two recently fetched boards in its hosted cache.

If Render restarts the service for exceeding its memory limit again, check the service's memory chart and logs around the restart. Large employer responses and simultaneous workspace requests can still increase memory use. A larger instance may be needed if the measured workload exceeds the plan limit.

## Troubleshooting

- **Resume parsing** — Check the extracted text in **My resumes**. Use conventional headings such as Experience, Education, Skills and Projects. Keep one bullet per statement and run OCR on scans.
- **Missing Apply button** — Check the listing's verification, supported URL, saved profile and local Apply configuration. Recheck the posting after an outage. Use the employer's own form when the site is unsupported.
- **Unfilled fields** — Check saved answer scales, wording, visibility and whether the field already contains text. Login prompts, verification challenges, NDA signatures and consent require your own review.
- **Unexpectedly empty search** — Check feed errors, category and filters. Manual records remain under **Applications**. Check **Expired** for past deadlines and confirmed closures.
