variable "name" {
  description = "Short project name used in resource names (lowercase letters, numbers, dashes)"
  type        = string
}

variable "domain_name" {
  description = "Mail domain, e.g. example.com"
  type        = string
}

variable "zone_id" {
  description = "Route 53 zone for domain_name"
  type        = string
}

variable "admin_mailbox" {
  description = "Mailbox that receives DMARC reports when the module publishes its own DMARC policy"
  type        = string
}

variable "mx" {
  description = "Mail host => MX priority. The hosts that receive mail for domain_name."
  type        = map(number)

  validation {
    condition     = length(var.mx) > 0
    error_message = "mx is empty. A domain with no MX host receives no mail."
  }
}

variable "spf_include" {
  description = "The mail provider's SPF include, e.g. _spf.example.net. Joined with amazonses.com in the one SPF record."
  type        = string

  validation {
    condition     = length(var.spf_include) > 0
    error_message = "spf_include is empty. The SPF record would name no mail provider."
  }
}

variable "cnames" {
  description = "Label under domain_name => CNAME target, for the mail provider's signing records. A _dmarc entry replaces the module's own DMARC policy with the provider's."
  type        = map(string)
}

variable "verify_txt" {
  description = "The mail provider's domain ownership TXT value. Empty adds nothing."
  type        = string
}

variable "alarm_topic_arn" {
  description = "SNS topic the bounce-rate alarm publishes to"
  type        = string
}

variable "cloudflare_zone_id" {
  description = "Cloudflare zone for domain_name"
  type        = string
}
