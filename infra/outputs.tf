output "region" {
  value = data.aws_region.current.region
}

output "site_url" {
  value = local.site_url
}

output "site_bucket" {
  value = module.site.bucket_name
}

output "cloudfront_distribution_id" {
  value = module.site.distribution_id
}

output "deploy_role_arn" {
  value = aws_iam_role.deploy.arn
}

output "name_servers" {
  description = "The delegation set name servers, fixed for the life of the bootstrap stack"
  value       = one(aws_route53_zone.this[*].name_servers)
}

output "alerts_topic_arn" {
  description = "SNS topic the alarms publish to. The email subscription must be confirmed before anything alerts."
  value       = one(module.mailserver[*].alerts_topic_arn)
}
