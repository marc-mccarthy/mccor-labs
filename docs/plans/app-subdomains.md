# App subdomains

Created: 2026-12-14 · Updated: 2026-12-21

## Goal

Every Cloudflare app and MCP server answers at `<app>.mccorlabs.com`, with its dev copy at
`dev.<app>.mccorlabs.com`. The website stays on AWS under this repo's Terraform.

## Done

The DNS moved to Cloudflare on 2026-12-16, and every app and its dev copy answers at its
mccorlabs.com address. Route 53 was removed on 2026-12-21, so Cloudflare holds the only copy of
every record. How it works now is in the README:
[Cloudflare apps on mccorlabs.com](../../README.md#cloudflare-apps-on-mccorlabscom) and
[Environments](../../README.md#environments). The rest of the history is in git.

Ruling: app addresses are Worker custom domains attached once through the Cloudflare API, not by
the deploy scripts (cost if wrong: a later move back to per-deploy domains, which needs a zone
permission on every deploy token).

Ruling: the Route 53 removal keeps the setting name `ROUTE53_ZONE_NAME` (it now names the parent
Cloudflare zone) and leaves the bootstrap delegation set, which has `prevent_destroy` (cost if wrong:
a misleading setting name, and an unused delegation set until bootstrap is changed by hand).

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

When T1 is done, delete this plan.
