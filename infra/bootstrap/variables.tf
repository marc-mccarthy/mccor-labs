variable "NAME" {
  description = "Project name prefix for the state bucket, role and budget"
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
variable "ALERT_EMAIL" {
  description = "Email that receives budget alerts"
  type        = string
}
variable "MONTHLY_BUDGET_USD" {
  description = "Monthly cost budget that triggers the alert email"
  type        = number
  default     = 5
}
variable "ENABLE_BUDGET" {
  description = "Create the monthly budget; false while another stack still owns one with the same name"
  type        = bool
  default     = true
}
variable "GITHUB_SUBJECT_PREFIX" {
  description = "OIDC subject prefix, repo:<owner>@<owner_id>/<repo>@<repo_id>"
  type        = string
  validation {
    condition     = can(regex("^repo:[^/]+@[0-9]+/[^/]+@[0-9]+$", var.GITHUB_SUBJECT_PREFIX))
    error_message = "github_subject_prefix must look like repo:<owner>@<owner_id>/<repo>@<repo_id>."
  }
}
