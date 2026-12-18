# App subdomains

Created: 2026-12-14 · Updated: 2026-12-18

## Goal

Every Cloudflare app and MCP server answers at `<app>.mccorlabs.com`, with its dev copy at
`dev.<app>.mccorlabs.com`. The website stays on AWS under this repo's Terraform.

## Done

The DNS moved to Cloudflare on 2026-12-16, and every app and its dev copy answers at its
mccorlabs.com address. How it works now is in the README:
[Cloudflare apps on mccorlabs.com](../../README.md#cloudflare-apps-on-mccorlabscom) and
[Environments](../../README.md#environments). The rest of the history is in git.

Ruling: app addresses are Worker custom domains attached once through the Cloudflare API, not by
the deploy scripts (cost if wrong: a later move back to per-deploy domains, which needs a zone
permission on every deploy token).

## Open work

- [ ] T1. Owner: re-add the Claude connectors at the new addresses and sign in once at each.
  - [ ] ST1. MedicarePRO first: `https://medicarepro-crm-mcp-server.mccorlabs.com/mcp`. Its old
        address no longer signs in.
  - [ ] ST2. Sleeper `https://sleeper-mcp-server.mccorlabs.com/mcp`, MNdex
        `https://mndex-mcp-server.mccorlabs.com/oauth/mcp`, OurFamilyWizard
        `https://ourfamilywizard-mcp-server.mccorlabs.com/mcp`, and the `dev.` copies in use.
  - [ ] ST3. Sign in to Lit & Found at `https://lit-and-found.mccorlabs.com` and
        `https://dev.lit-and-found.mccorlabs.com`.
  - NOT PROVEN until then: a real sign-in at the new MNdex, MedicarePRO, OurFamilyWizard and Lit &
    Found addresses. Their sign-in metadata names each new address.
- [ ] T2. Remove Route 53, from about 2026-12-23 (a week after the name-server switch). The final
      `main` apply deletes the zone, which cannot be undone, so it runs only on the owner's OK.
  - [ ] ST1. One change removes every Route 53 resource and lookup from the code; deleting the
        records alone is not enough, because the dev stack's `data.aws_route53_zone.parent`
        (`infra/dns.tf`) would fail on the next dev plan once the zone is gone:
    - `infra/dns.tf`: `aws_route53_zone.this`, `data.aws_route53_zone.parent`,
      `aws_route53_record.site` and `aws_route53_record.caa`.
    - `infra/main.tf`: the `zone_id` local. `ROUTE53_ZONE_NAME` stays as the parent zone's name,
      because `local.zone_name` and the Cloudflare lookup still use it.
    - `infra/modules/certificate/main.tf`: `aws_route53_record.validation`; point
      `validation_record_fqdns` at the Cloudflare records.
    - `infra/modules/mail/main.tf`: every `aws_route53_record`.
    - The `zone_id` inputs of the certificate and mail modules, the `name_servers` output and the
      root `DELEGATION_SET_ID` variable. Leave the bootstrap delegation set; it has
      `prevent_destroy`.
  - [ ] ST2. List each destroyed address in `infra/destroy-allowlist.txt`: dev's for the `develop`
        apply, prod's (including `aws_route53_zone.this[0]`) for the `main` apply. The merge into
        `develop` applies dev first, then `develop` → `main` applies prod; that order is required,
        because Route 53 refuses to delete a zone that still holds dev's records.
  - [ ] ST3. Update `infra/tests/*.tftest.hcl` and every README line that still names Route 53:
        the `infra/bootstrap` description (delegation set), the Cost table and its fixed-cost
        note, the Mail note that Route 53 keeps every apex TXT value in one set, "One-time setup"
        step 4, the Route 53 lines in "Environments", "Deleting", and "What Terraform doesn't do".
        Also every use of `DELEGATION_SET_ID`: `app.env`, `app.dev.env`, `infra/deploy.sh`,
        `infra/variables.tf` and the README's setup steps 2 and 3 and "Environments".
  - [ ] ST4. Add a CloudWatch alarm on the ACM `DaysToExpiry` metric to the existing alerts
        topic. Nothing warns on a failed renewal today.
  - [ ] ST5. Checks: the site returns 200; `aws route53 list-hosted-zones` no longer lists
        `mccorlabs.com`; both ACM certificates stay `ISSUED`.
  - NOT PROVEN: that changing `validation_record_fqdns` plans no replace. If it does, allowlist
    `module.certificate[0].aws_acm_certificate_validation.this`.

When both tasks are done, delete this plan.
