# ─────────────────────────────────────────────────────────────────────────────
# Omran AI Agent — AWS core topology (reference implementation)
# Runs per workspace (staging/prod). See README.md for usage & add-ons.
# ─────────────────────────────────────────────────────────────────────────────

provider "aws" {
  region = var.region
  default_tags {
    tags = merge(var.tags, {
      project     = var.project
      environment = var.environment
      managed-by  = "terraform"
    })
  }
}

data "aws_availability_zones" "available" {
  state = "available"
}

locals {
  azs        = slice(data.aws_availability_zones.available.names, 0, 3)
  name_prefix = "${var.project}-${var.environment}"
  common_tags = { project = var.project, environment = var.environment }
}

# ── Networking ────────────────────────────────────────────────────────────────

resource "aws_vpc" "main" {
  cidr_block           = var.vpc_cidr
  enable_dns_support   = true
  enable_dns_hostnames = true
  tags                 = local.common_tags
}

resource "aws_internet_gateway" "igw" {
  vpc_id = aws_vpc.main.id
}

resource "aws_subnet" "public" {
  count                   = length(local.azs)
  vpc_id                  = aws_vpc.main.id
  cidr_block              = cidrsubnet(var.vpc_cidr, 4, count.index)
  availability_zone       = local.azs[count.index]
  map_public_ip_on_launch = true
  tags                    = merge(local.common_tags, { Name = "${local.name_prefix}-public-${count.index}" })
}

resource "aws_subnet" "private" {
  count             = length(local.azs)
  vpc_id            = aws_vpc.main.id
  cidr_block        = cidrsubnet(var.vpc_cidr, 4, count.index + 10)
  availability_zone = local.azs[count.index]
  tags              = merge(local.common_tags, { Name = "${local.name_prefix}-private-${count.index}" })
}

resource "aws_eip" "nat" {
  count = length(local.azs)
  domain = "vpc"
}

resource "aws_nat_gateway" "nat" {
  count         = length(local.azs)
  allocation_id = aws_eip.nat[count.index].id
  subnet_id     = aws_subnet.public[count.index].id
}

resource "aws_route_table" "public" {
  vpc_id = aws_vpc.main.id
  route {
    cidr_block = "0.0.0.0/0"
    gateway_id = aws_internet_gateway.igw.id
  }
}

resource "aws_route_table" "private" {
  count  = length(local.azs)
  vpc_id = aws_vpc.main.id
  route {
    cidr_block     = "0.0.0.0/0"
    nat_gateway_id = aws_nat_gateway.nat[count.index].id
  }
}

resource "aws_route_table_association" "public" {
  count          = length(local.azs)
  subnet_id      = aws_subnet.public[count.index].id
  route_table_id = aws_route_table.public.id
}

resource "aws_route_table_association" "private" {
  count          = length(local.azs)
  subnet_id      = aws_subnet.private[count.index].id
  route_table_id = aws_route_table.private[count.index].id
}

# VPC endpoints for data-plane traffic that must not leave the VPC
resource "aws_vpc_endpoint" "s3" {
  vpc_id       = aws_vpc.main.id
  service_name = "com.amazonaws.${var.region}.s3"
  route_table_ids = [aws_route_table.public.id, aws_route_table.private[0].id, aws_route_table.private[1].id, aws_route_table.private[2].id]
}

resource "aws_vpc_endpoint" "secretsmanager" {
  vpc_id            = aws_vpc.main.id
  service_name      = "com.amazonaws.${var.region}.secretsmanager"
  vpc_endpoint_type = "Interface"
  subnet_ids        = aws_subnet.private[*].id
  security_group_ids = [aws_security_group.vpc_endpoints.id]
}

resource "aws_security_group" "vpc_endpoints" {
  vpc_id = aws_vpc.main.id
  ingress {
    from_port = 443
    to_port   = 443
    protocol  = "tcp"
    cidr_blocks = [var.vpc_cidr]
  }
}

# ── EKS ───────────────────────────────────────────────────────────────────────

resource "aws_eks_cluster" "main" {
  name     = "${local.name_prefix}-eks"
  version  = var.eks_version
  role_arn = aws_iam_role.eks_cluster.arn

  vpc_config {
    subnet_ids         = aws_subnet.private[*].id
    security_group_ids = [aws_security_group.eks_cluster.id]
  }

  enabled_cluster_log_types = ["api", "audit", "authenticator"]

  tags = local.common_tags
}

resource "aws_security_group" "eks_cluster" {
  vpc_id = aws_vpc.main.id
  tags   = local.common_tags
}

resource "aws_iam_role" "eks_cluster" {
  name = "${local.name_prefix}-eks-cluster"
  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Action = "sts:AssumeRole"
      Effect = "Allow"
      Principal = { Service = "eks.amazonaws.com" }
    }]
  })
}

resource "aws_iam_role_policy_attachment" "eks_cluster_policy" {
  policy_arn = "arn:aws:iam::aws:policy/AmazonEKSClusterPolicy"
  role       = aws_iam_role.eks_cluster.name
}

resource "aws_eks_node_group" "main" {
  cluster_name    = aws_eks_cluster.main.name
  node_group_name = "${local.name_prefix}-nodes"
  node_role_arn   = aws_iam_role.eks_nodes.arn
  subnet_ids      = aws_subnet.private[*].id

  scaling_config {
    desired_size = var.node_group.desired_size
    min_size     = var.node_group.min_size
    max_size     = var.node_group.max_size
  }

  instance_types = var.node_group.instance_types
  capacity_type  = "ON_DEMAND"
  tags           = local.common_tags
}

resource "aws_iam_role" "eks_nodes" {
  name = "${local.name_prefix}-eks-nodes"
  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Action = "sts:AssumeRole"
      Effect = "Allow"
      Principal = { Service = "ec2.amazonaws.com" }
    }]
  })
}

resource "aws_iam_role_policy_attachment" "eks_worker" {
  for_each = toset([
    "arn:aws:iam::aws:policy/AmazonEKSWorkerNodePolicy",
    "arn:aws:iam::aws:policy/AmazonEKS_CNI_Policy",
    "arn:aws:iam::aws:policy/AmazonEC2ContainerRegistryReadOnly",
    "arn:aws:iam::aws:policy/AmazonSSMManagedInstanceCore",
  ])
  policy_arn = each.value
  role       = aws_iam_role.eks_nodes.name
}

# Karpenter (burst/spot) — helm release applied by Argo CD; IAM here
resource "aws_iam_role" "karpenter" {
  count = var.karpenter_enabled ? 1 : 0
  name  = "${local.name_prefix}-karpenter"
  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Action = "sts:AssumeRole"
      Effect = "Allow"
      Principal = { Service = "ec2.amazonaws.com" }
    }]
  })
}

resource "aws_iam_role_policy" "karpenter" {
  count  = var.karpenter_enabled ? 1 : 0
  name   = "karpenter"
  role   = aws_iam_role.karpenter[0].id
  policy = data.aws_iam_policy_document.karpenter[0].json
}

data "aws_iam_policy_document" "karpenter" {
  count = var.karpenter_enabled ? 1 : 0
  statement {
    actions = [
      "ec2:CreateFleet", "ec2:CreateLaunchTemplate", "ec2:RunInstances",
      "ec2:TerminateInstances", "ec2:DescribeInstances", "ec2:DescribeSpotPriceHistory",
      "iam:PassRole", "eks:DescribeCluster",
    ]
    resources = ["*"]
  }
}

# ── RDS PostgreSQL (pgvector) ─────────────────────────────────────────────────

resource "aws_db_subnet_group" "main" {
  name       = "${local.name_prefix}-db"
  subnet_ids = aws_subnet.private[*].id
}

resource "aws_security_group" "rds" {
  vpc_id = aws_vpc.main.id
  ingress {
    from_port       = 5432
    to_port         = 5432
    protocol        = "tcp"
    security_groups = [aws_security_group.eks_cluster.id]
  }
}

resource "aws_db_instance" "postgres" {
  identifier     = "${local.name_prefix}-postgres"
  engine         = "postgres"
  engine_version = "16.4"
  instance_class = var.rds_instance_class

  allocated_storage     = 100
  max_allocated_storage = 500
  storage_type          = "gp3"
  storage_encrypted     = true

  db_name  = "omran"
  username = "omran"
  password = random_password.rds.result

  multi_az            = var.environment == "prod"
  backup_retention_period = 35
  backup_window       = "03:00-04:00"
  maintenance_window  = "sun:05:00-sun:06:00"
  deletion_protection = var.environment == "prod"
  skip_final_snapshot = var.environment != "prod"

  vpc_security_group_ids = [aws_security_group.rds.id]
  db_subnet_group_name   = aws_db_subnet_group.main.name

  parameter_group_name = aws_db_parameter_group.postgres.name

  tags = local.common_tags
}

resource "aws_db_parameter_group" "postgres" {
  name   = "${local.name_prefix}-pg16"
  family = "postgres16"
  parameter {
    name  = "shared_preload_libraries"
    value = "vector"
  }
}

resource "random_password" "rds" {
  length  = 24
  special = false
}

# ── ElastiCache Redis ─────────────────────────────────────────────────────────

resource "aws_elasticache_subnet_group" "main" {
  name       = "${local.name_prefix}-redis"
  subnet_ids = aws_subnet.private[*].id
}

resource "aws_security_group" "redis" {
  vpc_id = aws_vpc.main.id
  ingress {
    from_port       = 6379
    to_port         = 6379
    protocol        = "tcp"
    security_groups = [aws_security_group.eks_cluster.id]
  }
}

resource "aws_elasticache_cluster" "redis" {
  cluster_id           = "${local.name_prefix}-redis"
  engine               = "redis"
  engine_version       = "7.1"
  node_type            = var.redis_node_type
  num_cache_nodes      = var.environment == "prod" ? 2 : 1
  parameter_group_name = "default.redis7"
  port                 = 6379
  subnet_group_name    = aws_elasticache_subnet_group.main.name
  security_group_ids   = [aws_security_group.redis.id]
  automatic_failover_enabled = var.environment == "prod"
  tags                 = local.common_tags
}

# ── MSK (Kafka) ───────────────────────────────────────────────────────────────

resource "aws_msk_serverless_cluster" "kafka" {
  cluster_name = "${local.name_prefix}-msk"

  # NOTE: MSK Serverless (shown) vs Provisioned (aws_msk_cluster) vs Redpanda
  # on EKS — pick per budget. Serverless: no brokers to manage, autoscales.
  client_authentication {
    sasl { iam = true }
  }

  vpc_config {
    subnet_ids         = aws_subnet.private[*].id
    security_group_ids = [aws_security_group.msk.id]
  }
}

resource "aws_security_group" "msk" {
  vpc_id = aws_vpc.main.id
  ingress {
    from_port       = 9098
    to_port         = 9098
    protocol        = "tcp"
    security_groups = [aws_security_group.eks_cluster.id]
  }
}

# ── S3 (raw posts + media + terraform state) ─────────────────────────────────

resource "aws_s3_bucket" "raw" {
  bucket = "${local.name_prefix}-raw"
}

resource "aws_s3_bucket_versioning" "raw" {
  bucket = aws_s3_bucket.raw.id
  versioning_configuration { status = "Enabled" }
}

resource "aws_s3_bucket_lifecycle_configuration" "raw" {
  bucket = aws_s3_bucket.raw.id
  rule {
    id     = "raw-retention"
    status = "Enabled"
    expiration { days = 90 }
  }
}

resource "aws_s3_bucket" "media" {
  bucket = "${local.name_prefix}-media"
}

resource "aws_s3_bucket_versioning" "media" {
  bucket = aws_s3_bucket.media.id
  versioning_configuration { status = "Enabled" }
}

resource "aws_s3_bucket_lifecycle_configuration" "media" {
  bucket = aws_s3_bucket.media.id
  rule {
    id     = "media-retention"
    status = "Enabled"
    expiration { days = 365 }
  }
}

resource "aws_s3_bucket_server_side_encryption_configuration" "raw" {
  bucket = aws_s3_bucket.raw.id
  rule { apply_server_side_encryption_by_default { sse_algorithm = "aws:kms" } }
}

resource "aws_s3_bucket_server_side_encryption_configuration" "media" {
  bucket = aws_s3_bucket.media.id
  rule { apply_server_side_encryption_by_default { sse_algorithm = "aws:kms" } }
}

resource "aws_s3_bucket_public_access_block" "raw" {
  bucket                  = aws_s3_bucket.raw.id
  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
}

resource "aws_s3_bucket_public_access_block" "media" {
  bucket                  = aws_s3_bucket.media.id
  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
}

# ── Secrets Manager ───────────────────────────────────────────────────────────

resource "aws_secretsmanager_secret" "app" {
  name        = "omran/${var.environment}/app"
  description = "Omran AI Agent — app credentials (FB tokens, store keys, LLM keys)"
}

resource "aws_secretsmanager_secret_version" "app" {
  secret_id = aws_secretsmanager_secret.app.id
  secret_string = jsonencode({
    FB_PAGE_ACCESS_TOKEN = "REPLACE_ME"
    FB_APP_SECRET        = "REPLACE_ME"
    STORE_API_KEY        = "REPLACE_ME"
    STORE_API_SECRET     = "REPLACE_ME"
    OPENAI_API_KEY       = "REPLACE_ME"
    ANTHROPIC_API_KEY    = "REPLACE_ME"
    GEMINI_API_KEY       = "REPLACE_ME"
    POSTGRES_URL         = "postgresql://omran:${random_password.rds.result}@${aws_db_instance.postgres.endpoint}/omran"
    SLACK_WEBHOOK_URL    = ""
  })
}

# ── ECR (app images) ──────────────────────────────────────────────────────────

resource "aws_ecr_repository" "services" {
  for_each = toset([
    "api-gateway", "facebook-ingestor", "ai-extractor", "enricher",
    "workflow-orchestrator", "catalog-publisher", "sync-service",
    "notification-service", "analytics-service", "web-dashboard", "migrator",
  ])
  name                 = "${var.project}/${each.value}"
  image_tag_mutability = "IMMUTABLE"
  image_scanning_configuration { scan_on_push = true }
}

# ── OpenSearch (optional) ─────────────────────────────────────────────────────

resource "aws_opensearch_domain" "search" {
  count = var.opensearch_enabled ? 1 : 0
  domain_name    = "${local.name_prefix}-search"
  engine_version = "OpenSearch_2.15"
  cluster_config {
    instance_type  = var.opensearch_instance_type
    instance_count = 2
  }
  ebs_options { ebs_enabled = true, volume_size = 20 }
  vpc_options {
    subnet_ids         = aws_subnet.private[*].id
    security_group_ids = [aws_security_group.opensearch[0].id]
  }
  tags = local.common_tags
}

resource "aws_security_group" "opensearch" {
  count = var.opensearch_enabled ? 1 : 0
  vpc_id = aws_vpc.main.id
  ingress {
    from_port = 443
    to_port   = 443
    protocol  = "tcp"
    security_groups = [aws_security_group.eks_cluster.id]
  }
}
