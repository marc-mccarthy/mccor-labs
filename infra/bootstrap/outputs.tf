output "state_bucket" {
  description = "Name of the Terraform state bucket"
  value       = aws_s3_bucket.state.bucket
}

output "terraform_role_arn" {
  description = "Role the CI terraform job assumes"
  value       = aws_iam_role.terraform.arn
}

output "terraform_dev_role_arn" {
  description = "Role the CI terraform job assumes for the dev stack, from any branch other than main"
  value       = aws_iam_role.terraform_dev.arn
}
