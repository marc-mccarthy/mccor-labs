resource "aws_route53_zone" "this" {
  count = local.manage_zone ? 1 : 0

  name              = var.DOMAIN_NAME
  comment           = "Managed by Terraform"
  delegation_set_id = var.DELEGATION_SET_ID
}

data "aws_route53_zone" "parent" {
  count = local.has_domain && !local.manage_zone ? 1 : 0
  name  = var.ROUTE53_ZONE_NAME
}

resource "aws_route53_record" "site" {
  for_each = local.has_domain ? {
    for pair in setproduct(local.hostnames, ["A", "AAAA"]) :
    "${pair[0]}-${pair[1]}" => { name = pair[0], type = pair[1] }
  } : {}

  zone_id = local.zone_id
  name    = each.value.name
  type    = each.value.type

  alias {
    name                   = module.site.distribution_domain_name
    zone_id                = module.site.distribution_hosted_zone_id
    evaluate_target_health = false
  }
}

resource "aws_route53_record" "caa" {
  count = local.manage_zone ? 1 : 0

  zone_id = local.zone_id
  name    = var.DOMAIN_NAME
  type    = "CAA"
  ttl     = 3600
  records = [
    "0 issue \"amazon.com\"",
    "0 issue \"letsencrypt.org\"",
    "0 issuewild \";\"",
  ]
}

resource "cloudflare_zone" "this" {
  count   = local.manage_zone ? 1 : 0
  account = { id = var.CLOUDFLARE_ACCOUNT_ID }
  name    = local.zone_name
  type    = "full"

  lifecycle {
    prevent_destroy = true
  }
}

data "cloudflare_zone" "parent" {
  count  = local.has_domain && !local.manage_zone ? 1 : 0
  filter = { name = local.zone_name }
}

resource "cloudflare_dns_record" "site" {
  for_each = local.has_domain ? toset(local.hostnames) : toset([])
  zone_id  = local.cloudflare_zone_id
  name     = each.value
  type     = "CNAME"
  content  = module.site.distribution_domain_name
  ttl      = 300
  proxied  = false
}

resource "cloudflare_dns_record" "caa" {
  for_each = local.manage_zone ? {
    amazon      = ["issue", "amazon.com"]
    letsencrypt = ["issue", "letsencrypt.org"]
    google      = ["issue", "pki.goog; cansignhttpexchanges=yes"]
    sslcom      = ["issue", "ssl.com"]
    nowildcard  = ["issuewild", ";"]
  } : {}
  zone_id = local.cloudflare_zone_id
  name    = local.zone_name
  type    = "CAA"
  ttl     = 3600
  data    = { flags = 0, tag = each.value[0], value = each.value[1] }
}
