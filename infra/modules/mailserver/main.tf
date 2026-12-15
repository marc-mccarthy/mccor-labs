terraform {
  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = ">= 6.0"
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

# Route 53 keeps every TXT value at one name in a single record set, so SPF and the ownership value share it.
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

# One resource for both forms: a CNAME cannot share a name with a TXT, so switching replaces the record in order.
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
