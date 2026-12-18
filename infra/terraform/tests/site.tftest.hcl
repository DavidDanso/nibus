mock_provider "aws" {}

mock_provider "aws" {
  alias = "us_east_1"
}

variables {
  site_bucket_name           = "nimbus-site-test-eu-west-1"
  budget_email               = "alerts@example.com"
  create_oidc_provider       = true
  existing_oidc_provider_arn = null
  quiz_site_origin           = "https://d111111abcdef8.cloudfront.net"
  quiz_reserved_concurrency  = 2
}

run "default_plan_security_and_architecture" {
  command = plan

  # 1. Site bucket hardening: all 4 public-access blocks true, BucketOwnerEnforced, versioning, SSE-S3
  assert {
    condition     = aws_s3_bucket_public_access_block.site.block_public_acls == true
    error_message = "block_public_acls must be true on site bucket."
  }

  assert {
    condition     = aws_s3_bucket_public_access_block.site.block_public_policy == true
    error_message = "block_public_policy must be true on site bucket."
  }

  assert {
    condition     = aws_s3_bucket_public_access_block.site.ignore_public_acls == true
    error_message = "ignore_public_acls must be true on site bucket."
  }

  assert {
    condition     = aws_s3_bucket_public_access_block.site.restrict_public_buckets == true
    error_message = "restrict_public_buckets must be true on site bucket."
  }

  assert {
    condition     = aws_s3_bucket_ownership_controls.site.rule[0].object_ownership == "BucketOwnerEnforced"
    error_message = "Site bucket must enforce BucketOwnerEnforced ownership."
  }

  assert {
    condition     = aws_s3_bucket_versioning.site.versioning_configuration[0].status == "Enabled"
    error_message = "Site bucket versioning must be Enabled."
  }

  assert {
    condition     = one(aws_s3_bucket_server_side_encryption_configuration.site.rule).apply_server_side_encryption_by_default[0].sse_algorithm == "AES256"
    error_message = "Site bucket default encryption must be AES256 (SSE-S3)."
  }

  # 2. CloudFront Origin Access Control (SigV4, always sign)
  assert {
    condition     = aws_cloudfront_origin_access_control.site.origin_access_control_origin_type == "s3"
    error_message = "OAC origin type must be s3."
  }

  assert {
    condition     = aws_cloudfront_origin_access_control.site.signing_protocol == "sigv4"
    error_message = "OAC signing protocol must be sigv4."
  }

  assert {
    condition     = aws_cloudfront_origin_access_control.site.signing_behavior == "always"
    error_message = "OAC signing behavior must be always."
  }

  # 3. CloudFront distribution core settings and two cache behaviors
  assert {
    condition     = aws_cloudfront_distribution.site.enabled == true
    error_message = "CloudFront distribution must be enabled."
  }

  assert {
    condition     = aws_cloudfront_distribution.site.is_ipv6_enabled == true
    error_message = "CloudFront distribution must enable IPv6."
  }

  assert {
    condition     = aws_cloudfront_distribution.site.http_version == "http2and3"
    error_message = "CloudFront distribution must use http2and3."
  }

  assert {
    condition     = aws_cloudfront_distribution.site.default_root_object == "index.html"
    error_message = "CloudFront default_root_object must be index.html."
  }

  assert {
    condition     = aws_cloudfront_distribution.site.price_class == "PriceClass_All"
    error_message = "CloudFront default price_class must be PriceClass_All for African edge coverage."
  }

  assert {
    condition     = length(aws_cloudfront_distribution.site.ordered_cache_behavior) == 1
    error_message = "Expected exactly one ordered_cache_behavior for /assets/*."
  }

  assert {
    condition     = aws_cloudfront_distribution.site.ordered_cache_behavior[0].path_pattern == "/assets/*"
    error_message = "Ordered cache behavior path_pattern must be /assets/*."
  }

  assert {
    condition     = aws_cloudfront_distribution.site.ordered_cache_behavior[0].cache_policy_id == "658327ea-f89d-4fab-a63d-7e88639e58f6"
    error_message = "/assets/* must use the AWS Managed CachingOptimized cache policy."
  }

  assert {
    condition     = aws_cloudfront_distribution.site.ordered_cache_behavior[0].viewer_protocol_policy == "redirect-to-https"
    error_message = "/assets/* must redirect HTTP to HTTPS."
  }

  assert {
    condition     = aws_cloudfront_distribution.site.default_cache_behavior[0].cache_policy_id == "4135ea2d-6df8-44a3-9df3-4b5a84be39ad"
    error_message = "Default cache behavior must use the AWS Managed CachingDisabled cache policy."
  }

  assert {
    condition     = aws_cloudfront_distribution.site.default_cache_behavior[0].viewer_protocol_policy == "redirect-to-https"
    error_message = "Default cache behavior must redirect HTTP to HTTPS."
  }

  assert {
    condition     = aws_cloudfront_function.spa_rewrite.runtime == "cloudfront-js-2.0"
    error_message = "SPA rewrite CloudFront Function must use cloudfront-js-2.0."
  }

  # 4. Response headers policy CSP loads headers/csp.txt and injects the Function URL origin cleanly
  assert {
    condition     = strcontains(file("${path.module}/headers/csp.txt"), "__QUIZ_ORIGIN__") && strcontains(file("${path.module}/cloudfront.tf"), "replace(")
    error_message = "CSP template must use __QUIZ_ORIGIN__ placeholder replaced in cloudfront.tf."
  }

  assert {
    condition     = strcontains(file("${path.module}/cloudfront.tf"), "prevent_destroy = true")
    error_message = "CloudFront distribution must retain lifecycle prevent_destroy = true."
  }

  assert {
    condition     = aws_cloudfront_response_headers_policy.security.security_headers_config[0].strict_transport_security[0].access_control_max_age_sec == 31536000
    error_message = "HSTS max-age must be 31536000."
  }

  assert {
    condition     = aws_cloudfront_response_headers_policy.security.security_headers_config[0].strict_transport_security[0].preload == false
    error_message = "HSTS preload must be false."
  }

  assert {
    condition     = aws_cloudfront_response_headers_policy.security.security_headers_config[0].frame_options[0].frame_option == "DENY"
    error_message = "X-Frame-Options must be DENY."
  }

  assert {
    condition     = aws_cloudfront_response_headers_policy.security.security_headers_config[0].referrer_policy[0].referrer_policy == "no-referrer"
    error_message = "Referrer-Policy must be no-referrer."
  }

  # 5. GitHub OIDC trust policy is strictly branch-restricted to main and aud = sts.amazonaws.com
  assert {
    condition     = aws_iam_role.github_deploy.max_session_duration == 3600
    error_message = "Deploy role max_session_duration must be 3600 seconds (1 hour)."
  }

  assert {
    condition = anytrue([
      for cond in data.aws_iam_policy_document.github_deploy_trust.statement[0].condition :
      cond.test == "StringEquals" &&
      cond.variable == "token.actions.githubusercontent.com:sub" &&
      contains(cond.values, "repo:DavidDanso/nimbus:ref:refs/heads/main")
    ])
    error_message = "OIDC trust policy sub condition must be restricted to repo:DavidDanso/nimbus:ref:refs/heads/main."
  }

  assert {
    condition = anytrue([
      for cond in data.aws_iam_policy_document.github_deploy_trust.statement[0].condition :
      cond.test == "StringEquals" &&
      cond.variable == "token.actions.githubusercontent.com:aud" &&
      contains(cond.values, "sts.amazonaws.com")
    ])
    error_message = "OIDC trust policy aud condition must require sts.amazonaws.com."
  }

  assert {
    condition = anytrue([
      for stmt in data.aws_iam_policy_document.site_bucket_policy.statement :
      stmt.sid == "AllowCloudFrontOACRead" &&
      contains(stmt.actions, "s3:GetObject") &&
      contains(stmt.actions, "s3:ListBucket")
    ])
    error_message = "Site bucket policy must grant CloudFront OAC both s3:GetObject and s3:ListBucket."
  }

  assert {
    condition = anytrue([
      for stmt in data.aws_iam_policy_document.site_bucket_policy.statement :
      stmt.sid == "DenyInsecureTransport" &&
      stmt.effect == "Deny"
    ])
    error_message = "Site bucket policy must explicitly deny non-TLS requests."
  }

  assert {
    condition     = !strcontains(file("${path.module}/s3.tf"), "aws_s3_bucket_website_configuration") && length(one(aws_cloudfront_distribution.site.origin).custom_origin_config) == 0
    error_message = "Site bucket must not have S3 static website hosting configured; CloudFront must connect privately via OAC."
  }

  # 6. No custom domain or optional logging resources are created by default
  assert {
    condition     = length(aws_acm_certificate.site) == 0
    error_message = "Default plan must not create an ACM certificate."
  }

  assert {
    condition     = length(aws_route53_record.site_a) == 0 && length(aws_route53_record.site_aaaa) == 0
    error_message = "Default plan must not create Route 53 alias records."
  }

  assert {
    condition     = length(aws_s3_bucket.cloudfront_logs) == 0
    error_message = "Default plan must not create a CloudFront logs bucket."
  }

  # 7. Monthly AWS Budget defaults to USD 5
  assert {
    condition     = aws_budgets_budget.monthly_cost.limit_amount == "5" && aws_budgets_budget.monthly_cost.limit_unit == "USD"
    error_message = "Monthly budget must default to 5 USD."
  }

  # 8. AI Quiz Lambda proxy, Function URL, DynamoDB, SSM, CloudWatch, and least-privilege IAM
  assert {
    condition     = aws_lambda_function.quiz_proxy.runtime == "nodejs24.x" && contains(aws_lambda_function.quiz_proxy.architectures, "arm64")
    error_message = "Quiz Lambda must use nodejs24.x on arm64."
  }

  assert {
    condition     = aws_lambda_function.quiz_proxy.memory_size == 256 && aws_lambda_function.quiz_proxy.timeout == 45 && aws_lambda_function.quiz_proxy.reserved_concurrent_executions == 2
    error_message = "Quiz Lambda must be 256 MB, 45s timeout, reserved concurrency 2."
  }

  assert {
    condition     = aws_cloudwatch_log_group.quiz_lambda.retention_in_days == 14
    error_message = "Quiz Lambda CloudWatch log retention must be 14 days."
  }

  assert {
    condition     = aws_dynamodb_table.quiz_usage.billing_mode == "PAY_PER_REQUEST" && aws_dynamodb_table.quiz_usage.ttl[0].enabled == true
    error_message = "Quiz usage DynamoDB table must be PAY_PER_REQUEST with TTL enabled."
  }

  assert {
    condition     = aws_ssm_parameter.quiz_gemini_api_key.type == "SecureString" && aws_ssm_parameter.quiz_token_hash.type == "SecureString"
    error_message = "Both quiz SSM parameters must be SecureString."
  }

  assert {
    condition     = aws_lambda_function_url.quiz.authorization_type == "NONE" && contains(aws_lambda_function_url.quiz.cors[0].allow_methods, "GET") && contains(aws_lambda_function_url.quiz.cors[0].allow_methods, "POST")
    error_message = "Quiz Function URL must use NONE auth with GET and POST CORS methods."
  }

  assert {
    condition     = aws_lambda_permission.quiz_function_url.action == "lambda:InvokeFunctionUrl" && aws_lambda_permission.quiz_function_url.function_url_auth_type == "NONE" && aws_lambda_permission.quiz_invoked_via_url.action == "lambda:InvokeFunction" && aws_lambda_permission.quiz_invoked_via_url.invoked_via_function_url == true
    error_message = "Public Function URL must grant both InvokeFunctionUrl (NONE) and InvokeFunction (invoked_via_function_url=true)."
  }

  assert {
    condition = anytrue([
      for stmt in data.aws_iam_policy_document.quiz_lambda_policy.statement :
      stmt.sid == "AllowReadQuizSsmParameters" &&
      contains(stmt.actions, "ssm:GetParameter")
    ]) && length(data.aws_iam_policy_document.quiz_lambda_policy.statement) == 4
    error_message = "Quiz Lambda IAM policy must scope ssm:GetParameter to the two quiz parameters within 4 least-privilege statements."
  }

  assert {
    condition = anytrue([
      for stmt in data.aws_iam_policy_document.quiz_lambda_policy.statement :
      stmt.sid == "AllowQuizUsageDynamoDB" &&
      contains(stmt.actions, "dynamodb:GetItem") &&
      contains(stmt.actions, "dynamodb:UpdateItem")
    ])
    error_message = "Quiz Lambda IAM policy must grant GetItem and UpdateItem on the usage table."
  }
}

run "optional_custom_domain_plan" {
  command = plan

  variables {
    domain_name    = "nimbus.example.com"
    hosted_zone_id = "Z0123456789ABCDEFGHIJ"
  }

  assert {
    condition     = length(aws_acm_certificate.site) == 1
    error_message = "Setting domain_name must create one ACM certificate."
  }

  assert {
    condition     = length(aws_route53_record.site_a) == 1 && length(aws_route53_record.site_aaaa) == 1
    error_message = "Setting domain_name must create Route 53 A and AAAA alias records."
  }

  assert {
    condition     = contains(aws_cloudfront_distribution.site.aliases, "nimbus.example.com")
    error_message = "CloudFront aliases must include var.domain_name."
  }

  assert {
    condition     = aws_cloudfront_distribution.site.viewer_certificate[0].minimum_protocol_version == "TLSv1.2_2021"
    error_message = "Custom domain must enforce TLSv1.2_2021 on viewer_certificate."
  }
}
