const { chromium } = require('playwright');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const assert = require('node:assert/strict');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'orbit-apply-flow-'));
const origin = 'http://127.0.0.1:18012';
const server = spawn(process.env.ORBIT_TEST_PYTHON || 'python', ['-m', 'tests.hosted_fixture', dir, 'out'], { stdio: 'ignore' });
(async () => {
  let browser;
  try {
    let ready = false;
    for (let i = 0; i < 100; i++) {
      if (await fetch(origin + '/healthz').then(r => r.ok).catch(() => false)) { ready = true; break; }
      await new Promise(r => setTimeout(r, 200));
    }
    assert(ready, 'Fixture started');
    browser = await chromium.launch({ executablePath: process.env.ORBIT_TEST_CHROME || undefined, headless: true });
    const slow = await browser.newContext();
    const slowPage = await slow.newPage();
    let release;
    const delayed = new Promise(resolve => { release = resolve; });
    await slowPage.route('**/api/state', async route => { await delayed; await route.continue().catch(() => {}); });
    await slowPage.goto(origin);
    await slowPage.getByRole('heading', { name: 'Find your next role with a clearer plan.' }).waitFor();
    release();
    await slow.close();
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.goto(origin);
    await page.getByRole('heading', { name: 'Find your next role with a clearer plan.' }).waitFor();
    if (process.env.ORBIT_TEST_LANDING_SCREENSHOT) await page.screenshot({ path: process.env.ORBIT_TEST_LANDING_SCREENSHOT, fullPage: true });
    await page.getByRole('button', { name: 'Resume advice' }).click();
    await page.getByRole('heading', { name: 'Choose your strongest resume' }).waitFor();
    await page.getByRole('button', { name: 'Track', exact: true }).click();
    await page.getByRole('heading', { name: 'Keep applications organized' }).waitFor();
    await page.getByRole('button', { name: 'Sign in' }).first().click();
    await page.getByRole('heading', { name: 'Welcome back' }).waitFor();
    await page.getByRole('button', { name: /Back to Orbit/ }).click();
    await page.getByRole('button', { name: 'Create account' }).waitFor();
    await page.getByRole('button', { name: 'Create account' }).click();
    await page.getByRole('heading', { name: 'Create your account' }).waitFor();
    await page.getByRole('button', { name: /Back to Orbit/ }).click();
    const login = await context.request.post(origin + '/api/auth/login', { headers: { 'X-Orbit': '1', Origin: origin }, data: { email: 'test@example.org', password: 'fixture-password' } });
    assert(login.ok(), 'Fixture login');
    await page.goto(origin);
    await page.getByRole('heading', { name: 'Set up your job search' }).waitFor();
    await page.getByRole('button', { name: 'Set preferences' }).click();
    await page.getByLabel('Preferred roles').selectOption('sales');
    await page.getByLabel('State or territory').selectOption({ label: 'Maharashtra' });
    await page.getByLabel('City', { exact: true }).selectOption({ label: 'Pune' });
    await page.getByRole('button', { name: 'Add location' }).click();
    await page.getByLabel('State or territory').selectOption('remote');
    await page.getByRole('button', { name: 'Add location' }).click();
    await page.getByText('Add employer job boards').click();
    await page.getByLabel('Greenhouse identifiers').fill('exampleboard');
    await page.getByRole('button', { name: 'Save preferences' }).click();
    await page.getByText('Discovery preferences saved').waitFor();
    await page.reload();
    assert.equal(await page.getByLabel('Preferred roles').inputValue(), 'sales');
    await page.getByRole('button', { name: 'Remove Pune, Maharashtra, India' }).waitFor();
    await page.getByRole('button', { name: 'Remove Remote' }).waitFor();
    const answers = await context.request.post(origin + '/api/autofill', {
      headers: { 'X-Orbit': '1', Origin: origin }, data: { cgpa: '8.5' },
    });
    assert(answers.ok(), 'Save application answers');
    await page.reload();
    assert.equal(await page.getByLabel('Preferred roles').inputValue(), 'sales');
    await page.getByRole('link', { name: 'Overview' }).click();
    if (process.env.ORBIT_TEST_SCREENSHOT) await page.screenshot({ path: process.env.ORBIT_TEST_SCREENSHOT, fullPage: true });
    await page.getByRole('button', { name: /Upload a resume/ }).click();
    await page.getByRole('heading', { name: 'Resume library' }).first().waitFor();
    await page.locator('input[type=file]').first().setInputFiles(path.join(dir, 'sample-resume.pdf'));
    await page.getByText('sample-resume.pdf', { exact: false }).first().waitFor();
    await page.getByText('Resumes saved to library').waitFor();
    await page.getByRole('link', { name: 'Profile', exact: true }).click();
    await page.getByRole('heading', { name: 'Candidate profile' }).waitFor();
    await page.locator('input[type=file]').first().setInputFiles(path.join(dir, 'sample-resume.pdf'));
    await page.getByText('Resume details are ready to review.', { exact: false }).waitFor();
    assert.equal(await page.locator('.reviewNotice').count() > 0, true);
    await page.getByLabel('name', { exact: true }).fill('Test Person');
    await page.getByLabel('State or territory').selectOption({ label: 'Karnataka' });
    await page.getByLabel('City', { exact: true }).selectOption({ label: 'Bengaluru' });
    await page.getByRole('button', { name: /Save profile/ }).click();
    await page.getByText('Profile saved. Your matches are being updated.').waitFor();
    await page.getByRole('link', { name: 'Technical jobs' }).click();
    await page.getByText('Software Engineering Intern', { exact: true }).first().waitFor();
    await page.getByPlaceholder('Search jobs or companies').fill('nothing-matches');
    await page.getByText('No jobs match these filters').waitFor();
    await page.getByRole('button', { name: 'Clear filters' }).click();
    await page.getByText('Software Engineering Intern', { exact: true }).first().waitFor();
    await page.getByRole('button', { name: /Filters/ }).click();
    await page.getByLabel('Location', { exact: true }).selectOption({ label: 'Bengaluru, India' });
    await page.getByRole('button', { name: 'Remove Bengaluru, India' }).waitFor();
    await page.getByRole('button', { name: 'Remove Bengaluru, India' }).click();
    await page.getByRole('button', { name: /Filters/ }).click();
    await page.getByLabel('Board keywords').waitFor();
    for (const site of ['HiringCafe', 'Glassdoor', 'LinkedIn', 'Wellfound']) {
      await page.getByRole('link', { name: site, exact: true }).waitFor();
    }
    for (const site of ['SimplyHired', 'Welcome to the Jungle', 'Workopolis', 'CareerBuilder', 'My Job Hunter', 'Upwork', 'Jobboom', 'Eluta', 'CareerJet']) {
      await page.getByRole('link', { name: site, exact: true }).waitFor();
    }
    await page.route('**/api/external/hiringcafe/search', route => route.fulfill({
      json: [{ id: 'abcdefgh1234', title: 'External Engineer', company: 'Example',
        url: 'https://hiringcafe.com/job/example-abcdefgh1234', meta: ['Pune, India'] }],
    }));
    await page.getByRole('button', { name: 'Search HiringCafe' }).click();
    await page.getByText('External Engineer · Example').waitFor();
    await page.getByText('Software Engineering Intern', { exact: true }).first().click();
    await page.getByText('Build and test Python and SQL services.', { exact: false }).first().waitFor();
    await page.getByRole('button', { name: 'Create cover letter' }).click();
    const letter = page.getByLabel('Edit your cover letter');
    await letter.waitFor();
    assert.match(await letter.inputValue(), /Software Engineering Intern/);
    await letter.fill('Edited cover letter for review.');
    const download = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Download text' }).click();
    assert.match((await download).suggestedFilename(), /cover-letter-.*\.txt$/);
    await page.getByRole('button', { name: 'Review advice' }).waitFor();
    await page.getByRole('button', { name: 'Review advice' }).click();
    await page.getByText('Download original', { exact: true }).first().waitFor();
    await page.getByText('How to install and use the extension').click();
    await page.getByText(/Select the folder containing manifest.json/).waitFor();
    await page.getByRole('link', { name: 'Match', exact: true }).click();
    await page.getByRole('button', { name: 'Not helpful' }).click();
    await page.getByRole('button', { name: 'Clear feedback' }).waitFor();
    await page.getByRole('button', { name: 'Clear feedback' }).click();
    await page.getByRole('button', { name: 'More tools' }).click();
    await page.getByRole('link', { name: 'Analytics' }).click();
    await page.getByRole('heading', { name: 'Analytics' }).first().waitFor();
    await page.getByRole('link', { name: 'Calendar' }).click();
    await page.getByRole('heading', { name: 'Calendar' }).first().waitFor();
    for (const [route, heading] of [
      ['profile', 'My resumes'], ['resumes', 'Resume library'], ['autofill', 'Autofill'],
      ['technical-jobs', 'Technical jobs'], ['sales-jobs', 'Sales jobs'],
      ['applications', 'Applications'], ['applied-jobs', 'Applied jobs'],
      ['expired', 'Expired'], ['calendar', 'Calendar'], ['analytics', 'Analytics'],
      ['activity', 'Activity'], ['settings', 'Settings'],
      ['discovery', 'Discovery preferences'],
    ]) {
      await page.goto(origin + '/' + route + '/');
      await page.getByRole('heading', { name: heading, exact: true }).first().waitFor();
      if (route === 'autofill') {
        await page.getByLabel('Country of residence').selectOption({ label: 'India' });
      }
    }
    await page.goto(origin + '/analytics/');
    await page.getByRole('heading', { name: 'Your insights start with an application' }).waitFor();
    const mobile = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true });
    await mobile.addCookies(await context.cookies());
    const small = await mobile.newPage();
    small.on('pageerror', e => errors.push(e.message));
    await small.goto(origin);
    await small.getByRole('button', { name: 'Menu' }).click();
    await small.getByRole('link', { name: 'Sales jobs' }).click();
    await small.getByText('No verified sales roles yet').waitFor();
    await small.goto(origin + '/job?job=1');
    await small.locator('.mobileApplyBar').getByRole('link', { name: 'Apply' }).waitFor();
    for (let i = 0; i < 16; i++) {
      const response = await context.request.post(origin + '/api/jobs/0', {
        headers: { 'X-Orbit': '1', Origin: origin },
        data: { title: 'Applied role ' + i, company: 'Example ' + i,
          url: 'https://example.org/roles/' + i, status: 'Applied' },
      });
      assert(response.ok(), 'Create synthetic application');
    }
    await page.goto(origin + '/applied-jobs/');
    await page.getByText('Showing 1–12 of 16').first().waitFor();
    await page.getByRole('button', { name: 'Next', exact: true }).first().click();
    await page.getByText('Showing 13–16 of 16').first().waitFor();
    await page.getByLabel('Application stage').selectOption('Interview');
    await page.getByRole('button', { name: 'Clear selection' }).click();
    await page.getByPlaceholder('Search jobs or companies').fill('Applied role 15');
    await page.getByText('Applied role 15', { exact: true }).click();
    await page.waitForURL(/\/job\/?\?job=/);
    await page.goBack();
    await page.waitForURL(/\/applied-jobs\//);
    await page.waitForFunction(() => document.querySelector('input[placeholder="Search jobs or companies"]')?.value === 'Applied role 15');
    assert.equal(await page.getByPlaceholder('Search jobs or companies').inputValue(), 'Applied role 15');
    await page.getByText('Applied role 15', { exact: true }).waitFor();
    await page.getByPlaceholder('Search jobs or companies').fill('');
    await page.goto(origin + '/applications/');
    await page.getByRole('button', { name: /Show more/ }).first().waitFor();
    await page.getByRole('button', { name: /Show more/ }).first().click();
    assert.deepEqual(errors, [], 'No browser runtime errors');
    console.log('Product flow passed: onboarding, resume navigation, job search, directory, details, tools, calendar, mobile empty state.');
  } finally { if (browser) await browser.close(); server.kill(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
