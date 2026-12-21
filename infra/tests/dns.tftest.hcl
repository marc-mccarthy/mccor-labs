mock_provider "aws" {
  mock_data "aws_iam_policy_document" {
    defaults = { json = "{\"Version\":\"2012-10-17\"}" }
  }
}

mock_provider "cloudflare" {}

override_module {
  target = module.mail
  outputs = {
    ses_identity_arn = "arn:aws:ses:us-east-1:111111111111:identity/example.com"
  }
}

override_module {
  target = module.certificate
  outputs = {
    certificate_arn = "arn:aws:acm:us-east-1:111111111111:certificate/abc"
  }
}

override_module {
  target = module.site
  outputs = {
    bucket_name              = "t-site"
    distribution_id          = "EABC"
    distribution_domain_name = "d1.cloudfront.net"
  }
}

override_resource {
  target          = module.lab_api[0].aws_bedrock_guardrail.lab
  override_during = plan
  values          = { guardrail_arn = "arn:aws:bedrock:us-east-1:111111111111:guardrail/abc123" }
}

override_data {
  target = module.lab_api[0].data.aws_caller_identity.current
  values = { account_id = "111111111111" }
}

override_data {
  target = data.aws_iam_openid_connect_provider.github
  values = { arn = "arn:aws:iam::111111111111:oidc-provider/token.actions.githubusercontent.com" }
}

override_data {
  target = data.aws_caller_identity.current
  values = { account_id = "111111111111" }
}

override_resource {
  target          = aws_iam_role.evals
  override_during = plan
  values          = { arn = "arn:aws:iam::111111111111:role/t-github-evals", name = "t-github-evals" }
}

override_resource {
  target          = aws_ssm_parameter.eval_guardrail
  override_during = plan
  values          = { arn = "arn:aws:ssm:us-east-1:111111111111:parameter/t/labs/evals/guardrail" }
}

variables {
  NAME                  = "t"
  DOMAIN_NAME           = "example.com"
  ADMIN_MAILBOX         = "marcm"
  ALERT_EMAIL           = "alerts@example.com"
  GITHUB_SUBJECT_PREFIX = "repo:owner@1/repo@2"
  MAIL_MX               = { "mx.example.net" = 50 }
  MAIL_SPF_INCLUDE      = "_spf.example.net"
  MAIL_CNAMES           = { "key1._domainkey" = "key1.dkim.example.net" }
  MAIL_VERIFY_TXT       = "example_ownership_proof=abc123"
  CLOUDFLARE_ACCOUNT_ID = "acct123"
  CLOUDFLARE_API_TOKEN  = "token123"
}

run "caa_records" {
  command = plan

  assert {
    condition     = alltrue([for r in cloudflare_dns_record.caa : r.name == "example.com" && r.type == "CAA" && r.data.flags == 0 && r.ttl == 3600])
    error_message = "Every CAA record must sit at the zone apex, with a one-hour TTL."
  }

  assert {
    condition     = toset([for r in cloudflare_dns_record.caa : "${r.data.tag} ${r.data.value}"]) == toset(["issue amazon.com", "issue letsencrypt.org", "issue pki.goog; cansignhttpexchanges=yes", "issue ssl.com", "issuewild ;"])
    error_message = "Cloudflare CAA must allow ACM and Let's Encrypt, plus Google Trust Services and SSL.com for Cloudflare's own certificates. Cloudflare adds hidden records that allow wildcards, so issuewild ; does not block them there."
  }
}

run "prod_owns_the_zone" {
  command = plan

  assert {
    condition     = length(cloudflare_zone.this) == 1 && cloudflare_zone.this[0].name == "example.com" && cloudflare_zone.this[0].account.id == "acct123" && cloudflare_zone.this[0].type == "full" && length(data.cloudflare_zone.parent) == 0
    error_message = "The prod stack must own a full Cloudflare zone in the given account and look up nothing."
  }

  assert {
    condition     = toset(keys(cloudflare_dns_record.site)) == toset(["example.com", "www.example.com"]) && alltrue([for r in cloudflare_dns_record.site : r.type == "CNAME" && r.content == "d1.cloudfront.net" && r.proxied == false && r.ttl == 300])
    error_message = "The apex and www must be DNS-only CNAMEs to CloudFront, with a five-minute TTL."
  }

  assert {
    condition     = toset(local.hostnames) == toset(["example.com", "www.example.com"])
    error_message = "The prod stack must serve the apex and www."
  }

  assert {
    condition     = length(module.mail) == 1 && local.ses_identity_arn == "arn:aws:ses:us-east-1:111111111111:identity/example.com"
    error_message = "The prod stack must own the mail records and send through its own SES identity."
  }
}

run "dev_writes_into_the_parent_zone" {
  command = plan

  variables {
    ENV                 = "dev"
    DOMAIN_NAME         = "dev.example.com"
    ROUTE53_ZONE_NAME   = "example.com"
    BASIC_AUTH_USER     = "dev"
    BASIC_AUTH_PASSWORD = "0123456789abcdef"
  }

  override_data {
    target = data.aws_region.current
    values = { region = "us-east-1" }
  }

  override_data {
    target = data.cloudflare_zone.parent
    values = { zone_id = "CFPARENT" }
  }

  assert {
    condition     = length(cloudflare_zone.this) == 0 && length(cloudflare_dns_record.caa) == 0
    error_message = "The dev stack must not create a Cloudflare zone or a Cloudflare CAA record."
  }

  assert {
    condition     = keys(cloudflare_dns_record.site) == ["dev.example.com"] && cloudflare_dns_record.site["dev.example.com"].zone_id == "CFPARENT" && cloudflare_dns_record.site["dev.example.com"].proxied == false
    error_message = "The dev stack must write exactly one DNS-only Cloudflare site record, into the parent zone."
  }


  assert {
    condition     = length(module.mail) == 0 && local.ses_identity_arn == "arn:aws:ses:us-east-1:111111111111:identity/example.com"
    error_message = "The dev stack must have no mail records and send through the parent domain's SES identity."
  }

  assert {
    condition     = local.zone_name == "example.com"
    error_message = "The dev stack's contact mail must come from and go to the parent domain."
  }

  assert {
    condition     = length(aws_sns_topic.alerts) == 1 && aws_sns_topic.alerts[0].name == "t-mail-alerts"
    error_message = "The dev stack must still get its own alerts topic."
  }
}

run "dev_requires_a_parent_zone" {
  command = plan

  variables {
    ENV                 = "dev"
    DOMAIN_NAME         = "dev.example.com"
    BASIC_AUTH_USER     = "dev"
    BASIC_AUTH_PASSWORD = "0123456789abcdef"
  }

  expect_failures = [var.ROUTE53_ZONE_NAME]
}

run "dev_requires_a_password" {
  command = plan

  variables {
    ENV               = "dev"
    DOMAIN_NAME       = "dev.example.com"
    ROUTE53_ZONE_NAME = "example.com"
  }

  expect_failures = [var.BASIC_AUTH_USER]
}

run "zone_must_be_a_parent" {
  command = plan

  variables {
    DOMAIN_NAME       = "dev.example.com"
    ROUTE53_ZONE_NAME = "other.com"
  }

  expect_failures = [var.ROUTE53_ZONE_NAME]
}

run "password_both_or_neither" {
  command = plan

  variables {
    BASIC_AUTH_USER = "dev"
  }

  expect_failures = [var.BASIC_AUTH_PASSWORD]
}

run "password_long_enough" {
  command = plan

  variables {
    BASIC_AUTH_USER     = "dev"
    BASIC_AUTH_PASSWORD = "short"
  }

  expect_failures = [var.BASIC_AUTH_PASSWORD]
}
