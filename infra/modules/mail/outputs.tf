output "ses_identity_arn" {
  description = "ARN of the SES domain identity, for least-privilege senders"
  value       = aws_ses_domain_identity.main.arn
}
