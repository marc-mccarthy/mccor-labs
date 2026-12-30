# Website on AWS

All Terraform. The static site costs almost nothing to run. Two stacks:

- **`infra/bootstrap`** holds what must outlive everything else: the state bucket, the GitHub Actions Terraform roles (one for `main`, one for `develop`) and the budget alert. You apply it by hand from your laptop: once at setup, and again whenever it changes.
- **`infra`** is the main stack: the site at `example.com` and `www.example.com`, and the mail DNS records for that domain. Mailboxes live at a hosted mail provider; the site sends its own mail through SES. A merge to `main` applies it through GitHub Actions. The same stack also runs as a password-protected dev copy at `dev.example.com`, from the `develop` branch (see [Environments](#environments)). With an empty `domain_name` it deploys only the site, on its CloudFront domain.

```
Browser ──> Cloudflare DNS ──> CloudFront ──> S3   (website files)
```

## Where this goes

Put all of it in your website's git repo. Commit the `.terraform.lock.hcl` files;
they are not secret. The `.gitignore` already keeps state files, plan files and
`*_override.tf` out too.

## Layout

```
infra/
  deploy.sh                      <- laptop plan | apply | publish for the main stack
  publish-guard.sh               <- vets the build output before publish uploads it
  destroy-allowlist.txt          <- resources CI's plan guard lets a plan delete or replace
  backend.tf                     <- S3 state backend for the main stack
  main.tf, dns.tf, iam.tf, alerts.tf, evals.tf, variables.tf, outputs.tf
  bootstrap/                     <- applied by hand from the laptop: state bucket, CI roles (main and develop), budget; tests/ for the CI roles
  modules/                       <- static_site, certificate, lab_api, mail (mail DNS, SES identity, bounce alarm)
                                    (static_site, certificate, lab_api and mail carry their own tests/)
  tests/                         <- root Terraform tests (dns, evals) and publish-guard.sh tests
app/
  web/                   <- the real site (Next.js static export)
  api/                   <- the Lambda functions behind /api/* and /status, the weekly digest, plus lab evals
scripts/                 <- plan-guard.sh (CI's plan guard), resolve-env.sh (branch to environment), with-env.sh (APP_ENV settings for pnpm deploy:local and pnpm build), changed-paths.sh (which CI jobs a change needs), their tests, app-env.test.sh (keeps app.prod.env and app.dev.env in step), and the reference-capture helpers
docs/                    <- site copy drafts, plans, findings, future notes
.github/workflows/       <- ci.yml (pull requests: branch check, tests, Terraform checks, the gate), deploy.yml (pushes: main to prod, develop to dev), eval.yml (lab evals)
.mise.toml               <- pinned tool versions
lefthook.yml             <- git hooks (pre-commit, pre-push)
app.prod.env, app.dev.env     <- prod and dev settings: op:// references into 1Password, and nothing else
```

## Cost

| Piece              | Cost                                                       |
| ------------------ | ---------------------------------------------------------- |
| Domain             | whatever your registrar charges you yearly                 |
| Cloudflare zone    | $0 (Free plan)                                             |
| HTTPS certificates | $0                                                         |
| S3 + CloudFront    | pennies at low traffic                                     |
| Mailboxes          | whatever your hosted mail provider charges; nothing on AWS |
| Budget alerts      | $0                                                         |

The domain is the only fixed cost.

## Mail

Team mailboxes live at Purelymail ($10 a year for the whole account). Mailboxes are created there,
not in Terraform; Terraform owns only the mail DNS records, built from the `MAIL_*` settings, so
changing provider is a settings change. Migadu was the runner-up; it caps sending at 20 messages a
day. AWS has no mailbox product.

- SPF is `v=spf1 include:<MAIL_SPF_INCLUDE> include:amazonses.com -all`. SPF and
  `MAIL_VERIFY_TXT` are separate TXT records at the apex.
- A `_dmarc` entry in `MAIL_CNAMES` uses the provider's DMARC policy, which today is
  `p=reject`. Without it the module publishes `p=quarantine` with reports to the admin mailbox. A
  CNAME cannot share a name with a TXT, so switching replaces the record.
- The site's own mail (contact form, digest) goes through SES. SES signs it with the domain key, so
  it passes under `p=reject`.

## One-time setup

**You need:** Terraform 1.16+, AWS CLI v2, the 1Password CLI
(`op`), signed in, bash (macOS/Linux, or WSL / Git Bash on Windows), and an AWS
account on the **Paid** plan (the Free plan closes the account after six months).

### 1. AWS access keys

`deploy.sh` takes AWS credentials only from 1Password, never from AWS profiles.
`AWS_ACCESS_KEY_ID` and `AWS_SECRET_ACCESS_KEY` in `app.prod.env` and `app.dev.env` point at the
`AWS Credentials` item in the `Secrets` vault (fields `secret_id` and `secret_key`), which no CI
token can read; CI signs in to AWS
through its own roles and never uses these keys. `AWS_REGION` points at the `McCor Labs Prod` item in
the `McCor Labs` vault. Any `AWS_PROFILE` in
your shell is ignored. For commands you run by hand, define `r`. Run `op signin`, then check:

```bash
r() { op run --no-masking --env-file=app.prod.env -- env -u AWS_PROFILE "$@"; }
r aws sts get-caller-identity
```

### 2. Fill in your settings

Settings live in 1Password, in the `McCor Labs` vault under the `McCor Labs Prod` item that `app.prod.env` points at. Fill in its fields there: `NAME`, `AWS_REGION`, `DOMAIN_NAME`, `ALERT_EMAIL`, `ADMIN_MAILBOX` (the mailbox that receives the contact form, e.g. `marcm`; create it at the mail provider), `MAIL_MX` (a Terraform map of mail host to MX priority, e.g. `{ "mx.example.net" = 50 }`), `MAIL_SPF_INCLUDE` (the mail provider's SPF include), `MAIL_CNAMES` (a Terraform map of record label to target, for the mail provider's signing records; a `_dmarc` entry uses the provider's DMARC policy in place of the built-in one), `MAIL_VERIFY_TXT` (the mail provider's ownership value), `GITHUB_SUBJECT_PREFIX`, `BOOKING_URL`, `CONTACT_ENDPOINT` (the contact form's API path, `/api/contact`), `TEAM_MEMBERS` (a JSON list of team members for the email signatures. Each member needs exactly these keys: `slug`, `name`, `title`, `email`, `phone`, `booking`, `website`, `linkedin`, `github` and `photo`. Any other key stops the build. Write `title` as `Role · Specialty`. The role goes on the card's capitals line and must stay short to fit.), `GA_ID` (the Google Analytics `G-` measurement ID; leave it empty to keep analytics off), `LAB_LIVE` (`1` turns the live lab on; any other value leaves it off), `MONTHLY_BUDGET_USD`, `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_API_TOKEN` (a custom token with Zone Edit and DNS Edit on the one zone), `ENV` (`prod`), `ZONE_NAME` (empty in prod), and `DEV_DOMAIN_PASSWORD` (empty in prod; see [Environments](#environments)). Don't edit `app.prod.env` itself. It's committed, and it holds only `op://` references. `deploy.sh` resolves them with `op run` and passes them to Terraform as environment variables, so nothing is written to disk. Install the 1Password CLI and run `op signin` first.

### 3. Apply the bootstrap stack

You apply `infra/bootstrap` by hand from your laptop, at setup and again whenever it changes. The first apply runs on local state, with `TF_VAR_ENABLE_BUDGET=false` if another stack still owns a budget with the same name. Then `terraform init -migrate-state` moves the state into the versioned S3 bucket the stack created (see `infra/bootstrap/backend.tf`), so it does not stay on your machine. `deploy.sh` does not run it, so run each `terraform` command through `r` from step 1.

### 4. Point Namecheap at Cloudflare

The main stack creates the Cloudflare zone, and its certificate waits until that zone answers. So
create the zone on its own first, then read its name servers:

```bash
r terraform -chdir=infra init -reconfigure
r terraform -chdir=infra apply -target=cloudflare_zone.this
r terraform -chdir=infra output cloudflare_name_servers
```

Namecheap → **Domain List** → **Manage** next to your domain → **Nameservers** →
choose **Custom DNS** → enter the two name servers → click the green checkmark. That's the only
thing to change at Namecheap; every other DNS record lives in Cloudflare once the main stack is
applied.

Wait until the change is live (often minutes, up to 48 hours):

```bash
dig +short NS example.com
```

When it lists the `ns.cloudflare.com` name servers, continue. (Windows: `nslookup -type=ns example.com`.)

For `mccorlabs.com` this is done: since 2026-12-16 its name servers are
`armando.ns.cloudflare.com` and `bethany.ns.cloudflare.com`.

## Environments

One Terraform root runs twice. Each environment has its own branches, settings file, 1Password item and Terraform state key:

|                   | prod                                   | dev                                    |
| ----------------- | -------------------------------------- | -------------------------------------- |
| Site              | `mccorlabs.com` and `www`              | `dev.mccorlabs.com`, behind a password |
| Branch            | `main`                                 | `develop`                              |
| Settings          | `app.prod.env`, item `McCor Labs Prod` | `app.dev.env`, item `McCor Labs Dev`   |
| State key         | `terraform.tfstate`                    | `dev/terraform.tfstate`                |
| CI Terraform role | `mccorlabs-github-terraform`           | `mccorlabs-dev-github-terraform`       |

- Work flows feature branch → `develop` → `main`:
  1. Cut a feature branch from `develop` and open its PR against `develop`. Pushing a feature branch deploys nothing.
  2. Merging into `develop` deploys dev.
  3. Once dev looks right, open a PR from `develop` to `main` and merge it with a merge commit, never a squash. That deploys prod.
  4. Nothing is pushed back to `develop`. It stays one merge commit per release behind `main`; those commits carry no changes of their own, because `main` only ever receives `develop`, so the next round cannot conflict.
- The `gate` job in `.github/workflows/ci.yml` fails any PR into `main` whose branch is not `develop`. Dependabot opens its PRs against `develop`. Deploys queue per environment, and GitHub keeps only the newest waiting run.
- The repo is private on GitHub Free, where GitHub enforces no branch rules. What holds the flow: the push hook and the `git-guard.sh` hook refuse a direct push to `main` or `develop`, the `gate` check fails a pull request into `main` from any branch but `develop`, and the deploy guard refuses a commit that did not come through a passed pull request.
- The prod stack owns the Cloudflare zone, `www`, CAA, the mail records and the lab evals. The dev stack (`ENV=dev`, `ZONE_NAME` set to the parent zone) looks that zone up and writes only its own records into it. It sends contact mail through prod's SES identity, and its weekly digest email is switched off, so only prod's arrives.
- DNS is Cloudflare only: the name servers moved there on 2026-12-16. The CAA records also allow `pki.goog` and `ssl.com`, for Cloudflare's own certificates. Every website and mail record is DNS-only, never proxied. Each stack's certificate validates through its Cloudflare records, and an alarm on the alerts topic fires if it is under 30 days from expiry.
- Every dev page and API path asks for a password in the browser's own box (HTTP Basic): any user name, and the `DEV_DOMAIN_PASSWORD` field of the dev item, a generated value no other app shares. The prod item has the same field with no value, and Terraform hands the value to the dev copy only, and no path is exempt. Dev responses send `X-Robots-Tag: noindex, nofollow`. Read the password with `op read "op://McCor Labs/McCor Labs Dev/DEV_DOMAIN_PASSWORD"`.
- `app.dev.env` mirrors `app.prod.env` key for key; `scripts/app-env.test.sh` keeps them in step. The dev item holds the fields `app.dev.env` reads, with the same values as prod except: `NAME` is `mccorlabs-dev`, `ENV` is `dev`, `DOMAIN_NAME` is `dev.mccorlabs.com`, `ZONE_NAME` is `mccorlabs.com`, `GA_ID`, `MAIL_SPF_INCLUDE` and `MAIL_VERIFY_TXT` are empty, and `MAIL_MX` and `MAIL_CNAMES` are `{}` (Terraform reads an empty map setting as a syntax error).
- The dev CI Terraform role is account admin and trusts only `develop`, so anyone who can push to `develop` can change prod resources. Only the owner pushes to this repo.
- Known trade-offs: dev's spend brake, like prod's, watches account-wide spend; the dev password sits in the CloudFront function code and the Terraform state (rotate the 1Password field and redeploy if it leaks); the viewer function's code is a sensitive value, so plan output hides it (read it with `terraform show -json`); and each deploy's live check reads `DOMAIN_NAME` through 1Password, so a 1Password outage can fail a finished deploy.

## Cloudflare apps on mccorlabs.com

Each Cloudflare app and MCP server has a live Worker and a dev Worker named `<app>-dev`. The live one answers at `<app>.mccorlabs.com` and the dev one at `dev.<app>.mccorlabs.com`. No app may use a name this repo already uses: `dev`, `www`, or a label in `MAIL_CNAMES`.

| App                        | Live                                       | Dev                                            | Cloudflare token                                |
| -------------------------- | ------------------------------------------ | ---------------------------------------------- | ----------------------------------------------- |
| Sleeper MCP server         | `sleeper-mcp-server.mccorlabs.com`         | `dev.sleeper-mcp-server.mccorlabs.com`         | Sleeper MCP Server Cloudflare API Token         |
| MNdex MCP server           | `mndex-mcp-server.mccorlabs.com`           | `dev.mndex-mcp-server.mccorlabs.com`           | MNdex MCP Server Cloudflare API Token           |
| MedicarePRO MCP server     | `medicarepro-crm-mcp-server.mccorlabs.com` | `dev.medicarepro-crm-mcp-server.mccorlabs.com` | MedicarePRO CRM MCP Server Cloudflare API Token |
| OurFamilyWizard MCP server | `ourfamilywizard-mcp-server.mccorlabs.com` | `dev.ourfamilywizard-mcp-server.mccorlabs.com` | OurFamilyWizard MCP Server Cloudflare API Token |
| Lit & Found                | `lit-and-found.mccorlabs.com`              | `dev.lit-and-found.mccorlabs.com`              | Lit & Found Cloudflare API Token                |

- **How the addresses are attached.** Each address is a Worker custom domain, attached once through the Cloudflare API (`PUT /accounts/<id>/workers/domains` with the hostname, the Worker and the zone). Cloudflare creates the DNS record and the certificate, so Terraform never lists app hostnames. No deploy script sets `routes` or `--domain`, and no deploy token has a zone permission. A redeploy keeps the domain. To check one: `GET /accounts/<id>/workers/domains` lists it against the right Worker, and its certificate pack is `active`.
- **Tokens.** Each app deploys with its own token, holding only the permissions its deploy needs. A copy of each sits under the same name in the 1Password vault `Secrets`. Terraform uses `McCor Labs Cloudflare Terraform Token` (zone `mccorlabs.com` only: Zone Edit and DNS Edit). New tokens are made with the 1Password item `Cloudflare Create API Tokens Token`; the Cloudflare connection Claude uses manages Workers, DNS, Access and Turnstile but cannot read or create tokens.
- **What each app needed besides the domain:**
  - Sleeper and MNdex: `MCP_URL` in both 1Password items and the `MCP_URL` and `DEV_MCP_URL` repo variables; MNdex also its `SOURCE_USER_AGENT`.
  - MedicarePRO (Marc's deployment only): `MCP_RESOURCE` and `ACCESS_REDIRECT_URL` in both items, the new callback on each Access app, and a hostname check that accepts `dev.<app>` for a Worker named `<app>-dev`.
  - Lit & Found: the new hosts on both Turnstile widgets and the dev Access app, `SITE_ORIGIN`, and each Supabase project's Site URL and Redirect URLs.
  - OurFamilyWizard: its `MCP_URL` fields. Its repo forbids agents from calling it, so it is checked through the Cloudflare API only.
- **Old addresses.** Sleeper, MNdex, MedicarePRO and OurFamilyWizard still answer at their `workers.dev` addresses; MedicarePRO's old address no longer signs in, because its sign-in names only the new host. Lit & Found's `workers.dev` addresses are switched off.
- **Undo.** Detach the domain through the same API; that part needs no redeploy. Then restore what the app needed: for Sleeper and MNdex the `MCP_URL` and `DEV_MCP_URL` values, plus MNdex's `SOURCE_USER_AGENT` and a redeploy; for OurFamilyWizard its `MCP_URL` fields; for MedicarePRO `MCP_RESOURCE`, `ACCESS_REDIRECT_URL` and the Access callbacks, then redeploy; for Lit & Found turn `workers_dev` back on, re-add the old Turnstile, Access and Supabase entries and restore `SITE_ORIGIN`, then redeploy.
- **When an address changes,** update: the Claude connectors (re-add, sign in again), sign-in redirects (Access apps, Supabase), Turnstile hostnames, `MCP_URL` in 1Password and the `MCP_URL` / `DEV_MCP_URL` repo variables, each repo's `server.json`, CI live checks, and the app's README and CLAUDE.md.
- **Adding an app.** Give it its own token and a copy in `Secrets`, deploy its live and `-dev` Workers, then attach both addresses through the API. Nothing changes in this repo.

## Deploying

A push to `main` or `develop` runs `.github/workflows/deploy.yml`, in three jobs: `guard`, `build` and `deploy`. `scripts/resolve-env.sh` maps the branch to its environment, and refuses any other branch. The workflow:

1. checks the commit with `scripts/deploy-guard.mjs`, then builds the site. The tests ran on the pull request into `develop`; they run again here only when the merge changed the tested files;
2. plans the main stack, checks the plan with `scripts/plan-guard.sh` against `infra/destroy-allowlist.txt` (a plan that deletes or replaces anything not listed fails), and applies it;
3. uploads the build to S3, invalidates CloudFront and runs `scripts/smoke.sh` against the live site: the home page, `robots.txt`, an immutable font and `/status` must answer (on dev, with the password, and requests without it must get 401). `pnpm smoke:dev` and `pnpm smoke:prod` run the same check from your laptop.

CI assumes GitHub OIDC roles instead of storing AWS keys, and reads `app.prod.env` or `app.dev.env` through a 1Password service account (the `OP_SERVICE_ACCOUNT_TOKEN` secret).

From your laptop, `deploy.sh` runs the same main stack with your own admin keys and skips the plan guard, so treat it as break-glass. `pnpm deploy:prod` and `pnpm deploy:dev` build the API packages first; when you call `deploy.sh` yourself, run `pnpm -F api build` before it, because Terraform hashes them:

```bash
./infra/deploy.sh plan           # preview only
./infra/deploy.sh                # apply, the default action
./infra/deploy.sh apply          # the same, spelled out
APP_ENV=dev ./infra/deploy.sh plan   # the dev stack: app.dev.env and its state key
```

Terraform shows the plan and asks for `yes` before changing anything. The first
deploy takes a while (certificate + CloudFront).

If `terraform init` changes `infra/.terraform.lock.hcl` or
`infra/bootstrap/.terraform.lock.hcl`, commit the change.

## Daily check

`.github/workflows/production-check.yml` runs every day at 13:17 UTC and on demand. It runs
`scripts/production-check.mjs`, which runs the same live check as `pnpm smoke:prod`, reads
`https://mccorlabs.com/status`, and counts as a problem: a store that does not answer, a weekly
digest that last finished more than 8 days ago or never, and a 1Password CI token within 14 days
of the date in the repo variable `OP_TOKEN_EXPIRES`. While anything is wrong it keeps one issue
labelled `production-check` open, assigned to the owner; it closes the issue when everything
passes. It reads no secret and writes nothing to the site.

## Accepted risks

- No WAF or per-visitor rate limit (no `wafv2` in `infra/`).
- `github-terraform` and `dev-github-terraform` have AdministratorAccess (`infra/bootstrap/iam.tf:31,40`).
- No SES configuration set.
- The brake does not deny `dynamodb:UpdateItem` (`infra/modules/lab_api/brake.tf`).
- No TLS-RPT and no MTA-STS: low value at this mail volume.
- An unknown path 301s to a trailing slash before its 404 (`infra/modules/static_site/viewer_request.js.tftpl`).

## Rolling back

```bash
pnpm rollback:prod                          # prod: the merge before the newest one on main
pnpm rollback:dev                           # dev: the same on develop
bash scripts/rollback.sh main <sha>         # an earlier merge commit on main
```

Each starts the deploy workflow on that branch for the earlier merge commit, through the same
deploy guard and plan guard as any deploy, so the plan guard still refuses to delete a resource
that is not in `infra/destroy-allowlist.txt`. It does not undo a change to the data in DynamoDB.
A rollback cannot reach a commit from before the deploy guards shipped (2026-12-30): the workflow runs the guard and smoke scripts from the commit it deploys, and older commits lack them and read 1Password fields that no longer exist. Undo one of those with a revert.

Afterwards, revert the bad merge on a branch and ship the revert the normal way:

```bash
git switch -c fix/revert-<what> origin/develop
git revert -m 1 <merge commit>
```

## Deleting

The prod and dev copies of the main stack are removed from your laptop only: `deploy.sh` has no destroy action, and CI's plan guard blocks deletes. Remove dev first, because its records sit in prod's Cloudflare zone. Build the API packages first with `pnpm -F api build`; the apply and destroy steps hash them. Each site bucket refuses to be deleted while it holds files, so each block turns that protection off first, then destroys.

The dev stack holds no zone and no mail records. It holds the dev site and its API, its certificate and records in the prod zone, its alerts topic and its CI deploy role:

```bash
rd() { op run --no-masking --env-file=app.dev.env -- env -u AWS_PROFILE "$@"; }
rd terraform -chdir=infra init -reconfigure -backend-config=key=dev/terraform.tfstate
rd env TF_VAR_PROTECT_DATA=false terraform -chdir=infra apply -target=module.site
rd env TF_VAR_PROTECT_DATA=false terraform -chdir=infra destroy
```

Then prod:

```bash
r terraform -chdir=infra init -reconfigure
r env TF_VAR_PROTECT_DATA=false terraform -chdir=infra apply -target=module.site
r env TF_VAR_PROTECT_DATA=false terraform -chdir=infra destroy
```

**This permanently deletes the live site, every file in it and its DNS and mail records.**

The Cloudflare zone carries `prevent_destroy`, so the prod destroy stops with an error until the zone is removed from the state or the code.

The bootstrap stack in `infra/bootstrap` is permanent: its state bucket carries `prevent_destroy`, so there is no destroy step for it.

## Your real frontend

The site in `app/web` is already the real frontend: a Next.js static export,
built and uploaded by the deploy workflow on every merge to `main` (prod) and
`develop` (dev), or by `./infra/deploy.sh publish` from your laptop (see
"Building and deploying" below). `app/api` holds the Lambda functions: the
contact form, the lab and feedback behind `/api/*`, a weekly digest that runs
on a schedule, and `GET /status`. Visitors never log in; only dev sits behind a password.

`GET /status` needs no sign-in on prod and returns
`{ "ok": true, "stores": { "dynamodb": "ok" }, "jobs": { "digest": "<time>" } }`: whether
the lab table answers, and when the weekly digest last finished (`null` until its first
run; the digest writes that time as its last step). A table that does not answer gives
`"error"`, `ok` false and HTTP 503. It holds no user data and no secret.

## The website

The marketing site lives in `app/web`. It is a Next.js app that builds to plain
static files, deployed to the same S3 bucket and CloudFront distribution as
everything else here.

Requirements: Node 26 (pinned in `.node-version`), pnpm (any install; it switches
itself to the version pinned by `packageManager` in `package.json`), and the
1Password CLI (`op`), signed in.

Node comes from mise, which reads `.node-version`, so no `PATH` changes are needed. The committed
`.mise.toml` pins gitleaks 8.30.1, terraform 1.16.1, tflint 0.64.0 and trivy 0.74.0. The git hooks put
`~/.local/share/mise/shims` on `PATH` themselves.

### Running it locally

```bash
pnpm install
pnpm deploy:local             # via `op run`; needs the 1Password CLI, signed in
```

`pnpm install` runs the `prepare` script, `lefthook install`, which writes the git
hooks from the committed `lefthook.yml`. If the hooks are missing, run
`pnpm exec lefthook install`. Always confirm, because a missing hook means every
check silently passes:

```bash
test -f .git/hooks/pre-commit && echo "hooks installed"
```

- The 1Password CLI must be installed and signed in for `pnpm deploy:local` and `pnpm build` -- both go through `op run` in `scripts/with-env.sh`. `pnpm deploy:local` always reads `app.dev.env`. `pnpm build` reads `app.prod.env`; `APP_ENV=dev pnpm build` reads `app.dev.env` instead.
- `pnpm -F web deploy:local` refuses to start without the `app.dev.env` settings, so start the site with `pnpm deploy:local` from the repo root. `pnpm -F web exec next dev` is the deliberate bypass when you want a server without them.
- Values live in 1Password, in the `McCor Labs` vault under the `McCor Labs Prod` item (prod) and the `McCor Labs Dev` item (dev). The references are in `app.prod.env` and `app.dev.env`, which are committed because they hold `op://` paths, not values.
- `pnpm deploy:local` and `pnpm build` strip the AWS keys and every `TF_VAR_` setting from the environment and set `NEXT_PUBLIC_SITE_URL` to `https://` plus the `DOMAIN_NAME` field.
- A locked 1Password makes `pnpm build` fail with an `op` error, not a code error -- check that first before debugging the build.
- `pnpm build:raw` skips `op run` entirely. It is the escape hatch for building against an unconfigured or locked vault; the environment-dependent values come out empty.

The site runs at http://localhost:3000.

### Editing content

All copy lives in `app/web/src/content/`. Services, team members, process stages
and navigation are typed, so a missing field is a build error rather than a blank
space on the page. No copy lives in components.

### Email signatures

`pnpm local:signature` builds every team member's signature from `TEAM_MEMBERS` in 1Password. It writes these files to `app/web/public/sig/framed/`:

- `<slug>.html`, the signature to paste into a mail client
- `<slug>-card.png`, the photo
- the three icon PNGs
- `card-crest.gif`, the animated crest, which plays once

It needs ImageMagick 7 (`magick`). Each member's photo comes from `app/web/scripts/signature/photos/<photo>.webp`. It is cropped by the matching `<photo>.json` file, which holds `centerX`, `top` and `height` in source pixels.

`pnpm local:signature-preview` takes screenshots of every member's signature in six mail clients, in light and dark mode, and opens the report in your browser.

The signature images load from mccorlabs.com, so deploy the rebuilt files before you paste a signature. `card-crest.png` is the old still crest. Nothing builds it any more, but it stays published so emails that were already sent still load it.

### How the site is built

- Lenis drives scroll. It is not constructed under `prefers-reduced-motion`, and
  pinned sections fall back to normal flow.
- The three.js scenes (hero, systems, pipeline) load lazily through
  `SceneRuntime` after the page has loaded, and fall back to static posters when
  WebGL2 is missing or motion is reduced. Under reduced motion three.js is never
  fetched.
- Diagrams and code blocks are built from typed content, not sourced as images.
- Accessibility is gated: axe (WCAG 2.2 AA) and keyboard-trap tests must pass.
  Performance is reported, apart from CLS, INP, font and LCP-image size, which
  are hard gates in `app/web/tests/e2e/budgets.spec.ts`.

### Checks

`git commit` formats and lints the files in that commit, taking a couple of
seconds. When a commit touches `.tf` files it also runs `terraform fmt`,
`terraform validate` and tflint. `git push` runs only the fast checks: site and
API type-check and lint, format check, and the Terraform format check and
validate. GitHub runs everything slower, once each:

- A pushed feature branch runs nothing on GitHub until it has a PR.
- Two workflows, split by when they run: `.github/workflows/ci.yml` on every pull
  request and `.github/workflows/deploy.yml` on a push to `develop` or `main`.
- `ci.yml` is one job, `gate`, and it always reports. The deploy guard accepts
  only a `gate` that passed.
- On a pull request into `develop`, `gate` scans the new commits with gitleaks,
  then runs `pnpm check` (format check, lint, type-check, unit tests), the script
  tests and the full end-to-end, accessibility and budget suite. A change to
  only Markdown or `docs/` runs the gitleaks scan alone.
- A pull request into `develop` that touches `infra/`, the deploy scripts or the
  settings files also runs the Terraform steps: format, validate, tflint, a
  trivy scan and the Terraform tests in every module.
  `scripts/changed-paths.sh` decides which steps a change needs.
- On a pull request into `main`, `gate` fails unless the branch is `develop` and
  runs nothing else. The tests already ran on the way into `develop`.
- A merge to `develop` or `main` runs `deploy.yml`, which builds and deploys dev
  or prod. It runs `pnpm check` and the script tests again only when the merge
  commit holds different files from the ones the pull request tested.
- `deploy.yml` starts with a `guard` job, `scripts/deploy-guard.mjs`. It asks
  GitHub about the commit and refuses to deploy unless it is on that branch and
  is the merge commit of a pull request into it whose `gate` check passed. On
  `main` the pull request's branch must be `develop` and dev must have deployed
  that commit. A redeploy of an older commit is checked the same way.
- The push hook runs `scripts/pre-push-guard.mjs`, which refuses a push to
  `main` or `develop`.
- Each job has a time limit, after which GitHub stops it. The `gate` job stops at
  25 minutes. The deploy job's Terraform apply takes about a minute and the job
  stops at 45, because the first apply of a new copy waits on CloudFront and its
  certificate, which can take over half an hour.

On a pull request, docs-only changes (`*.md`, `docs/`) run only the gitleaks scan in `gate`. Every merge deploys, a docs-only one too. To run most of the site checks
by hand:

```bash
pnpm check
pnpm local:verify
```

`pnpm check` is the format check, lint, type-check and unit tests; the push hook runs it.
`pnpm local:verify` is type-check, lint, format check, unit tests and the build. The
end-to-end tests are separate:

```bash
pnpm -F web test:e2e           # full suite
pnpm -F web test:e2e:smoke     # the @smoke subset
```

Those run **Chromium headless** (the Desktop Chrome device), and only Chromium
-- it is the one engine the Playwright config declares. The `chromium` project
runs with WebGL off, so pages show each scene's static fallback: CI has no GPU,
and drawing the 3D scenes in software starves the page. Only tests tagged
`@scene` run with WebGL on, in the `scenes` project; tag a test `@scene` when it
needs a scene to render. The `budgets` project
(`budgets.spec.ts` and `contact-budgets.spec.ts`, in the full suite but not the
smoke subset) runs on Playwright's full Chromium build, never the Google Chrome
channel, so it runs on the arm64 CI runner. On a fresh machine, install it first:

```bash
pnpm exec playwright install chromium
```

Chromium goes into the shared `~/Library/Caches/ms-playwright/` cache, not into
the repo, so other projects on the machine share it. Adding another engine to
`app/web/playwright.config.ts` means installing that engine's browser revision
too.

To bypass the hooks -- for a work-in-progress commit on a branch, never on main:

```bash
LEFTHOOK=0 git commit -m "wip"
```

### Building and deploying

```bash
pnpm build
```

That writes `app/web/out/` for local checks. A merge to `main` goes live through
the deploy workflow, and a merge to `develop` updates dev. To publish from your laptop instead:

```bash
./infra/deploy.sh publish
APP_ENV=dev ./infra/deploy.sh publish   # dev, from app.dev.env
```

This needs that stack already deployed (`./infra/deploy.sh apply`, `APP_ENV=dev ./infra/deploy.sh apply` for dev, or a
deploy workflow run, first). `publish` then:

- Refuses to build if anything under `app/`, `package.json`,
  `pnpm-lock.yaml`, `pnpm-workspace.yaml` or `.mise.toml` is uncommitted
  or untracked, or if a gitignored env file matching `app/web/.env*`
  exists -- publish only ever builds committed code, with its
  env coming only from the committed `app.prod.env` (or `app.dev.env` with `APP_ENV=dev`).
- Builds under `op run` with only `DOMAIN_NAME` and the `NEXT_PUBLIC_*` settings
  left in the environment (no AWS keys or Terraform variables), setting
  `NEXT_PUBLIC_SITE_URL` to the stack's `site_url` output, so the sitemap,
  `robots.txt` and `metadataBase` always name the right host.
- Vets the snapshot with `infra/publish-guard.sh` before uploading, and refuses
  on a symlink, a dotfile, a file type outside the allowed list (html, txt, js,
  css, json, xml, woff2, webp, avif, jpg, svg, mp4, webm, mp3, glsl), a file named
  like one in `rejected-media/`, or any git-ignored file under `app/web/public`.
  It also refuses if `index.html` or `404.html` is missing, or if `robots.txt`
  doesn't name this site's sitemap.
- Snapshots the build output before uploading anything, so a concurrent
  `pnpm build` elsewhere (such as `pnpm local:verify`) can't mirror
  a half-written tree onto the live site.
- Uploads `_next/static/` with a one-year immutable cache, `media/` and `fonts/`
  with a one-day cache (plus a week of stale-while-revalidate), then everything
  else with a cache that browsers always revalidate and CloudFront keeps for a day.
- Invalidates `/*` (one of CloudFront's 1,000 free paths a month) and waits
  for it to finish.
- Only once that invalidation completes, deletes files the new build no
  longer has -- so nothing drops a file a cached old page might still need.

The CloudFront function (`infra/modules/static_site/viewer_request.js.tftpl`)
serves `/services/` from `services/index.html`, since a plain S3 origin doesn't
resolve directory indexes, 301-redirects `/services` to `/services/`, and
301-redirects `www` to the primary host (skipped when `domain_name` is empty). A
real 404 with the site's own 404 page for anything missing comes from the
distribution's custom error responses (403 and 404 both return `/404.html` with
status 404).

## What Terraform doesn't do

- Create your AWS account or its access keys
- Create the GitHub OIDC identity provider (`token.actions.githubusercontent.com`) in your AWS account; both stacks only look it up
- Create the 1Password service account or the `OP_SERVICE_ACCOUNT_TOKEN` GitHub secret that CI uses
- Change the name servers at Namecheap (step 4, once)
- Create the Cloudflare account or its API token
- Register or transfer the domain (it stays at Namecheap)
