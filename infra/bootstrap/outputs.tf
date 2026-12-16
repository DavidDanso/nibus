output "state_bucket_name" {
  description = "Name of the S3 bucket created for Terraform remote state."
  value       = aws_s3_bucket.tfstate.bucket
}

output "state_bucket_arn" {
  description = "ARN of the S3 bucket created for Terraform remote state."
  value       = aws_s3_bucket.tfstate.arn
}

output "aws_region" {
  description = "AWS region of the Terraform remote-state bucket."
  value       = var.aws_region
}

output "backend_hcl_snippet" {
  description = "Copy into infra/terraform/backend.hcl before running terraform init -backend-config=backend.hcl."
  value       = <<-EOT
    bucket       = "${aws_s3_bucket.tfstate.bucket}"
    key          = "nimbus/prod/terraform.tfstate"
    region       = "${var.aws_region}"
    encrypt      = true
    use_lockfile = true
  EOT
}
