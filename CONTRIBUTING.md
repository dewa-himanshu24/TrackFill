# Contributing

## Workflow

1. Branch from `main`, one branch per milestone or change: `m1-tracker`, `fix/duplicate-save`.
2. Commit in small logical units with [Conventional Commits](https://www.conventionalcommits.org/): `feat:`, `fix:`, `test:`, `chore:`, `docs:`, `refactor:`. The `commit-msg` hook checks this.
3. Run `pnpm check` before opening a PR; it is what CI runs.
4. Open a PR whose title is a Conventional Commit (it becomes the squash-merge message).
5. `main` is protected: changes land only through reviewed PRs with green CI.

## PR checklist

- [ ] `pnpm check` passes locally.
- [ ] New behaviour has tests; bug fixes start with a failing test.
- [ ] [docs/planning/review-checklist.md](docs/planning/review-checklist.md) gone through; exceptions explained in the PR.
- [ ] Docs and ADRs updated for any decision; `CLAUDE.md` still matches how the repo works.
- [ ] No secrets, personal data or real user data in code, fixtures, logs or screenshots.
- [ ] Every new screen has loading, empty and error states.

## Git hooks

Installed by `pnpm install` (lefthook):

- pre-commit: `gitleaks` blocks secrets (install with `brew install gitleaks`), Prettier checks staged files.
- commit-msg: commitlint.

## Repository settings to turn on in GitHub

These can't be set from the repo; enable them under Settings:

- **Branch protection on `main`** (Settings → Branches → Add rule, or Rulesets): require a pull request before merging, require status checks to pass (`Typecheck, lint, test, build`, `Secret scan`, `conventional-title`), require branches to be up to date, block force pushes and deletions.
- **Dependabot alerts and security updates** (Settings → Code security). Version updates are configured in `.github/dependabot.yml`.
- **Secret scanning and push protection** (Settings → Code security).
- **Actions permissions**: allow only actions pinned to a full commit SHA, and set the default `GITHUB_TOKEN` permission to read-only.
