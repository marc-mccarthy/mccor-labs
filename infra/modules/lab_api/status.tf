resource "aws_cloudwatch_log_group" "status" {
  name              = "/aws/lambda/${var.name}-status"
  retention_in_days = 3
}

locals {
  status_policy = {
    Version = "2012-10-17"
    Statement = [
      {
        Sid      = "Logs"
        Effect   = "Allow"
        Action   = ["logs:CreateLogStream", "logs:PutLogEvents"]
        Resource = ["${aws_cloudwatch_log_group.status.arn}:*"]
      },
      {
        Sid       = "Jobs"
        Effect    = "Allow"
        Action    = ["dynamodb:GetItem"]
        Resource  = [aws_dynamodb_table.lab.arn]
        Condition = { "ForAllValues:StringLike" = { "dynamodb:LeadingKeys" = ["job#*"] } }
      },
    ]
  }
}

resource "aws_iam_role" "status" {
  name               = "${var.name}-status"
  assume_role_policy = jsonencode(local.lambda_assume_policy)
}

resource "aws_iam_role_policy" "status" {
  name   = "status"
  role   = aws_iam_role.status.id
  policy = jsonencode(local.status_policy)
}

resource "aws_lambda_function" "status" {
  function_name    = "${var.name}-status"
  role             = aws_iam_role.status.arn
  runtime          = "nodejs26.x"
  architectures    = ["arm64"]
  handler          = "index.handler"
  filename         = "${var.package_dir}/status.zip"
  source_code_hash = filebase64sha256("${var.package_dir}/status.zip")
  memory_size      = 128
  timeout          = 5

  environment {
    variables = {
      TABLE_NAME = aws_dynamodb_table.lab.name
    }
  }

  depends_on = [aws_cloudwatch_log_group.status, aws_iam_role_policy.status]
}

resource "aws_lambda_function_url" "status" {
  function_name      = aws_lambda_function.status.function_name
  authorization_type = "AWS_IAM"
}
