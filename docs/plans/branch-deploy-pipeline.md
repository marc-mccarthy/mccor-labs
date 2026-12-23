# Branch and deploy pipeline

Created: 2026-12-23. Last update: 2026-12-23.

An audit of how mccor-labs moves code from a feature branch to dev and then to prod, and a design
for making that one pattern exact here and repeatable in the other deployed repos under `~/repos`.
Nothing in this file has been built yet. The design needs the owner's answers to the five decisions
below before any task starts.

How it was checked: eight read-only readers mapped the workflows, the live GitHub settings, the
Terraform code, the live AWS account, the live Cloudflare account, the Claude Code rules and hooks,
the sibling repos and current vendor docs. A second, separate pass then tried to refute each finding
and to test each fix against the code or the vendor docs. The findings on Claude Code hooks were
checked by hand, because two checkers stalled while reading `~/.claude`. Each finding below carries
its second-pass verdict. Nothing was changed in GitHub, AWS, Cloudflare or 1Password, and no
workflow was started.

## Decisions for the owner

Each has a recommendation. The tasks at the end assume the recommendations.

1. **How strict is `develop`?** Today it has no rules. Recommended: require a pull request and one
   required check on `develop`, and stop re-syncing `develop` to `main` after a release. The re-sync
   is not needed (finding M1), and it is the only thing a strict `develop` would block. The other
   choice keeps the re-sync and protects `develop` only against deletion and force push, which leaves
   direct pushes open and keeps the repeated test runs.
2. **GitHub Pro.** Rulesets and branch protection return HTTP 403 on private repos on the current
   plan. Recommended: upgrade if the private deployed repos (`medicarepro-crm-mcp-server`, and
   `legacy-benefits-mn` when it comes back) should have the same hard lock as the public ones.
   Without it they get a failing check that cannot block a merge, plus the Claude Code hook. The
   price was not confirmed from an official page.
3. **GitHub environments.** Recommended: not now. Once the AWS keys leave the vault CI reads
   (finding S1), environments add little for a single owner, and they change every OIDC subject,
   which needs a careful three-step rollout (finding B4). Revisit if a second person gets push access.
4. **Prompts from Claude Code.** `pr-size-guard.sh` asks the owner on every PR under 400 lines, and
   at least 9 of the last 15 merged PRs were under 400 by raw line count (the hook also leaves out
   docs, so its own count is higher). Recommended: stop asking on `develop` to `main` PRs,
   and turn the under-400 prompt into a note in the reply, so merges run without a prompt.
5. **Which file holds process rules.** Global rule 1 says a project `CLAUDE.md` holds repo facts
   only, yet `mccor-labs/CLAUDE.md` has a Process section that conflicts with the global rules on
   five points (finding C5). Recommended: move the branch flow into the global rules and hooks, keyed
   on one signal (the repo has `origin/develop`), and cut the conflicting lines from the project file.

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

| Id  | Finding                                                                                                                                                                                                                                                                                                                                                           | Verdict   | Severity             | Fix                                                                                                                                                                                            | Fix check                                                                                                                                                                                                                                             |
| --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------- | -------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S1  | The 1Password items that CI reads with `OP_SERVICE_ACCOUNT_TOKEN` also hold a long-lived AWS access key for an account-admin user (`app.env:1,3`, `app.dev.env:1,3`). 1Password limits a service account by vault, not by item, so that one GitHub secret reaches keys that skip every branch lock below. The service account's vault list was not read directly. | Confirmed | High                 | Move the two AWS fields to an item in a vault the service account cannot read, point lines 1 and 3 of both env files at it, then rotate the key.                                               | CI never reads those lines: `deploy.yml:104,168,265` filter to `NEXT_PUBLIC_`, `DOMAIN_NAME` and `TF_VAR_` lines. The laptop scripts read them as the signed-in user. `scripts/app-env.test.sh` still passes when both files hold the same reference. |
| S2  | `OP_SERVICE_ACCOUNT_TOKEN` is a repo-level secret, so a workflow on any branch in this repo can read it. Fork and Dependabot runs cannot.                                                                                                                                                                                                                         | Confirmed | Medium, low after S1 | Accept after S1 (decision 3).                                                                                                                                                                  | Hard fix is GitHub environments with branch rules, which changes the OIDC subjects (B4).                                                                                                                                                              |
| S3  | The dev publish role `mccorlabs-dev-github-deploy` trusts every branch (`infra/main.tf:33`, `StringLike refs/heads/*`), in code, in a test and live. It is left over from the old "any branch deploys dev" design. It can only write the dev site bucket and invalidate the dev distribution, and no current workflow lets another branch reach it.               | Confirmed | Low                  | Change the dev side to `StringEquals refs/heads/develop`, with the test at `infra/tests/evals.tftest.hcl:213-218` and the text at `infra/variables.tf:18` and `infra/bootstrap/outputs.tf:12`. | The last five dev deploys all presented exactly `refs/heads/develop`. The change is an in-place update, so the destroy guard passes.                                                                                                                  |
| S4  | Both CI Terraform roles are account admin in one AWS account, so a run on `develop` can change prod. The README already records this as accepted.                                                                                                                                                                                                                 | Confirmed | Low                  | Keep the accepted trade-off. Optional: an inline Deny on the dev role for the prod state key and the prod roles, which stops mistakes and not an attacker.                                     | Real separation needs a second AWS account for dev. The account is already an Organization of one, so that path exists.                                                                                                                               |
| S5  | Secret scanning, push protection and Dependabot alerts are off on a public repo.                                                                                                                                                                                                                                                                                  | Confirmed | Low                  | Turn on secret scanning, push protection and Dependabot alerts. Leave Dependabot security updates off.                                                                                         | Security updates always target the default branch, so they would open PRs into `main` that the branch check blocks. Alerts alone open no PRs.                                                                                                         |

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
- No long-lived AWS keys in any vault CI can read (S1).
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

| Repo                         | Host                    | Visibility | Today                                                   | Needed                                                     |
| ---------------------------- | ----------------------- | ---------- | ------------------------------------------------------- | ---------------------------------------------------------- |
| `mccor-labs`                 | AWS                     | public     | develop flow, half locked                               | T1 to T6                                                   |
| `sleeper-mcp-server`         | Cloudflare              | public     | any branch deploys dev                                  | T7, first                                                  |
| `mndex-mcp-server`           | Cloudflare              | public     | any branch deploys dev                                  | T7                                                         |
| `lit-and-found`              | Cloudflare and Supabase | public     | any branch deploys dev and runs dev database migrations | T7; the trigger change also limits migrations to `develop` |
| `medicarepro-crm-mcp-server` | Cloudflare              | private    | any branch deploys dev                                  | T7; rulesets need decision 2                               |
| `legacy-benefits-group`      | AWS                     | private    | stack torn down; has triggers, no enforcement           | T8, when revived                                           |
| `ourfamilywizard-mcp-server` | Cloudflare              | private    | manual deploy on purpose                                | none                                                       |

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

- T1. Remove the admin AWS keys from the vault CI reads (S1). Needs the owner in 1Password.
  - ST1. Owner creates the item in a vault the service account cannot read.
  - ST2. Point lines 1 and 3 of `app.env` and `app.dev.env` at it; run `scripts/app-env.test.sh`.
  - ST3. Owner rotates the key; run one laptop plan to prove the new reference.
- T2. Add the `gate` job and move path filters into job conditions (G4, R2).
  - ST1. `ci.yml`: drop `paths-ignore` from the PR trigger; add a changed-paths job.
  - ST2. Fold Terraform validate behind the same changed-paths job.
  - ST3. `gate` with `always()` that fails unless each needed job passed or was skipped on purpose.
  - ST4. Prove on a docs-only PR and an infra-only PR that `gate` reports.
- T3. Settings as code (G1, G2, G3, G6, G8).
  - ST1. `gh-repo-settings` in `dotfiles`, with tests and `--check`.
  - ST2. Export the live ruleset to `.github/settings/`; target `refs/heads/main`.
  - ST3. Add `ruleset-develop.json`; apply after T2 is on `develop`.
  - ST4. `gh-new-repo` calls the script.
- T4. Run tests once (R2, R3, C3). Only after T3 ST3 is live.
  - ST1. Remove the `ci` job from `deploy.yml`; limit `ci.yml` and `terraform.yml` to PRs into `develop`.
  - ST2. Private queue name for non-deploy branches.
  - ST3. Harden `branch-flow.yml` (G5).
- T5. Tighten AWS trust (S3, D2), with its test and text.
- T6. Claude Code (C1, C2, C3, C4, C6, C5), in `dotfiles`, each hook change with its tests.
  - ST1. `git-guard.sh`: push, `gh pr edit`, `--admin`, branch start point.
  - ST2. `/merge-to-main`: drop step 18 and the local end-to-end run.
  - ST3. `pr-size-guard.sh` per decision 4.
  - ST4. `/tidy` and the session-start base.
  - ST5. `mccor-labs/CLAUDE.md` per decision 5.
- T7. Cloudflare repos, `sleeper-mcp-server` first, then the others one at a time.
  - ST1. Trigger change, `develop` branch, `branch-flow.yml`, Dependabot target, manual-run guard.
  - ST2. Settings files and `gh-repo-settings`.
  - ST3. Docs in that repo; `~/repos/CLAUDE.md` CI bullet after the first one (C7).
- T8. `legacy-benefits-group`, only when the site is revived: turn off delete-on-merge, add the test
  job before deploy, fix the redeploy checkout, copy `branch-flow.yml` and the Dependabot target.
- T9. README: environments section, hotfix note, the way out of a stuck ruleset, security settings (S5).

## Rulings

- Ruling: `develop` is strict and the re-sync is dropped (cost if wrong: `develop` reads as behind `main` in GitHub, and one ruleset edit restores the old behaviour).
- Ruling: tests run on the PR into `develop` only (cost if wrong: a flaky end-to-end failure is seen once instead of twice before prod).
- Ruling: settings live as JSON in each repo and one script applies them (cost if wrong: drift is found only when `--check` is run, not continuously).
- Ruling: no GitHub environments for now (cost if wrong: the 1Password token stays readable from any branch in the repo, which matters once a second person can push).
- Ruling: no shared workflow repo (cost if wrong: a fix to the branch check is seven small commits).
- Ruling: `main` stays the default branch (cost if wrong: `gh pr create` without a base targets `main`, which the hook and the ruleset already refuse).
- Ruling: the admin role on the dev Terraform role is kept as the README already accepts (cost if wrong: a mistake on `develop` can change prod resources).
