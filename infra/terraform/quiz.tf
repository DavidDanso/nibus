locals {
  quiz_function_name   = "${var.project_name}-quiz-proxy"
  quiz_lambda_zip_path = "${path.module}/../lambda/quiz/dist/quiz-lambda.zip"
  quiz_origin          = trimsuffix(aws_lambda_function_url.quiz.function_url, "/")

  # Break the static CloudFront <-> Function URL reference cycle without wildcards:
  # - When domain_name is set, https://<domain_name> is known statically.
  # - When using default *.cloudfront.net, set quiz_site_origin in terraform.tfvars to the distribution URL.
  quiz_allowed_origins = distinct(compact(concat(
    var.domain_name != null ? ["https://${var.domain_name}"] : [],
    var.quiz_site_origin != null ? [trimsuffix(var.quiz_site_origin, "/")] : [],
    [for origin in var.quiz_dev_origins : trimsuffix(origin, "/")]
  )))
}

data "aws_kms_alias" "ssm" {
  name = "alias/aws/ssm"
}

resource "aws_ssm_parameter" "quiz_gemini_api_key" {
  name        = "/${var.project_name}/quiz/gemini-api-key"
  description = "Gemini API key for Nimbus AI Quiz proxy (set out-of-band via scripts/set-gemini-key.mjs)"
  type        = "SecureString"
  value       = "PLACEHOLDER_SET_VIA_SCRIPT"

  lifecycle {
    ignore_changes = [value]
  }
}

resource "aws_ssm_parameter" "quiz_token_hash" {
  name        = "/${var.project_name}/quiz/token-hash"
  description = "SHA-256 hex digest of Nimbus AI Quiz Bearer token (rotated via scripts/quiz-token.mjs)"
  type        = "SecureString"
  value       = "0000000000000000000000000000000000000000000000000000000000000000"

  lifecycle {
    ignore_changes = [value]
  }
}

# trivy:ignore:AVD-AWS-0024 Ephemeral daily rate-limit counter table with 7-day TTL does not require point-in-time recovery.
# trivy:ignore:AVD-AWS-0025 Uses AWS-owned DynamoDB encryption at rest; stores only UTC day counters with zero PII or secrets.
resource "aws_dynamodb_table" "quiz_usage" {
  name         = "${var.project_name}-quiz-usage"
  billing_mode = "PAY_PER_REQUEST"
  hash_key     = "pk"

  attribute {
    name = "pk"
    type = "S"
  }

  ttl {
    attribute_name = "ttl"
    enabled        = true
  }

  server_side_encryption {
    enabled = true
  }
}

# trivy:ignore:AVD-AWS-0017 Log group uses AWS-managed encryption to avoid $1/month KMS CMK charges; logs emit only redacted route/status/latency metadata.
resource "aws_cloudwatch_log_group" "quiz_lambda" {
  name              = "/aws/lambda/${local.quiz_function_name}"
  retention_in_days = 14
}

resource "aws_iam_role" "quiz_lambda" {
  name = "${var.project_name}-quiz-proxy-role"
  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Sid    = "AllowLambdaAssumeRole"
        Effect = "Allow"
        Action = "sts:AssumeRole"
        Principal = {
          Service = "lambda.amazonaws.com"
        }
      }
    ]
  })
}

data "aws_iam_policy_document" "quiz_lambda_policy" {
  statement {
    sid    = "AllowCloudWatchLogs"
    effect = "Allow"
    actions = [
      "logs:CreateLogStream",
      "logs:PutLogEvents",
    ]
    resources = [
      "${aws_cloudwatch_log_group.quiz_lambda.arn}:*",
    ]
  }

  statement {
    sid     = "AllowReadQuizSsmParameters"
    effect  = "Allow"
    actions = ["ssm:GetParameter"]
    resources = [
      aws_ssm_parameter.quiz_gemini_api_key.arn,
      aws_ssm_parameter.quiz_token_hash.arn,
    ]
  }

  statement {
    sid       = "AllowDecryptQuizSsmParameters"
    effect    = "Allow"
    actions   = ["kms:Decrypt"]
    resources = [data.aws_kms_alias.ssm.target_key_arn]

    condition {
      test     = "StringEquals"
      variable = "kms:ViaService"
      values   = ["ssm.${var.aws_region}.amazonaws.com"]
    }
  }

  statement {
    sid    = "AllowQuizUsageDynamoDB"
    effect = "Allow"
    actions = [
      "dynamodb:GetItem",
      "dynamodb:UpdateItem",
    ]
    resources = [aws_dynamodb_table.quiz_usage.arn]
  }
}

resource "aws_iam_role_policy" "quiz_lambda" {
  name   = "${var.project_name}-quiz-proxy-least-privilege"
  role   = aws_iam_role.quiz_lambda.id
  policy = data.aws_iam_policy_document.quiz_lambda_policy.json
}

# trivy:ignore:AVD-AWS-0066 X-Ray tracing is intentionally disabled for a single-user personal quiz proxy to keep costs minimal.
resource "aws_lambda_function" "quiz_proxy" {
  function_name                  = local.quiz_function_name
  description                    = "Gemini AI Quiz proxy for Nimbus Career Understanding Log"
  role                           = aws_iam_role.quiz_lambda.arn
  runtime                        = "nodejs24.x"
  architectures                  = ["arm64"]
  handler                        = "index.handler"
  memory_size                    = 256
  timeout                        = 45
  reserved_concurrent_executions = 2
  filename                       = local.quiz_lambda_zip_path
  source_code_hash               = filebase64sha256(local.quiz_lambda_zip_path)

  environment {
    variables = {
      GEMINI_KEY_SSM_PARAM  = aws_ssm_parameter.quiz_gemini_api_key.name
      TOKEN_HASH_SSM_PARAM  = aws_ssm_parameter.quiz_token_hash.name
      USAGE_TABLE_NAME      = aws_dynamodb_table.quiz_usage.name
      GEMINI_MODEL          = var.quiz_gemini_model
      GEMINI_FALLBACK_MODEL = var.quiz_gemini_fallback_model
      DAILY_GENERATE_LIMIT  = tostring(var.quiz_daily_generate_limit)
      DAILY_GRADE_LIMIT     = tostring(var.quiz_daily_grade_limit)
      ALLOWED_ORIGINS       = join(",", local.quiz_allowed_origins)
    }
  }

  depends_on = [
    aws_cloudwatch_log_group.quiz_lambda,
    aws_iam_role_policy.quiz_lambda,
  ]
}

resource "aws_lambda_function_url" "quiz" {
  function_name      = aws_lambda_function.quiz_proxy.function_name
  authorization_type = "NONE"

  cors {
    allow_origins = length(local.quiz_allowed_origins) > 0 ? local.quiz_allowed_origins : ["http://localhost:4173"]
    allow_methods = ["GET", "POST"]
    allow_headers = ["authorization", "content-type"]
    max_age       = 3600
  }
}

# Public Lambda Function URLs require BOTH InvokeFunctionUrl (NONE) AND InvokeFunction (invoked_via_function_url = true).
resource "aws_lambda_permission" "quiz_function_url" {
  statement_id           = "AllowPublicFunctionUrlInvoke"
  action                 = "lambda:InvokeFunctionUrl"
  function_name          = aws_lambda_function.quiz_proxy.function_name
  principal              = "*"
  function_url_auth_type = "NONE"
}

resource "aws_lambda_permission" "quiz_invoked_via_url" {
  statement_id             = "AllowPublicInvokeViaFunctionUrl"
  action                   = "lambda:InvokeFunction"
  function_name            = aws_lambda_function.quiz_proxy.function_name
  principal                = "*"
  invoked_via_function_url = true
}
