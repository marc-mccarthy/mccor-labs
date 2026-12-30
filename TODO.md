# TODO

Created: 2026-10-17. Last update: 2026-12-29.

The one list of unfinished work for mccorlabs.com. The live lab (phase 2) design and plan are in
`docs/plans/live-lab.md`.
Verified on 2026-10-17 and 2026-10-18 against the repo, origin/main and the live site: 8 read-only
agents graded every line of the old plans and content docs, and a Playwright pass over 12 routes at
1440 and 390 px ran on this branch. It replaces planned-enhancements, site-holes, LEFTOVERS,
CONTENT-TODO, combine-docs-todos, the phone-field plan, the stag-charge prompt notes, the "Should
This Be AI?" design doc and the phase 0 to 3 plans. Phases 0, 1 and 3 and phone T1 to T8 are shipped;
their code is the reference (map under "Live lab plan" in that file).

## Pipeline and tooling follow-ups (added 2026-12-24)

- Code review of this branch, 2026-12-24, findings still open (each re-checked 2026-12-28):
  - Redeploying a commit from before this branch fails: every job in `deploy.yml` checks out `inputs.ref` and read `.node-version` and `app.prod.env`, which `origin/main` does not have (`git ls-tree --name-only origin/main`). Needs: the owner's call: fall back to the old names, or say in the README that older commits roll back by a revert pull request.
  - A Markdown-only pull request skips `pnpm format:check` (`scripts/changed-paths.sh:8` skips `*.md`; `ci.yml` runs `pnpm check` only when `code` is true; `.prettierignore` does not exclude Markdown), so a badly formatted doc fails the next code pull request. Needs: nothing.
  - `pnpm deploy:prod` and `deploy:dev` (`package.json:27-28`) run `infra/deploy.sh`, which never builds the API (`grep -n 'api build' infra/deploy.sh` is empty), so they ship whatever is in `app/api/dist`. Needs: nothing; build first.
  - Clearing the `LAB_LIVE` field stops a laptop deploy: `infra/deploy.sh:35-43` rejects an empty setting and does not exempt `NEXT_PUBLIC_LAB_LIVE`, while the README says any value but `1` leaves the lab off. Needs: nothing.
  - P2-T35 in `docs/plans/live-lab.md` still says to add the literal line `NEXT_PUBLIC_LAB_LIVE=1` to `app.prod.env`; `scripts/app-env.test.sh:18-19` rejects any line that is not an `op://` reference. Needs: nothing; reword the step to set the 1Password field.
- Prove the workflows on GitHub: `ci.yml` is the one `gate` job and `deploy.yml` the three jobs `guard`, `build`, `deploy`, all on `ubuntu-24.04-arm`, and none has run there in this form (`actionlint` is not installed, so each was parsed as YAML and its step references checked). Not yet seen on arm64: the Playwright install, `setup-tflint`, the trivy action and the gitleaks download. Never run at all: the `Smoke` step (`scripts/smoke.sh`), the retest steps in the `build` job (they run only when the merge changed the tested files) and `production-check.yml`. Needs: a pull request into `develop` that touches `infra/`, then a docs-only one, then `gh workflow run production-check.yml` once it is on `develop`.
- First deploy with `GET /status`: the plan adds the `status` Lambda, its role, log group and Function URL, a `/status` behaviour on the distribution and a `PutItem` grant for the digest, and deletes nothing. `jobs.digest` is `null` until the digest's next Monday run, so the daily check opens its issue until then, and stays open on its own if the digest fails. Needs: the owner to read the plan in the deploy run, and to expect that issue.
- First prod deploy on Node 26 and AWS provider 6.75.0: the four Lambdas move to `nodejs26.x` (`infra/modules/lab_api/*.tf`) and the root lock moved from 6.66.0. Only `terraform validate` and `terraform test` ran. Needs: the owner to read the plan in the deploy run before it applies.
- `app/web/src/content/legal.ts:347`: the terms title `'Terms'` mutated to `""` survives (`stryker run --mutate "src/content/legal.ts:347-358"`). Needs: nothing; assert the title in `legal.test.ts`.
- Full mutation run: `pnpm test:mutate` has only been proven on one file per package (`app/api/src/lib/ulid.ts` 92.59%, `app/web/src/lib/cn.ts` 83.33%). Needs: nothing; run it and kill the survivors.
- Test gaps Stryker found: `app/api/src/lib/ulid.ts:12` (`time < 0` to `false` survives) and `:18` (`time / 32` to `time * 32` survives); `app/web/src/lib/cn.ts:8` (`'hero'` and `'hero-lg'` to `""` survive). Needs: nothing; add the tests.
- `LAB_LIVE` field ids: the new hidden field in `McCor Labs Prod` and `McCor Labs Dev` has a generated id, not `LAB_LIVE` like the other fields (`op item get "McCor Labs Dev" --format json`). References by name work. Needs: the owner's call on whether to recreate it with a matching id.
- `scripts/changed-paths.sh:2`: removing `set -euo pipefail` survives mutation, because the script has no failing command to trip it. Needs: nothing.
- `README.md` still reads like a template in places: `## Where this goes` (line 12) tells the reader to "put all of it in your website's git repo", `## Your real frontend` (line 228) repeats `## The website` (line 237), the intro uses `example.com` while later sections use `mccorlabs.com`, and `## Layout` (line 18) is a file tour. Needs: the owner's OK to delete those sections and name the real domain.

## Differences from the repo standard (added 2026-12-27)

Found by the audit against `~/repos/CLAUDE.md`. Each needs the owner's call before it changes.

- `tflint` and `trivy` in CI now install the versions pinned in `.mise.toml` (0.64.0 and 0.74.0) in place of the actions' defaults, and that has not run on GitHub. Needs: the first pull request into `develop` that touches infra.
- `op_repo_token` does not set the repo variable `OP_TOKEN_EXPIRES`, though `~/repos/CLAUDE.md` ("CI access") says it does: `grep -c OP_TOKEN_EXPIRES ~/repos/dotfiles/thegoods/.config/zsh/03-config/functions/23-op-repo-token.zsh` prints 0. The token was renewed on 2026-12-29 and the variable set by hand to `2027-03-28` (89 days). Needs: the owner's call in `dotfiles`: make the helper set it, or change the standard. The October service account, also named `McCor Labs`, is still live until it expires; revoke it in 1Password web, Developer, Service Accounts.
- Dev takes the shared dev password on its next deploy: `DEV_DOMAIN_PASSWORD` is in `McCor Labs Dev` and `McCor Labs Prod`, and the old fields `BASIC_AUTH_USER` and `BASIC_AUTH_PASSWORD` were deleted from both on 2026-12-30 (owner's call). Until this branch deploys, `dev.mccorlabs.com` still asks for the old user and password, which are now only in each item's version history, so `pnpm smoke:dev` fails with 401; and the env files on `develop` and `main` still read the deleted fields (`git show origin/develop:app.dev.env | grep -c BASIC_AUTH` prints 2), so a deploy or rollback of a commit from before this branch fails at `op run`. Needs: nothing but the merge.
- GitHub settings differ from the standard (`gh api repos/marc-mccarthy/mccor-labs`): the default branch is `main`, squash and rebase merges are allowed, and Dependabot alerts and security updates are off. Needs: the owner to say ship; they are set right after the merge.

## Domain and store setup (added 2026-12-24)

Owner's ruling 2026-12-24: `mccorlabs.com` stays the one working domain (site, mail, app hosts), app
ids are `com.mccorlabs.<app>`, and the Apple developer name will be "McCarthy Labs". The store
accounts are planned for mid-January 2027.

- D-U-N-S number for McCarthy Labs LLC: none yet, and Apple and Google both require it for a company account; Google says it can take up to 30 days (support.google.com/googleplay/android-developer/answer/10841920). Needs: the owner requests it from Dun & Bradstreet.
- `mccarthylabs.ai` is unregistered (`whois mccarthylabs.ai`: "Domain not found") and another firm of the same name could take it. Needs: the owner's yes or no on buying it as a redirect (80 USD a year at Cloudflare, two-year minimum).
- Apple developer name "McCarthy Labs": Apple allows a name other than the legal one only if it is a registered trade name, and fixes it at the first app (developer.apple.com/help/app-store-connect/create-an-app-record/set-your-developer-name). Needs: the owner asks the Minnesota Secretary of State whether dropping "LLC" needs an assumed-name certificate.
- App-link files: `curl -s -o /dev/null -w '%{http_code}' https://mccorlabs.com/.well-known/assetlinks.json` gives 404 and no `apple-app-site-association` exists in `app/web/public`. Needs: nothing until an app lists the bare domain; each app's own host serves its own files.
- WHOIS for `mccorlabs.com` hides the owner (`whois mccorlabs.com`: "WITHHELD FOR PRIVACY"); Apple checks that the domain is "associated with your organization". Needs: the owner's call on showing McCarthy Labs LLC and a business address at Namecheap.

## M2 Site fixes (Lead B)

- SEO: `alternates.canonical` per page, `openGraph.url`, `og:locale` `en_US`, Organization or
  ProfessionalService JSON-LD in the root layout (`app/web/src/app/layout.tsx:22`).
- Titles: home `<title>` is only "McCarthy Labs" and the H1 is a slogan; the 404 page title is also
  "McCarthy Labs".
- `/.well-known/security.txt` (contact and expiry) and `/llms.txt` built from the content modules.
- Icons: a 180×180 PNG apple-touch-icon and `/favicon.ico` (`layout.tsx:20` points at an SVG; both
  paths 404). No text in the image.
- `/work/`: indexable stub; add `robots: { index: false }` and drop `/work` from the Services excerpt
  (`content/substance.ts:107`).
- Show the lab subtitle (`content/lab/copy.ts:16`, defined, never rendered).
- `/lab/evals/` says every run is shown, failed runs included, while 5 failed runs left no trace. Make
  the copy true without inventing claims.
- Privacy text describes the live lab (Bedrock) while it is not live (`legal.ts:30,90-98`). Fix the
  wording or gate it on `env.labLive`; the owner approves the text.
- Cache: media and fonts are `max-age=86400` (`.github/workflows/deploy.yml:188`); hero video is
  1.09 MB. Content-hash and serve `immutable`, or raise `max-age`.
- Deploy gate: `deploy.yml` needs only build and terraform; `ci.yml` runs on pull_request only.
- Hard budgets in `app/web/tests/e2e/budgets.spec.ts:11-15`: no initial-JS, TBT or LCP-time limit.
- Guard test that fails the build on any `TODO(owner)` in `app/web/src/content` (today `legal.test.ts:136,158` cover two sections only).
- Mobile home performance (last Lighthouse 59, TBT 3,970 ms): defer the three.js scene until idle or visible, poster first on mobile, re-run Lighthouse 3 times and take the median.
- Owner rulings 2026-10-18: Lead B drafts all copy and the owner approves it; media and fonts get a
  content hash plus `immutable` caching; deferring the three.js scene on mobile is in scope; the UI
  review findings from #32 (`PageHeader` reduced-motion line and 30vh height, `ProcessScroller`
  offset, `CtaBlock` eyebrow, `SystemsScene` rule, `DeliveredStrip` heading) are intended and stay.
- CSP e2e check: `app/web/tests/e2e/csp.spec.ts` loads every route with `local.csp` from
  `infra/modules/static_site/main.tf` applied and fails on any violation (see M3).
- Owner rulings 2026-10-18 (continued): the deploy gate is the `ci.yml` quality job only (lint,
  types, unit tests); the `TODO(owner)` guard allows none since 2026-12-24 (the 6 in `legal.ts` were taken off
  the live pages) and fails on any new one; hashed names are `<name>.<8 lowercase hex>.<ext>` under `media/` and `fonts/` only.

### M2 tasks

- [x] T1 SEO metadata: canonical, `openGraph.url`, `og:locale`, JSON-LD.
- [x] T2 `/work` noindex, Services excerpt, lab subtitle (after T1).
- [x] T3 Home and 404 titles; drafted strings for owner approval (after T1).
- [x] T4 Evals and privacy wording made true, gated on `env.labLive`; owner approval.
- [x] T5 `TODO(owner)` guard test.
- [x] T6 `security.txt` and `llms.txt`; owner approval.
- [x] T7 `apple-touch-icon.png` and `favicon.ico` (after T1).
- [x] T8 Build-time content hash of media and fonts. The 27 unused files under `app/web/public` stay
      for now and are listed in `docs/unused-brand-media.md`.
- [x] T9 `deploy.yml` serves hashed media and fonts `immutable` (after T8).
- [x] T10 Deploy gate on the quality job (after T9).
- [x] T11 Lighthouse median of 3, mobile baseline and TBT diagnosis. Mobile `/` median: score 88,
      TBT 72 ms, LCP 3,842 ms (simulated throttling on the hero image). The recorded 59 / 3,970 ms
      did not reproduce.
- [x] T12 Mobile poster first and deferred scene: skipped, owner ruling 2026-10-18. Mobile passes
      the 85 target and the scene already defers to idle, so there is no measured lever.
- [x] T13 `csp.spec.ts`: all 12 routes pass under the enforced policy. Lead A can switch
      `main.tf:101` from Report-Only to enforced.
- [x] T14 Hard budgets on `/`: initial JS 260 kB; TBT 200 ms and LCP 450 ms at 4× CPU throttle,
      tripled on CI. Measured worst of 5: 224,076 B, 51 ms, 148 ms; a 12-run replica reached 174 ms
      and 296 ms, so the local limits sit above that.
- [x] V Final verification: two verifiers (web app; build, CI and e2e) passed every criterion with
      exit-code evidence and agreed in the challenge round.
- Owner note: `security.txt` `Expires` is build time plus 180 days, so the file goes stale if no
  deploy runs for 180 days. A scheduled monthly deploy would guarantee it; not done.

## M3 Infra hardening (Lead A; show the terraform plan before apply)

- CSP (owner ruling 2026-10-18: no report endpoint). Browser CSP reports cannot carry the signed
  `x-amz-content-sha256` header the `/api/*` OAC routes need, so a report endpoint would have to be a
  new public one. Instead: Lead B adds an e2e check that loads every route with the CSP from
  `infra/modules/static_site/main.tf` applied and fails on any violation; then Lead A switches the
  header from `Content-Security-Policy-Report-Only` (`main.tf:101`) to enforced. Enforcing as written
  blocks WebAssembly (no `'wasm-unsafe-eval'`) and any off-origin fetch (`connect-src 'self'`).
- Done: DMARC is enforced. Since 2026-12-15 it is the mail provider's policy, `p=reject`, through a
  `_dmarc` entry in `MAIL_CNAMES` ([README](../../README.md#mail)); site mail is
  DKIM-signed by SES with the domain key, so it still passes. CAA at the apex allows `amazon.com`,
  `letsencrypt.org`, and `pki.goog` and `ssl.com` for Cloudflare's own certificates. Cloudflare's
  hidden CAA records allow wildcards, so `issuewild ";"` does not block them (`infra/dns.tf`, test
  `infra/tests/dns.tftest.hcl`).
  Live after merge and deploy; check the terraform plan in the deploy run.
- Not doing: TLS-RPT (large providers report only for domains with MTA-STS or DANE) and MTA-STS (needs
  a new `mta-sts` host and certificate; low value at this mail volume).
- Done on `feat/site-fixes`: any `.../index.html` now 301s to its directory in one hop, `www`
  included (`infra/modules/static_site/viewer_request.js.tftpl`, tests in
  `tests/viewer_request.test.ts`). Not fixing: unknown paths still 301 to a trailing slash before
  the 404; the function cannot see which pages exist without a route list kept in sync with the build.

## M4 Live lab

Bedrock works. AWS Support enabled it on 2026-12-08 (case 179313023300256, account 150701180133),
after an account-level restriction had failed every eval run with `Error 002: Access to Bedrock
models is not allowed for this account`. A Nova 2 Lite `Converse` call answered on 2026-12-08, and
eval run 48239882882 passed through the `mccorlabs-github-evals` role on 2026-12-09. AWS granted
default quotas only; ask on the case for more if the lab hits them.

Design and tasks are in `docs/plans/live-lab.md`. All agent tasks are built.
T31: the owner approved the privacy wording as written on 2026-12-09. T34 on 2026-12-09: lab worst
case 11.19 USD a month; November was 48.90 USD, 40.50 of it an RDS instance that ran Nov 1-23 and is
gone; December runs about 10.50 USD a month, so 10.50 + 11.19 + 1.80 = 23.49 is under the 25 USD
budget, and the owner raised `brake_usd` from 22 to 24 so a worst-case month does not trip the
brake; the brake action is `STANDBY`, `APPLY_IAM_POLICY`, `AUTOMATIC`. T35: `app.prod.env` sets
`NEXT_PUBLIC_LAB_LIVE=1`; the kill flag is turned on after that deploy. Added beyond the plan on
the owner's call (2026-12-09): `RecordedArgue.tsx` shows the recorded argue run next to
`RecordedRace`, and `alarms.tf` alarms the lab Function URL on 5xx like contact and feedback (a 503
"busy" reply counts too).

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
- Stag charge hero video: the Kling prompt chain is under "Stag charge video prompts" below. Whether the video is finished is unknown.

## Stag charge video prompts

Goal: get the stag to rear up, charge the lens and burst into particles using only text prompts and the existing start frame. No new images.

Idea: give Kling one action per generation and extend the same video, instead of asking for every action in one 5s clip.

### How to extend a video in Kling

From Kling's guide ([Extend with Prompts](https://kling.ai/quickstart/ai-video-extension)):

1. Generate the first video as usual.
2. When it finishes, open the **Extend** tab at the bottom left of the video.
3. Choose a mode:
   - **Auto-Extend:** no prompt. The model continues the video on its own.
   - **Customized Extend:** you type a prompt for what happens next. Use this one.
4. Paste the next step's prompt and generate. Each extension adds about 4 to 5 seconds.
5. Repeat on the extended video for the next step. Videos can be extended up to 3 minutes total.

Kling's notes:

- Prompt formula: **Subject + Movement**, one main subject.
- "The prompt needs to be consistent with the main subject of the original video; unrelated text may cause a camera cut or transition."
- Extending is random. It may take several tries to get a good result.
- Each extension is a separate generation and uses credits ([atlascloud](https://www.atlascloud.ai/blog/guides/kling-ai-video-length-limit)).

The guide does not say which models support Extend. Check that the Extend tab appears under your Kling 3.0 video.

### Steps

#### 1. Rear up

- Start frame: `/Users/mj/Downloads/mccor-stag-starting.png`
- Length: 5s
- End frame: none

```
Fixed tripod shot. The glowing wireframe stag lifts its front legs off the floor and stands tall on its hind legs, chest raised, front hooves pawing the air, then lands back on all four hooves in a flash of orange light.
```

#### 2. Extend: charge

```
Fixed tripod shot. The stag turns to face the camera and gallops straight at the lens along the right side of the frame, growing larger with every stride until its head and antlers fill the screen.
```

#### 3. Extend: impact

```
Fixed tripod shot. The stag's antlers strike the lens, the screen cracks like glass, and the stag bursts into glowing orange shards, wireframe fragments and sparks that fill the whole screen.
```

### If there is no Extend tab

Pause each finished clip on its last frame and screenshot it. Use that screenshot as the start frame for the next step's prompt. It is still Kling's own frame, not a new asset.

### Tips

- Generate 4 versions at each step and extend only the best one.
- Keep "Fixed tripod shot" at the start of every prompt.
- Keep the stag as the only subject in every prompt, so Kling does not cut away.

### Why this should work better

- Each prompt is one simple action, which matches Kling's prompt guidance.
- Each step starts where the last one ended, so there is never a big jump between frames.
- "The screen cracks like glass" gives the model something it can draw on the screen itself, instead of asking the stag to pass through the camera. This is an inference, not verified.

### Not verified

- Whether Kling 3.0 on the website shows the Extend tab.
- How reliable this is overall. Splitting the actions should help, but the success rate is unknown until it is run.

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
  memory, client email triage, site assistant, MCP server. Glass-box retrieval was rejected.
- Known conflicts: the inquiry desk needs message bodies stored (phase 0 stores none); the weekly inquiry report needs CloudFront access logs (the privacy policy says none are kept); the site assistant and "Your Request, Explained" need a WAF web ACL (out of scope today). Full costs and ordering: `git show 44db8f8^:docs/plans/planned-enhancements.md`.

## Accepted risks

- No WAF or per-visitor rate limit (no `wafv2` in `infra/`).
- `github-terraform` and `dev-github-terraform` have AdministratorAccess (`infra/bootstrap/iam.tf:31,40`).
- No SES configuration set.
- The brake does not deny `dynamodb:UpdateItem` (`infra/modules/lab_api/brake.tf`).

## Unverified (needs AWS or the owner)

SES reply test to an outside address (P0-T21); privacy approvals (P0-T23, P2-T31, P3-T29); live form email check
(P0-T25); P2-T1 pre-flight; P2-T34 cost gate; P3-T20 and T21 `terraform plan` checks; mailbox MFA
claim (`legal.ts:193`); mobile Lighthouse (last 59); 24-month retention confirmation; contact,
feedback and digest smoke tests; guardrail and brake applied in AWS; Bedrock request logging off;
real budget value (bootstrap default 5, plan assumes 25); Lighthouse on `/process/`, `/careers/`, `/privacy/`, `/terms/`, `/work/`; OG image rendering per platform; the Google Calendar booking page.
