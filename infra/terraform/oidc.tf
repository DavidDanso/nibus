# GitHub Actions OIDC identity provider and least-privilege S3 deploy role.
# Zero long-lived AWS access keys are created or stored.

resource "aws_iam_openid_connect_provider" "github" {
  count = var.create_oidc_provider ? 1 : 0

  url            = "https://token.actions.githubusercontent.com"
  client_id_list = ["sts.amazonaws.com"]
  # AWS IAM verifies GitHub's root CA directly; listing the official root thumbprints preserves compatibility.
  thumbprint_list = [
    "6938fd4d98bab03faadb97b34396831e3780aea1",
    "1c58a3a8518e8759bf075b76b750d4f2df264fcd",
  ]
}

data "aws_iam_openid_connect_provider" "existing_github" {
  count = !var.create_oidc_provider && var.existing_oidc_provider_arn == null ? 1 : 0

  url = "https://token.actions.githubusercontent.com"
}

locals {
  github_oidc_provider_arn = var.create_oidc_provider ? aws_iam_openid_connect_provider.github[0].arn : coalesce(
    var.existing_oidc_provider_arn,
    try(data.aws_iam_openid_connect_provider.existing_github[0].arn, "")
  )
  github_oidc_sub = "repo:${var.github_owner}/${var.github_repo}:ref:refs/heads/main"
}

data "aws_iam_policy_document" "github_deploy_trust" {
  statement {
    sid     = "AllowGitHubActionsMainBranchOIDC"
    effect  = "Allow"
    actions = ["sts:AssumeRoleWithWebIdentity"]

    principals {
      type        = "Federated"
      identifiers = [local.github_oidc_provider_arn]
    }

    condition {
      test     = "StringEquals"
      variable = "token.actions.githubusercontent.com:aud"
      values   = ["sts.amazonaws.com"]
    }

    condition {
      test     = "StringEquals"
      variable = "token.actions.githubusercontent.com:sub"
      values   = compact([local.github_oidc_sub, var.github_oidc_immutable_sub])
    }
  }
}

resource "aws_iam_role" "github_deploy" {
  name                 = "${var.project_name}-github-deploy"
  description          = "Least-privilege GitHub Actions OIDC deploy role for ${var.project_name} static site"
  assume_role_policy   = data.aws_iam_policy_document.github_deploy_trust.json
  max_session_duration = 3600
}

data "aws_iam_policy_document" "github_deploy_s3" {
  statement {
    sid       = "AllowListSiteBucket"
    effect    = "Allow"
    actions   = ["s3:ListBucket"]
    resources = [aws_s3_bucket.site.arn]
  }

  statement {
    sid    = "AllowWriteAndDeleteSiteObjects"
    effect = "Allow"
    actions = [
      "s3:PutObject",
      "s3:DeleteObject",
    ]
    resources = ["${aws_s3_bucket.site.arn}/*"]
  }
}

resource "aws_iam_role_policy" "github_deploy_s3" {
  name   = "${var.project_name}-s3-deploy"
  role   = aws_iam_role.github_deploy.id
  policy = data.aws_iam_policy_document.github_deploy_s3.json
}
