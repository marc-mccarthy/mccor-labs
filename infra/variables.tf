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
  description = "Env tag on every resource, for cost allocation"
  type        = string
  default     = "prod"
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
  description = "Reusable delegation set from infra/bootstrap. Required when domain_name is set."
  type        = string
  default     = ""

  validation {
    condition     = var.DOMAIN_NAME == "" || length(var.DELEGATION_SET_ID) > 0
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
  description = "Mail host => MX priority, e.g. { \"mx.example.net\" = 50 }. The hosts that receive mail for domain_name."
  type        = map(number)
}

variable "MAIL_SPF_INCLUDE" {
  description = "The mail provider's SPF include, e.g. _spf.example.net"
  type        = string
}

variable "MAIL_CNAMES" {
  description = "Label under domain_name => CNAME target, for the mail provider's signing records. A _dmarc entry replaces the built-in DMARC policy with the provider's."
  type        = map(string)
}

variable "MAIL_VERIFY_TXT" {
  description = "The mail provider's domain ownership TXT value"
  type        = string
}

variable "GITHUB_SUBJECT_PREFIX" {
  description = "GitHub OIDC subject prefix, repo:<owner>@<owner_id>/<repo>@<repo_id>"
  type        = string

  validation {
    condition     = can(regex("^repo:[^/]+@[0-9]+/[^/]+@[0-9]+$", var.GITHUB_SUBJECT_PREFIX))
    error_message = "github_subject_prefix must look like repo:<owner>@<owner_id>/<repo>@<repo_id>."
  }
}
