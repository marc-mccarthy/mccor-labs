# App subdomains

Created: 2026-12-14 · Updated: 2026-12-18

## Goal

Every Cloudflare app and MCP server answers at `<app>.mccorlabs.com`, with dev copies at
`dev.<app>.mccorlabs.com`. A new app is one small step. The website stays on AWS under
this repo's Terraform.

## Progress (2026-12-18)

- [x] Phase 0: every app has a dev copy (OurFamilyWizard's waits for the owner's deploy).
- [x] Phase 1: all 21 Route 53 records copied into Cloudflare by Terraform (PR #77); the zone was
      imported once on the owner's OK. The copies were compared through both APIs and match.
- [x] Phase 2: name servers switched at Namecheap on 2026-12-16; the zone is active (16:46 UTC).
      Through Google's public DNS every record, the website (200), `www` (301), `dev` (401
      without the password) and mail records answer correctly; SES DKIM is `SUCCESS`; both ACM
      certificates are issued and eligible for renewal.
- [ ] Phase 3:
  - [x] Custom domains attached through the Cloudflare API for every live and dev Worker except
        `dev.ourfamilywizard-mcp-server` (no dev Worker yet). Each has an active certificate.
        A redeploy keeps them (tested on Sleeper dev).
  - [x] Sleeper (PR #13) and MNdex (PR #25, format fix #26): `MCP_URL`, `DEV_MCP_URL`, MNdex's
        `SOURCE_USER_AGENT` and docs use the new hosts; live and dev answer 200.
  - [x] MedicarePRO (PR #3): `MCP_RESOURCE` and `ACCESS_REDIRECT_URL` moved; the access check
        accepts `dev.<app>`; both Access apps list only the new callbacks.
  - [x] Lit & Found (`glowsota` PR #18): live and dev run only on mccorlabs.com. Both Workers
        deploy with `SITE_ORIGIN` at their new host; the workers.dev addresses return 404 and are
        gone from Turnstile, the dev Access app and both Supabase projects, whose Site URL and
        Redirect URLs name only the new host (plus localhost on dev).
  - [ ] Owner: re-add the Claude connectors at the new addresses (MedicarePRO first: its old
        address no longer signs in).
  - [ ] OurFamilyWizard: owner deploys dev, then attach `dev.ourfamilywizard-mcp-server`.
- [ ] Phase 4: remove Route 53, about a week after 2026-12-16.
- This Mac's DNS is intercepted (queries to any server are answered locally), so every DNS check
  goes through Google or Cloudflare DNS-over-HTTPS, and HTTP checks use `curl --resolve`.

## How well this is checked

- The DNS move and the app steps were written on 2026-12-14 and checked by two independent
  reviewers against the live accounts. Their fixes are folded in.
- The plan was then adjusted for hosted mailboxes. On 2026-12-15 the mail records were compared
  with the mail module at `cf188be` and a double `_dmarc` record was fixed.
- Phase 1 is written for the two stacks of one Terraform root
  ([README](../../README.md#environments)): prod (`local.manage_zone` true) and dev
  (`dev.mccorlabs.com`, false). The dev-environment work reviewed it against its code and found
  nothing wrong.
- Items marked NOT PROVEN are settled by the step named next to them.

## Why DNS has to move

- A Worker custom domain needs an active Cloudflare zone.
  Source: https://developers.cloudflare.com/workers/configuration/routing/custom-domains/
- On the Free and Pro plans the only setup is a full one: the whole domain's DNS on Cloudflare.
  Keeping Route 53 and adding only a subdomain needs the Business plan (CNAME setup) or Enterprise
  (subdomain setup). Source: https://developers.cloudflare.com/dns/zone-setups/
- A plain CNAME from Route 53 to a `workers.dev` name fails: the connection is refused with
  `sslv3 alert handshake failure`. Tested 2026-12-11.

Namecheap stays the registrar. Only the name servers change.

## Decisions

- **One owner per record.**
  - Terraform in this repo owns the zone and the website and mail records: apex and `www`, ACM
    validation, SES signing, the mail provider's records, SPF, DMARC, BIMI and CAA.
  - App hostnames are Worker custom domains, attached once through the Cloudflare API, not by the
    deploys, so no deploy token needs a zone permission. Cloudflare creates each record and
    certificate, so Terraform never lists app hostnames.
- **Every AWS-facing and mail record is DNS-only**, never proxied. A proxied validation record
  makes the ACM certificate fail to renew without warning.
- **Hostname rule for every app:** a prod Worker answers at `<WORKER_NAME>.mccorlabs.com`, and a
  dev Worker (name ends in `-dev`) at `dev.<name without -dev>.mccorlabs.com`, so
  `lit-and-found-dev` answers at `dev.lit-and-found.mccorlabs.com`. Worker names do not change.
  The two-level dev name needs no extra plan: a Worker custom domain gets its own certificate,
  which covers multi-level subdomains
  (https://developers.cloudflare.com/workers/configuration/routing/custom-domains/#certificates).
  No Worker may take a name this repo already uses: `dev`, `www`, or a label in `MAIL_CNAMES`.
- **Every app and MCP server has a dev copy**, a separate Worker named `<app>-dev` with its own
  1Password item, following the same pattern as this site's `dev.mccorlabs.com`.
- **`workers_dev` stays on** for Sleeper, MNdex, MedicarePRO and OurFamilyWizard, so their old
  addresses still answer. Lit & Found's were switched off on 2026-12-17, on the owner's
  instruction.

## Phase 0: dev copies (now, on workers.dev)

Owner decisions (2026-12-15): every app gets a dev copy; in each Cloudflare app a push to any
branch except `main` deploys dev and `main` deploys live; branches share the one dev copy. This
site alone moved on 2026-12-17 to feature → `develop` → `main`, where only `develop` deploys dev
([README](../../README.md#environments)). A dev copy has the same sign-in as its live copy and no extra gate, so
Claude connectors work on dev; MedicarePRO means Marc's deployment only; OurFamilyWizard and
MedicarePRO get dev copies too. Dev copies need no DNS, so this phase runs before Phase 1.

The same shape in every repo:

- A 1Password item `<prod item> Dev` in the app's vault: prod fields copied without printing them,
  then `WORKER_NAME=<app>-dev`, `MCP_URL` at the dev address, and dev storage IDs.
- `app.dev.env` with the same keys in the same order as `app.env`, pointing at the dev item.
- A `worker:deploy:dev` script beside `worker:deploy`.
- Its own storage: every D1, KV and Durable Object is separate from live.
- CI deploys dev on a push to any branch except `main`, with `app.dev.env`, and smoke-tests the
  GitHub variable `DEV_MCP_URL`. Dev deploys share one concurrency group, so branches queue.
  `main` deploys live as before.
- README and CLAUDE.md say how dev works.

Per app:

- [x] T1. `sleeper-mcp-server`. No storage. Item `Sleeper MCP Server Dev`. Done 2026-12-15: PR #11
      merged to `main`; the branch push deployed dev, the merge deployed live, both passed, and the
      live protocol test passed 233 of 233. The `develop` branch is deleted.
- [x] T2. `mndex-mcp-server`. Dev D1 `mndex-mcp-server-dev` (the deploy applies migrations) and dev
      KV `mndex-mcp-server-dev-oauth`. Stripe stays empty on dev until Stripe is wired. The ingest
      schedule is the `CRON_SCHEDULE` setting: hourly on live, daily on dev, so dev does not double
      the load on the public sources (owner decision). Done 2026-12-15: PR #23 merged to `main`;
      dev and live deploys passed; the Cloudflare API shows live `0 * * * *` and dev `0 9 * * *`.
      The `develop` branch is deleted.
- Both repos leave `dependabot/**` out of the push trigger (Sleeper #12, MNdex #24): Dependabot runs
  get no 1Password secret, so their deploy would fail.
- [x] T3. `medicarepro-crm-mcp-server`, Marc's deployment. `.env.marc-dev` beside `.env.marc`, item
      `MedicarePRO CRM MCP Server Marc Dev`, its own KV, and its own Access for SaaS app whose
      redirect is the dev `/callback`. `MCP_RESOURCE` and `ACCESS_REDIRECT_URL` use the dev address.
      `PRODUCTION_WRITES_ENABLED=false` by default, because dev talks to the real CRM; the owner
      flips it for a write test. Done 2026-12-15 by session `medicarepro-dev-worker-setup`: PR #2
      merged to `main` with the any-branch rule; the branch push deployed dev and the merge
      deployed live, both green; dev `/mcp` answers 401 without sign-in; only `main` remains.
- [ ] T4. `ourfamilywizard-mcp-server`. Item `OurFamilyWizard MCP Server Dev`, its own KV; the
      Durable Object is per Worker. The repo's rule forbids agents running its code, so the
      assistant writes the files and the owner runs `worker:deploy:dev`. CI there does not deploy,
      so dev deploys by command.
  - [x] ST1. KV `ourfamilywizard-mcp-server-dev-oauth` (`1a8a2e119c3a423f8f8a7365c942dcae`) and
        item "OurFamilyWizard MCP Server Dev": prod fields copied without printing; own
        `MCP_CONFIRM_SECRET` and `MCP_BLOB_SIGNING_KEY`; `MCP_HOST_CONFIRM_SECRET` and the OFW
        login are the live values, since both copies use the same account.
  - [x] ST2. Commit `60023b8` on the open branch `feat/tracker-colors`: `app.dev.env`,
        `worker:deploy:dev`, README, CLAUDE.md, and a test that `app.dev.env` matches `app.env`
        (`tests/settings-consistency.test.ts`, 25 of 25 passed). Not pushed; that branch's own work
        decides when.
  - [ ] ST3. Owner: `pnpm --dir ~/repos/ourfamilywizard-mcp-server worker:deploy:dev`, then add
        the dev connector and sign in.
- [x] T5. `glowsota` (Lit & Found): already deploys dev on every branch except `main`
      (`.github/workflows/ci.yml:99-109`), so nothing changes.

## Phase 1: build the Cloudflare zone beside Route 53

Nothing public changes in this phase.

### 1.1 Zone and token

- [x] Zone created through the API on 2026-12-15: `mccorlabs.com`, ID
      `46b9d42ea52e0d0bdb9c5c0091eda9e3`, Free plan, status `pending`, no DNS records (no scan
      ran). Cloudflare name servers: `armando.ns.cloudflare.com`, `bethany.ns.cloudflare.com`.
      Public DNS still answers from the four `awsdns` servers, and the site returned 200.
- [ ] Owner: create the Cloudflare Terraform Token (custom token) with two permissions, Zone >
      Zone > Edit and Zone > DNS > Edit, and Zone Resources set to Include > Specific zone >
      `mccorlabs.com`. Add `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`
      (`de3da62d65def679decb17e893927a08`) to `McCor Labs/McCor Labs` and
      `McCor Labs/McCor Labs Dev`. The token never creates a zone, so it starts zone-limited. Zone
      Settings is left out because Terraform manages no zone setting; add it only if a
      `cloudflare_zone_setting` resource is added.

### 1.2 Terraform (assistant)

One pull request to `main` (branch `feat/cloudflare-dns`). The zone already exists (1.1), so the
dev stack can look it up from the first push: pushing the branch writes dev's `dev` site and ACM
validation records, and the merge writes prod's records into the imported zone.

Files:

- `app.env` and `app.dev.env`: `TF_VAR_CLOUDFLARE_ACCOUNT_ID` and `TF_VAR_CLOUDFLARE_API_TOKEN`,
  pointing at each file's own 1Password item ("McCor Labs" and "McCor Labs Dev"). They must be
  `TF_VAR_` lines, because CI passes only those to the plan.
- The script that strips secrets before the Next.js build, `scripts/with-env.sh`, already strips
  every `TF_VAR_` setting, `TF_VAR_CLOUDFLARE_API_TOKEN` included, so it needs no change.
- `infra/main.tf`, `infra/variables.tf`: the provider, pinned to `~> 5.30.0`, and two variables
  with the token marked `sensitive`. Version 5.26 had a bug in `cloudflare_dns_record` that 5.30.0
  fixed. A local `cloudflare_zone_id` that both stacks use.
- `infra/dns.tf`: the zone, the parent-zone lookup, the site records and CAA.
- `infra/modules/certificate/main.tf`, `infra/modules/mail/main.tf`: Cloudflare copies of their
  records, with a new `cloudflare_zone_id` input.
- `infra/outputs.tf`: `cloudflare_name_servers`.
- `infra/tests/*.tftest.hcl` and `infra/modules/mail/tests/mail.tftest.hcl`: add
  `mock_provider "cloudflare" {}` and the new variables. Assert that the site, validation and
  signing records have `proxied == false`, and that CAA includes `amazon.com`. In dev mode, assert
  no zone, no CAA and exactly one site record.
- `infra/.terraform.lock.hcl`: refresh for macOS and Linux.

The root code:

```hcl
provider "cloudflare" { api_token = var.CLOUDFLARE_API_TOKEN }

locals {
  cloudflare_zone_id = local.manage_zone ? one(cloudflare_zone.this[*].id) : one(data.cloudflare_zone.parent[*].zone_id)
}

resource "cloudflare_zone" "this" {
  count   = local.manage_zone ? 1 : 0
  account = { id = var.CLOUDFLARE_ACCOUNT_ID }
  name    = local.zone_name
  type    = "full"

  lifecycle { prevent_destroy = true }
}

data "cloudflare_zone" "parent" {
  count  = local.has_domain && !local.manage_zone ? 1 : 0
  filter = { name = local.zone_name }
}

resource "cloudflare_dns_record" "site" {
  for_each = local.has_domain ? toset(local.hostnames) : toset([])
  zone_id  = local.cloudflare_zone_id
  name     = each.value
  type     = "CNAME"
  content  = module.site.distribution_domain_name
  ttl      = 300
  proxied  = false
}

resource "cloudflare_dns_record" "caa" {
  for_each = local.manage_zone ? {
    amazon      = ["issue", "amazon.com"]
    letsencrypt = ["issue", "letsencrypt.org"]
    google      = ["issue", "pki.goog; cansignhttpexchanges=yes"]
    sslcom      = ["issue", "ssl.com"]
    nowildcard  = ["issuewild", ";"]
  } : {}
  zone_id = local.cloudflare_zone_id
  name    = local.zone_name
  type    = "CAA"
  ttl     = 3600
  data    = { flags = 0, tag = each.value[0], value = each.value[1] }
}
```

In the certificate module, with a bool input `cloudflare_records` (root passes
`local.has_domain`). It is a bool, not a null check on the zone ID, because the zone ID is unknown
until the first apply and `for_each` must be known at plan time.

```hcl
resource "cloudflare_dns_record" "validation" {
  for_each = var.cloudflare_records ? { for o in aws_acm_certificate.this.domain_validation_options : o.domain_name => o } : {}
  zone_id  = var.cloudflare_zone_id
  name     = trimsuffix(each.value.resource_record_name, ".")
  type     = "CNAME"
  content  = trimsuffix(each.value.resource_record_value, ".")
  ttl      = 60
  proxied  = false
}
```

In the mail module, from the same `MAIL_*` variables ([README](../../README.md#mail)):

```hcl
resource "cloudflare_dns_record" "mx" {
  for_each = var.mx
  zone_id  = var.cloudflare_zone_id
  name     = var.domain_name
  type     = "MX"
  content  = each.key
  priority = each.value
  ttl      = 600
}

resource "cloudflare_dns_record" "apex_txt" {
  for_each = toset(local.apex_txt)
  zone_id  = var.cloudflare_zone_id
  name     = var.domain_name
  type     = "TXT"
  content  = "\"${each.value}\""
  ttl      = 600
}

resource "cloudflare_dns_record" "mail_cname" {
  for_each = { for label, target in var.cnames : label => target if label != "_dmarc" }
  zone_id  = var.cloudflare_zone_id
  name     = "${each.key}.${var.domain_name}"
  type     = "CNAME"
  content  = each.value
  ttl      = 600
  proxied  = false
}

resource "cloudflare_dns_record" "dmarc" {
  zone_id = var.cloudflare_zone_id
  name    = "_dmarc.${var.domain_name}"
  type    = local.dmarc_cname == "" ? "TXT" : "CNAME"
  content = local.dmarc_cname == "" ? "\"v=DMARC1; p=quarantine; rua=mailto:${var.admin_mailbox}@${var.domain_name}\"" : local.dmarc_cname
  ttl     = 600
  proxied = local.dmarc_cname == "" ? null : false
}
```

These mirror the Route 53 records in `infra/modules/mail/main.tf`: `_dmarc` is left out of
`mail_cname` and gets its own record, a CNAME when `MAIL_CNAMES` has a `_dmarc` entry, otherwise
the default TXT policy. Copy the three SES signing CNAMEs and BIMI the same way, all DNS-only. The
mail module runs only on the prod stack (`count = local.manage_zone ? 1 : 0`), so it needs no gate
of its own.

The dev stack owns `dev.mccorlabs.com` and its validation record in the Cloudflare zone, through
the `parent` lookup.

The zone already exists (1.1), so prod imports it instead of creating it: before the merge, one
`terraform import 'cloudflare_zone.this[0]' 46b9d42ea52e0d0bdb9c5c0091eda9e3` against prod state
from the laptop, on the owner's OK, because it changes state. A one-off import leaves no `import`
block behind in the code.

Why CAA gains two entries: Worker custom domains use Advanced Certificates, and Cloudflare adds its
own CAA records only for Universal SSL. `pki.goog` and `ssl.com` are added so those certificates
can be issued. Side effect: once the zone has any CAA record, Cloudflare adds hidden records that
allow wildcard certificates, so `issuewild ";"` no longer blocks them. Update the wording in
`docs/plans/open-work.md` and the test message to match.

Before merging, run `./infra/deploy.sh plan` from the laptop for both stacks (`APP_ENV=dev` and
prod) to prove the token and the provider work. Merge the PR on its own, with no site change in the
same push, because website deploys depend on Cloudflare from here on.

NOT PROVEN: that `data.cloudflare_zone` with `filter = { name = ... }` finds a zone that is still
pending. The dev laptop plan settles it.

The plan guard blocks only deletes (`scripts/plan-guard.sh:4`), so this phase passes CI with no
allowlist change.

### 1.3 Checks

- A second `terraform plan` shows no changes. If the TXT records show drift, adjust the quoting.
- For every record name, `dig +short @<cloudflare name server> <name> <type>` equals
  `dig +short @ns-232.awsdns-29.com <name> <type>`. The names: MX, apex TXT, `_dmarc`,
  `default._bimi`, the three SES signing names, the three mail provider signing names, the two
  prod ACM validation names, `dev` and dev's ACM validation name.
- `curl -sI --resolve mccorlabs.com:443:$(dig +short @<cloudflare name server> mccorlabs.com A | head -1) https://mccorlabs.com/`
  returns 200. Repeat for `www`. For `dev.mccorlabs.com`, expect 401 without the password and 200
  with it.

NOT PROVEN: that a pending zone answers the apex with flattened addresses. The `curl` check above
settles it. **Stop rule: if it fails, do not switch name servers.**

### 1.4 Undo

A revert plans deletes of Cloudflare resources, and the plan guard blocks deletes. So undo is
either a revert that also lists the exact Cloudflare addresses in `infra/destroy-allowlist.txt`, or
`./infra/deploy.sh` from the laptop, which skips the guard (`README.md:110`).

## Phase 2: switch name servers

### 2.1 Switch (owner)

In Namecheap: Domain List, Manage, Nameservers, Custom DNS. Replace the four `awsdns` servers with
the two from the `cloudflare_name_servers` output.

DNSSEC is off on the domain today (`GetDNSSEC` returns `NOT_SIGNING`), so there is no signing step.

### 2.2 Wait at least 48 hours

Change no DNS record in this time. The `.com` delegation is cached for up to 172,800 seconds, so
both zones answer during the wait and must stay the same.

### 2.3 Checks (assistant)

- `dig NS mccorlabs.com @a.gtld-servers.net +norec` shows the two `ns.cloudflare.com` servers.
- Cloudflare `GET /zones?name=mccorlabs.com` shows `status: active`.
- The site returns 200 and mail still arrives.
- A day later, `aws sesv2 get-email-identity --email-identity mccorlabs.com` still shows DKIM
  `SUCCESS`.
- `dig CAA mccorlabs.com @<cloudflare name server>`: record the real answer.
- Prove certificate renewal early. Request a second ACM certificate for the same two names; AWS
  reuses the same validation records, so it should issue within minutes through Cloudflare DNS.
  Then delete it.

### 2.4 Undo

Put the four `awsdns` servers back at Namecheap. The Route 53 zone is untouched. A switch back can
take up to 48 hours to reach every resolver, so fix a wrong record in Cloudflare first.

## Phase 3: app hostnames

Start at least 48 hours after the name server switch. App hostnames exist only in the Cloudflare
zone, so a resolver still using Route 53 would not find them.

**This phase is the point of no return for the name servers.** Once connectors are re-added on the
new hostnames, going back to Route 53 breaks them.

### 3.1 How the hostnames are attached

Each Worker's hostname is a custom domain attached once through the Cloudflare API
(`PUT /accounts/<id>/workers/domains` with the hostname, the Worker and the zone). Cloudflare
creates the DNS record and the certificate. No deploy script sets `routes` or `--domain`, and no
deploy token has a zone permission. A redeploy keeps the domain (tested on Sleeper dev).

### 3.2 What each app needed besides the domain

- Sleeper and MNdex: `MCP_URL` in both 1Password items, the `MCP_URL` and `DEV_MCP_URL` repo
  variables and the docs; MNdex also its `SOURCE_USER_AGENT`.
- MedicarePRO (Marc's deployment): `MCP_RESOURCE` and `ACCESS_REDIRECT_URL` in both items, the new
  callback on each Access app, and `scripts/check-access-config.mjs` accepting `dev.<app>` for a
  Worker named `<app>-dev`. Its old address still answers but no longer signs in.
- Lit & Found: the new hosts on both Turnstile widgets and the dev Access app, `SITE_ORIGIN` from
  `EXPO_PUBLIC_ROOT_DOMAIN`, and each Supabase project's Site URL and Redirect URLs.
- OurFamilyWizard: nothing beyond the domain. The owner deploys its dev Worker; its repo forbids
  agents calling it, so it is checked through the Cloudflare API only.

NOT PROVEN: a real sign-in at each new address (MNdex, MedicarePRO and Lit & Found, live and dev).
The sign-in metadata names each new address, but nobody has signed in there yet. The owner proves
it when re-adding the connectors and signing in to Lit & Found.

### 3.3 Check for every app

`GET /accounts/<id>/workers/domains` lists the hostname against the right Worker, and the
certificate pack for it is `active`.

### 3.4 Undo

Detach the domain through the same API; that part needs no redeploy. Sleeper, MNdex and
OurFamilyWizard then answer only at their `workers.dev` addresses again. MedicarePRO's
`workers.dev` address still answers, but it signs in again only after `MCP_RESOURCE`,
`ACCESS_REDIRECT_URL` and the Access callbacks are restored and it is redeployed. Lit & Found also
needs `workers_dev` switched back on and its old Turnstile, Access and Supabase entries re-added.

## Phase 4: remove Route 53

About a week after the name server switch. One code change removes every Route 53 resource and
lookup from the code. It is not enough to delete the records: the dev stack's
`data.aws_route53_zone.parent` (`infra/dns.tf:9`) would fail on the next dev plan once the zone is
gone, and `aws_route53_record.site` and the certificate module's validation records read
`local.zone_id`.

The merge into `develop` applies the dev stack first, then `develop` → `main` applies prod. That
order is required: dev's apply removes dev's records from the Route 53 zone, and Route 53 refuses
to delete a zone that still holds them. Promote to `main` only after the `develop` deploy has
passed.

Remove from the code:

- `infra/dns.tf`: `aws_route53_zone.this`, `data.aws_route53_zone.parent`,
  `aws_route53_record.site` and `aws_route53_record.caa`.
- `infra/main.tf`: the `zone_id` local. `ROUTE53_ZONE_NAME` stays as the parent zone's name,
  because `local.zone_name` and the Cloudflare lookup still use it.
- `infra/modules/certificate/main.tf`: `aws_route53_record.validation`, and point
  `validation_record_fqdns` at the Cloudflare records.
- `infra/modules/mail/main.tf`: every `aws_route53_record`.
- The `zone_id` inputs of the certificate and mail modules, the `name_servers` output
  (`infra/outputs.tf:23`) and the root `DELEGATION_SET_ID` variable.

List each destroyed address in `infra/destroy-allowlist.txt`: dev's for the `develop` apply, prod's
(including `aws_route53_zone.this[0]`) for the `main` apply.

Also in this phase:

- Leave the bootstrap delegation set; it has `prevent_destroy`.
- Update `infra/tests/*.tftest.hcl` and `README.md:79-98`.
- Add a CloudWatch alarm on the ACM `DaysToExpiry` metric to the existing alerts topic. Nothing
  warns on a failed renewal today.

Checks:

- The site returns 200.
- `aws route53 list-hosted-zones` no longer lists `mccorlabs.com`.

NOT PROVEN: that changing `validation_record_fqdns` plans no replace. If it does, allowlist
`module.certificate[0].aws_acm_certificate_validation.this`.

## Adding a future app

1. Its own Cloudflare token, named `<App> Cloudflare API Token`, with only the permissions its
   deploy needs (no zone permission), and a copy under the same name in the Secrets vault.
2. Deploy the prod Worker and the `<app>-dev` Worker.
3. Attach `<app>.mccorlabs.com` and `dev.<app>.mccorlabs.com` through the API (3.1), then check
   them as in 3.3.

Nothing changes in this repo.

## What to update when a hostname changes

- Claude or ChatGPT connectors: re-add and sign in again.
- Sign-in redirect addresses: the Access application, Supabase.
- Turnstile widget hostnames.
- The 1Password field `MCP_URL` and the GitHub variable `MCP_URL`.
- `server.json`, the registry manifest.
- CI live-check addresses.
- `README.md` and `CLAUDE.md`.

## Who does what

| Action                                                                              | Who       |
| ----------------------------------------------------------------------------------- | --------- |
| Change name servers at Namecheap                                                    | Owner     |
| Re-add connectors and sign in                                                       | Owner     |
| Tokens, custom domains, Supabase, 1Password fields, Terraform, deploys, every check | Assistant |

The assistant's Cloudflare connection writes Workers, DNS, Access and Turnstile settings but cannot
read or create API tokens (403, "No OAuth scope covers this endpoint"). Token work uses the
1Password item "Cloudflare Create API Tokens Token", with the owner's OK each time.

## Cost per month

|                                   | Today | After both plans |
| --------------------------------- | ----- | ---------------- |
| Route 53 zone for `mccorlabs.com` | $0.50 | $0               |
| Cloudflare free zone              | n/a   | $0               |
| Workers Paid                      | $5.00 | $5.00            |
