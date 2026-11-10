# Architecture drift

Created: 2026-10-28 · Updated: 2026-11-10

## Goal

Keep the current shape (static export on S3 + CloudFront, Lambda Function URLs behind CloudFront
OAC, one Terraform root plus bootstrap, pnpm workspace). Remove duplication and drift found in the
2026-10-27 architecture review, and take mail off EC2. No framework or tooling swaps.

Rulings carried over from the review:

- Ruling: keep Next.js static export, Function URLs, single Terraform root; no Turborepo, API
  Gateway, environments or CDK (cost if wrong: a later migration, none of these block scaling at
  two packages).
- Ruling: SES receive-and-forward replaces docker-mailserver on EC2; no mailboxes, each address
  forwards to a personal inbox and replies go out through SES SMTP. Amazon WorkMail closed to new
  customers on 2026-04-30 and ends 2027-03-31, so AWS has no mailbox product (cost if wrong:
  adding a hosted mailbox provider later and re-pointing MX).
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

## T6 Mail off EC2 (SES forwarding)

The mail server (`infra/modules/mailserver`) is the largest fixed cost: `t4g.small`, Elastic IP,
two 20 GB gp3 volumes, 6-hourly snapshots and a health check, about $20 a month. Outside the module
only `ses_identity_arn` and `alerts_topic_arn` are read (`infra/main.tf:60,64`).

- ST1 Prerequisite: SES production access (`open-work.md` P0-T21). Forwarding to verified
  addresses works in the sandbox; replies to outside addresses do not.
- ST2 Rename the module to `infra/modules/mail` with a `moved` block per kept resource, so SES
  identity, DKIM, SPF, DMARC, BIMI, the SMTP IAM user and key, the `smtp_password` parameter, the
  SNS alerts topic and the `bounces` alarm are not recreated.
- ST3 Replace `MAILBOXES` (local part => display name) with `MAIL_FORWARDS` (local part =>
  destination address). `ADMIN_MAILBOX` stays and is validated against its keys; it still feeds
  `contact_to` (`infra/main.tf:62`) and the DMARC `rua` (`mailserver/main.tf:333`).
- ST4 Inbound: MX `10 inbound-smtp.<region>.amazonaws.com`; one active
  `aws_ses_receipt_rule_set` with a rule for every `MAIL_FORWARDS` address, spam and virus scan on,
  actions S3 then Lambda; private S3 bucket with a 7-day expiry.
- ST5 Forward Lambda `app/api/src/handlers/forward.ts`, same shape as `digest.ts` and wired like
  `digest.tf`: drop on `spamVerdict` or `virusVerdict` FAIL, read the raw message from S3, set
  `From` to the receiving address with the original sender's name, `Reply-To` to the original
  sender, strip `Return-Path`, `Sender` and `DKIM-Signature`, `SendRawEmail` to the destination.
  IAM: `s3:GetObject` on the bucket, `ses:SendRawEmail` on the domain identity only.
- ST6 Outbound: each person adds Gmail "Send mail as" (or their client's equivalent) with
  `email-smtp.<region>.amazonaws.com:587`, STARTTLS, the SMTP key id and `smtp_password`. SPF stays
  `include:amazonses.com -all`; DKIM is SES's, so DMARC aligns.
- ST7 Delete: EC2, EIP, both EBS volumes, attachment, VPC, subnet, route table, IGW, security
  group, instance role and profile, DLM policy and role, `random_password.mailbox`, mailbox and
  sender-name parameters, `mail_a` record, health check, alarms `smtp_down`, `host`, `disk`,
  `memory`, `snapshots`, `cpu_credits`, `templates/setup.sh.tftpl`,
  `infra/tests/sync-accounts.test.sh`, `infra/tests/sync-names.test.sh` and their steps in
  `.github/workflows/terraform.yml:40,42`, `INSTANCE_TYPE` and `MAIL_VOLUME_GB` variables, outputs
  `server_name`, `client_settings`, `public_ip`, `instance_id`, `passwords`
  (`infra/outputs.tf:28-57`; `addresses` and `alerts_topic_arn` stay), the `MAILBOXES` guard in
  `infra/deploy.sh:7`, the mail-server rows and settings in `README.md:6,28,49,52,75,134`, and
  the mailbox items in `open-work.md` (webmail, mailbox MFA).
- ST8 Retarget `override_module` in `infra/tests/dns.tftest.hcl:8` and
  `infra/tests/evals.tftest.hcl:8` to `module.mail`; tests for `forward.ts` cover header rewrite,
  verdict drop and unknown recipient.
- ST9 Deploy order: add the destroyed addresses to `infra/destroy-allowlist.txt` for this one
  apply; apply; send a test to each address from an outside account and reply from the client;
  remove the allowlist entries; delete the leftover DLM snapshots by hand
  (`aws ec2 describe-snapshots --owner-ids self --filters Name=tag:Backup,Values=<snapshot_tag>`).
- Accept: `terraform plan` shows moves for kept resources and destroys only the listed ones;
  `pnpm -F api exec vitest related app/api/src/handlers/forward.ts --run` passes; a message to
  each address arrives at its destination and a reply from it reaches an outside inbox with DMARC
  pass; next month's bill has no EC2, EIP, EBS, snapshot or health-check lines.
- Ruling: forward with `From` rewritten to the receiving address and `Reply-To` set to the sender,
  not the original `From` (cost if wrong: SES rejects unverified senders and DMARC fails).
- Ruling: raw mail kept 7 days in S3, then expired (cost if wrong: a lost forward cannot be
  replayed after a week).

## Order

T1 and T2 independent. T3, T4, T5 after T2 so the new checks cover them. T6 last, on its own PR,
after SES production access.
