mock_provider "aws" {
  mock_resource "aws_ses_domain_dkim" {
    defaults = { dkim_tokens = ["a", "b", "c"] }
  }
}

mock_provider "cloudflare" {}

variables {
  name               = "t"
  domain_name        = "example.com"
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
    condition     = keys(cloudflare_dns_record.mx) == ["mx.example.net"] && cloudflare_dns_record.mx["mx.example.net"].name == "example.com" && cloudflare_dns_record.mx["mx.example.net"].priority == 50 && cloudflare_dns_record.mx["mx.example.net"].zone_id == "CF1"
    error_message = "MX must point at the mail provider's hosts, each with its priority, in the Cloudflare zone."
  }

  assert {
    condition     = toset([for r in cloudflare_dns_record.apex_txt : r.content]) == toset(["\"v=spf1 include:_spf.example.net include:amazonses.com -all\"", "\"example_ownership_proof=abc123\""]) && alltrue([for r in cloudflare_dns_record.apex_txt : r.name == "example.com" && r.type == "TXT"])
    error_message = "The apex must hold one SPF record naming the mail provider and SES, plus the provider's ownership value, as quoted TXT records."
  }

  assert {
    condition     = keys(cloudflare_dns_record.mail_cname) == ["key1._domainkey"] && cloudflare_dns_record.mail_cname["key1._domainkey"].name == "key1._domainkey.example.com" && cloudflare_dns_record.mail_cname["key1._domainkey"].content == "key1.dkim.example.net" && cloudflare_dns_record.mail_cname["key1._domainkey"].type == "CNAME"
    error_message = "Each provider signing record must be a CNAME under the mail domain."
  }

  assert {
    condition     = alltrue(concat([for r in cloudflare_dns_record.mail_cname : r.proxied == false], [for r in cloudflare_dns_record.dkim : r.proxied == false]))
    error_message = "Every signing CNAME must be DNS-only."
  }

  assert {
    condition = alltrue(concat(
      [for r in cloudflare_dns_record.dkim : r.ttl == 600],
      [for r in cloudflare_dns_record.mx : r.ttl == 600],
      [for r in cloudflare_dns_record.apex_txt : r.ttl == 600],
      [for r in cloudflare_dns_record.mail_cname : r.ttl == 600],
      [cloudflare_dns_record.dmarc.ttl == 600, cloudflare_dns_record.bimi.ttl == 600],
    ))
    error_message = "Every mail record must have a 600-second TTL."
  }
}

run "no_ownership_value" {
  command = plan

  variables {
    verify_txt = ""
  }

  assert {
    condition     = keys(cloudflare_dns_record.apex_txt) == ["v=spf1 include:_spf.example.net include:amazonses.com -all"]
    error_message = "An empty ownership value must not add an empty TXT record."
  }
}

run "own_dmarc_policy" {
  command = plan

  assert {
    condition     = cloudflare_dns_record.dmarc.name == "_dmarc.example.com" && cloudflare_dns_record.dmarc.type == "TXT" && cloudflare_dns_record.dmarc.content == "\"v=DMARC1; p=quarantine; rua=mailto:marcm@example.com\""
    error_message = "With no _dmarc entry in cnames, the module must publish its own DMARC policy as a quoted TXT record."
  }
}

run "provider_dmarc_policy" {
  command = plan

  variables {
    cnames = { "key1._domainkey" = "key1.dkim.example.net", "_dmarc" = "dmarcroot.example.net" }
  }

  assert {
    condition     = cloudflare_dns_record.dmarc.name == "_dmarc.example.com" && cloudflare_dns_record.dmarc.type == "CNAME" && cloudflare_dns_record.dmarc.content == "dmarcroot.example.net" && cloudflare_dns_record.dmarc.proxied == false
    error_message = "A _dmarc entry in cnames must turn the DMARC record into a DNS-only CNAME to the provider's policy."
  }

  assert {
    condition     = keys(cloudflare_dns_record.mail_cname) == ["key1._domainkey"]
    error_message = "The _dmarc entry must not also be published as a second record at the same name."
  }
}

run "bimi" {
  command = plan

  assert {
    condition     = cloudflare_dns_record.bimi.name == "default._bimi.example.com" && cloudflare_dns_record.bimi.type == "TXT"
    error_message = "BIMI record must be TXT at default._bimi.<domain>."
  }

  assert {
    condition     = cloudflare_dns_record.bimi.content == "\"v=BIMI1; l=https://example.com/bimi/logo.svg; a=\""
    error_message = "BIMI record must point at the logo served from the apex domain, as a quoted TXT record."
  }
}

run "site_sending_kept" {
  command = plan

  assert {
    condition     = aws_ses_domain_identity.main.domain == "example.com"
    error_message = "The SES identity must stay, or the website cannot send mail."
  }

  assert {
    condition     = length(cloudflare_dns_record.dkim) == 3 && alltrue([for r in cloudflare_dns_record.dkim : r.type == "CNAME" && r.zone_id == "CF1"])
    error_message = "All three SES signing CNAMEs must be in the Cloudflare zone."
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
