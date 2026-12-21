# Publish Orbit to GitHub

[README](../README.md) · [Run the tests](DEVELOPMENT.md#run-the-tests)

Use this checklist when publishing a local copy to a new repository. If you cloned Orbit and plan to contribute back, check your existing remote and use your normal branch and pull request workflow instead.

## 1. Review the source

Run the [test suite](DEVELOPMENT.md#run-the-tests) and open the README preview. Use the fictional screenshot in `docs/images/`. Keep screenshots of personal applications private.

Run `git status` from the root. If starting from a source ZIP with no Git history, initialize once with `git init -b main`. If the local project already has a commit, skip initialization and staging and review the tracked files.

```bash
git status --short
git ls-files
git check-ignore .env .local/sign-in.txt orbit.db .models/tokenizer.json
git ls-files --cached --ignored --exclude-standard
git remote -v
```

The ignore check should print all four paths. The second `git ls-files` command should print nothing. It detects tracked files that now match ignore rules. Review any results before publishing because adding a rule leaves previously tracked files in Git history. Check the author name and email on the commit with `git log -1 --format=fuller`.

The root [`.gitignore`](../.gitignore) covers the frontend, backend, tests and extension. Keep local secrets in `.env` and private files such as screenshots, browser sessions and renamed exports under `.local/`. Keep `.env.example` free of real credentials. Review unfamiliar files with `git check-ignore -v -- path/to/file` to see which rule applies.

For a new repository with no commits, stage and review the source first.

```bash
git add .env.example .gitattributes .gitignore AGENTS.md README.md app backend docs extension public tests
git add next.config.mjs package.json package-lock.json postcss.config.mjs requirements.txt start-orbit.cmd start_orbit.py tsconfig.json
git diff --cached --check
git diff --cached --stat
git diff --cached
```

Once the review is complete, run `git commit -m "Add Orbit job tracker and documentation"`. Check the commit with `git show --stat HEAD`. Choose a license deliberately if you want to grant reuse rights.

## 2. Connect an empty repository

Create an empty repository on GitHub with the visibility you intend. Leave README, license and ignore-file generation unchecked so the remote starts without a competing commit. Copy the repository's HTTPS URL.

When no `origin` exists, replace `YOUR-ACCOUNT` and `YOUR-REPOSITORY` in this example before running it.

```bash
git remote add origin https://github.com/YOUR-ACCOUNT/YOUR-REPOSITORY.git
git remote -v
```

If an origin is already configured, verify that it belongs to the intended repository. Avoid putting tokens in the URL.

## 3. Push and verify

When the destination, visibility and tracked files are correct, publish the branch.

```bash
git push -u origin main
git status -sb
```

Open the repository on GitHub. Check the rendered README, diagram, screenshot and guide links. For a final installation check, clone into a new folder and follow [first-time setup](../README.md#first-time-setup). Stop any existing local instance before launching the clone on the same ports.

To share a source-only ZIP from a reviewed commit, run `git archive --format=zip --prefix=orbit/ --output=orbit-source.zip HEAD`. This includes tracked files from that commit. Zipping the entire working directory can expose private data.
