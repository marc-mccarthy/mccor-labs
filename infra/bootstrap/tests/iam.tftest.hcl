mock_provider "aws" {
  mock_data "aws_iam_policy_document" {
    defaults = { json = "{\"Version\":\"2012-10-17\"}" }
  }
}

override_data {
  target = data.aws_iam_openid_connect_provider.github
  values = { arn = "arn:aws:iam::111111111111:oidc-provider/token.actions.githubusercontent.com" }
}

override_data {
  target = data.aws_iam_policy_document.github_assume["main"]
  values = { json = "{\"Sid\":\"main\"}" }
}

override_data {
  target = data.aws_iam_policy_document.github_assume["dev"]
  values = { json = "{\"Sid\":\"dev\"}" }
}

variables {
  NAME                  = "t"
  DOMAIN_NAME           = "example.com"
  ALERT_EMAIL           = "alerts@example.com"
  GITHUB_SUBJECT_PREFIX = "repo:owner@1/repo@2"
}

run "ci_roles_per_branch" {
  command = plan

  assert {
    condition     = aws_iam_role.terraform.name == "t-github-terraform" && aws_iam_role.terraform_dev.name == "t-dev-github-terraform"
    error_message = "The CI Terraform roles must be <name>-github-terraform and <name>-dev-github-terraform."
  }

  assert {
    condition = anytrue([
      for c in data.aws_iam_policy_document.github_assume["main"].statement[0].condition :
      c.test == "StringEquals" && c.variable == "token.actions.githubusercontent.com:sub" && toset(c.values) == toset(["repo:owner@1/repo@2:ref:refs/heads/main"])
    ])
    error_message = "The prod role must trust only refs/heads/main."
  }

  assert {
    condition = anytrue([
      for c in data.aws_iam_policy_document.github_assume["dev"].statement[0].condition :
      c.test == "StringLike" && c.variable == "token.actions.githubusercontent.com:sub" && toset(c.values) == toset(["repo:owner@1/repo@2:ref:refs/heads/*"])
    ])
    error_message = "The dev role must trust pushes to any branch, as a StringLike on refs/heads/*."
  }

  assert {
    condition     = aws_iam_role_policy_attachment.terraform_dev_admin.role == "t-dev-github-terraform"
    error_message = "The dev role must get its policy attachment."
  }

  assert {
    condition     = aws_iam_role.terraform.assume_role_policy == "{\"Sid\":\"main\"}" && aws_iam_role.terraform_dev.assume_role_policy == "{\"Sid\":\"dev\"}"
    error_message = "Each CI role must use its own branch's trust document."
  }
}
