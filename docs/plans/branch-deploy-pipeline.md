# Branch and deploy pipeline

Created: 2026-12-23. Last update: 2026-12-23.

An audit of how mccor-labs moves code from a feature branch to dev and then to prod, and a design
for making that one pattern exact here and repeatable in the other deployed repos under `~/repos`.
The owner settled the five decisions below on 2026-12-23. Task T6 (the Claude Code layer) is built
first, because it sets how every later task is branched, tested and shipped.

How it was checked: eight read-only readers mapped the workflows, the live GitHub settings, the
Terraform code, the live AWS account, the live Cloudflare account, the Claude Code rules and hooks,
the sibling repos and current vendor docs. A second, separate pass then tried to refute each finding
and to test each fix against the code or the vendor docs. The findings on Claude Code hooks were
checked by hand, because two checkers stalled while reading `~/.claude`. Each finding below carries
its second-pass verdict. Nothing was changed in GitHub, AWS, Cloudflare or 1Password, and no
workflow was started.

## Decisions

1. **`develop` is strict, and the re-sync is dropped.** `develop` gets a ruleset that requires a
   pull request and one required check. Nothing is pushed back to `develop` after a release: the
   re-sync was never needed (finding M1).
2. **No GitHub Pro.** Rulesets return HTTP 403 on private repos on the Free plan, so the private
   deployed repos get the workflow check, which shows red but cannot block a merge, plus the Claude
   Code hook. The public repos get the full lock.
3. **No GitHub environments for now.** Once finding S1 is fixed,
   environments add little for a single owner, and they change the branch line in the token GitHub
   hands AWS, so every role trust would need rewriting (finding B4). Revisit if a second person gets
   push access.
4. **No prompts about PR size, and bigger batches.** `pr-size-guard.sh` notes the size of a small PR
   and never asks. The global rules now say to fix defects met during the work on the same branch,
   keep committing to the open branch, and ship only when the owner says so. The reason to batch is
   waiting time, not money: Actions is free on the four public repos, the three private repos used
   about 64 of 2,000 free minutes in December, and one full cycle here takes about 26 minutes.
5. **Process rules live in the global setup.** The branch model is read from the repo (it has
   `origin/develop` or it does not), `git-guard.sh` enforces it, `/merge-to-main` runs it, and a
   project `CLAUDE.md` holds repo facts only. `mccor-labs/CLAUDE.md` lost its Process, Deployment
   and Communication sections.

## The model

This is the environment-branch model: `develop` deploys dev, `main` deploys prod, and code moves one
way. It uses Git Flow's branch names but it is not Git Flow, which also has release and hotfix
branches. It is not trunk-based either, which has one long-lived branch.

```
feature branch --PR--> develop --deploy--> dev
                          |
                          +--PR (merge commit, develop only)--> main --deploy--> prod
```

The usual complaint about long-lived branches is that they drift apart. That cannot happen here,
because `main` never receives a commit of its own. Each merge commit on `main` has the same file
tree as the `develop` commit it merged (checked on five releases).

## What is correct today

| Area                         | What holds                                                                                                                                                                                               | Evidence                                                    |
| ---------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------- |
| Source branch lock on `main` | Only `develop` can merge into `main`. A ruleset with no bypass requires a PR, merge commits only, no force push, no deletion, and the check "Only develop merges into main".                             | Ruleset 30006381; `.github/workflows/branch-flow.yml:11-20` |
| Deploy triggers              | Only pushes to `main` and `develop` deploy. A feature branch push deploys nothing.                                                                                                                       | `.github/workflows/deploy.yml:3-8`                          |
| Branch to environment        | One script maps `main` to prod and `develop` to dev and refuses every other branch. A manual run cannot choose a different environment.                                                                  | `scripts/resolve-env.sh:7-19`                               |
| Redeploy guard               | A manual redeploy of a SHA is refused unless that SHA is on the deploy branch.                                                                                                                           | `deploy.yml:72-81`                                          |
| AWS Terraform roles          | The prod role trusts only `refs/heads/main` and the dev role only `refs/heads/develop`, in code and live. All prod role sessions in the last 90 days came from `main`.                                   | `infra/bootstrap/iam.tf:5,18-20`; CloudTrail                |
| Separate state               | Prod and dev use separate state keys and separate deploy queues.                                                                                                                                         | `resolve-env.sh`; `deploy.yml:20-22`                        |
| Destroy guard                | A plan that deletes anything off the allowlist stops before apply.                                                                                                                                       | `scripts/plan-guard.sh`; `deploy.yml:178-181`               |
| Workflow hygiene             | Every third-party action is pinned to a full commit SHA. Default token permissions are read-only. No `pull_request_target`.                                                                              | all five workflow files                                     |
| Dependabot                   | Version updates open against `develop`.                                                                                                                                                                  | `.github/dependabot.yml:5`                                  |
| Flow followed                | Every PR since the ruleset was made (#81 to #94) is feature to `develop` or `develop` to `main`. `main` and `develop` are level.                                                                         | `gh pr list`; `compare/main...develop` is 0 ahead, 0 behind |
| Claude Code guard            | `git-guard.sh` blocks `gh pr create` and `gh pr merge` into `main` unless the head is `develop`, and blocks squash or rebase on that merge. It switches on by itself when the repo has `origin/develop`. | `~/.claude/hooks/git-guard.sh:417-479`                      |
| Merge command                | `/merge-to-main` picks `develop` as base when `origin/develop` exists and runs the whole flow.                                                                                                           | `~/.claude/commands/merge-to-main.md:5-7`                   |
| Cloudflare isolation         | Five Worker pairs, `<repo>` and `<repo>-dev`. No dev Worker shares a KV, D1 or Durable Object namespace with prod. GitHub Actions is the only automatic deploy path.                                     | live Cloudflare account                                     |

## What should be fixed

Verdicts: **Confirmed** means the second pass reproduced it. **Partly** means the core held and a
detail was corrected; the text here is the corrected version. Severity is for one owner who is the
only person with push access.

### Security

| Id  | Finding                                                                                                                                                                                                                                                                                                                                             | Verdict   | Severity             | Fix                                                                                                                                                                                            | Fix check                                                                                                                                     |
| --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------- | -------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| S1  | A long-lived cloud credential sits where the CI secret can reach it. Detail was given to the owner in chat, because this repo is public.                                                                                                                                                                                                            | Confirmed | High                 | T1.                                                                                                                                                                                            | CI does not use that credential, so deploys are unaffected by the fix.                                                                        |
| S2  | `OP_SERVICE_ACCOUNT_TOKEN` is a repo-level secret, so a workflow on any branch in this repo can read it. Fork and Dependabot runs cannot.                                                                                                                                                                                                           | Confirmed | Medium, low after S1 | Accept after S1 (decision 3).                                                                                                                                                                  | Hard fix is GitHub environments with branch rules, which changes the OIDC subjects (B4).                                                      |
| S3  | The dev publish role `mccorlabs-dev-github-deploy` trusts every branch (`infra/main.tf:33`, `StringLike refs/heads/*`), in code, in a test and live. It is left over from the old "any branch deploys dev" design. It can only write the dev site bucket and invalidate the dev distribution, and no current workflow lets another branch reach it. | Confirmed | Low                  | Change the dev side to `StringEquals refs/heads/develop`, with the test at `infra/tests/evals.tftest.hcl:213-218` and the text at `infra/variables.tf:18` and `infra/bootstrap/outputs.tf:12`. | The last five dev deploys all presented exactly `refs/heads/develop`. The change is an in-place update, so the destroy guard passes.          |
| S4  | Both CI Terraform roles are account admin in one AWS account, so a run on `develop` can change prod. The README already records this as accepted.                                                                                                                                                                                                   | Confirmed | Low                  | Keep the accepted trade-off. Optional: an inline Deny on the dev role for the prod state key and the prod roles, which stops mistakes and not an attacker.                                     | Real separation needs a second AWS account for dev. The account is already an Organization of one, so that path exists.                       |
| S5  | Secret scanning, push protection and Dependabot alerts are off on a public repo.                                                                                                                                                                                                                                                                    | Confirmed | Low                  | Turn on secret scanning, push protection and Dependabot alerts. Leave Dependabot security updates off.                                                                                         | Security updates always target the default branch, so they would open PRs into `main` that the branch check blocks. Alerts alone open no PRs. |

### GitHub rules and settings

| Id  | Finding                                                                                                                                                                                                                                            | Verdict   | Severity              | Fix                                                                                                                  | Fix check                                                                                                                                                                                                                                                   |
| --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------- | --------------------- | -------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| G1  | No GitHub setting is stored as code for this repo: the ruleset, the merge settings, the Actions permissions and the OIDC subject format live only in GitHub. `dotfiles/thegoods/bin/gh-new-repo` does set merge settings on new repos.             | Partly    | Medium                | Ruleset and repo settings as JSON in each repo, applied by one script in `dotfiles` (see Target pipeline).           | The token `gh` holds already makes admin writes in `gh-new-repo:306`. Export with `jq '{name,target,enforcement,conditions,bypass_actors,rules}'` to drop read-only fields. Find the ruleset by name and update it, so a second run does not create a copy. |
| G2  | `gh-new-repo` sets squash only, merge commits off and delete branch on merge (`gh-new-repo:306-310`). A new repo made with it cannot merge into `main` under this ruleset, and would delete `develop` on the first release.                        | Confirmed | Medium                | Give `gh-new-repo` the same settings file the new script applies.                                                    | Both scripts on one repo would otherwise undo each other.                                                                                                                                                                                                   |
| G3  | `develop` has no rules. Direct push, force push and deletion all work.                                                                                                                                                                             | Confirmed | Low                   | Decision 1.                                                                                                          | See Target pipeline.                                                                                                                                                                                                                                        |
| G4  | The only required check anywhere is the branch check on `main`. A PR can merge with CI red or still running. PR #92 was merged at 22:10:10 while its end-to-end run finished at 22:13:32, and prod deployed. It passed afterwards.                 | Confirmed | Medium                | One always-running `gate` job, required on `develop`.                                                                | A workflow skipped by a path filter leaves a required check Pending and blocks the merge. A job skipped by `if` reports Success. So the path filters move from the workflow trigger into job conditions, behind a gate job that uses `always()`.            |
| G5  | The branch check can be passed by the PR it checks, if that PR edits `branch-flow.yml`. It also passes a fork PR whose branch is named `develop`. Only the owner can press merge in either case. Changing a PR's base does not leave a stale pass. | Partly    | Low                   | Add a check that the head repo is this repo, and add the `edited` event type. Accept and document the self-edit gap. | Do not switch to `pull_request_target`: GitHub blocks it by default on public repos since 2026-12-02, so the required check would never report and every release would hang.                                                                                |
| G6  | The ruleset targets the default branch by token, not `main` by name. If the default branch ever changed, the rules would move with it and leave `main` open.                                                                                       | Confirmed | Low                   | Target `refs/heads/main`. Keep `main` as the default branch.                                                         | Same branch as today, so no behaviour change.                                                                                                                                                                                                               |
| G7  | The ruleset on `main` has no bypass. If the branch check cannot run (runner label gone, Actions outage, a bad edit), nothing merges into `main` until the ruleset is edited by hand.                                                               | Confirmed | Low                   | Write the way out in the README. Do not add a bypass.                                                                | A bypass for the owner would make the rule optional for every agent session using the owner's token.                                                                                                                                                        |
| G8  | Turning on "delete branch on merge" would delete `develop` after each release while `develop` has no rule.                                                                                                                                         | Confirmed | Medium where it is on | Add a deletion rule on `develop` before ever turning it on.                                                          | It is on today in `legacy-benefits-mn` and `ourfamilywizard-mcp-server`.                                                                                                                                                                                    |

### Tests and builds that repeat

| Id  | Finding                                                                                                                                                                                                                                                                                                                                                                                                                                           | Verdict   | Severity | Fix                                                                                                                                                                                                 | Fix check                                                                                                                                                                                  |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------- | -------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| R1  | One change costs four runs of lint, types and unit tests (feature PR, push to `develop`, release PR, push to `main`), two end-to-end runs, two Terraform validate runs and six `next build` runs, because the end-to-end job builds twice (`ci.yml:87,92`). About 31 job-minutes and 21 to 26 minutes of waiting per release. The repo is public, so the cost is time, not money.                                                                 | Partly    | Low      | See R2.                                                                                                                                                                                             | Timings come from real runs.                                                                                                                                                               |
| R2  | Today the test run inside `deploy.yml` is the only enforced gate, so it cannot simply be removed. With a required `gate` on PRs into `develop` and "branch must be up to date", the tested tree is the tree that lands on `develop`, and `main` gets the same tree. Then: feature PR runs everything once; push to `develop` only builds and deploys dev; the release PR runs only the branch check; push to `main` only builds and deploys prod. | Confirmed | Medium   | Add `gate`, require it on `develop`, then remove the `ci` job from `deploy.yml` and limit `ci.yml` and `terraform.yml` to PRs into `develop`. Order matters: the ruleset first, the removal second. | The prod build cannot reuse the dev build, because the site URL and `NEXT_PUBLIC_` values are baked in per environment. Lost: a second end-to-end run that sometimes catches a flaky test. |
| R3  | A manual Deploy run started from a feature branch joins the dev queue and can displace a waiting dev deploy before it fails. It has never happened.                                                                                                                                                                                                                                                                                               | Confirmed | Low      | Give any branch other than `main` and `develop` its own queue name.                                                                                                                                 | The file already uses the same `format('noop-{0}', github.run_id)` pattern for tags.                                                                                                       |
| R4  | README line 314 says checks run "once each". They do not.                                                                                                                                                                                                                                                                                                                                                                                         | Partly    | Low      | Rewrite with R2.                                                                                                                                                                                    | Text only.                                                                                                                                                                                 |
| R5  | No Terraform plan is shown on a PR. The first real plan appears seconds before apply.                                                                                                                                                                                                                                                                                                                                                             | Confirmed | Low      | Not in this plan. A plan on PRs needs a new read-only role that any PR in the repo could use, and it reads state that holds secrets.                                                                | Worth doing only for the release PR, as a later change.                                                                                                                                    |

### Claude Code

These were checked by reading the files directly.

| Id  | Finding                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | Verdict   | Severity                         | Fix                                                                                                                                                                                                          |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------- | -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| C1  | `git-guard.sh` inspects only `gh pr create`, `gh pr merge` and local branch commands (`git-guard.sh:312-360`). It does not look at `git push` to `main` or `develop`, `gh api` merges, `gh pr edit --base main` or `--admin`. On public repos the ruleset still stops a push to `main`. On private repos nothing does.                                                                                                                                                                | Confirmed | Medium                           | In a repo with `origin/develop`: deny a direct `git push` to `main` or `develop`, deny `gh pr edit --base main` unless the head is `develop`, deny `--admin`, and ask on `gh api` calls to a merge endpoint. |
| C2  | Nothing makes a new branch start from `develop`. `guard_branch_create` blocks stacking and a second open branch, but accepts a branch cut from `main` (`git-guard.sh:395-414`). The harm is small: such a branch only carries merge commits `develop` lacks.                                                                                                                                                                                                                          | Confirmed | Low                              | In a develop-flow repo, deny a new branch unless it starts from `develop` or `origin/develop`.                                                                                                               |
| C3  | `/merge-to-main` does the whole flow, with stop points at steps 1, 2, 4, 5, 6, 7, 10, 11, 12, 13, 14, 17 and 18. Step 5 runs end-to-end tests locally that CI then runs again on the PR. Step 18 is the re-sync.                                                                                                                                                                                                                                                                      | Confirmed | Low                              | Drop the local end-to-end run once `gate` is required. Drop step 18 under decision 1.                                                                                                                        |
| C4  | `pr-size-guard.sh` asks on every PR under 400 lines (`pr-size-guard.sh:81-83`), including release PRs. Of the last 15 merged PRs, at least 9 were under 400 by raw line count.                                                                                                                                                                                                                                                                                                        | Confirmed | Medium for the "no prompts" goal | Decision 4.                                                                                                                                                                                                  |
| C5  | `mccor-labs/CLAUDE.md` has a Process section, against global rule 1. It conflicts with the global file on: pushing and merging without asking (global: only through `/merge-to-main` or when asked); a branch per issue (global rule 9: one shared `feat/<area>` branch); subagents for large tasks (global rule 14: only on mj-baton triggers); spec files (global rule 8: no spec files); and "not finished until merged to main" (global: commit without asking, push when asked). | Confirmed | Medium                           | Decision 5.                                                                                                                                                                                                  |
| C6  | `/tidy` lists `git branch --merged origin/main` as branches to delete, which includes `develop` (`tidy.md:14`). The session-start "Repo state" block compares branches to `origin/main` even in a develop-flow repo (`mandated-rules-reinject.sh:48-49`).                                                                                                                                                                                                                             | Confirmed | Low                              | Skip `main`, `master` and `develop` in `/tidy`. Use `origin/develop` as the base when it exists, as `git-guard.sh:368-376` already does.                                                                     |
| C7  | `~/repos/CLAUDE.md` tells new repos that any non-main branch deploys dev and feature PRs target `main`. That is the opposite of this design.                                                                                                                                                                                                                                                                                                                                          | Confirmed | Medium                           | Rewrite the CI bullet when the first Cloudflare repo moves over.                                                                                                                                             |

### Docs

| Id  | Finding                                                                                                                   | Fix                                                                                                                                                       |
| --- | ------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| D1  | README step 4 says the re-sync is needed so "the next round starts without conflicts". Conflicts cannot occur either way. | Rewrite with decision 1.                                                                                                                                  |
| D2  | Three strings still say dev trusts any branch (S3).                                                                       | Fix with S3.                                                                                                                                              |
| D3  | The README does not say that redeploying an older SHA also re-applies that SHA's Terraform.                               | Add a two-step hotfix note: redeploy the last good SHA only when `git diff <good>..origin/main -- infra/` is empty, then revert on `develop` and release. |

### Checked and found not to be problems

- **CI cancelling itself inside a deploy.** Refuted. The outer deploy queue holds a second run back
  until the first is done.
- **Squash and rebase allowed at repo level.** Real setting, no harm. Only a squash of `develop`
  into `main` would break the flow, and the ruleset forbids it.
- **The re-sync push starting no deploy.** Documented behaviour: the push changes no files and
  `deploy.yml` has a path filter.
- **The GitHub OIDC provider not being in Terraform.** True, harmless. Leave it.
- **`ourfamilywizard-mcp-server` deploying by hand.** On purpose. Leave it out of this design.

### Not verified

- Whether a strict ruleset on `develop` blocks the re-sync push. The docs say it would. Testing it
  means creating a ruleset. It does not matter if the re-sync is dropped.
- The exact OIDC subject string for a job that names an environment under the immutable format.
- Which vaults the CI service account can read, and the scopes of the Cloudflare tokens in 1Password.
- The GitHub plan name and the Pro price.
- Whether a deploy key can be a bypass actor on this account.

## Target pipeline

### Branches

- `main` is the default branch and holds what prod runs. It changes only through a PR from
  `develop`, merged with a merge commit.
- `develop` holds what dev runs. It changes only through a PR that passed `gate` and is up to date.
- A feature branch starts from `develop` and deploys nothing.
- No re-sync. `develop` will show as some commits behind `main`. Those are merge commits with no
  content of their own.
- Hotfix: revert on `develop`, release. To stop the bleeding first, redeploy the last good SHA (D3).

### What runs when

| Event                    | Runs                                                                                    | Why                           |
| ------------------------ | --------------------------------------------------------------------------------------- | ----------------------------- |
| PR into `develop`        | lint, types, unit, end-to-end, Terraform validate when infra paths changed, then `gate` | The only place code is tested |
| Push to `develop`        | build for dev, plan, destroy guard, apply, publish, verify                              | Tree already tested           |
| PR `develop` into `main` | the branch check only                                                                   | Same tree as `develop`        |
| Push to `main`           | build for prod, plan, destroy guard, apply, publish, verify                             | Same tree, prod values        |

### GitHub settings as code

Each repo carries its own settings, and one script applies them.

```
.github/settings/repo.json            merge methods, delete-branch-on-merge off, auto-merge off
.github/settings/ruleset-main.json    PR required, merge commit only, no force push, no deletion,
                                      required check "Only develop merges into main", no bypass,
                                      target refs/heads/main
.github/settings/ruleset-develop.json PR required, required check "gate", up to date,
                                      no force push, no deletion, no bypass
.github/settings/oidc-sub.json        AWS repos only: the immutable subject format
.github/workflows/branch-flow.yml     the 20-line check, copied unchanged
```

`dotfiles/thegoods/bin/gh-repo-settings <owner/repo>` applies them with `gh api`: update the repo,
update each ruleset found by name or create it, set the OIDC subject. With `--check` it prints the
difference between the files and the live settings and exits non-zero on drift. On a private repo
that answers 403 it says so and skips the rulesets. `gh-new-repo` calls the same script.

Order on any repo: land `branch-flow.yml` and the `gate` job first, then apply the rulesets. A
ruleset that requires a check no workflow reports blocks every merge.

### AWS repos

- Terraform roles stay in a small bootstrap root, trusted by exact branch (`StringEquals`).
- The publish role is trusted by exact branch too (S3).
- No long-lived cloud credential where a CI secret can reach it (S1).
- Copying the immutable subject setting to another repo changes that repo's token subject, so its
  role trust must be written for that form first.

### Cloudflare repos

Cloudflare has no GitHub sign-in for deploys, so an API token per environment is the lock.

- In `ci.yml`, change the push trigger from every branch to `[main, develop]`. The existing switch
  already sends anything that is not `main` to dev. This also ends the double run on branches with
  an open PR.
- Create `develop` from `main`. Add `branch-flow.yml`. Add `target-branch: develop` to Dependabot.
- Guard a manual run so it deploys only from `main` or `develop`.
- Optional: account-owned tokens limited to one Worker each, so the dev token cannot write the live
  Worker. D1 and KV permissions are not per Worker, so `mndex-mcp-server` cannot be split this way.
- Do not unify how each repo names its dev Worker. The three ways all work and the trigger change is
  the same one line in each.
- No shared workflow repo. It would have to be public, and the seven repos use two hosts and
  several test tools. One copied 20-line file drifts less than a shared deploy workflow would.

### Claude Code

One signal decides everything: the repo has `origin/develop`. Hooks enforce what must never break
(C1, C2), `/merge-to-main` does the flow (C3), and the prose in `~/repos/CLAUDE.md` describes it
(C7). A new repo needs no Claude Code setup beyond having a `develop` branch.

### Per-repo rollout

| Repo                         | Host                    | Visibility | Today                                                   | Needed                                                          |
| ---------------------------- | ----------------------- | ---------- | ------------------------------------------------------- | --------------------------------------------------------------- |
| `mccor-labs`                 | AWS                     | public     | develop flow, half locked                               | T1 to T6                                                        |
| `sleeper-mcp-server`         | Cloudflare              | public     | any branch deploys dev                                  | T7, first                                                       |
| `mndex-mcp-server`           | Cloudflare              | public     | any branch deploys dev                                  | T7                                                              |
| `lit-and-found`              | Cloudflare and Supabase | public     | any branch deploys dev and runs dev database migrations | T7; the trigger change also limits migrations to `develop`      |
| `medicarepro-crm-mcp-server` | Cloudflare              | private    | any branch deploys dev                                  | T7; no ruleset on the Free plan, so the check and the hook only |
| `legacy-benefits-group`      | AWS                     | private    | stack torn down; has triggers, no enforcement           | T8, when revived                                                |
| `ourfamilywizard-mcp-server` | Cloudflare              | private    | manual deploy on purpose                                | none                                                            |

## Approaches

1. **Strict `develop`, no re-sync, settings as JSON plus a script (chosen).** One test run per
   change, both branches locked, every setting in a file. Cost: `develop` shows as behind `main`,
   and docs-only PRs wait for a short `gate` run.
2. **Light `develop`, keep the re-sync.** Only deletion and force push are blocked on `develop`. No
   workflow restructuring. Cost: direct pushes stay open, tests still run four times, and CI still
   gates nothing before merge.
3. **Terraform GitHub provider for all repos.** Gives drift detection in one place. Cost: a state
   backend and an admin token for seven repos, which is more moving parts than a script.

## Tasks

- [ ] T1. Move the credential named in S1 out of reach of the CI secret.
  - [x] ST1. New item in a vault no repo CI token can read.
  - [x] ST2. The env files here and in `legacy-benefits-group` point at it; `scripts/app-env.test.sh` passes.
  - [ ] ST3. After this branch and the legacy branch are on `main`: delete the old fields from the four old items. Before that, laptop runs from `main` and `develop` still read them.
  - [ ] ST4. Owner's call: rotate the key. It was not rotated, because the places that use it outside these two repos are not all known.
- [ ] T2. Add the `gate` job and move path filters into job conditions (G4, R2). Built in commit `3f88909` as one file, then split on 2026-12-26 by when it runs: `.github/workflows/ci.yml` on pull requests and `.github/workflows/deploy.yml` on pushes. `terraform.yml` and `branch-flow.yml` are gone (they are jobs in `ci.yml`), so the findings above that name them describe the old layout.
  - [x] ST1. `ci.yml`: no workflow-level path filter; a `changes` job runs `scripts/changed-paths.sh`.
  - [x] ST2. The `terraform` job runs only when that job reports an infra change.
  - [x] ST3. `gate` with `always()` that fails unless each needed job passed or was skipped on purpose.
  - [ ] ST4. Prove on a docs-only PR and an infra-only PR that `gate` reports.
- [ ] T3. Settings as code (G1, G2, G3, G6, G8).
  - [ ] ST1. `gh-repo-settings` in `dotfiles`, with tests and `--check`.
  - [x] ST2. Export the live ruleset to `.github/settings/`; target `refs/heads/main`. Exported as `ruleset-main.json`; it still targets the default branch.
  - [x] ST3. Add `ruleset-develop.json`; apply after T2 is on `develop`. Applied on 2026-12-28, after `gate` first passed: pull requests only, `gate` required.
  - [ ] ST4. `gh-new-repo` calls the script.
- [ ] T4. Run tests once (R2, R3, C3).
  - [x] ST1. The deploy chain no longer reruns the tests (commit `3f88909`). This landed before T3 ST3, out of the planned order: until the `develop` ruleset requires `gate`, nothing stops a red or unfinished pull request from merging and deploying. Apply T3 ST3 as soon as this branch's pull request reports `gate`.
  - [ ] ST2. Private queue name for non-deploy branches.
  - [ ] ST3. Harden `branch-flow.yml` (G5).
- [x] T5. Tighten AWS trust (S3, D2), with its test and text.
- [ ] T6. Claude Code (C1, C2, C3, C4, C6, C5), in `dotfiles`, each hook change with its tests.
  - [x] ST1. `git-guard.sh`: direct push, commit on `main` or `develop`, branch start point, `--admin`.
  - [x] ST2. `/merge-to-main`: no re-sync, fix and continue, batch sweep, release pinned to the checked commit.
  - [x] ST3. `pr-size-guard.sh` per decision 4.
  - [x] ST4. `/tidy` and the session-start base.
  - [x] ST5. Global rules 4, 7, 8, 9 and 13, and `mccor-labs/CLAUDE.md` per decision 5.
  - [x] ST6. `git-guard.sh`: `gh pr edit --base main` and `gh api` merge calls.
  - [x] ST7. `gh-new-repo` allows merge commits and keeps merged branches.
  - [x] ST8. `wrapup-guard.sh`: a turn that committed without the wrap-up line is sent back once.
- [ ] T7. Cloudflare repos, `sleeper-mcp-server` first, then the others one at a time.
  - [x] ST1. Trigger change, `branch-flow.yml`, Dependabot target, manual-run guard and docs, committed on a local `ci/develop-flow` branch in `sleeper-mcp-server`, `mndex-mcp-server`, `lit-and-found` and `medicarepro-crm-mcp-server`.
  - [ ] ST2. Ship each branch, then create `develop` from `main` on the remote (`git push origin origin/main:refs/heads/develop`). Until then the repo has no `develop`, so nothing deploys dev.
  - [ ] ST3. Rulesets on the three public ones with `gh-repo-settings` (T3).
- [ ] T8. `legacy-benefits-group`, only when the site is revived: turn off delete-on-merge, add the test
      job before deploy, fix the redeploy checkout, copy `branch-flow.yml` and the Dependabot target.
- [ ] T9. README: environments section, hotfix note, the way out of a stuck ruleset, security settings (S5).
- [ ] T10. One 1Password layout in every app: `app.prod.env` and `app.dev.env`, items `<App> Prod` and `<App> Dev`, Password items with every field hidden.
  - [x] ST1. Items made and env files renamed on local branches in `mccor-labs`, `sleeper-mcp-server`, `mndex-mcp-server` and `medicarepro-crm-mcp-server`; the `lit-and-found` and `legacy-benefits-group` items rebuilt with hidden fields.
  - [ ] ST2. After each branch is on `main`: archive the old live item that `main` reads today (`McCor Labs`, `Sleeper MCP Server`, `MNdex MCP Server`, `MedicarePRO CRM MCP Server Marc` and `Marc Dev`), renaming it first, because `op run` picks at random between an archived and a live item of the same title.
  - [ ] ST3. The OurFamilyWizard server repo: not touched; its guard hook blocks agents there.
  - [ ] ST4. `daemon`: reads a plain `.env` and has no dev copy; needs the owner's call on what `Daemon Dev` holds.

## Rulings

- Ruling: `develop` is strict and the re-sync is dropped (cost if wrong: `develop` reads as behind `main` in GitHub, and one ruleset edit restores the old behaviour).
- Ruling: tests run on the PR into `develop` only (cost if wrong: a flaky end-to-end failure is seen once instead of twice before prod).
- Ruling: settings live as JSON in each repo and one script applies them (cost if wrong: drift is found only when `--check` is run, not continuously).
- Ruling: no GitHub environments for now (cost if wrong: the 1Password token stays readable from any branch in the repo, which matters once a second person can push).
- Ruling: no shared workflow repo (cost if wrong: a fix to the branch check is seven small commits).
- Ruling: `main` stays the default branch (cost if wrong: `gh pr create` without a base targets `main`, which the hook and the ruleset already refuse).
- Ruling: the admin role on the dev Terraform role is kept as the README already accepts (cost if wrong: a mistake on `develop` can change prod resources).
