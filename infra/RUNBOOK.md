# Nimbus AWS Deployment & AI Quiz Runbook

Operational runbook for deploying Nimbus static hosting and managing the AI Quiz Gemini Lambda proxy on AWS (`eu-west-1`).

---

## Prerequisites

- AWS CLI v2 configured with an **AWS IAM Identity Center (SSO)** admin profile (no static keys needed)
- Terraform `>= 1.10.0` (tested with `1.15.6`)
- GitHub CLI (`gh`) authenticated to your GitHub account (`gh auth status`)
- A fresh JSON backup exported from your local Nimbus instance (**Settings → Export JSON backup**)

---

## Step 1 — Verify Your AWS SSO Profile

```bash
# Replace "nimbus-admin" with your AWS CLI SSO profile name
export AWS_PROFILE=nimbus-admin

# Sign in if your SSO session has expired
aws sso login --profile "$AWS_PROFILE"

# Confirm you are targeting the exact AWS account you expect
aws sts get-caller-identity
```

Check that the printed `Account` and `Arn` match your intended AWS account before proceeding.

---

## Step 2 — Bootstrap the Remote-State S3 Bucket (Run Once)

Pick a globally unique lowercase bucket name (e.g. `nimbus-tfstate-<your-unique-suffix>-eu-west-1`).

```bash
cd infra/bootstrap
cp terraform.tfvars.example terraform.tfvars
```

Edit `infra/bootstrap/terraform.tfvars` (gitignored) and set `state_bucket_name` and `aws_region`. Then:

```bash
terraform init
terraform plan
terraform apply
```

Record the `backend_hcl_snippet` output — you will paste it in Step 3.

---

## Step 3 — Configure and Apply the Main Stack

```bash
cd ../terraform
cp backend.hcl.example backend.hcl
cp terraform.tfvars.example terraform.tfvars
```

1. Edit `infra/terraform/backend.hcl` (gitignored) and paste the `backend_hcl_snippet` printed by Step 2.
2. Edit `infra/terraform/terraform.tfvars` (gitignored):
   - Set `site_bucket_name` to a globally unique lowercase name (e.g. `nimbus-site-<your-unique-suffix>-eu-west-1`).
   - Set `budget_email` to your email address for `$5/month` AWS Budget alerts.
   - If this AWS account **already** has an IAM OIDC provider for `token.actions.githubusercontent.com`, set `create_oidc_provider = false`.
3. Initialize, inspect the plan carefully, and apply:

```bash
terraform init -backend-config=backend.hcl
terraform plan
```

Review the plan output before applying:
- Confirm `aws_s3_bucket_public_access_block.site` has all four settings `true`.
- Confirm `aws_cloudfront_distribution.site` uses `PriceClass_All` and OAC.
- Confirm `aws_iam_role.github_deploy` trusts `repo:DavidDanso/nimbus:ref:refs/heads/main`.

When satisfied:

```bash
terraform apply
```

---

## Step 4 — Read Outputs & Verify Your GitHub Repository Name and Remote

Read all Terraform outputs:

```bash
terraform output
terraform output -raw gh_set_variables_commands
```

Verify your GitHub repository name and local git remote **match `github_owner` / `github_repo` (`DavidDanso/nimbus`) exactly** — the OIDC role trusts `repo:DavidDanso/nimbus:ref:refs/heads/main` and will reject any differently named repo (for example a typo like `nibus`):

```bash
cd ../..
git remote -v
```

- Current local remote verified in audit: `origin https://github.com/DavidDanso/nimbus.git`.
- If your remote ever shows a typo (e.g. `nibus.git`), fix it on GitHub and locally:
  ```bash
  git remote set-url origin https://github.com/DavidDanso/nimbus.git
  ```

---

## Step 5 — Set GitHub Actions Repository Variables

Verify `gh` is logged in, then run the five `gh variable set` commands printed by `terraform output -raw gh_set_variables_commands`:

```bash
gh auth status

# Paste the exact five commands from `terraform output -raw gh_set_variables_commands`:
gh variable set AWS_ROLE_ARN --repo "DavidDanso/nimbus" --body "<deploy_role_arn>"
gh variable set AWS_REGION   --repo "DavidDanso/nimbus" --body "<aws_region>"
gh variable set S3_BUCKET    --repo "DavidDanso/nimbus" --body "<bucket_name>"
gh variable set SITE_URL     --repo "DavidDanso/nimbus" --body "<site_url>"
gh variable set QUIZ_API_URL --repo "DavidDanso/nimbus" --body "<quiz_api_url>"

# Verify all five variables are stored
gh variable list --repo "DavidDanso/nimbus"
```

---

## Step 5b — Configure AI Quiz Secrets & Connect Devices

Never place the Gemini API key or device token in git or `terraform.tfvars`.

1. **Store or rotate the Gemini API key in AWS SSM** (hidden prompt, runs live selftest automatically):
   ```bash
   node scripts/set-gemini-key.mjs
   ```
2. **Generate or rotate the device Bearer token** (stores only SHA-256 hash in SSM, writes raw token to gitignored `.quiz-token` mode `600`, copies to macOS clipboard for `90s`, prints QR code):
   ```bash
   node scripts/quiz-token.mjs rotate
   ```
3. **Connect your phone:**
   - **Installed iPhone Home Screen app (recommended):** Open the installed Nimbus app → **Settings → AI quiz → Paste token** (paste from Universal Clipboard) → tap **Connect** → tap **Test connection**. *(Required because standalone iOS Home Screen apps have isolated IndexedDB storage separate from Safari.)*
   - **Safari / desktop browser:** Scan the printed QR code (`https://<site>/#connect=<token>`). Nimbus saves the token in `db.secrets`, strips `#connect=` from the URL immediately, and verifies `/v1/health`.
4. **Run live end-to-end verification:**
   ```bash
   # Unauthenticated 401 + CORS preflight + authenticated /v1/health + tiny live generation & grading round
   node scripts/verify-quiz.mjs --selftest
   ```
   *(CI runs `node scripts/verify-quiz.mjs` without `.quiz-token`, verifying only unauthenticated `401` and CORS preflight.)*
5. **Inspect redacted Lambda logs or daily DynamoDB usage counters (if troubleshooting):**
   ```bash
   aws logs tail /aws/lambda/nimbus-quiz-proxy --since 30m --region eu-west-1
   aws dynamodb scan --table-name nimbus-quiz-usage --region eu-west-1
   ```

---

## Step 6 — Push to GitHub & Watch the Deploy Workflow

```bash
git push origin main --follow-tags
```

Watch the **Deploy Nimbus to AWS** workflow run:

```bash
gh run watch --repo "DavidDanso/nimbus"
```

The workflow will automatically:
1. Run unit tests, CSP/header parity checks, and `npm run build`
2. Assume the OIDC role (no static keys)
3. Upload `/assets/*` (immutable, no `--delete`), root files (`no-cache`), and `index.html` last
4. Run `scripts/verify-deploy.mjs` against your live `SITE_URL`
5. Run the Chromium Playwright baseline suite against `SITE_URL`

You can also spot-check headers from your terminal:

```bash
SITE_URL="$(terraform -chdir=infra/terraform output -raw site_url)"
curl -sI "$SITE_URL/"
curl -sI "$SITE_URL/history"
curl -sI "$SITE_URL/assets/does-not-exist.js"   # Must be HTTP 404
```

---

## Step 7 — Set Up Your Phone (Primary Device)

1. **Export from laptop (if not done yet):** Open your local Nimbus, go to **Settings → Backup & local storage → Export JSON backup**, and send the `.json` file to your phone (AirDrop, WhatsApp self-chat, Drive, etc.).
2. **Open your permanent `SITE_URL` on your phone:**
   - **iPhone:** Open in **Safari** (required on iOS for Home Screen PWA install).
   - **Android:** Open in **Chrome** (or Edge / Brave).
3. **Import your backup:** Complete/skip onboarding, open **Settings → Backup & local storage → Import JSON backup**, choose your exported `.json` file, review the counts, and confirm.
4. **Install on your Home Screen:**
   - **iPhone (Safari):** Tap the **Share** button → **Add to Home Screen** → **Add**.
   - **Android (Chrome):** Tap the browser menu (**⋮**) → **Install app** (or **Add to Home screen**).
5. **Verify offline mode on your phone:**
   - Open Nimbus from the Home Screen icon.
   - Wait ~3 seconds on Wi-Fi/cellular so the Service Worker caches the app shell.
   - Turn on **Airplane Mode**, close and reopen Nimbus from the Home Screen, navigate to **Career** and **Money**, and verify it opens smoothly.

---

## First-Week Checklist

- [ ] **Day 1:** Confirm the CloudFront URL opens from your phone Home Screen icon in standalone mode (no browser address bar) and works in Airplane Mode.
- [ ] **Day 1:** Confirm you received the AWS Budgets verification/setup email (check spam folder if missing).
- [ ] **Day 3:** Check **Settings → Storage** on your phone to confirm persistent storage status and zero console/update issues.
- [ ] **Day 7:** When the Dashboard backup reminder appears, test the **Share backup** button (or **Export JSON backup**) in Settings and save the `.json` file to iCloud Drive / Google Drive / laptop.
- [ ] **Day 7:** Check AWS Billing Dashboard once to confirm projected monthly cost is `$0.00` (well inside Free Tier).

---

## If Something Looks Wrong

### 1. `404` when refreshing `/history`, `/career`, or `/money`
- Check that the CloudFront Function `nimbus-spa-rewrite` is published and attached to the **default cache behavior** as a `viewer-request` function (`aws cloudfront get-distribution --id <distribution_id>`).
- Verify `/index.html` exists at the root of the S3 bucket: `aws s3 ls s3://<bucket_name>/index.html`.
- Run `node --test infra/terraform/functions/spa-rewrite.test.mjs` locally to confirm the rewrite logic.

### 2. Browser shows a stale version of Nimbus after a deploy
- Check that the default cache behavior uses **`Managed-CachingDisabled`** (`4135ea2d-6df8-44a3-9df3-4b5a84be39ad`) and `index.html` / `sw.js` were uploaded with `Cache-Control: no-cache`.
- If the app was already installed as a PWA, wait for the **"A new version of Nimbus is ready. Reload"** toast and tap **Reload**. (Nimbus never force-reloads mid-entry.)
- As a last resort on mobile, close the installed app completely and reopen it online so the Service Worker checks `/sw.js`.

### 3. Security headers or CSP missing on live responses
- Confirm `aws_cloudfront_response_headers_policy.security` is attached to **both** the `/assets/*` ordered behavior and the default behavior.
- Run `npm run check:headers` locally and check `curl -sI "$SITE_URL/"` for `content-security-policy`, `strict-transport-security`, `x-content-type-options`, `x-frame-options`, `referrer-policy`, `permissions-policy`, and `x-robots-tag`.

### 4. GitHub Actions deploy workflow fails to assume the OIDC role (`Not authorized to perform sts:AssumeRoleWithWebIdentity`)
- **Repository name mismatch:** Confirm the GitHub repo URL is `https://github.com/DavidDanso/nimbus` (exact case-sensitive match to `github_owner` / `github_repo` in Terraform). If it was named `nibus`, rename it to `nimbus` or update `github_repo` and re-apply.
- **Branch restriction:** The trust policy allows **only `refs/heads/main`**. If triggering `workflow_dispatch` for a rollback, make sure the **"Use workflow from"** dropdown is set to **`Branch: main`** and enter the old tag/SHA in the **`ref`** input box.
- **Variable check:** Run `gh variable list --repo DavidDanso/nimbus` and confirm `AWS_ROLE_ARN` matches `terraform -chdir=infra/terraform output -raw deploy_role_arn` with no extra whitespace or quotes.
- **Existing OIDC provider conflict:** If `terraform apply` failed with `EntityAlreadyExists` on `aws_iam_openid_connect_provider.github`, set `create_oidc_provider = false` in `infra/terraform/terraform.tfvars` and re-apply.
- **GitHub immutable OIDC subject (`use_immutable_subject: true`):** Check `gh api repos/DavidDanso/nimbus/actions/oidc/customization/sub`. If `sub_claim_prefix` includes numeric IDs (e.g. `repo:DavidDanso@86997174/nimbus@1484926786`), set `github_oidc_immutable_sub = "<sub_claim_prefix>:ref:refs/heads/main"` in `infra/terraform/terraform.tfvars` and re-apply.
