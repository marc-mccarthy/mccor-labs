# TODO

Created: 2026-10-17. Last update: 2026-12-30.

Work left for mccorlabs.com: one line per item, with its proof and what it needs.

## Pipeline and tooling

- Ship `feat/deploy-guards`: until it merges, dev keeps its old password and a deploy of any older commit fails (`git show origin/develop:app.dev.env | grep -c BASIC_AUTH` prints 2; those 1Password fields are deleted). Needs: the owner to say ship.
- `op_repo_token` does not set `OP_TOKEN_EXPIRES`, though `~/repos/CLAUDE.md` says it does (`grep -c OP_TOKEN_EXPIRES ~/repos/dotfiles/thegoods/.config/zsh/03-config/functions/23-op-repo-token.zsh` prints 0). Needs: the owner's call in `dotfiles`.
- The October 1Password service account `McCor Labs` is still live. Needs: the owner to revoke it in 1Password web, Developer, Service Accounts.
- A Markdown-only pull request skips `pnpm format:check` (`scripts/changed-paths.sh:8`), so a badly formatted doc fails the next code pull request. Needs: nothing.
- `pnpm deploy:prod` and `deploy:dev` never build the API (`grep -n 'api build' infra/deploy.sh` is empty), so they ship whatever is in `app/api/dist`. Needs: nothing.
- An empty `LAB_LIVE` field stops a laptop deploy (`infra/deploy.sh` rejects an empty setting), while the README says any value but `1` leaves the lab off. Needs: nothing.
- `README.md` reads like a template in places: `## Where this goes`, `## Your real frontend` repeating `## The website`, `example.com` in the intro, and a file tour under `## Layout`. Needs: the owner's OK to delete those sections.

## Tests

- `pnpm test:mutate` has never run in full: only `app/api/src/lib/ulid.ts` (92.59%) and `app/web/src/lib/cn.ts` (83.33%). Needs: nothing.
- Surviving mutants: `app/api/src/lib/ulid.ts:12` and `:18`, `app/web/src/lib/cn.ts:8`, and the terms title at `app/web/src/content/legal.ts:347`. Needs: nothing; add the tests.
- The start-up code of `app/api/src/handlers/digest.ts` has no test (12 mutants with no coverage under `stryker run --mutate src/handlers/digest.ts`). Needs: nothing.

## Site and infra

- The CSP is still report-only (`infra/modules/static_site/main.tf:104`), though `app/web/tests/e2e/csp.spec.ts` passes on all 12 routes. Needs: nothing; switch the header to enforced.
- `security.txt` `Expires` is build time plus 180 days, so it goes stale if no deploy runs for 180 days. Needs: the owner's call on a scheduled monthly deploy.

## Domain and store setup

- D-U-N-S number for McCarthy Labs LLC: none yet, and Apple and Google both require it for a company account; Google says it can take up to 30 days (support.google.com/googleplay/android-developer/answer/10841920). Needs: the owner requests it from Dun & Bradstreet.
- `mccarthylabs.ai` is unregistered (`whois mccarthylabs.ai`: "Domain not found") and another firm of the same name could take it. Needs: the owner's yes or no on buying it as a redirect (80 USD a year at Cloudflare, two-year minimum).
- Apple developer name "McCarthy Labs": Apple allows a name other than the legal one only if it is a registered trade name, and fixes it at the first app (developer.apple.com/help/app-store-connect/create-an-app-record/set-your-developer-name). Needs: the owner asks the Minnesota Secretary of State whether dropping "LLC" needs an assumed-name certificate.
- WHOIS for `mccorlabs.com` hides the owner (`whois mccorlabs.com`: "WITHHELD FOR PRIVACY"); Apple checks that the domain is "associated with your organization". Needs: the owner's call on showing McCarthy Labs LLC and a business address at Namecheap.

## Owner only

- A reply test to an outside address (P0-T21; SES production access is on as of 2026-11-10); a live form send (P0-T25).
- Legal pages: the 6 `TODO(owner)` lines were removed from the live pages on 2026-12-24 (owner's
  call), so these are missing from `app/web/src/content/legal.ts`, not drafted: a postal address
  (PO box) under "Who We Are", and "Liability" and "Governing Law" sections in the terms. Needs: the
  address, counsel's wording for both sections, and counsel's review of the whole terms page. Both
  pages are dated December 24, 2026 (`legal.ts:90,349`); change the date with the text.
- Approve privacy text (P0-T23, P2-T31, P3-T29); confirm 24-month retention and mailbox MFA
  (`legal.ts:193`).
- Named client claims with no case study (`proof.ts:4-5`, `services.ts:54`, `team.ts:10`).
- `careers.ts:72` "four engineers"; `team.ts` lists 4 people and only 3 titles say Engineer (Nate is Consultation Specialist).
- Careers roles lack location, pay and employment type; `legal.ts` has no applicant or CV section.
  Source text for these is in `docs/content/careers.md` and `job-postings.md`.
- The careers intro and a contact-form pointer from Careers are not on the site (`careers.md`).
- Contact success text "We will reply by email." (`ui.ts:53`) promises no reply time; the owner decides once the SES reply test passes.
- `docs/content/careers.md` does not know the live Software Engineer II role; `job-postings.md` contradicts itself (full-time against contract-to-start; an "offer stage" line no posting has). Fix before using them.
- Services says "how we price it" (`services/page.tsx:13,21`) and shows no price.
- Mixed British and American spelling: `careers.ts:63` "Scepticism" and `substance.ts:74` "Vectorise" beside `services.ts:108` "Prioritized". Needs: the owner picks one.
- "Senior" wording (`site.ts:4,6`) against the founder bio (`team.ts:10`).
- Team names are initials only, with no profile links.
- No social proof: no testimonials, LLC name, address or profile links (`Footer.tsx:36`).
- No Services-page link to the lab; it waits on the client claims.
- P1-T28 five moderated sessions and a screen-reader check; P3-T1 "Confirmed" name-map column.
- Stag charge hero video: the Kling prompt chain is in `docs/stag-charge-video-prompts.md`. Whether the video is finished is unknown.

## Not yet verified

- In AWS: the guardrail and brake are applied, Bedrock request logging is off, and the real budget value (bootstrap default 5, the plan assumes 25).
- The P3-T20 and T21 `terraform plan` checks.
- Live contact, feedback and digest sends.
- Lighthouse on `/process/`, `/careers/`, `/privacy/`, `/terms/` and `/work/`.
- How the OG image renders on each platform, and the Google Calendar booking page.

## Deferred features

- Analytics (Plausible or Umami); update `/privacy` first.
- Light mode and theme toggle.
- Blog / Insights.
- Case-study pages `/work/[slug]` (blocked on real projects and permission).
- Cloudflare Turnstile on the contact form if spam gets past the honeypot (the limit today is the
  DynamoDB daily cap, not API Gateway).

## Roadmap not started

- Spend brake extras: tag-filtered AI budget, tagged inference profiles, Cost Anomaly Detection, a
  cost-ledger page.
- Studio-facts file (rate card), AI inquiry desk, call-notes drafter, hourly canary, weekly inquiry
  report, "Your Request, Explained", drift ledger, game-day drills, weekly client updates, edge page
  weight, document X-ray (re-check Claude Haiku 4.5 end of life, passed 2026-10-16), private work
  memory, client email triage, site assistant, MCP server.
- Known conflicts: the inquiry desk needs message bodies stored (phase 0 stores none); the weekly inquiry report needs CloudFront access logs (the privacy policy says none are kept); the site assistant and "Your Request, Explained" need a WAF web ACL (out of scope today). Full costs and ordering: `git show 44db8f8^:docs/plans/planned-enhancements.md`.
