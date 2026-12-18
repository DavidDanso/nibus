# Nimbus AWS Infrastructure

Terraform configuration that hosts **Nimbus** as a private, HTTPS-only static web application on **Amazon S3 + Amazon CloudFront (Origin Access Control)**, deployed exclusively via **GitHub Actions OIDC** with zero long-lived AWS credentials.

---

## Architecture

```text
  Phone / Desktop Browser (IndexedDB tied strictly to exact HTTPS origin)
            │
            │  HTTPS (HTTP/2 & HTTP/3, IPv6, HTTP -> HTTPS redirect)
            ▼
  ┌─────────────────────────────────────────────────────────────────────┐
  │ Amazon CloudFront Distribution  (PriceClass_All — includes Africa)  │
  │  ├─ Viewer-Request Function: spa-rewrite.js (cloudfront-js-2.0)     │
  │  │    • / , /history , /career/  ──► /index.html (SPA shell)        │
  │  │    • /assets/x.js , /sw.js    ──► untouched (missing = true 404) │
  │  ├─ Ordered /assets/*            ──► Managed-CachingOptimized       │
  │  ├─ Default (*)                  ──► Managed-CachingDisabled        │
  │  ├─ Response Headers Policy      ──► CSP (headers/csp.txt) + HSTS   │
  │  └─ Origin Access Control (OAC)  ──► SigV4 always-sign              │
  └───────────────────────────────┬─────────────────────────────────────┘
                                  │  Private HTTPS + SigV4 (SourceArn locked)
                                  ▼
  ┌─────────────────────────────────────────────────────────────────────┐
  │ Private Amazon S3 Site Bucket (eu-west-1, SSE-S3, Versioning On)    │
  │  • All 4 Public Access Blocks ON • BucketOwnerEnforced • TLS-only   │
  │  • Noncurrent versions expire after 30d • Aborted uploads after 7d  │
  └───────────────────────────────▲─────────────────────────────────────┘
                                  │  S3 Sync (ListBucket, PutObject, DeleteObject)
                                  │  Short-lived STS credentials (<= 1 hr)
  ┌───────────────────────────────┴─────────────────────────────────────┐
  │ GitHub Actions (.github/workflows/deploy.yml)                       │
  │  └─ OIDC Trust: aud=sts.amazonaws.com,                              │
  │                 sub=repo:DavidDanso/nimbus:ref:refs/heads/main      │
  └─────────────────────────────────────────────────────────────────────┘
```

*(Optional custom domain: setting `domain_name` and `hosted_zone_id` adds a `us-east-1` ACM certificate with Route 53 DNS validation plus A/AAAA alias records. Default plan creates none of these.)*

---

## Resource Inventory & Purpose

### `infra/bootstrap` (run once, local state)
| Resource | Purpose |
| :--- | :--- |
| `aws_s3_bucket.tfstate` | Dedicated private S3 bucket storing the main stack's remote Terraform state (with `prevent_destroy = true`). |
| `aws_s3_bucket_ownership_controls.tfstate` | Enforces `BucketOwnerEnforced` (ACLs disabled). |
| `aws_s3_bucket_public_access_block.tfstate` | Blocks all public ACLs and bucket policies. |
| `aws_s3_bucket_versioning.tfstate` | Enables state versioning so corrupted state can be recovered. |
| `aws_s3_bucket_server_side_encryption_configuration.tfstate` | Enables SSE-S3 (`AES256`) encryption at rest. |
| `aws_s3_bucket_lifecycle_configuration.tfstate` | Expires noncurrent state versions after 90 days and aborts incomplete multipart uploads after 7 days. |
| `aws_s3_bucket_policy.tfstate` | Denies any non-HTTPS (`aws:SecureTransport = false`) request. |

### `infra/terraform` (main stack, S3 remote state with `use_lockfile = true`)
| Resource | Purpose |
| :--- | :--- |
| `aws_s3_bucket.site` (+ ownership, public access block, versioning, SSE-S3, lifecycle, bucket policy) | Private origin bucket for built files (`dist/`). No S3 website endpoint. Grants `s3:GetObject` + `s3:ListBucket` strictly to this distribution ARN via OAC so missing files return a genuine HTTP `404` instead of `403`. |
| `aws_cloudfront_origin_access_control.site` | Signs every origin request to S3 with SigV4 (`signing_behavior = "always"`). |
| `aws_cloudfront_function.spa_rewrite` | Lightweight viewer-request edge function (`cloudfront-js-2.0`) rewriting extensionless routes to `/index.html` while keeping real `404`s for missing assets. |
| `aws_cloudfront_response_headers_policy.security` | Attaches the exact CSP from `headers/csp.txt` (replacing `__QUIZ_ORIGIN__` with the exact Lambda Function URL origin inside `connect-src`), HSTS (`max-age=31536000`, no preload), `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, `Permissions-Policy`, and `X-Robots-Tag: noindex, nofollow`. |
| `aws_cloudfront_distribution.site` | Global HTTPS CDN (`http2and3`, IPv6, Brotli/Gzip compression, `PriceClass_All` so African edge PoPs serve Ghana traffic directly). Protected with `lifecycle { prevent_destroy = true }`. |
| `aws_iam_openid_connect_provider.github` (optional via `create_oidc_provider`) | Registers GitHub Actions (`https://token.actions.githubusercontent.com`) as a trusted OIDC identity provider. |
| `aws_iam_role.github_deploy` & `aws_iam_role_policy.github_deploy_s3` | Least-privilege deploy role restricted to `repo:<owner>/<repo>:ref:refs/heads/main`, 1-hour max session, scoped strictly to `s3:ListBucket` + `s3:PutObject` + `s3:DeleteObject` on the site bucket. |
| `aws_budgets_budget.monthly_cost` | Monthly USD cost alert (`$5` default, notifies at `80%` actual and `100%` forecasted). |
| `aws_ssm_parameter.quiz_gemini_api_key` & `aws_ssm_parameter.quiz_token_hash` | `SecureString` SSM parameters created with placeholder values and `lifecycle { ignore_changes = [value] }`; real secrets are written only via AWS CLI scripts (`scripts/set-gemini-key.mjs`, `scripts/quiz-token.mjs`). |
| `aws_dynamodb_table.quiz_usage` | On-demand DynamoDB table (`PAY_PER_REQUEST`, TTL enabled, AWS-owned default encryption) storing only atomic per-UTC-day generation and grading integer counters. |
| `aws_cloudwatch_log_group.quiz_lambda` | CloudWatch log group `/aws/lambda/nimbus-quiz-proxy` with `14`-day retention for strictly redacted operational logs. |
| `aws_iam_role.quiz_lambda` & `aws_iam_role_policy.quiz_lambda` | Least-privilege execution role granting CloudWatch Logs write, `ssm:GetParameter` on the exact two SSM parameters, `kms:Decrypt` on `alias/aws/ssm`, and `dynamodb:GetItem`/`UpdateItem` on `nimbus-quiz-usage`. |
| `aws_lambda_function.quiz_proxy` | Node.js 24 (`nodejs24.x`, `arm64`, 256 MB, 45s timeout, no VPC) esbuild single-file Gemini proxy (`infra/lambda/quiz/dist/quiz-lambda.zip`, source-hashed). Uses `var.quiz_reserved_concurrency` (default `2`; set `-1` on accounts at the AWS 10-execution regional concurrency floor). |
| `aws_lambda_function_url.quiz` (+ `aws_lambda_permission.quiz_function_url` & `aws_lambda_permission.quiz_invoked_via_url`) | Public Function URL (`authorization_type = "NONE"` — auth enforced in code via constant-time SHA-256 Bearer token check) with CORS owned exclusively by the Function URL (`quiz_site_origin` + `quiz_dev_origins`) and both `lambda:InvokeFunctionUrl` and `lambda:InvokeFunction` (`invoked_via_function_url = true`) resource permissions. |
| Optional (`domain_name != null`): `aws_acm_certificate.site`, `aws_route53_record.cert_validation`, `aws_acm_certificate_validation.site`, `aws_route53_record.site_a`, `aws_route53_record.site_aaaa` | Enables a custom domain with TLS `TLSv1.2_2021` via `us-east-1` ACM + Route 53 alias records. |
| Optional (`enable_cloudfront_logging = true`): `aws_s3_bucket.cloudfront_logs` (+ ACL, SSE-S3, versioning, 90d lifecycle, TLS policy) | Private S3 bucket for CloudFront standard access logs. |

> **Cycle-breaking note (`quiz_site_origin`):** `aws_cloudfront_distribution.site` depends on the response headers policy (which references the Lambda Function URL origin), so Function URL CORS uses `var.quiz_site_origin` (set to the CloudFront origin once created, or automatically derived when `domain_name` is set) instead of referencing `aws_cloudfront_distribution.site.domain_name` directly.

---

## ⚠️ CRITICAL WARNING — Never Destroy the CloudFront Distribution

Nimbus stores 100% of your finance and career history inside **each device browser's IndexedDB, keyed strictly by exact HTTPS origin**.

- Without a custom domain, your origin is `https://<distribution-id>.cloudfront.net`.
- If the CloudFront distribution is destroyed and recreated, AWS assigns a **brand-new `*.cloudfront.net` hostname**.
- Your phone and laptop browsers treat the new hostname as an empty, separate website — **stranding all local IndexedDB data** on the old origin until manually exported and re-imported.
- For this reason, `aws_cloudfront_distribution.site` sets `lifecycle { prevent_destroy = true }`. Always review `terraform plan` carefully and verify the distribution shows in-place updates only (never `- / + destroy and then create replacement`).

---

## Caching Rules & Zero-Invalidation Deploys

| Path | CloudFront Policy | S3 `Cache-Control` | Why |
| :--- | :--- | :--- | :--- |
| `/assets/*` | `Managed-CachingOptimized` | `public, max-age=31536000, immutable` | Vite content-hashes every JS/CSS/font chunk. Uploaded **without `--delete`** so open tabs and cached PWA shells never hit missing chunks mid-session. |
| `index.html`, `sw.js`, `manifest.webmanifest`, icons, SPA routes | `Managed-CachingDisabled` | `no-cache` | CloudFront always fetches fresh entrypoints from S3, so every deploy goes live immediately with **zero CloudFront invalidations** needed. |

Upload order in `.github/workflows/deploy.yml`:
1. `dist/assets/` (immutable, no `--delete`)
2. Remaining root files excluding `assets/` and `index.html` (`no-cache`, `--delete`)
3. `dist/index.html` **last** (`no-cache`) so no browser ever sees an HTML shell referencing un-uploaded chunks.

---

## Security Notes

- **Private S3 bucket + OAC:** All four S3 Public Access Block settings are enabled, ACLs are disabled (`BucketOwnerEnforced`), no S3 static website endpoint exists, and only CloudFront OAC requests carrying `AWS:SourceArn == <distribution ARN>` can read objects.
- **TLS everywhere:** CloudFront redirects HTTP → HTTPS (`redirect-to-https`), HSTS enforces HTTPS for 1 year, and S3 bucket policies explicitly deny non-TLS (`aws:SecureTransport = false`) traffic.
- **Single-source CSP:** `infra/terraform/headers/csp.txt` (with `__QUIZ_ORIGIN__` placeholder) is read directly by Terraform — substituting the exact Lambda Function URL origin — and asserted in CI (`npm run check:headers`) against `public/_headers`, `vercel.json`, and `vite.config.ts`.
- **No AWS WAF (intentional):** The static site has zero user accounts, and the AI Quiz Lambda enforces constant-time SHA-256 Bearer auth, Function URL CORS + Origin validation, 24 KB payload caps, and DynamoDB atomic daily limits (`8` gen / `10` grade per UTC day). CloudFront Standard Shield DDoS protection is already included at no extra cost.
- **Short-lived OIDC only:** No IAM users, no static access keys, and the OIDC trust policy accepts only `refs/heads/main` from the configured repository.

---

## Cost Expectations (Personal Usage)

With AWS's permanent **CloudFront Free Tier** (1 TB data transfer out + 10,000,000 HTTP/HTTPS requests + 2,000,000 CloudFront Function invocations per month) and a static bundle under ~5 MB:

| Service | Expected Monthly Cost |
| :--- | :--- |
| CloudFront data transfer & requests (`PriceClass_All`) | **$0.00** (well inside 1 TB / 10M request Always Free tier) |
| CloudFront Function (`spa-rewrite`) | **$0.00** (well inside 2M monthly invocations Always Free tier) |
| S3 site + remote-state buckets (~10 MB total, SSE-S3) | **$0.00–$0.05** |
| AI Quiz Lambda (`arm64`, 256 MB), DynamoDB on-demand, SSM Standard, CloudWatch Logs (14d) | **$0.00** (well inside AWS Always Free / Free Tier) |
| AWS Budgets (1 cost budget) | **$0.00** (first 2 budgets are free) |
| **Total (no custom domain)** | **~$0.00–$0.05 / month** |
| Optional Route 53 Hosted Zone (only if adding a custom domain later) | +$0.50 / month (+ domain registration ~$10–$15/year) |

The stack provisions a **$5/month AWS Budget** alert (notifying at 80% actual and 100% forecasted) as a financial safety net.

---

## Rollback

1. **Application rollback (fastest, ~1 minute):**
   - Go to **GitHub → Actions → Deploy Nimbus to AWS → Run workflow**.
   - Keep branch as **`main`** (required by the OIDC trust policy) and enter the previous git tag (e.g. `v1.6.0`) or commit SHA in the **`ref`** input field.
   - Because `dist/assets/` is never deleted on deploy and `index.html` uses `CachingDisabled`, rollback is atomic and immediate.
2. **Emergency S3 object restore:**
   - The site bucket has S3 Versioning enabled (noncurrent versions kept for 30 days), so any previous `index.html` or manifest version can be restored directly in S3 if needed.

---

## Adding a Custom Domain Later

You can attach a custom domain at any time **without recreating the CloudFront distribution**:

1. Create (or identify) a Route 53 Hosted Zone for your domain.
2. Add `domain_name` and `hosted_zone_id` to your local `infra/terraform/terraform.tfvars`:
   ```hcl
   domain_name    = "nimbus.yourdomain.com"
   hosted_zone_id = "Z0123456789ABCDEFGHIJ"
   ```
3. Run `terraform plan` (verify the CloudFront distribution updates **in-place** with `~`, never destroys) and `terraform apply`.
4. Update the `SITE_URL` GitHub repository variable using the updated `gh_set_variables_commands` output.
5. **Move your data once:** Because `https://nimbus.yourdomain.com` is a **new browser origin**, open the old `*.cloudfront.net` URL on your phone/laptop, go to **Settings → Export JSON backup**, open the new domain URL, and **Settings → Import JSON backup**.
