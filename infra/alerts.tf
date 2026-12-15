resource "aws_sns_topic" "alerts" {
  count = local.has_domain ? 1 : 0
  name  = "${var.NAME}-mail-alerts"
}

resource "aws_sns_topic_subscription" "alerts" {
  count     = local.has_domain ? 1 : 0
  topic_arn = aws_sns_topic.alerts[0].arn
  protocol  = "email"
  endpoint  = var.ALERT_EMAIL
}

moved {
  from = module.mailserver[0].aws_sns_topic.alerts
  to   = aws_sns_topic.alerts[0]
}

moved {
  from = module.mailserver[0].aws_sns_topic_subscription.alerts
  to   = aws_sns_topic_subscription.alerts[0]
}
