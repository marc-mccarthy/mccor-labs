# Hosted mailboxes

Created: 2026-12-14 · Updated: 2026-12-15

## Goal

Replace the EC2 mail server with the cheapest real mailboxes for the team, and remove the server
from Terraform. Old stored mail is not kept. The website contact form keeps sending through SES.

This plan replaces the SES-forwarding ruling and task T6 in
[architecture-drift.md](architecture-drift.md) (lines 16-21 and 98-146). Merge B below rewrites
those sections.

Do this plan before [app-subdomains.md](app-subdomains.md). Mail changes in place on Route 53 with
the existing pipeline, and the server is gone before the zone is copied to Cloudflare.

## How well this is checked

- Researched on 2026-12-14 against the live AWS account, this repo and the providers' own pages.
- Merge B was checked by an independent code review on 2026-12-15: no correctness findings. Its
  local plan showed exactly the 46 allowlisted destroys, and the guard passed.
- The owner chose to merge B on 2026-12-15, the day of the MX switch, instead of waiting step 6's
  2 to 3 days.
- Items marked NOT PROVEN are settled by the step named next to them.

## Decisions

- **Provider: Purelymail, $10 a year for the whole account.** Any number of users and domains,
  IMAP, SMTP and webmail, about 3,000 outside messages a day.
  Source: https://purelymail.com/pricing
- **Runner-up: Migadu Micro, $19 a year.** It caps sending at 20 messages a day across everyone.
  Its one advantage is a mature Terraform provider for mailboxes. Source:
  https://www.migadu.com/pricing/
- **AWS has no mailbox product.** Amazon WorkMail ends 2027-03-31.
- **Mailboxes are created in Purelymail, not in Terraform.** The one Terraform provider for
  Purelymail is too immature to adopt. Terraform owns only the DNS records.
- **Nothing is hard-coded to the provider.** Four variables hold the provider's DNS values, so
  changing provider or domain is a settings change.
- **The module is slimmed in place.** It keeps its name and call, so no `moved` blocks are needed
  and every delete address is exactly `module.mailserver[0].…`.
- **Changes land through CI on `main`.** A laptop apply skips the plan guard, and the next `main`
  deploy would rebuild the server from `main`'s code.

Known risk with Purelymail: a small company with no service guarantee, one inbound mail host, and
a few outages in the past year. The domain is yours, so moving to Migadu later is a change to the
four variables.

## Cost per month

|                                                                                      | Per month    |
| ------------------------------------------------------------------------------------ | ------------ |
| Mail server today (public address $3.60, disks $3.20, snapshots $0.36, alarms $0.20) | $7.36        |
| Mail server once the free `t4g.small` trial ends (adds $12.26)                       | about $19.63 |
| Purelymail                                                                           | $0.83        |

AWS pages give 2026-12-31 as the trial end. NOT PROVEN: one researcher could not confirm the date.

## What stays and what goes

All addresses start with `module.mailserver[0].`.

**Stays (10 resources)**

- `aws_ses_domain_identity.main` and `aws_ses_domain_dkim.main`: the contact and digest Lambdas
  send through them (`infra/modules/lab_api/main.tf:87`).
- `aws_route53_record.dkim[0..2]`: the three SES signing records.
- `aws_route53_record.dmarc`: now a CNAME to the provider's policy (see DNS records).
- `aws_route53_record.bimi`: unchanged.
- `aws_sns_topic.alerts` and `aws_sns_topic_subscription.alerts`: six website alarms publish to
  the topic (`infra/main.tf:64`). Keep the name, or the subscription must be confirmed again.
- `aws_cloudwatch_metric_alarm.bounces`: still protects contact form sending.

**Changes in place (2 resources)**

- `aws_route53_record.mx`: the provider's MX.
- `aws_route53_record.spf`: merged SPF plus the provider's ownership value. Route 53 holds every
  apex TXT value in one record set.

**Goes (46 resources)**

The instance, Elastic IP, both disks and the attachment, the VPC and its parts, the security group
and rules, the instance role and profile, the snapshot policy and role, the health check, six host
alarms, the SES relay user and key, the mailbox passwords and their SSM parameters, and the
`mail` A record. The full list is the allowlist in merge B.

## DNS records

| Type  | Name                     | Value                                                           | Known now     |
| ----- | ------------------------ | --------------------------------------------------------------- | ------------- |
| TXT   | apex                     | `purelymail_ownership_proof=<code>`                             | After sign-up |
| TXT   | apex                     | `v=spf1 include:_spf.purelymail.com include:amazonses.com -all` | Yes           |
| MX    | apex                     | `50 mailserver.purelymail.com`                                  | Yes           |
| CNAME | `purelymail1._domainkey` | `key1.dkimroot.purelymail.com`                                  | Yes           |
| CNAME | `purelymail2._domainkey` | `key2.dkimroot.purelymail.com`                                  | Yes           |
| CNAME | `purelymail3._domainkey` | `key3.dkimroot.purelymail.com`                                  | Yes           |
| CNAME | `_dmarc`                 | `dmarcroot.purelymail.com`                                      | Yes           |

Source:
https://support.purelymail.com/support/solutions/articles/159000360245-setting-up-your-custom-domain-dns-records-mx-spf-dkim-dmarc-

- **DMARC uses Purelymail's policy** (owner decision, 2026-12-15), so Purelymail's domain check
  passes on every line. The policy is `v=DMARC1; p=reject; ruf=mailto:dmarc@purelymail.com`: mail
  that fails is rejected, and reports go to Purelymail, not to the admin mailbox.
- A `_dmarc` entry in `MAIL_CNAMES` switches it on. Without that entry the module publishes its own
  policy, `v=DMARC1; p=quarantine; rua=mailto:<admin mailbox>`. A CNAME cannot share a name with a
  TXT, so one resource holds either form and switching replaces the record.
- Website mail still passes under `p=reject`: SES signs it as `mccorlabs.com`.
- The Purelymail signing names do not clash with the three SES names.
- Purelymail's checker accepts the `-all` SPF ending (confirmed 2026-12-15).

## Settings

New fields in the 1Password item `McCor Labs/McCor Labs`, each with a `TF_VAR_` line in `app.env`:

| Variable           | Type                            | Value                                  |
| ------------------ | ------------------------------- | -------------------------------------- |
| `MAIL_MX`          | `map(number)`, host to priority | `{ "mailserver.purelymail.com" = 50 }` |
| `MAIL_SPF_INCLUDE` | `string`                        | `_spf.purelymail.com`                  |
| `MAIL_CNAMES`      | `map(string)`, label to target  | the four CNAME records above           |
| `MAIL_VERIFY_TXT`  | `string`                        | `purelymail_ownership_proof=<code>`    |

The fields must exist before each merge. CI resolves every `TF_VAR_` line with `op run`
(`.github/workflows/deploy.yml:133-135`) and `infra/deploy.sh:32` rejects empty values.

Terraform inside the module:

```hcl
locals {
  apex_txt = compact([
    "v=spf1 include:${var.spf_include} include:amazonses.com -all",
    var.verify_txt,
  ])
}

resource "aws_route53_record" "mx" {
  zone_id = var.zone_id
  name    = var.domain_name
  type    = "MX"
  ttl     = 600
  records = [for host, priority in var.mx : "${priority} ${host}"]
}

resource "aws_route53_record" "spf" {
  zone_id = var.zone_id
  name    = var.domain_name
  type    = "TXT"
  ttl     = 600
  records = local.apex_txt
}

resource "aws_route53_record" "mail_cname" {
  for_each = var.cnames
  zone_id  = var.zone_id
  name     = "${each.key}.${var.domain_name}"
  type     = "CNAME"
  ttl      = 600
  records  = [each.value]
}
```

## Steps

Each step names who does it, the check that proves it, and how to undo it.

### 1. Sign up (owner)

- Sign up at https://purelymail.com/signup and choose "Pay $10 and sign up". Trial accounts have
  very low sending limits.
- Turn on two-step login.
- Read the ownership code.
- Check: the account page shows a paid account.
- Undo: refund within 30 days, less $3.

### 2. Add the settings (assistant)

- Add the four `MAIL_*` fields to the 1Password item and the four `TF_VAR_MAIL_*` lines to
  `app.env`. In this step `MAIL_MX` holds the current value, `{ "mail.mccorlabs.com" = 10 }`, so
  merge A1 does not move mail.
- Check: `op run --env-file=app.env -- sh -c 'test -n "$TF_VAR_MAIL_MX" && echo ok'` prints `ok`.
- Undo: delete the fields and lines.

### 3. Merge A1: publish the provider's records, MX unchanged (assistant)

Files:

- `infra/modules/mailserver/main.tf:312-326` and `variables.tf`: the Terraform above.
- `infra/main.tf:32-44`, `infra/variables.tf`, `app.env`.
- `infra/tests/dns.tftest.hcl:64-72`, `infra/tests/evals.tftest.hcl:64-72`: the new variables.
- `infra/modules/mailserver/tests/mailserver.tftest.hcl`: assertions for MX, SPF and the CNAMEs.
- `README.md:75`.

Expected plan: 3 to add (the signing CNAMEs), 1 to change (apex TXT), 0 to destroy. The MX record
shows no change. `aws_instance.mail` shows no change.

- Check: `dig +short TXT mccorlabs.com` shows the merged SPF and the ownership value.
- Check: `dig +short CNAME purelymail1._domainkey.mccorlabs.com` returns
  `key1.dkimroot.purelymail.com.`
- Check: mail to an existing mailbox still arrives on the old server.
- Undo: revert the commit.

### 4. Add the domain and mailboxes (owner)

- In Purelymail add `mccorlabs.com`, press "Check DNS records", then press Save. Sending fails with
  a 503 error if Save is skipped.
- Create `marcm`, `mariem`, `nateb` and `ashleyt`.
- Add routing rules sending `postmaster`, `abuse` and `website` to `marcm`. The contact form sends
  to `marcm` (`infra/main.tf:62`), and SES bounce notices go to `website`.
- Log in to webmail once as each user.
- NOT PROVEN: that the domain saves while MX still points at the old server. **Stop rule: if it
  refuses, stop here.** Mail still works on the old server. Do not switch MX before the domain and
  the four users exist, or mail bounces.
- The checker accepts `-all` (confirmed 2026-12-15).

### 5. Merge A2: switch MX (assistant, after the owner confirms step 4)

- Change the 1Password field `MAIL_MX` to `{ "mailserver.purelymail.com" = 50 }` and trigger a
  deploy.
- Expected plan: 0 to add, 1 to change (MX), 0 to destroy.
- Check: `dig +short MX mccorlabs.com @ns-232.awsdns-29.com` returns
  `50 mailserver.purelymail.com.`
- Check: a message from an outside account reaches each of the four mailboxes.
- Check: a message from one mailbox to Gmail shows `dkim=pass`, `spf=pass` and `dmarc=pass` in its
  headers.
- Check: a contact form submission arrives in `marcm`.
- Check: in Purelymail, "Check DNS records" passes; press Save again.
- Undo: set `MAIL_MX` back and deploy. The old server is still running.

### 6. Wait 2 to 3 days

The old MX had a 600-second lifetime, so a little mail can still reach the old server just after
the switch. Anyone expecting mail in that window checks the old inbox once.

### 7. Merge B: remove the server (assistant, after the owner says go)

Before merging, run a local plan to a file outside the repo and pass it through the guard:
`terraform show -json <plan> | scripts/plan-guard.sh infra/destroy-allowlist.txt`. It needs
`pnpm -F api build` first, because `infra/modules/lab_api/main.tf:112` hashes `contact.zip`. A
wrong allowlist is otherwise found only after merge, and it blocks the site deploy too.

Edit:

- `infra/modules/mailserver/main.tf`, `monitoring.tf`, `outputs.tf`, `variables.tf`.
  - Inputs become `name`, `domain_name`, `zone_id`, `admin_mailbox`, `alert_email`, `mx`,
    `spf_include`, `cnames`, `verify_txt`.
  - Outputs become `alerts_topic_arn` and `ses_identity_arn` only.
  - Remove the locals `fqdn`, `addresses`, `snapshot_tag` and the data sources nothing uses.
- `infra/main.tf:39-43`: drop `mailboxes`, `instance_type`, `mail_volume_gb`.
- `infra/outputs.tf:26-48, 55-59`: delete; keep `alerts_topic_arn`.
- `infra/variables.tf:60-90`: delete `MAILBOXES`, `INSTANCE_TYPE`, `MAIL_VOLUME_GB`. Change the
  `ADMIN_MAILBOX` check from "a key of MAILBOXES" to a local-part pattern.
- `app.env:16-18`, `infra/deploy.sh:6-7, 35`.
- `infra/modules/mailserver/tests/mailserver.tftest.hcl`, `infra/tests/dns.tftest.hcl:68`,
  `infra/tests/evals.tftest.hcl:68`.
- `.github/workflows/terraform.yml:39-42`: the two sync test steps.
- `.trivyignore.yaml:8-13`; keep 14-16 for the SNS topic.
- `README.md:6, 28, 49, 52, 75, 134`.
- `docs/plans/architecture-drift.md:16-21, 98-146` and
  `docs/plans/open-work.md:96, 131, 228, 250, 403`.

Delete:

- `infra/modules/mailserver/templates/setup.sh.tftpl`
- `infra/tests/sync-accounts.test.sh`
- `infra/tests/sync-names.test.sh`

Keep the `random` provider in `infra/main.tf:6` until merge C. It is still needed to destroy the
four passwords in state.

`infra/destroy-allowlist.txt` for this merge. Remove the two stale `kirstenh` lines.

```
module.mailserver[0].aws_cloudwatch_metric_alarm.cpu_credits
module.mailserver[0].aws_cloudwatch_metric_alarm.disk
module.mailserver[0].aws_cloudwatch_metric_alarm.host
module.mailserver[0].aws_cloudwatch_metric_alarm.memory
module.mailserver[0].aws_cloudwatch_metric_alarm.smtp_down
module.mailserver[0].aws_cloudwatch_metric_alarm.snapshots
module.mailserver[0].aws_dlm_lifecycle_policy.mail
module.mailserver[0].aws_ebs_volume.mail
module.mailserver[0].aws_eip.mail
module.mailserver[0].aws_iam_access_key.smtp
module.mailserver[0].aws_iam_instance_profile.instance
module.mailserver[0].aws_iam_role.dlm
module.mailserver[0].aws_iam_role.instance
module.mailserver[0].aws_iam_role_policy.instance
module.mailserver[0].aws_iam_role_policy_attachment.dlm
module.mailserver[0].aws_iam_role_policy_attachment.ssm
module.mailserver[0].aws_iam_user.smtp
module.mailserver[0].aws_iam_user_policy.smtp
module.mailserver[0].aws_instance.mail
module.mailserver[0].aws_internet_gateway.mail
module.mailserver[0].aws_route53_health_check.smtp
module.mailserver[0].aws_route53_record.mail_a
module.mailserver[0].aws_route_table.mail
module.mailserver[0].aws_route_table_association.mail
module.mailserver[0].aws_security_group.mail
module.mailserver[0].aws_ssm_parameter.mailbox["ashleyt"]
module.mailserver[0].aws_ssm_parameter.mailbox["marcm"]
module.mailserver[0].aws_ssm_parameter.mailbox["mariem"]
module.mailserver[0].aws_ssm_parameter.mailbox["nateb"]
module.mailserver[0].aws_ssm_parameter.sender_name["ashleyt"]
module.mailserver[0].aws_ssm_parameter.sender_name["marcm"]
module.mailserver[0].aws_ssm_parameter.sender_name["mariem"]
module.mailserver[0].aws_ssm_parameter.sender_name["nateb"]
module.mailserver[0].aws_ssm_parameter.smtp_password
module.mailserver[0].aws_subnet.mail
module.mailserver[0].aws_volume_attachment.mail
module.mailserver[0].aws_vpc.mail
module.mailserver[0].aws_vpc_security_group_egress_rule.all
module.mailserver[0].aws_vpc_security_group_ingress_rule.mail["http"]
module.mailserver[0].aws_vpc_security_group_ingress_rule.mail["imaps"]
module.mailserver[0].aws_vpc_security_group_ingress_rule.mail["smtp"]
module.mailserver[0].aws_vpc_security_group_ingress_rule.mail["submission"]
module.mailserver[0].random_password.mailbox["ashleyt"]
module.mailserver[0].random_password.mailbox["marcm"]
module.mailserver[0].random_password.mailbox["mariem"]
module.mailserver[0].random_password.mailbox["nateb"]
```

NOT PROVEN: that these addresses match state. Confirm first with
`terraform -chdir=infra state list | grep mailserver`.

Expected plan: 0 to add, 0 to change, 46 to destroy.

Checks:

- `aws ec2 describe-instances --filters Name=tag:Name,Values=mccorlabs-mail --query 'Reservations[].Instances[].State.Name'`
  returns `["terminated"]` or `[]`.
- `aws ec2 describe-addresses`, `aws ec2 describe-vpcs`, `aws route53 list-health-checks` and
  `aws dlm get-lifecycle-policies` are all empty.
- `aws cloudwatch describe-alarms --query 'length(MetricAlarms)'` returns `7`.
- `aws iam get-user --user-name mccorlabs-mail-relay` returns `NoSuchEntity`.
- `aws sesv2 get-email-identity --email-identity mccorlabs.com` still shows DKIM `SUCCESS`.
- A contact form submission still arrives.

Undo: none in practice. A revert builds a new empty server on a new address with new passwords.

### 8. Delete the leftover snapshots (assistant, only on the owner's say-so)

**This is the irreversible step.** Terraform's destroy leaves 56 disk snapshots that nothing will
ever delete: 28 from the current disk and 28 orphans from an older one. They are the last copy of
the old mail.

- Check before: `aws ec2 describe-snapshots --owner-ids self --query 'length(Snapshots)'` returns
  `56`.
- Check after: the same command returns `0`.

### 9. Merge C: clean up (assistant)

- Empty `infra/destroy-allowlist.txt`.
- Drop `random` from `infra/main.tf:6` and the lock file.
- Remove the 1Password fields `MAILBOXES`, `INSTANCE_TYPE` and `MAIL_VOLUME_GB`.
- Check: the plan shows 0 to destroy and the guard passes with an empty allowlist.
- Undo: revert.

## Who does what

| Action                                                                  | Who       |
| ----------------------------------------------------------------------- | --------- |
| Sign up, pay, two-step login                                            | Owner     |
| Add the domain, press Save, create the four mailboxes and routing rules | Owner     |
| 1Password fields, Terraform changes, merges, every check                | Assistant |
| Say go for merge B and for deleting the snapshots                       | Owner     |

Purelymail has an API that can add the domain and users. Where its token is created is NOT PROVEN,
so this plan uses the web page.
