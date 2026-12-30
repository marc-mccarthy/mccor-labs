mock_provider "aws" {}

override_resource {
  target          = aws_cloudwatch_log_group.contact
  override_during = plan
  values          = { arn = "arn:aws:logs:us-east-1:111111111111:log-group:/aws/lambda/t-contact" }
}

override_resource {
  target          = aws_dynamodb_table.lab
  override_during = plan
  values          = { arn = "arn:aws:dynamodb:us-east-1:111111111111:table/t-lab" }
}

override_resource {
  target          = aws_lambda_function_url.contact
  override_during = plan
  values          = { function_url = "https://abc123.lambda-url.us-east-1.on.aws/" }
}

override_resource {
  target          = aws_lambda_function.contact
  override_during = plan
  values          = { arn = "arn:aws:lambda:us-east-1:111111111111:function:t-contact" }
}

override_data {
  target = data.aws_caller_identity.current
  values = { account_id = "111111111111" }
}

override_resource {
  target          = aws_bedrock_guardrail.lab
  override_during = plan
  values          = { guardrail_arn = "arn:aws:bedrock:us-east-1:111111111111:guardrail/abc123" }
}

override_resource {
  target          = aws_cloudwatch_log_group.lab
  override_during = plan
  values          = { arn = "arn:aws:logs:us-east-1:111111111111:log-group:/aws/lambda/t-lab" }
}

override_resource {
  target          = aws_ssm_parameter.lab_enabled
  override_during = plan
  values          = { arn = "arn:aws:ssm:us-east-1:111111111111:parameter/t/labs/should-this-be-ai/enabled" }
}

override_resource {
  target          = aws_iam_role.lab
  override_during = plan
  values          = { arn = "arn:aws:iam::111111111111:role/t-lab" }
}

override_resource {
  target          = aws_iam_role.lab_brake
  override_during = plan
  values          = { arn = "arn:aws:iam::111111111111:role/t-lab-brake" }
}

override_resource {
  target          = aws_iam_policy.lab_brake_deny
  override_during = plan
  values          = { arn = "arn:aws:iam::111111111111:policy/t-lab-brake-deny" }
}

variables {
  name             = "t"
  package_dir      = "../../../app/api/dist"
  ses_identity_arn = "arn:aws:ses:us-east-1:111111111111:identity/example.com"
  contact_from     = "website@example.com"
  contact_to       = "owner@example.com"
  alert_email      = "alerts@example.com"
  alarm_topic_arn  = "arn:aws:sns:us-east-1:111111111111:t-alerts"
}

override_resource {
  target          = aws_cloudwatch_log_group.status
  override_during = plan
  values          = { arn = "arn:aws:logs:us-east-1:111111111111:log-group:/aws/lambda/t-status" }
}

override_resource {
  target          = aws_lambda_function_url.status
  override_during = plan
  values          = { function_url = "https://st123.lambda-url.us-east-1.on.aws/" }
}

override_resource {
  target          = aws_lambda_function.status
  override_during = plan
  values          = { arn = "arn:aws:lambda:us-east-1:111111111111:function:t-status" }
}

run "status_function" {
  command = plan

  assert {
    condition     = aws_lambda_function.status.function_name == "t-status" && aws_lambda_function.status.runtime == "nodejs26.x" && tolist(aws_lambda_function.status.architectures) == tolist(["arm64"]) && aws_lambda_function.status.handler == "index.handler"
    error_message = "status must be <name>-status on Node 26 and arm64."
  }

  assert {
    condition     = aws_lambda_function.status.memory_size == 128 && aws_lambda_function.status.timeout == 5
    error_message = "status must stay small: 128 MB and 5 seconds."
  }

  assert {
    condition     = aws_lambda_function.status.environment[0].variables == tomap({ TABLE_NAME = "t-lab" })
    error_message = "status must read the lab table and hold no other setting."
  }

  assert {
    condition     = aws_lambda_function_url.status.authorization_type == "AWS_IAM"
    error_message = "The status URL must require IAM so only CloudFront OAC can call it."
  }

  assert {
    condition     = aws_cloudwatch_log_group.status.name == "/aws/lambda/t-status" && aws_cloudwatch_log_group.status.retention_in_days == 3
    error_message = "status logs keep 3 days."
  }

  assert {
    condition     = contains(output.api_origins, { path_pattern = "/status", function_url_domain = "st123.lambda-url.us-east-1.on.aws" })
    error_message = "api_origins must route /status to the status Function URL."
  }

  assert {
    condition     = output.function_arns["status"] == "arn:aws:lambda:us-east-1:111111111111:function:t-status"
    error_message = "function_arns must carry status so static_site lets CloudFront invoke it."
  }
}

run "status_policy" {
  command = plan

  assert {
    condition     = aws_iam_role.status.name == "t-status"
    error_message = "The status role must be <name>-status."
  }

  assert {
    condition     = length(local.status_policy.Statement) == 2 && alltrue([for s in local.status_policy.Statement : s.Effect == "Allow"])
    error_message = "The status policy must be two Allow statements."
  }

  assert {
    condition = anytrue([
      for s in local.status_policy.Statement :
      s.Sid == "Jobs" && s.Action == ["dynamodb:GetItem"] && s.Resource == ["arn:aws:dynamodb:us-east-1:111111111111:table/t-lab"] && s.Condition["ForAllValues:StringLike"]["dynamodb:LeadingKeys"] == ["job#*"]
    ])
    error_message = "status may only GetItem the job# records of the one table, so it can read no user data."
  }

  assert {
    condition = anytrue([
      for s in local.status_policy.Statement :
      s.Sid == "Logs" && s.Action == ["logs:CreateLogStream", "logs:PutLogEvents"] && s.Resource == ["arn:aws:logs:us-east-1:111111111111:log-group:/aws/lambda/t-status:*"]
    ])
    error_message = "Logs must reach the status log group only."
  }

  assert {
    condition     = !anytrue([for s in local.status_policy.Statement : contains(s.Resource, "*")])
    error_message = "No status statement may use a wildcard resource."
  }
}
