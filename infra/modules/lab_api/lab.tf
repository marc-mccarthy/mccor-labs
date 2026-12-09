resource "aws_lambda_function" "lab" {
  function_name                  = "${var.name}-lab"
  role                           = aws_iam_role.lab.arn
  runtime                        = "nodejs24.x"
  architectures                  = ["arm64"]
  handler                        = "index.handler"
  filename                       = "${var.package_dir}/lab.zip"
  source_code_hash               = filebase64sha256("${var.package_dir}/lab.zip")
  memory_size                    = 512
  timeout                        = 15
  reserved_concurrent_executions = var.lab_reserved_concurrency

  environment {
    variables = {
      TABLE_NAME        = aws_dynamodb_table.lab.name
      LAB_FLAG_PARAM    = aws_ssm_parameter.lab_enabled.name
      GUARDRAIL_ID      = aws_bedrock_guardrail.lab.guardrail_id
      GUARDRAIL_VERSION = aws_bedrock_guardrail_version.lab.version
    }
  }

  depends_on = [aws_cloudwatch_log_group.lab, aws_iam_role_policy.lab]
}

resource "aws_lambda_function_url" "lab" {
  function_name      = aws_lambda_function.lab.function_name
  authorization_type = "AWS_IAM"
}
