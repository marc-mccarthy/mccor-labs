data "aws_iam_openid_connect_provider" "github" {
  url = "https://token.actions.githubusercontent.com"
}
data "aws_iam_policy_document" "github_assume" {
  for_each = { main = "refs/heads/main", dev = "refs/heads/develop" }
  statement {
    actions = ["sts:AssumeRoleWithWebIdentity"]
    principals {
      type        = "Federated"
      identifiers = [data.aws_iam_openid_connect_provider.github.arn]
    }
    condition {
      test     = "StringEquals"
      variable = "token.actions.githubusercontent.com:aud"
      values   = ["sts.amazonaws.com"]
    }
    condition {
      test     = "StringEquals"
      variable = "token.actions.githubusercontent.com:sub"
      values   = ["${var.GITHUB_SUBJECT_PREFIX}:ref:${each.value}"]
    }
  }
}
resource "aws_iam_role" "terraform" {
  name                 = "${var.NAME}-github-terraform"
  assume_role_policy   = data.aws_iam_policy_document.github_assume["main"].json
  max_session_duration = 7200
}
resource "aws_iam_role_policy_attachment" "terraform_admin" {
  role       = aws_iam_role.terraform.name
  policy_arn = "arn:aws:iam::aws:policy/AdministratorAccess"
}
resource "aws_iam_role" "terraform_dev" {
  name                 = "${var.NAME}-dev-github-terraform"
  assume_role_policy   = data.aws_iam_policy_document.github_assume["dev"].json
  max_session_duration = 7200
}
resource "aws_iam_role_policy_attachment" "terraform_dev_admin" {
  role       = aws_iam_role.terraform_dev.name
  policy_arn = "arn:aws:iam::aws:policy/AdministratorAccess"
}
