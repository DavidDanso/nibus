locals {
  resolved_site_url = "https://${var.domain_name != null ? var.domain_name : aws_cloudfront_distribution.site.domain_name}"
}

output "site_url" {
  description = "Permanent HTTPS URL for Nimbus (this exact origin holds browser IndexedDB data)."
  value       = local.resolved_site_url
}

output "distribution_id" {
  description = "CloudFront distribution ID."
  value       = aws_cloudfront_distribution.site.id
}

output "distribution_domain" {
  description = "Default CloudFront distribution hostname (*.cloudfront.net)."
  value       = aws_cloudfront_distribution.site.domain_name
}

output "bucket_name" {
  description = "Private S3 bucket storing the built static Nimbus site."
  value       = aws_s3_bucket.site.bucket
}

output "deploy_role_arn" {
  description = "ARN of the GitHub Actions OIDC deploy role."
  value       = aws_iam_role.github_deploy.arn
}

output "aws_region" {
  description = "Primary AWS region for the Nimbus stack."
  value       = var.aws_region
}

output "quiz_api_url" {
  description = "HTTPS base URL of the AI Quiz Lambda Function URL (no trailing slash)."
  value       = local.quiz_origin
}

output "quiz_api_origin" {
  description = "Exact origin of the AI Quiz Lambda Function URL embedded into CloudFront CSP connect-src."
  value       = local.quiz_origin
}

output "gemini_key_ssm_param" {
  description = "SSM Parameter Store name storing the Gemini API key SecureString."
  value       = aws_ssm_parameter.quiz_gemini_api_key.name
}

output "token_hash_ssm_param" {
  description = "SSM Parameter Store name storing the SHA-256 hash of the AI Quiz Bearer token."
  value       = aws_ssm_parameter.quiz_token_hash.name
}

output "gh_set_variables_commands" {
  description = "Ready-to-paste GitHub CLI commands to configure Actions repository variables."
  value       = <<-EOT
    gh variable set AWS_ROLE_ARN --repo "${var.github_owner}/${var.github_repo}" --body "${aws_iam_role.github_deploy.arn}"
    gh variable set AWS_REGION --repo "${var.github_owner}/${var.github_repo}" --body "${var.aws_region}"
    gh variable set S3_BUCKET --repo "${var.github_owner}/${var.github_repo}" --body "${aws_s3_bucket.site.bucket}"
    gh variable set SITE_URL --repo "${var.github_owner}/${var.github_repo}" --body "${local.resolved_site_url}"
    gh variable set QUIZ_API_URL --repo "${var.github_owner}/${var.github_repo}" --body "${local.quiz_origin}"
  EOT
}
