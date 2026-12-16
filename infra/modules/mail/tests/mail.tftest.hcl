mock_provider "aws" {
  mock_resource "aws_ses_domain_dkim" {
    defaults = { dkim_tokens = ["a", "b", "c"] }
  }
}

mock_provider "cloudflare" {}

variables {
  name               = "t"
  domain_name        = "example.com"
  zone_id            = "Z1"
  cloudflare_zone_id = "CF1"
  admin_mailbox      = "marcm"
  alarm_topic_arn    = "arn:aws:sns:us-east-1:111111111111:t-mail-alerts"
  mx                 = { "mx.example.net" = 50 }
  spf_include        = "_spf.example.net"
  cnames             = { "key1._domainkey" = "key1.dkim.example.net" }
  verify_txt         = "example_ownership_proof=abc123"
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

  assert {
    condition     = keys(cloudflare_dns_record.mx) == ["mx.example.net"] && cloudflare_dns_record.mx["mx.example.net"].name == "example.com" && cloudflare_dns_record.mx["mx.example.net"].priority == 50 && cloudflare_dns_record.mx["mx.example.net"].zone_id == "CF1"
    error_message = "Cloudflare must copy each MX host with its priority into the Cloudflare zone."
  }

  assert {
    condition     = toset([for r in cloudflare_dns_record.apex_txt : r.content]) == toset(["\"v=spf1 include:_spf.example.net include:amazonses.com -all\"", "\"example_ownership_proof=abc123\""]) && alltrue([for r in cloudflare_dns_record.apex_txt : r.name == "example.com" && r.type == "TXT"])
    error_message = "Cloudflare must copy SPF and the ownership value as quoted apex TXT records."
  }

  assert {
    condition     = keys(cloudflare_dns_record.mail_cname) == ["key1._domainkey"] && cloudflare_dns_record.mail_cname["key1._domainkey"].name == "key1._domainkey.example.com" && cloudflare_dns_record.mail_cname["key1._domainkey"].content == "key1.dkim.example.net"
    error_message = "Cloudflare must copy each provider signing CNAME under the mail domain."
  }

  assert {
    condition     = alltrue(concat([for r in cloudflare_dns_record.mail_cname : r.proxied == false], [for r in cloudflare_dns_record.dkim : r.proxied == false]))
    error_message = "Every signing CNAME in Cloudflare must be DNS-only."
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

  assert {
    condition     = keys(cloudflare_dns_record.apex_txt) == ["v=spf1 include:_spf.example.net include:amazonses.com -all"]
    error_message = "An empty ownership value must not add an empty Cloudflare TXT record."
  }
}

run "own_dmarc_policy" {
  command = plan

  assert {
    condition     = aws_route53_record.dmarc.type == "TXT" && aws_route53_record.dmarc.records == toset(["v=DMARC1; p=quarantine; rua=mailto:marcm@example.com"])
    error_message = "With no _dmarc entry in cnames, the module must publish its own DMARC policy as TXT."
  }

  assert {
    condition     = cloudflare_dns_record.dmarc.name == "_dmarc.example.com" && cloudflare_dns_record.dmarc.type == "TXT" && cloudflare_dns_record.dmarc.content == "\"v=DMARC1; p=quarantine; rua=mailto:marcm@example.com\""
    error_message = "Cloudflare must copy the module's own DMARC policy as a quoted TXT record."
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

  assert {
    condition     = cloudflare_dns_record.dmarc.type == "CNAME" && cloudflare_dns_record.dmarc.content == "dmarcroot.example.net" && cloudflare_dns_record.dmarc.proxied == false && keys(cloudflare_dns_record.mail_cname) == ["key1._domainkey"]
    error_message = "Cloudflare must copy the provider's DMARC CNAME once, DNS-only, and not also as a mail CNAME."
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

  assert {
    condition     = cloudflare_dns_record.bimi.name == "default._bimi.example.com" && cloudflare_dns_record.bimi.type == "TXT" && cloudflare_dns_record.bimi.content == "\"v=BIMI1; l=https://example.com/bimi/logo.svg; a=\""
    error_message = "Cloudflare must copy the BIMI record as a quoted TXT record."
  }
}

run "site_sending_kept" {
  command = plan

  assert {
    condition     = aws_ses_domain_identity.main.domain == "example.com" && length(aws_route53_record.dkim) == 3
    error_message = "The SES identity and its three signing records must stay, or the website cannot send mail."
  }

  assert {
    condition     = length(cloudflare_dns_record.dkim) == 3 && alltrue([for r in cloudflare_dns_record.dkim : r.type == "CNAME" && r.zone_id == "CF1"])
    error_message = "Cloudflare must copy all three SES signing CNAMEs."
  }

  assert {
    condition     = aws_cloudwatch_metric_alarm.bounces.alarm_name == "t-mail-ses-bounce-rate" && aws_cloudwatch_metric_alarm.bounces.alarm_actions == toset(["arn:aws:sns:us-east-1:111111111111:t-mail-alerts"])
    error_message = "The SES bounce alarm must keep its name and publish to the topic it is given."
  }
}

run "spf_include_required" {
  command = plan

  variables {
    spf_include = ""
  }

  expect_failures = [var.spf_include]
}
