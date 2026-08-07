output "eks_cluster_name" {
  value = aws_eks_cluster.main.name
}

output "eks_cluster_endpoint" {
  value = aws_eks_cluster.main.endpoint
}

output "postgres_endpoint" {
  value = aws_db_instance.postgres.endpoint
}

output "redis_endpoint" {
  value = aws_elasticache_cluster.redis.configuration_endpoint
}

output "msk_bootstrap_brokers" {
  value = try(aws_msk_serverless_cluster.kafka.bootstrap_brokers_sasl_iam, "")
}

output "s3_raw_bucket" {
  value = aws_s3_bucket.raw.id
}

output "s3_media_bucket" {
  value = aws_s3_bucket.media.id
}

output "secrets_arn" {
  value = aws_secretsmanager_secret.app.arn
}

output "ecr_repos" {
  value = { for k, r in aws_ecr_repository.services : k => r.repository_url }
}

output "opensearch_endpoint" {
  value = var.opensearch_enabled ? aws_opensearch_domain.search[0].endpoint : ""
}
