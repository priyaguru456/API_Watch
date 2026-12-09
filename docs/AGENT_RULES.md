# Agent Standing Rules

These rules apply to all work on the `local/ultra-hardening` branch and any local hardening tasks in this repository:

1. **LOCAL ONLY**:
   - Never run `git push`, `git remote add`, `git remote set-url`, `gh` (GitHub CLI), `npm publish`, `docker push`, or any deploy or cloud command.
   - Never open pull requests.
   - Never contact third-party services with real credentials.
2. **Branch & Git Hygiene**:
   - Work on the local branch `local/ultra-hardening` (created from current `HEAD` if missing).
   - Local commits are allowed: use conventional commit messages, one logical change per commit.
   - Never force-reset, rebase, delete branches, or run `git clean` on tracked work.
3. **Data & Service Isolation**:
   - Never touch real or production data.
   - Use dedicated dev, test, and audit databases.
   - Use a dedicated Redis instance on host port `6380` with the key prefix `apiwatch:` (never use another project's Redis on port `6379`).
4. **Scope & Dependencies**:
   - Stay inside the current step's scope. No unrelated refactors.
   - State the reason for every new dependency and avoid packages that send telemetry.
5. **Verification Before Commit**:
   - Before each commit, run lint and the relevant tests and show the results.
   - Never claim something works unless you ran it in this session.
6. **Rule Conflicts**:
   - If any command would break a rule, skip it and inform the user.
