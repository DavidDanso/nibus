terraform {
  required_version = ">= 1.10.0"

  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 6.0"
    }
  }

  # Bucket name, key, and region are supplied via -backend-config=backend.hcl
  # so no real bucket names or account identifiers are ever committed.
  backend "s3" {
    encrypt      = true
    use_lockfile = true
  }
}

provider "aws" {
  region = var.aws_region

  default_tags {
    tags = {
      Project   = "nimbus"
      ManagedBy = "terraform"
    }
  }
}

# CloudFront ACM certificates must live in us-east-1 regardless of the S3 bucket region.
provider "aws" {
  alias  = "us_east_1"
  region = "us-east-1"

  default_tags {
    tags = {
      Project   = "nimbus"
      ManagedBy = "terraform"
    }
  }
}
