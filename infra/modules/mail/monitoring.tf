resource "aws_cloudwatch_metric_alarm" "bounces" {
  alarm_name          = "${var.name}-mail-ses-bounce-rate"
  alarm_description   = "SES bounce rate above 5%. Sustained, AWS suspends sending."
  namespace           = "AWS/SES"
  metric_name         = "Reputation.BounceRate"
  statistic           = "Average"
  period              = 3600
  evaluation_periods  = 1
  threshold           = 0.05
  comparison_operator = "GreaterThanThreshold"
  treat_missing_data  = "notBreaching"
  alarm_actions       = [var.alarm_topic_arn]
}
