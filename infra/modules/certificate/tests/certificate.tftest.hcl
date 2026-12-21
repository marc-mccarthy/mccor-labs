mock_provider "aws" {}

mock_provider "cloudflare" {}

override_resource {
  target          = aws_acm_certificate.this
  override_during = plan
  values = {
    arn = "arn:aws:acm:us-east-1:111111111111:certificate/abc"
    domain_validation_options = [
      { domain_name = "example.com", resource_record_name = "_a.example.com.", resource_record_type = "CNAME", resource_record_value = "_a.acm-validations.aws." },
      { domain_name = "www.example.com", resource_record_name = "_b.www.example.com.", resource_record_type = "CNAME", resource_record_value = "_b.acm-validations.aws." },
    ]
  }
}

variables {
  domain_name        = "example.com"
  alternative_names  = ["www.example.com"]
  cloudflare_zone_id = "CF1"
  alarm_topic_arn    = "arn:aws:sns:us-east-1:111111111111:alerts"
}

run "cloudflare_validation_records" {
  command = plan

  assert {
    condition     = aws_acm_certificate.this.domain_name == "example.com" && aws_acm_certificate.this.subject_alternative_names == toset(["www.example.com"]) && aws_acm_certificate.this.validation_method == "DNS"
    error_message = "The certificate must cover the domain and its extra names, validated through DNS."
  }

  assert {
    condition     = aws_acm_certificate_validation.this.timeouts.create == "6h"
    error_message = "The apply must wait up to 6 hours for ACM to see the validation records."
  }

  assert {
    condition     = toset(keys(cloudflare_dns_record.validation)) == toset(["example.com", "www.example.com"]) && cloudflare_dns_record.validation["example.com"].name == "_a.example.com" && cloudflare_dns_record.validation["example.com"].content == "_a.acm-validations.aws"
    error_message = "Cloudflare must hold each ACM validation record, without the trailing dot."
  }

  assert {
    condition     = alltrue([for r in cloudflare_dns_record.validation : r.type == "CNAME" && r.zone_id == "CF1" && r.proxied == false && r.ttl == 60])
    error_message = "Every validation record must be a DNS-only CNAME, or the certificate fails to renew."
  }

  assert {
    condition     = toset(aws_acm_certificate_validation.this.validation_record_fqdns) == toset(["_a.example.com", "_b.www.example.com"])
    error_message = "The certificate must validate against the Cloudflare records."
  }
}

run "expiry_alarm" {
  command = plan

  assert {
    condition     = aws_cloudwatch_metric_alarm.expiry.namespace == "AWS/CertificateManager" && aws_cloudwatch_metric_alarm.expiry.metric_name == "DaysToExpiry" && aws_cloudwatch_metric_alarm.expiry.statistic == "Minimum"
    error_message = "The alarm must watch the certificate's DaysToExpiry metric."
  }

  assert {
    condition     = length(aws_cloudwatch_metric_alarm.expiry.dimensions) == 1 && aws_cloudwatch_metric_alarm.expiry.dimensions["CertificateArn"] == "arn:aws:acm:us-east-1:111111111111:certificate/abc"
    error_message = "The alarm must watch this certificate and no other."
  }

  assert {
    condition     = aws_cloudwatch_metric_alarm.expiry.comparison_operator == "LessThanThreshold" && aws_cloudwatch_metric_alarm.expiry.threshold == 30 && aws_cloudwatch_metric_alarm.expiry.period == 86400 && aws_cloudwatch_metric_alarm.expiry.evaluation_periods == 1
    error_message = "The alarm must fire once fewer than 30 days remain, checked daily."
  }

  assert {
    condition     = aws_cloudwatch_metric_alarm.expiry.treat_missing_data == "notBreaching"
    error_message = "A day with no metric must not alarm."
  }

  assert {
    condition     = aws_cloudwatch_metric_alarm.expiry.alarm_name == "example.com-certificate-expiry" && aws_cloudwatch_metric_alarm.expiry.alarm_description == "The example.com certificate expires in under 30 days, so ACM failed to renew it. Check its validation records in Cloudflare."
    error_message = "The alarm must name the domain and say what to check."
  }

  assert {
    condition     = aws_cloudwatch_metric_alarm.expiry.alarm_actions == toset(["arn:aws:sns:us-east-1:111111111111:alerts"]) && aws_cloudwatch_metric_alarm.expiry.ok_actions == toset(["arn:aws:sns:us-east-1:111111111111:alerts"])
    error_message = "The alarm must notify the alerts topic when it fires and when it clears."
  }
}
