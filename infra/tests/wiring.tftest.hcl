mock_provider "aws" {
  mock_data "aws_iam_policy_document" {
    defaults = { json = "{\"Version\":\"2012-10-17\"}" }
  }
  mock_data "aws_caller_identity" {
    defaults = { account_id = "111111111111" }
  }
  mock_data "aws_region" {
    defaults = { region = "us-east-1" }
  }
  mock_resource "aws_ses_domain_dkim" {
    defaults = { dkim_tokens = ["a", "b", "c"] }
  }
}

mock_provider "cloudflare" {}

override_resource {
  target          = aws_sns_topic.alerts
  override_during = plan
  values          = { arn = "arn:aws:sns:us-east-1:111111111111:t-mail-alerts" }
}

override_resource {
  target          = module.certificate[0].aws_acm_certificate.this
  override_during = plan
  values = {
    arn = "arn:aws:acm:us-east-1:111111111111:certificate/abc"
    domain_validation_options = [
      { domain_name = "example.com", resource_record_name = "_a.example.com.", resource_record_type = "CNAME", resource_record_value = "_a.acm-validations.aws." },
      { domain_name = "www.example.com", resource_record_name = "_b.www.example.com.", resource_record_type = "CNAME", resource_record_value = "_b.acm-validations.aws." },
    ]
  }
}

override_resource {
  target          = module.lab_api[0].aws_bedrock_guardrail.lab
  override_during = plan
  values          = { guardrail_arn = "arn:aws:bedrock:us-east-1:111111111111:guardrail/abc123" }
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

override_data {
  target = data.aws_iam_openid_connect_provider.github
  values = { arn = "arn:aws:iam::111111111111:oidc-provider/token.actions.githubusercontent.com" }
}

variables {
  NAME                  = "t"
  ENV                   = "prod"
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

run "prod_wiring" {
  command = plan

  assert {
    condition     = length(module.certificate) == 1 && length(module.lab_api) == 1 && length(module.mail) == 1
    error_message = "A prod stack with a domain must build one certificate, one lab API and one mail module."
  }

  assert {
    condition     = module.certificate[0].certificate_arn == "arn:aws:acm:us-east-1:111111111111:certificate/abc"
    error_message = "The certificate module must be built from this stack's inputs."
  }

  assert {
    condition     = toset(keys(module.lab_api[0].function_arns)) == toset(["contact", "feedback", "lab", "status"])
    error_message = "The site must get every lab API endpoint."
  }

  assert {
    condition     = local.dev_domain_password == ""
    error_message = "Prod must have no password."
  }
}

run "dev_wiring" {
  command = plan

  variables {
    ENV                 = "dev"
    DOMAIN_NAME         = "dev.example.com"
    ZONE_NAME           = "example.com"
    DEV_DOMAIN_PASSWORD = "0123456789abcdef" # gitleaks:allow
  }

  override_data {
    target = data.cloudflare_zone.parent
    values = { zone_id = "CFPARENT" }
  }

  override_resource {
    target          = module.certificate[0].aws_acm_certificate.this
    override_during = plan
    values = {
      arn                       = "arn:aws:acm:us-east-1:111111111111:certificate/dev"
      domain_validation_options = [{ domain_name = "dev.example.com", resource_record_name = "_c.dev.example.com.", resource_record_type = "CNAME", resource_record_value = "_c.acm-validations.aws." }]
    }
  }

  assert {
    condition     = length(module.mail) == 0 && length(module.certificate) == 1 && length(module.lab_api) == 1
    error_message = "Dev must build a certificate and a lab API but no mail module."
  }

  assert {
    condition     = nonsensitive(local.dev_domain_password) == "0123456789abcdef"
    error_message = "Dev must protect the site with the dev domain password."
  }
}

run "prod_ignores_the_dev_password" {
  command = plan

  variables {
    DEV_DOMAIN_PASSWORD = "0123456789abcdef" # gitleaks:allow
  }

  assert {
    condition     = nonsensitive(local.dev_domain_password) == ""
    error_message = "Prod must never ask for a password, even when it is handed the dev one."
  }
}

run "no_domain_wiring" {
  command = plan

  variables {
    DOMAIN_NAME = ""
  }

  assert {
    condition     = length(module.certificate) == 0 && length(module.lab_api) == 0 && length(module.mail) == 0
    error_message = "A stack without a domain must build no certificate, lab API or mail module."
  }
}
