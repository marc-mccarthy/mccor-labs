# Dev environment

Created: 2026-12-15 · Updated: 2026-12-15

## Goal

A hosted dev copy of the site and its API at `dev.mccorlabs.com`, deployed from a `develop`
branch, behind a password. Feature PRs go to `develop`; a `develop` → `main` PR promotes to the
live site. After this ships, [app-subdomains.md](app-subdomains.md) runs.

The pattern comes from legacy-benefits-group (LBG): one Terraform root, a second state key
(`dev/terraform.tfstate`), a second 1Password item, and dev looks up the prod Route 53 zone
instead of creating one. This plan closes LBG's gaps:

- LBG's dev API is open. Here the API sits behind the same password.
- LBG's CI cannot rebuild an environment, because CI's role comes from the stack itself. Here the
  dev CI role lives in the bootstrap stack.
- LBG's zone, `www` and basic-auth logic are untested. Here each gets a test.

Owner decisions (2026-12-15): dev first, then live; password on the dev API too; the assistant
finishes the mail removal first; the assistant creates the "McCor Labs Dev" 1Password item.

## M0. Finish the hosted-mailboxes move

- [x] T1. Local guarded plan: exactly 46 destroys, guard passed.
- [x] T2. Merge B, PR #73 (merged 2026-12-15).
  - [x] ST1. Checks: "0 added, 0 changed, 46 destroyed"; instance terminated; no addresses, VPCs,
        health checks or snapshot policies; 7 alarms; relay user gone; SES DKIM `SUCCESS`; the owner
        confirmed the contact form arrives.
  - [x] ST2. Branch deleted locally and remotely; `main` pulled.
- [x] T3. Step 8: the 56 old snapshots were deleted on the owner's instruction (session
      glowsota-dc).
- [x] T4. Merge C, PR #74 (merged 2026-12-15, `cf188be`): empty allowlist, `random` provider
      dropped, lasting design moved to [README](../../README.md#mail), old plan deleted. The fields
      `MAILBOXES`, `INSTANCE_TYPE` and `MAIL_VOLUME_GB` are removed from 1Password.

## M1. Dev environment (branch `feat/dev-environment`)

### T1. Terraform root: one root, two environments

- [x] ST1. Variables in `infra/variables.tf`:
  - `ENV`: validated to `prod|dev` (today a tag only).
  - `ROUTE53_ZONE_NAME`: default `""`; required when ENV is dev; must be a parent of DOMAIN_NAME.
  - `MAIL_*`: empty defaults, enforced only when the zone is managed (the mail module rejects an
    empty MX or SPF include).
- [x] ST2. Locals in `infra/main.tf`: `manage_zone = has_domain && ROUTE53_ZONE_NAME == ""`;
      `zone_id` from `aws_route53_zone.this` or a new `data.aws_route53_zone.parent`; `hostnames`
      gets `www.` only when `manage_zone`; `branch = ENV == "dev" ? "develop" : "main"`.
- [x] ST3. Every `aws_route53_zone.this[0].zone_id` use (`main.tf`, `dns.tf`) becomes
      `local.zone_id`. The zone resource and CAA record are gated on `manage_zone`.
- [x] ST4. `module.mail` (renamed from `mailserver`) is gated on `manage_zone`. Dev's contact Lambda sends through
      prod's SES identity: ARN `arn:aws:ses:us-east-1:<account>:identity/<zone>`, from
      `website@<zone>`, to `<ADMIN_MAILBOX>@<zone>`. Prod values do not change.
- [x] ST5. The SNS alerts topic and its email subscription move from the mail module to
      `infra/alerts.tf` with `moved` blocks. The name stays `${NAME}-mail-alerts`, so prod sees a
      move with no replace. The bounce alarm takes the topic ARN as an input.
- [x] ST6. The evals role and its SSM parameter (`infra/evals.tf`) are prod-only.
- [x] ST7. OIDC trust in `infra/iam.tf` uses `refs/heads/${local.branch}`.
- [x] ST8. The kill-flag SSM path is built from the name:
      `/${var.name}/labs/should-this-be-ai/enabled` (`modules/lab_api/lab_iam.tf`). Prod NAME is
      `mccorlabs`, so prod's path does not change.
- [x] ST9. Tests: dev-mode `run` blocks in `infra/tests/dns.tftest.hcl` and `evals.tftest.hcl` (no
      zone resource, parent zone looked up, no `www`, no mail module, no evals role, trust on
      `develop`); `lab.tftest.hcl` asserts on the name-derived path; `mail.tftest.hcl` for
      the topic move.

### T2. `static_site` module: password on pages and API

- [x] ST1. Variables `BASIC_AUTH_USER` and `BASIC_AUTH_PASSWORD` in `infra/variables.tf`: both set
      or both empty; required when ENV is dev; password at least 16 characters.
- [x] ST1a. Input `basic_auth` (base64 of `user:pass`, or `""`). When set, `viewer_request.js.tftpl`
      returns 401 with `WWW-Authenticate: Basic` unless the header matches, before any redirect.
      For `/api/` paths it deletes the `authorization` header after the check and returns the
      request.
- [x] ST2. When `basic_auth` is set, a `dynamic function_association` attaches the function to the
      API behaviors. Prod gets no new association.
- [x] ST3. When `basic_auth` is set, the response headers policy adds
      `X-Robots-Tag: noindex, nofollow`.
- [x] ST4. Tests: `viewer_request.test.mjs` (no header 401, wrong header 401, right header passes,
      API header removed, auth off unchanged); `static_site.tftest.hcl` (association and header
      only when auth is set).

### T3. Bootstrap: a dev Terraform role CI can assume

- [x] ST1. `infra/bootstrap/iam.tf` adds `${NAME}-dev-github-terraform`, trusting only
      `refs/heads/develop`, with AdministratorAccess like prod's role.
- [ ] ST2. Laptop plan of bootstrap shows 2 adds (the dev role and its attachment), 3 tag-only
      updates already pending since commit ed53896 (Project `mccorlabs` to `mccor-labs`, plus `Env`),
      which no one applied, and the state bucket policy shown as known after apply because its
      policy document depends on the bucket; its content does not change. Apply only on the owner's
      OK.

### T4. CI

- [x] ST1. `scripts/resolve-env.sh` and `scripts/resolve-env.test.sh`: `main` gives `prod`,
      `app.env`, `terraform.tfstate`, `mccorlabs-github-terraform`; `develop` gives `dev`,
      `app.dev.env`, `dev/terraform.tfstate`, `mccorlabs-dev-github-terraform`; any other branch
      fails; a dispatch `env` input must match the branch.
- [x] ST2. `deploy.yml`: push triggers for `main` and `develop`, dispatch `env` input, a `resolve`
      job, the ancestor check on the resolved branch, the resolved env file for build and plan,
      `init -backend-config="key=<state_key>"`, the role from resolve, a concurrency group per branch.
- [x] ST3. Dev live checks: with the password, `/` returns 200 and the robots line is present;
      without it, `/` and `POST /api/feedback` return 401. Prod checks unchanged.
- [x] ST3a. The dev terraform job sets no `environment:`: the dev role trusts only the
      `refs/heads/develop` subject, and an environment would change the subject.
- [x] ST4. `terraform.yml` also runs `resolve-env.test.sh`, on changes to that script or
      `deploy.yml`; `eval.yml` unchanged; `ci.yml` already runs on PRs to any base.

### T5. Local tooling

- [x] ST1. `scripts/with-env.sh`: `APP_ENV` unset or `prod` uses `app.env`, `dev` uses
      `app.dev.env`, anything else exits 1; runs `op run`, then strips the AWS keys and every
      `TF_VAR_` setting (so a later Cloudflare token never reaches the build) and sets
      `NEXT_PUBLIC_SITE_URL`. Root `package.json` `dev` and `build` call it, so `APP_ENV=dev pnpm dev`
      works. `scripts/with-env.test.sh` covers it with a fake `op`.
- [x] ST2. `infra/deploy.sh` takes `APP_ENV`, picks the env file, passes
      `-backend-config=key=dev/terraform.tfstate` for dev, and lets `DELEGATION_SET_ID`,
      `ROUTE53_ZONE_NAME` and `BASIC_AUTH_*` be empty; `MAIL_*` and `NEXT_PUBLIC_GA_ID` may be empty
      only for dev, so prod keeps its guard on them.

### T6. 1Password and env files

- [ ] ST1. `app.env` gets `TF_VAR_ENV`, `TF_VAR_ROUTE53_ZONE_NAME`, `TF_VAR_BASIC_AUTH_USER` and
      `TF_VAR_BASIC_AUTH_PASSWORD`; the prod item gets `ENV=prod` and the other three empty.
- [ ] ST2. Create "McCor Labs Dev" in vault "McCor Labs" with `op`: prod fields copied; changed
      `NAME=mccorlabs-dev`, `ENV=dev`, `DOMAIN_NAME=dev.mccorlabs.com`,
      `ROUTE53_ZONE_NAME=mccorlabs.com`, `NEXT_PUBLIC_GA_ID` empty, `BASIC_AUTH_USER=dev`, a
      generated 24-character letters-and-digits `BASIC_AUTH_PASSWORD`; `DELEGATION_SET_ID`, `MAIL_SPF_INCLUDE` and
      `MAIL_VERIFY_TXT` empty; `MAIL_MX` and `MAIL_CNAMES` set to `{}`, because Terraform reads an
      empty map setting as a syntax error, and every key must exist for `op run`. Field names shown
      to the owner before writing, never values.
- [ ] ST3. `app.dev.env` has the same keys in the same order as `app.env`, pointing at the dev
      item. `scripts/app-env.test.sh` checks the keys match and the item names differ.

### T7. Docs (same commit as the code each describes)

- [ ] ST1. `README.md`: an "Environments" section; Deploying, Running locally and Layout updated;
      the stale Checks text fixed.
- [ ] ST2. `CLAUDE.md` repo fact: feature PRs target `develop`; `develop` → `main` promotes.
- [ ] ST3. `architecture-drift.md`: replace "no … environments" with a ruling for one root and two
      state keys.
- [x] ST4. `app-subdomains.md` covers the dev stack (Phase 1.2 PR B, 1.3 dev checks, Phase 4
      Route 53 removal, `dev` reserved). Written by the app-subdomains session, which owns that
      file: commits c7ea71f and 38e846f.

### T8. Rollout

- [ ] ST1. Tests for the changed files only; `terraform fmt`, `validate`, `tflint`.
- [ ] ST2. Laptop plan against prod state: the topic moves, no destroys or replaces.
- [ ] ST3. Bootstrap apply from the laptop, on the owner's OK.
- [ ] ST4. Create `develop` from `main` and push it. Nothing deploys yet.
- [ ] ST5. PR `feat/dev-environment` → `develop`, merged. CI builds dev from nothing and writes the
      `dev.mccorlabs.com` A/AAAA and ACM validation records into the existing zone. Nothing to do
      in Route 53 by hand.
- [ ] ST6. The owner confirms the dev alerts email subscription.
- [ ] ST7. Browser check on dev: password prompt, contact form sends, feedback posts. The lab
      switch starts off.
- [ ] ST8. PR `develop` → `main`; its prod plan shows no destroys; merged; live site unchanged.
- [ ] ST9. Delete the three `moved` blocks (`infra/main.tf`, `infra/alerts.tf`); they serve only
      ST8's prod apply. The next prod plan shows 0 changes.

## M2. App subdomains

- [ ] T1. Run [app-subdomains.md](app-subdomains.md) phase by phase, as updated in M1 T7.ST4. Owner
      steps inside it: the Cloudflare token (1.1), the Namecheap name-server switch and 48-hour
      wait (Phase 2), go-ahead at the point of no return (Phase 3). Phase 3 changes other repos;
      message each repo's live session before writing there.

## Rulings

- Ruling: keep `app.env` as the prod file and add `app.dev.env`, not a rename to `app.prod.env`
  (cost if wrong: a later rename across 6 references).
- Ruling: dev sends contact mail through prod's SES identity (cost if wrong: a `dev.` SES identity
  and DKIM records later).
- Ruling: the dev Terraform role is account admin, like prod's. A push to `develop` can change prod
  resources, and branch protection is unavailable on this private repo's plan ("Upgrade to GitHub
  Pro"). Only the owner pushes to `develop` (cost if wrong: a bad `develop` commit could damage
  prod).
- Ruling: dev's spend brake measures account-wide spend at 24 USD, like prod's (cost if wrong: dev
  Lambdas stop when prod spend alone crosses the line).
- Ruling: `www` exists only on the stack that owns the zone (cost if wrong: a later flag).
- Ruling: the dev password is rendered into the CloudFront function code, so anyone with read
  access to CloudFront or the Terraform state can see it. It guards a dev site, not data (cost if
  wrong: rotate the 1Password field and redeploy dev).
- Ruling: prod's viewer function gains the inert password branch, an in-place code update with no
  behaviour change, so one template serves both stacks (cost if wrong: none).
- Ruling: the module's `basic_auth` input is sensitive, so plan output hides the viewer function's
  code on both stacks; read code diffs with `terraform show -json` (cost if wrong: a reviewer misses
  a function change in CI logs).
- Ruling: deploys queue per branch, not per environment; each branch maps to exactly one
  environment and `resolve-env.sh` refuses any other branch, so the two are the same (cost if wrong:
  dev and prod Terraform runs overlap; separate state keys and locks keep that safe).
- Ruling: prod's live check now reads its `BASIC_AUTH_*` fields through 1Password after the sync, so
  a 1Password outage can turn a finished prod deploy red (cost if wrong: rerun the job).
- Ruling: the live check sends the dev password as a base64 `Authorization` header from a 0600 file,
  not a curl config, so any password character works (cost if wrong: none).
- Ruling: the `BASIC_AUTH_*` variables land in T2, where they are first used, not T1, because the
  lint hook rejects declared but unused variables (cost if wrong: none; one task later).
- Ruling: promotion PRs use `gh pr create --base develop|main`; the global `/merge-to-main` skill
  is unchanged unless the owner asks (cost if wrong: manual PR steps).

## Not proven

- That deleting the `authorization` header in the viewer function is enough for Lambda OAC. If
  dev's `POST /api/feedback` with the password fails at T8.ST7, fall back to an open dev API like
  LBG and tell the owner.
- That `op run` resolves an empty 1Password field to an empty value rather than failing. The prod
  item's `BASIC_AUTH_*` fields are empty, and the deploy job's live check reads them. The first
  prod plan or deploy after T6 settles it.
- That the browser resends basic-auth credentials on the site's `fetch` calls. Checked at T8.ST7.
