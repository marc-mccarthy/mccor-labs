# Architecture drift

Created: 2026-10-28 · Updated: 2026-12-15

## Goal

Keep the current shape (static export on S3 + CloudFront, Lambda Function URLs behind CloudFront
OAC, one Terraform root plus bootstrap, pnpm workspace). Remove duplication and drift found in the
2026-10-27 architecture review, and take mail off EC2. No framework or tooling swaps.

Rulings carried over from the review:

- Ruling: keep Next.js static export, Function URLs, single Terraform root; no Turborepo, API
  Gateway, environments or CDK (cost if wrong: a later migration, none of these block scaling at
  two packages).
- Ruling (2026-12-14, replaces SES receive-and-forward): a hosted mailbox provider replaces
  docker-mailserver on EC2, because the owner wants real team mailboxes. Amazon WorkMail ends
  2027-03-31, so AWS has no mailbox product. Terraform owns only the mail DNS records; the site
  still sends through SES (cost if wrong: re-pointing MX at another provider, a settings change).
- Ruling: no stored mail is migrated; the owner keeps none (cost if wrong: mail on the EBS volume
  is gone after the destroy).

## T1 Shared validation package

Contact rules live twice: `app/web/src/lib/contact.ts:33-55` and
`app/api/src/lib/contactInput.ts:27-39`. Lab response types are also hand-mirrored, and
`app/web/src/lib/labCost.test.ts:2` already reaches into `app/api` by relative path.

- ST1 Add `app/shared` (`name: shared`, `private`, `type: module`, `exports` map for `./contact`
  and `./lab`), listed by the existing `app/*` workspace glob.
- ST2 Move the contact field rules and error-code union into `app/shared/src/contact.ts`. Web and
  api import it with `workspace:*`. Keep honeypot and `MIN_FILL_MS` server-only.
- ST3 Move the lab request and response types and `PRICES` into `app/shared/src/lab.ts`; delete the
  relative import in `labCost.test.ts`.
- ST4 Add `app/shared` to `eslint.config.ts` `projectService` and to CI `quality` (`tsc`, `lint`,
  `test:run`).
- Accept: `pnpm -F web exec vitest related app/web/src/lib/contact.ts --run` and
  `pnpm -F api exec vitest related app/api/src/lib/contactInput.ts --run` pass; grep for
  `../../../api/` in `app/web` returns nothing.
- Ruling: plain TypeScript, no zod (cost if wrong: adding zod later is additive, the schema shape
  stays).

## T2 Orphan checks

No caller exists for `*.tftest.hcl`, `infra/modules/static_site/tests/viewer_request.test.mjs`
or `.github/scripts/eval-cap.test.sh`.

- ST1 Add a `terraform test` step per module and root to `.github/workflows/terraform.yml` after
  `validate`, and to the `terraform` pre-push block in `lefthook.yml`.
- ST2 Run `node infra/modules/static_site/tests/viewer_request.test.mjs` and
  `.github/scripts/eval-cap.test.sh` from `terraform.yml`.
- ST3 Add `pnpm -F api lint`, `tsc` and `test:run` to the lefthook pre-push block.
- Accept: `terraform.yml` green on a PR touching `infra/`; a deliberately broken assert in one
  `.tftest.hcl` fails the workflow.

## T3 One publish path

`infra/deploy.sh:138` serves media and fonts with a one-day cache; `deploy.yml:196` serves them
immutable.

- ST1 Extract the sync, invalidate, stale-delete and verify steps into `infra/publish.sh`
  (immutable for `_next/static`, `media`, `fonts`; revalidate for the rest).
- ST2 `deploy.sh publish` and `deploy.yml` both call `infra/publish.sh`.
- ST3 Fix `README.md:281` to match.
- Accept: `shellcheck infra/publish.sh` clean; `deploy.yml` deploy job uses only the script.

## T4 Hardcodes

- ST1 Account id `150701180133` in `infra/backend.tf:3`, `infra/bootstrap/backend.tf:3`,
  `deploy.yml:124`, `eval.yml:77`: read from `data.aws_caller_identity` where Terraform allows,
  from a single `AWS_ACCOUNT_ID` 1Password field in workflows. Backend blocks cannot use variables,
  so keep the bucket name there but derive it once in `README.md`.
- ST2 `infra/modules/lab_api/lab_iam.tf:9` kill-flag path uses `var.name`.
- ST3 Guardrail SSM path: `infra/evals.tf:10` is `/${var.NAME}/labs/evals/guardrail`,
  `app/api/evals/src/cli.ts:25` is literal. Pass the path to the CLI as an env var set by
  `eval.yml` from the Terraform output.
- ST4 Model id lives only in `infra/modules/lab_api/variables.tf:45`; Lambdas read it from env,
  `app/api/src/config.ts:1` goes.
- Accept: grep for `150701180133` outside `backend.tf` returns nothing; grep for `mccorlabs/` in
  `app/api` and `infra/modules` returns nothing.

## T5 Lambda boilerplate

Role, policy, log group and function are repeated in `lab_api/main.tf`, `feedback.tf`,
`digest.tf`; `requiredEnv` is copied in all three handlers.

- ST1 One `locals.functions` map and `for_each` over `aws_lambda_function`,
  `aws_cloudwatch_log_group`, `aws_iam_role`; per-function policy statements stay explicit.
- ST2 Move `requiredEnv` to `app/api/src/lib/env.ts`; handlers import it.
- ST3 Delete `aws_iam_role.lab`, `aws_iam_role_policy.lab`, `aws_cloudwatch_log_group.lab` and
  `aws_ssm_parameter.lab_enabled` until the lab Lambda exists, or build the function in the same
  change.
- Accept: `terraform plan` shows moves only (`moved` blocks), no replace;
  `pnpm -F api exec vitest related app/api/src/handlers/*.ts --run` passes.
- Ruling: `for_each` over a local map, not a submodule (cost if wrong: a submodule later is a
  mechanical extraction).

## T6 Mail off EC2 (hosted mailboxes)

Done on 2026-12-15: mailboxes moved to a hosted provider and the EC2 server was removed. The
lasting design is in [README](../../README.md#mail).

## Order

T1 and T2 independent. T3, T4, T5 after T2 so the new checks cover them. T6 last, on its own PR.
