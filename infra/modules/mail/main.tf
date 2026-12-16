terraform {
  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = ">= 6.0"
    }
    cloudflare = {
      source  = "cloudflare/cloudflare"
      version = ">= 5.30"
    }
  }
}

locals {
  apex_txt = compact([
    "v=spf1 include:${var.spf_include} include:amazonses.com -all",
    var.verify_txt,
  ])

  dmarc_cname = lookup(var.cnames, "_dmarc", "")
}

resource "aws_ses_domain_identity" "main" {
  domain = var.domain_name
}

resource "aws_ses_domain_dkim" "main" {
  domain = aws_ses_domain_identity.main.domain
}

resource "aws_route53_record" "dkim" {
  count = 3

  zone_id = var.zone_id
  name    = "${aws_ses_domain_dkim.main.dkim_tokens[count.index]}._domainkey.${var.domain_name}"
  type    = "CNAME"
  ttl     = 600
  records = ["${aws_ses_domain_dkim.main.dkim_tokens[count.index]}.dkim.amazonses.com"]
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
  for_each = { for label, target in var.cnames : label => target if label != "_dmarc" }

  zone_id = var.zone_id
  name    = "${each.key}.${var.domain_name}"
  type    = "CNAME"
  ttl     = 600
  records = [each.value]
}

resource "aws_route53_record" "dmarc" {
  zone_id = var.zone_id
  name    = "_dmarc.${var.domain_name}"
  type    = local.dmarc_cname == "" ? "TXT" : "CNAME"
  ttl     = 600
  records = [local.dmarc_cname == "" ? "v=DMARC1; p=quarantine; rua=mailto:${var.admin_mailbox}@${var.domain_name}" : local.dmarc_cname]
}

resource "aws_route53_record" "bimi" {
  zone_id = var.zone_id
  name    = "default._bimi.${var.domain_name}"
  type    = "TXT"
  ttl     = 600
  records = ["v=BIMI1; l=https://${var.domain_name}/bimi/logo.svg; a="]
}

resource "cloudflare_dns_record" "dkim" {
  count   = 3
  zone_id = var.cloudflare_zone_id
  name    = "${aws_ses_domain_dkim.main.dkim_tokens[count.index]}._domainkey.${var.domain_name}"
  type    = "CNAME"
  content = "${aws_ses_domain_dkim.main.dkim_tokens[count.index]}.dkim.amazonses.com"
  ttl     = 600
  proxied = false
}

resource "cloudflare_dns_record" "mx" {
  for_each = var.mx
  zone_id  = var.cloudflare_zone_id
  name     = var.domain_name
  type     = "MX"
  content  = each.key
  priority = each.value
  ttl      = 600
}

resource "cloudflare_dns_record" "apex_txt" {
  for_each = toset(local.apex_txt)
  zone_id  = var.cloudflare_zone_id
  name     = var.domain_name
  type     = "TXT"
  content  = "\"${each.value}\""
  ttl      = 600
}

resource "cloudflare_dns_record" "mail_cname" {
  for_each = { for label, target in var.cnames : label => target if label != "_dmarc" }
  zone_id  = var.cloudflare_zone_id
  name     = "${each.key}.${var.domain_name}"
  type     = "CNAME"
  content  = each.value
  ttl      = 600
  proxied  = false
}

resource "cloudflare_dns_record" "dmarc" {
  zone_id = var.cloudflare_zone_id
  name    = "_dmarc.${var.domain_name}"
  type    = local.dmarc_cname == "" ? "TXT" : "CNAME"
  content = local.dmarc_cname == "" ? "\"v=DMARC1; p=quarantine; rua=mailto:${var.admin_mailbox}@${var.domain_name}\"" : local.dmarc_cname
  ttl     = 600
  proxied = local.dmarc_cname == "" ? null : false
}

resource "cloudflare_dns_record" "bimi" {
  zone_id = var.cloudflare_zone_id
  name    = "default._bimi.${var.domain_name}"
  type    = "TXT"
  content = "\"v=BIMI1; l=https://${var.domain_name}/bimi/logo.svg; a=\""
  ttl     = 600
}
