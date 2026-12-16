terraform {
  required_version = "~> 1.16"

  required_providers {
    aws        = { source = "hashicorp/aws", version = "~> 6.63" }
    cloudflare = { source = "cloudflare/cloudflare", version = "~> 5.30.0" }
  }
}

provider "cloudflare" {
  api_token = var.CLOUDFLARE_API_TOKEN
}

provider "aws" {
  region = "us-east-1"

  default_tags {
    tags = {
      Project   = var.PROJECT
      Env       = var.ENV
      ManagedBy = "terraform"
    }
  }
}

locals {
  has_domain         = var.DOMAIN_NAME != ""
  manage_zone        = local.has_domain && var.ROUTE53_ZONE_NAME == ""
  zone_name          = local.manage_zone ? var.DOMAIN_NAME : var.ROUTE53_ZONE_NAME
  zone_id            = local.manage_zone ? aws_route53_zone.this[0].zone_id : one(data.aws_route53_zone.parent[*].zone_id)
  cloudflare_zone_id = local.manage_zone ? one(cloudflare_zone.this[*].id) : one(data.cloudflare_zone.parent[*].zone_id)
  hostnames          = local.manage_zone ? [var.DOMAIN_NAME, "www.${var.DOMAIN_NAME}"] : [var.DOMAIN_NAME]
  site_url           = local.has_domain ? "https://${var.DOMAIN_NAME}" : "https://${module.site.distribution_domain_name}"
  ci_trust           = var.ENV == "dev" ? { test = "StringLike", ref = "refs/heads/*" } : { test = "StringEquals", ref = "refs/heads/main" }
  with_evals         = local.has_domain && var.ENV == "prod"
  basic_auth         = var.BASIC_AUTH_USER == "" ? "" : base64encode("${var.BASIC_AUTH_USER}:${var.BASIC_AUTH_PASSWORD}")
  ses_identity_arn = (local.manage_zone
    ? one(module.mail[*].ses_identity_arn)
  : "arn:aws:ses:${data.aws_region.current.region}:${data.aws_caller_identity.current.account_id}:identity/${local.zone_name}")
}

data "aws_caller_identity" "current" {}

data "aws_region" "current" {}

module "mail" {
  count  = local.manage_zone ? 1 : 0
  source = "./modules/mail"

  name               = var.NAME
  domain_name        = var.DOMAIN_NAME
  zone_id            = local.zone_id
  cloudflare_zone_id = local.cloudflare_zone_id
  admin_mailbox      = var.ADMIN_MAILBOX
  alarm_topic_arn    = aws_sns_topic.alerts[0].arn
  mx                 = var.MAIL_MX
  spf_include        = var.MAIL_SPF_INCLUDE
  cnames             = var.MAIL_CNAMES
  verify_txt         = var.MAIL_VERIFY_TXT
}

module "certificate" {
  count              = local.has_domain ? 1 : 0
  source             = "./modules/certificate"
  domain_name        = var.DOMAIN_NAME
  alternative_names  = slice(local.hostnames, 1, length(local.hostnames))
  zone_id            = local.zone_id
  cloudflare_records = local.has_domain
  cloudflare_zone_id = local.cloudflare_zone_id
}

module "lab_api" {
  count  = local.has_domain ? 1 : 0
  source = "./modules/lab_api"

  name                     = var.NAME
  package_dir              = "${path.module}/../app/api/dist"
  ses_identity_arn         = local.ses_identity_arn
  contact_from             = "website@${local.zone_name}"
  contact_to               = "${var.ADMIN_MAILBOX}@${local.zone_name}"
  alert_email              = var.ALERT_EMAIL
  alarm_topic_arn          = aws_sns_topic.alerts[0].arn
  brake_extra_roles        = { for role in aws_iam_role.evals : "evals" => { name = role.name, arn = role.arn } }
  lab_reserved_concurrency = -1
  digest_enabled           = var.ENV == "prod"
}

module "site" {
  source            = "./modules/static_site"
  name              = var.NAME
  aliases           = local.has_domain ? local.hostnames : []
  certificate_arn   = one(module.certificate[*].certificate_arn)
  force_destroy     = !var.PROTECT_DATA
  basic_auth        = local.basic_auth
  api_origins       = local.has_domain ? module.lab_api[0].api_origins : []
  api_function_arns = local.has_domain ? module.lab_api[0].function_arns : {}
}
