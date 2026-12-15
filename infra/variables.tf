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

variable "MAILBOXES" {
  description = "Mailbox local part => sender display name. marcm = \"Marc McCarthy\" creates marcm@<domain_name>, and the server stamps that name on everything it sends from that address, whatever the mail app."
  type        = map(string)

  validation {
    condition     = length(var.MAILBOXES) > 0
    error_message = "mailboxes is empty. A mail server with no mailboxes accepts mail it cannot deliver."
  }
}

variable "ADMIN_MAILBOX" {
  description = "Which mailbox receives postmaster@, abuse@ and DMARC reports. Must be a key in mailboxes."
  type        = string

  validation {
    condition     = contains(keys(var.MAILBOXES), var.ADMIN_MAILBOX)
    error_message = "admin_mailbox must name one of the mailboxes. Left to chance it falls to whoever sorts first alphabetically, and moves when you hire someone."
  }
}

variable "INSTANCE_TYPE" {
  description = "EC2 instance type for the mail server. t4g.small (2GB) is the smallest size that runs the mail stack and its spam filter safely -- it matches docker-mailserver's own recommended figure. t4g.micro (1GB) is below that floor and risks the kernel OOM-killing Rspamd, which fails open and stops filtering silently; do not use it to save money. Changing this resizes in place rather than rebuilding, but the instance stops and starts, so mail is deferred for a few minutes."
  type        = string
  default     = "t4g.small"
}

variable "MAIL_VOLUME_GB" {
  description = "Size in GB of the separate EBS volume holding mail, kept off the root disk so rebuilding the server never touches mail. Terraform only grows the volume -- it never shrinks it. After apply, the box itself still needs `resize2fs` run on the mail filesystem before the extra space is usable."
  type        = number
  default     = 20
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
