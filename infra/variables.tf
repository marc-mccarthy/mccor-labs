variable "NAME" {
  description = "Short name used in every resource name"
  type        = string

  validation {
    condition     = can(regex("^[a-z][a-z0-9-]*$", var.NAME)) && length(var.NAME) <= 32
    error_message = "name must be lowercase alphanumeric with hyphens, 32 chars max."
  }
}

variable "PROJECT" {
  description = "Project tag on every resource, for cost allocation"
  type        = string
  default     = "mccor-labs"
}

variable "ENV" {
  description = "prod or dev. Picks which branches the CI roles trust (main, or every branch for dev), whether evals exist and whether the weekly digest is sent; also the Env cost tag."
  type        = string
  default     = "prod"

  validation {
    condition     = contains(["prod", "dev"], var.ENV)
    error_message = "env must be prod or dev."
  }
}

variable "ROUTE53_ZONE_NAME" {
  description = "Existing parent zone to write this stack's records into, e.g. example.com for dev.example.com. Empty creates a zone for domain_name. Required for dev."
  type        = string
  default     = ""

  validation {
    condition     = var.ROUTE53_ZONE_NAME == "" || endswith(var.DOMAIN_NAME, ".${var.ROUTE53_ZONE_NAME}")
    error_message = "route53_zone_name must be a parent of domain_name."
  }

  validation {
    condition     = var.ENV != "dev" || var.ROUTE53_ZONE_NAME != ""
    error_message = "route53_zone_name is required for dev. Fill in its field in the 1Password item that app.dev.env points at."
  }
}

variable "BASIC_AUTH_USER" {
  description = "User name for the password on every page and API path. Empty turns the password off. Required for dev."
  type        = string
  default     = ""

  validation {
    condition     = var.ENV != "dev" || var.BASIC_AUTH_USER != ""
    error_message = "basic_auth_user is required for dev."
  }
}

variable "BASIC_AUTH_PASSWORD" {
  description = "Password that goes with basic_auth_user. Both set or both empty."
  type        = string
  default     = ""
  sensitive   = true

  validation {
    condition     = (var.BASIC_AUTH_USER == "") == (var.BASIC_AUTH_PASSWORD == "")
    error_message = "basic_auth_user and basic_auth_password must both be set or both be empty."
  }

  validation {
    condition     = var.BASIC_AUTH_PASSWORD == "" || length(var.BASIC_AUTH_PASSWORD) >= 16
    error_message = "basic_auth_password must be at least 16 characters."
  }
}

variable "DOMAIN_NAME" {
  description = "Your domain, e.g. example.com. An explicit empty string deploys only what works on the CloudFront default domain."
  type        = string

  validation {
    condition     = var.DOMAIN_NAME == "" || can(regex("^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$", var.DOMAIN_NAME))
    error_message = "domain_name must be empty or a lowercase domain such as example.com."
  }
}

variable "DELEGATION_SET_ID" {
  description = "Reusable delegation set from infra/bootstrap. Required when this stack creates the zone."
  type        = string
  default     = ""

  validation {
    condition     = var.DOMAIN_NAME == "" || var.ROUTE53_ZONE_NAME != "" || length(var.DELEGATION_SET_ID) > 0
    error_message = "delegation_set_id is blank. Fill in its field in the 1Password item that app.env points at."
  }
}

variable "ALERT_EMAIL" {
  description = "Budget alerts, certificate-expiry warnings and alarm notifications"
  type        = string

  validation {
    condition     = length(var.ALERT_EMAIL) > 0
    error_message = "alert_email is blank. Fill in its field in the 1Password item that app.env points at."
  }
}

variable "PROTECT_DATA" {
  description = "Deletion safeguards on the site files. Set false only before deliberately destroying the site."
  type        = bool
  default     = true
}

variable "ADMIN_MAILBOX" {
  description = "Local part of the mailbox that receives the contact form, e.g. marcm. The mailbox itself is created at the mail provider."
  type        = string

  validation {
    condition     = can(regex("^[a-z0-9][a-z0-9._-]{0,63}$", var.ADMIN_MAILBOX))
    error_message = "admin_mailbox must be a mailbox name: lowercase letters, numbers, dot, dash or underscore."
  }
}

variable "MAIL_MX" {
  description = "Mail host => MX priority, e.g. { \"mx.example.net\" = 50 }. The hosts that receive mail for domain_name. Used only when this stack creates the zone."
  type        = map(number)
  default     = {}
}

variable "MAIL_SPF_INCLUDE" {
  description = "The mail provider's SPF include, e.g. _spf.example.net. Used only when this stack creates the zone."
  type        = string
  default     = ""
}

variable "MAIL_CNAMES" {
  description = "Label under domain_name => CNAME target, for the mail provider's signing records. A _dmarc entry replaces the built-in DMARC policy with the provider's. Used only when this stack creates the zone."
  type        = map(string)
  default     = {}
}

variable "MAIL_VERIFY_TXT" {
  description = "The mail provider's domain ownership TXT value. Used only when this stack creates the zone."
  type        = string
  default     = ""
}

variable "GITHUB_SUBJECT_PREFIX" {
  description = "GitHub OIDC subject prefix, repo:<owner>@<owner_id>/<repo>@<repo_id>"
  type        = string

  validation {
    condition     = can(regex("^repo:[^/]+@[0-9]+/[^/]+@[0-9]+$", var.GITHUB_SUBJECT_PREFIX))
    error_message = "github_subject_prefix must look like repo:<owner>@<owner_id>/<repo>@<repo_id>."
  }
}

variable "CLOUDFLARE_ACCOUNT_ID" {
  description = "Cloudflare account that holds the zone"
  type        = string
}

variable "CLOUDFLARE_API_TOKEN" {
  description = "Cloudflare API token with Zone Edit and DNS Edit on the zone"
  type        = string
  sensitive   = true
}
