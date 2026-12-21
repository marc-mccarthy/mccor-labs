variable "domain_name" {
  description = "Main domain for the certificate, e.g. example.com"
  type        = string
}

variable "alternative_names" {
  description = "Extra names on the same certificate, e.g. [\"www.example.com\"]"
  type        = list(string)
  default     = []
}

variable "cloudflare_zone_id" {
  description = "Cloudflare zone ID that holds the domain's DNS, where the validation records go"
  type        = string
}

variable "alarm_topic_arn" {
  description = "SNS topic the certificate-expiry alarm publishes to"
  type        = string
}
