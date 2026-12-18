variable "project_name" {
  description = "Short lowercase project prefix used to derive AWS resource names."
  type        = string
  default     = "nimbus"

  validation {
    condition     = can(regex("^[a-z0-9-]+$", var.project_name))
    error_message = "project_name must contain only lowercase letters, numbers, and hyphens."
  }
}

variable "aws_region" {
  description = "Primary AWS region for the private S3 site bucket."
  type        = string
  default     = "eu-west-1"
}

variable "site_bucket_name" {
  description = "Globally unique S3 bucket name for the built static Nimbus site."
  type        = string

  validation {
    condition     = can(regex("^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$", var.site_bucket_name))
    error_message = "site_bucket_name must be 3-63 characters, lowercase alphanumeric, dots, or hyphens."
  }
}

variable "price_class" {
  # CloudFront price classes (verified against AWS CloudFront docs):
  # - PriceClass_100 includes ONLY North America, Europe, and Israel — it EXCLUDES African edge
  #   locations, forcing Ghana/West Africa traffic to traverse to Europe (+100–300 ms latency).
  # - PriceClass_200 includes North America, Europe, Israel, Asia, Middle East, and Africa,
  #   excluding South America and Oceania.
  # - PriceClass_All includes all global CloudFront edge locations (including Africa) and is
  #   the default here so users in Ghana always hit the closest available edge PoP.
  description = "CloudFront distribution price class. Defaults to PriceClass_All so African edge locations are included."
  type        = string
  default     = "PriceClass_All"

  validation {
    condition     = contains(["PriceClass_100", "PriceClass_200", "PriceClass_All"], var.price_class)
    error_message = "price_class must be one of PriceClass_100, PriceClass_200, or PriceClass_All."
  }
}

variable "enable_cloudfront_logging" {
  description = "When true, creates a private S3 access-logs bucket and attaches it to CloudFront standard logging."
  type        = bool
  default     = false
}

variable "logs_bucket_name" {
  description = "Optional S3 bucket name for CloudFront access logs (used only when enable_cloudfront_logging = true; defaults to <site_bucket_name>-cf-logs)."
  type        = string
  default     = null
}

variable "domain_name" {
  description = "Optional custom domain (e.g. nimbus.example.com). Leave null to use the default *.cloudfront.net hostname."
  type        = string
  default     = null

  validation {
    condition     = var.domain_name == null || can(regex("^[a-z0-9.-]+\\.[a-z]{2,}$", var.domain_name))
    error_message = "domain_name must be null or a valid lowercase DNS hostname."
  }
}

variable "hosted_zone_id" {
  description = "Route 53 Hosted Zone ID for domain_name (required only when domain_name is set)."
  type        = string
  default     = null

  validation {
    condition     = (var.domain_name == null) == (var.hosted_zone_id == null)
    error_message = "domain_name and hosted_zone_id must either both be null or both be set."
  }
}

variable "create_oidc_provider" {
  description = "Create the GitHub Actions OIDC identity provider (token.actions.githubusercontent.com). Set to false if this AWS account already has one."
  type        = bool
  default     = true
}

variable "existing_oidc_provider_arn" {
  description = "Optional ARN of an existing GitHub OIDC provider when create_oidc_provider = false. If omitted while create_oidc_provider = false, Terraform looks it up via data source."
  type        = string
  default     = null
}

variable "github_owner" {
  description = "GitHub repository owner (user or organization) trusted by the OIDC deploy role."
  type        = string
  default     = "DavidDanso"
}

variable "github_repo" {
  description = "GitHub repository name trusted by the OIDC deploy role."
  type        = string
  default     = "nimbus"
}

variable "github_oidc_immutable_sub" {
  description = "Optional GitHub immutable OIDC sub claim for main branch (when repo has use_immutable_subject enabled, e.g. repo:owner@id/repo@id:ref:refs/heads/main)."
  type        = string
  default     = null
}

variable "budget_email" {
  description = "Email address to receive monthly AWS Budgets cost alert notifications (set in local terraform.tfvars; never commit personal addresses)."
  type        = string

  validation {
    condition     = can(regex("^[^@\\s]+@[^@\\s]+\\.[^@\\s]+$", var.budget_email))
    error_message = "budget_email must be a valid email address."
  }
}

variable "monthly_budget_limit_usd" {
  description = "Monthly AWS cost alert threshold in USD."
  type        = number
  default     = 5

  validation {
    condition     = var.monthly_budget_limit_usd >= 1
    error_message = "monthly_budget_limit_usd must be at least 1 USD."
  }
}

variable "quiz_site_origin" {
  description = "Exact HTTPS origin of the deployed Nimbus CloudFront site (e.g. https://dxxxx.cloudfront.net) for Function URL CORS when domain_name is null."
  type        = string
  default     = null

  validation {
    condition     = var.quiz_site_origin == null || can(regex("^https://[a-z0-9.-]+$", var.quiz_site_origin))
    error_message = "quiz_site_origin must be null or a valid https://<host> origin with no trailing slash."
  }
}

variable "quiz_dev_origins" {
  description = "Additional local development/preview origins allowed by the AI Quiz Function URL CORS configuration."
  type        = list(string)
  default     = []
}

variable "quiz_gemini_model" {
  description = "Primary stable Gemini Flash model ID used by the AI Quiz Lambda proxy."
  type        = string
  default     = "gemini-3.5-flash-lite"
}

variable "quiz_gemini_fallback_model" {
  description = "Fallback Gemini model ID used automatically if the primary model returns 404 or model-unavailable."
  type        = string
  default     = "gemini-3.1-flash-lite"
}

variable "quiz_daily_generate_limit" {
  description = "Maximum AI Quiz question generation calls permitted per UTC day."
  type        = number
  default     = 8

  validation {
    condition     = var.quiz_daily_generate_limit >= 1 && var.quiz_daily_generate_limit <= 50
    error_message = "quiz_daily_generate_limit must be between 1 and 50."
  }
}

variable "quiz_daily_grade_limit" {
  description = "Maximum AI Quiz grading calls permitted per UTC day."
  type        = number
  default     = 10

  validation {
    condition     = var.quiz_daily_grade_limit >= 1 && var.quiz_daily_grade_limit <= 50
    error_message = "quiz_daily_grade_limit must be between 1 and 50."
  }
}

variable "quiz_reserved_concurrency" {
  description = "Reserved concurrent executions for the AI Quiz Lambda proxy (default 2; set to -1 on newer AWS accounts whose regional quota is 10)."
  type        = number
  default     = 2

  validation {
    condition     = var.quiz_reserved_concurrency == -1 || (var.quiz_reserved_concurrency >= 1 && var.quiz_reserved_concurrency <= 20)
    error_message = "quiz_reserved_concurrency must be -1 (unreserved) or between 1 and 20."
  }
}
