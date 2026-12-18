locals {
  s3_origin_id = "${var.project_name}-s3-origin"

  # Official AWS managed CloudFront Cache Policy IDs:
  # - Managed-CachingOptimized: maximizes cache hit ratio for immutable /assets/*
  # - Managed-CachingDisabled: bypasses CloudFront cache for index.html, sw.js, manifest, etc.,
  #   so deployments never require a CloudFront invalidation.
  caching_optimized_policy_id = "658327ea-f89d-4fab-a63d-7e88639e58f6"
  caching_disabled_policy_id  = "4135ea2d-6df8-44a3-9df3-4b5a84be39ad"

  # Single source of truth for Content-Security-Policy (verified against public/_headers & vercel.json in CI).
  # Replaces __QUIZ_ORIGIN__ with the exact Lambda Function URL origin.
  csp_header = replace(
    trimspace(file("${path.module}/headers/csp.txt")),
    "__QUIZ_ORIGIN__",
    local.quiz_origin
  )

  permissions_policy_header = "camera=(), microphone=(), geolocation=(), payment=()"
  robots_tag_header         = "noindex, nofollow"
}

resource "aws_cloudfront_origin_access_control" "site" {
  name                              = "${var.project_name}-s3-oac"
  description                       = "Origin Access Control for private ${var.project_name} S3 site bucket"
  origin_access_control_origin_type = "s3"
  signing_behavior                  = "always"
  signing_protocol                  = "sigv4"
}

resource "aws_cloudfront_function" "spa_rewrite" {
  name    = "${var.project_name}-spa-rewrite"
  runtime = "cloudfront-js-2.0"
  comment = "Rewrite extensionless SPA routes to /index.html while keeping real 404s for missing assets"
  publish = true
  code    = file("${path.module}/functions/spa-rewrite.js")
}

resource "aws_cloudfront_response_headers_policy" "security" {
  name    = "${var.project_name}-security-headers"
  comment = "Strict CSP and security headers for Nimbus static site"

  security_headers_config {
    content_security_policy {
      content_security_policy = local.csp_header
      override                = true
    }

    strict_transport_security {
      access_control_max_age_sec = 31536000
      include_subdomains         = false
      preload                    = false
      override                   = true
    }

    content_type_options {
      override = true
    }

    frame_options {
      frame_option = "DENY"
      override     = true
    }

    referrer_policy {
      referrer_policy = "no-referrer"
      override        = true
    }
  }

  custom_headers_config {
    items {
      header   = "Permissions-Policy"
      value    = local.permissions_policy_header
      override = true
    }

    items {
      header   = "X-Robots-Tag"
      value    = local.robots_tag_header
      override = true
    }
  }
}

# trivy:ignore:AVD-AWS-0010 CloudFront standard access logging is off by default for a personal zero-backend app and toggleable via var.enable_cloudfront_logging.
# trivy:ignore:AVD-AWS-0011 AWS WAF is intentionally omitted: Nimbus is a purely static site with no backend/API, and WAF adds ~$5+/month fixed cost for no meaningful risk reduction.
# trivy:ignore:AVD-AWS-0013 When using the default *.cloudfront.net certificate (var.domain_name == null), AWS requires minimum_protocol_version = "TLSv1" in the API; setting var.domain_name automatically upgrades this to TLSv1.2_2021 with an ACM certificate.
resource "aws_cloudfront_distribution" "site" {
  enabled             = true
  is_ipv6_enabled     = true
  http_version        = "http2and3"
  default_root_object = "index.html"
  comment             = "Nimbus static personal finance & career tracker"
  price_class         = var.price_class
  aliases             = var.domain_name != null ? [var.domain_name] : []

  origin {
    domain_name              = aws_s3_bucket.site.bucket_regional_domain_name
    origin_id                = local.s3_origin_id
    origin_access_control_id = aws_cloudfront_origin_access_control.site.id
  }

  # Hashed Vite build assets under /assets/* are immutable and cached aggressively at the edge.
  ordered_cache_behavior {
    path_pattern               = "/assets/*"
    target_origin_id           = local.s3_origin_id
    allowed_methods            = ["GET", "HEAD", "OPTIONS"]
    cached_methods             = ["GET", "HEAD"]
    compress                   = true
    viewer_protocol_policy     = "redirect-to-https"
    cache_policy_id            = local.caching_optimized_policy_id
    response_headers_policy_id = aws_cloudfront_response_headers_policy.security.id

    function_association {
      event_type   = "viewer-request"
      function_arn = aws_cloudfront_function.spa_rewrite.arn
    }
  }

  # Default behavior covers index.html, manifest.webmanifest, sw.js, icons, and SPA routes.
  # CachingDisabled ensures immediate updates on deploy with zero CloudFront invalidation cost.
  default_cache_behavior {
    target_origin_id           = local.s3_origin_id
    allowed_methods            = ["GET", "HEAD", "OPTIONS"]
    cached_methods             = ["GET", "HEAD"]
    compress                   = true
    viewer_protocol_policy     = "redirect-to-https"
    cache_policy_id            = local.caching_disabled_policy_id
    response_headers_policy_id = aws_cloudfront_response_headers_policy.security.id

    function_association {
      event_type   = "viewer-request"
      function_arn = aws_cloudfront_function.spa_rewrite.arn
    }
  }

  restrictions {
    geo_restriction {
      restriction_type = "none"
    }
  }

  viewer_certificate {
    cloudfront_default_certificate = var.domain_name == null
    acm_certificate_arn            = var.domain_name != null ? aws_acm_certificate_validation.site[0].certificate_arn : null
    ssl_support_method             = var.domain_name != null ? "sni-only" : null
    minimum_protocol_version       = var.domain_name != null ? "TLSv1.2_2021" : "TLSv1"
  }

  dynamic "logging_config" {
    for_each = var.enable_cloudfront_logging ? [1] : []
    content {
      bucket          = aws_s3_bucket.cloudfront_logs[0].bucket_domain_name
      include_cookies = false
      prefix          = "cloudfront/"
    }
  }

  # CRITICAL: Destroying this distribution mints a brand-new *.cloudfront.net hostname on
  # recreation, which creates a brand-new browser IndexedDB origin and strands existing device data.
  lifecycle {
    prevent_destroy = true
  }
}
