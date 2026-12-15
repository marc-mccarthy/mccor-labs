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
