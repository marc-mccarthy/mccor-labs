mock_provider "aws" {
  mock_data "aws_iam_policy_document" {
    defaults = { json = "{\"Version\":\"2012-10-17\"}" }
  }

  mock_data "aws_availability_zones" {
    defaults = { names = ["us-east-1a"] }
  }

  mock_resource "aws_ses_domain_dkim" {
    defaults = { dkim_tokens = ["a", "b", "c"] }
  }
}

mock_provider "random" {}

variables {
  name          = "t"
  domain_name   = "example.com"
  zone_id       = "Z1"
  mailboxes     = { marcm = "Marc M" }
  admin_mailbox = "marcm"
  alert_email   = "ops@example.net"
  mx            = { "mx.example.net" = 50 }
  spf_include   = "_spf.example.net"
  cnames        = { "key1._domainkey" = "key1.dkim.example.net" }
  verify_txt    = "example_ownership_proof=abc123"
}

run "hosted_mail_records" {
  command = plan

  assert {
    condition     = aws_route53_record.mx.records == toset(["50 mx.example.net"])
    error_message = "MX must point at the mail provider's hosts, each with its priority."
  }

  assert {
    condition     = aws_route53_record.spf.records == toset(["v=spf1 include:_spf.example.net include:amazonses.com -all", "example_ownership_proof=abc123"])
    error_message = "The apex TXT set must hold one SPF record naming the mail provider and SES, plus the provider's ownership value."
  }

  assert {
    condition     = aws_route53_record.mail_cname["key1._domainkey"].name == "key1._domainkey.example.com" && aws_route53_record.mail_cname["key1._domainkey"].records == toset(["key1.dkim.example.net"])
    error_message = "Each provider signing record must be a CNAME under the mail domain."
  }
}

run "no_ownership_value" {
  command = plan

  variables {
    verify_txt = ""
  }

  assert {
    condition     = aws_route53_record.spf.records == toset(["v=spf1 include:_spf.example.net include:amazonses.com -all"])
    error_message = "An empty ownership value must not add an empty TXT string."
  }
}

run "own_dmarc_policy" {
  command = plan

  assert {
    condition     = aws_route53_record.dmarc.type == "TXT" && aws_route53_record.dmarc.records == toset(["v=DMARC1; p=quarantine; rua=mailto:marcm@example.com"])
    error_message = "With no _dmarc entry in cnames, the module must publish its own DMARC policy as TXT."
  }
}

run "provider_dmarc_policy" {
  command = plan

  variables {
    cnames = { "key1._domainkey" = "key1.dkim.example.net", "_dmarc" = "dmarcroot.example.net" }
  }

  assert {
    condition     = aws_route53_record.dmarc.name == "_dmarc.example.com" && aws_route53_record.dmarc.type == "CNAME" && aws_route53_record.dmarc.records == toset(["dmarcroot.example.net"])
    error_message = "A _dmarc entry in cnames must turn the DMARC record into a CNAME to the provider's policy."
  }

  assert {
    condition     = keys(aws_route53_record.mail_cname) == ["key1._domainkey"]
    error_message = "The _dmarc entry must not also be published as a second record at the same name."
  }
}

run "bimi" {
  command = plan

  assert {
    condition     = aws_route53_record.bimi.name == "default._bimi.example.com"
    error_message = "BIMI record must sit at default._bimi.<domain>."
  }

  assert {
    condition     = aws_route53_record.bimi.type == "TXT"
    error_message = "BIMI record must be TXT."
  }

  assert {
    condition     = aws_route53_record.bimi.records == toset(["v=BIMI1; l=https://example.com/bimi/logo.svg; a="])
    error_message = "BIMI record must point at the logo served from the apex domain."
  }
}

run "sender_names" {
  command = plan

  variables {
    mailboxes = { marcm = "Marc McCarthy", mariem = "Marie O'Neil-Smith Jr." }
  }

  assert {
    condition     = aws_ssm_parameter.sender_name["marcm"].name == "/t/mail/_names/marcm"
    error_message = "Sender names must live under <prefix>/_names so the account sync skips them."
  }

  assert {
    condition     = aws_ssm_parameter.sender_name["marcm"].value == "Marc McCarthy" && aws_ssm_parameter.sender_name["marcm"].type == "String"
    error_message = "Each mailbox's display name must be published as a plain String parameter."
  }

  assert {
    condition     = aws_ssm_parameter.sender_name["mariem"].value == "Marie O'Neil-Smith Jr."
    error_message = "Apostrophes, dashes and dots must be allowed in names."
  }
}

run "rejects_unsafe_sender_name" {
  command = plan

  variables {
    mailboxes = { marcm = "Marc \"x\" <evil@example.org>" }
  }

  expect_failures = [var.mailboxes]
}
