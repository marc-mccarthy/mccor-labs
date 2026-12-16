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
  zone_id            = "Z1"
  cloudflare_records = true
  cloudflare_zone_id = "CF1"
}

run "cloudflare_validation_records" {
  command = plan

  assert {
    condition     = toset(keys(cloudflare_dns_record.validation)) == toset(["example.com", "www.example.com"]) && cloudflare_dns_record.validation["example.com"].name == "_a.example.com" && cloudflare_dns_record.validation["example.com"].content == "_a.acm-validations.aws"
    error_message = "Cloudflare must copy each ACM validation record, without the trailing dot."
  }

  assert {
    condition     = alltrue([for r in cloudflare_dns_record.validation : r.type == "CNAME" && r.zone_id == "CF1" && r.proxied == false])
    error_message = "Every Cloudflare validation record must be a DNS-only CNAME, or the certificate fails to renew."
  }

  assert {
    condition     = length(aws_route53_record.validation) == 2
    error_message = "The Route 53 validation records must stay beside the Cloudflare copies."
  }
}

run "no_cloudflare_records" {
  command = plan

  variables {
    cloudflare_records = false
  }

  assert {
    condition     = length(cloudflare_dns_record.validation) == 0
    error_message = "With cloudflare_records false, nothing may be written to Cloudflare."
  }
}
