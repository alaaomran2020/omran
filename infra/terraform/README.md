# Terraform — AWS topology for Omran AI Agent

| Env | State | Workspace |
|---|---|---|
| staging | `s3://omran-tfstate/staging/terraform.tfstate` | `staging` |
| prod | `s3://omran-tfstate/prod/terraform.tfstate` | `prod` |

Backend + DynamoDB locking are configured in `backend.tf` (values injected by CI via `-backend-config`).

## What it provisions

```
Networking     VPC (3 AZs), public/private subnets, NAT GWs, VPC endpoints (S3, SecretsManager, ECR, STS)
Compute        EKS control plane + managed node group (base) + Karpenter (burst/spot)
Data plane     RDS PostgreSQL 16 (pgvector, Multi-AZ, PITR)
               ElastiCache Redis (cluster mode off, Multi-AZ)
               MSK (3 brokers × 3 AZ, TLS)  [or Redpanda via Helm — cost-optimized alternative]
               S3 buckets: omran-raw (versioned, 90d lifecycle), omran-media (1y), omran-tfstate
               OpenSearch (optional, toggled)
Edge           ALB, ACM certs, Route53 records, WAF (managed rules + rate limit)
Identity       SecretsManager secret omran/{env}/app, IAM roles (IRSA per service), ECR repos
Add-ons        Cluster add-ons: kube-proxy, coredns, vpc-cni, ebs-csi, pod-identity-agent
```

## Usage

```bash
cd infra/terraform
terraform workspace new prod
terraform init -backend-config=backend-prod.tfbackend
terraform plan -var-file=envs/prod.tfvars
terraform apply -var-file=envs/prod.tfvars
```

CI runs `terraform plan` on every PR (`workflows/ci.yml` job `tf-plan`); apply happens
on merge/release via the `cd.yml` pipeline (or a human-approved job).

## Post-provision

1. `helm` install add-ons (ingress-nginx, cert-manager, external-secrets, keda, kube-prometheus-stack, Argo CD).
2. Create the `SecretStore` CR pointing at the SecretsManager ARN from outputs.
3. Import the Keycloak realm (`infra/keycloak/realm.json`) and set `KEYCLOAK_*` values in the Helm chart.
4. Bootstrap Kafka topics (`infra/k8s/helm/omran/templates/kafka-topics-job.yaml` — uncomment when using self-managed brokers).
