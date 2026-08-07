# Helm chart — omran

Umbrella chart for the Omran AI Agent platform (10 components + cronjobs + migrations).

## Install

```bash
helm repo add omran https://charts.omran.local || true

# staging
helm upgrade --install omran ./infra/k8s/helm/omran \
  -f infra/k8s/helm/omran/values-staging.yaml \
  --namespace omran-staging --create-namespace

# prod (via Argo CD in GitOps — see .github/workflows/cd.yml)
helm upgrade --install omran ./infra/k8s/helm/omran \
  -f infra/k8s/helm/omran/values-prod.yaml \
  --namespace omran-prod --create-namespace
```

## Prerequisites (cluster add-ons)

| Add-on | Needed for |
|---|---|
| ingress-nginx + cert-manager | ingress templates |
| external-secrets + AWS SecretStore | `externalsecret.yaml` |
| keda | `keda-scaledobject.yaml` |
| kube-prometheus-stack | `servicemonitor.yaml` + dashboards |
| Argo CD (GitOps) | deployment promotion |
| Karpenter (optional) | burst nodes for cronjobs/media |

## Templates

```
templates/
  configmap.yaml          # shared non-secret env
  externalsecret.yaml     # secrets from AWS Secrets Manager (ESO)
  serviceaccount.yaml     # per component + IRSA role annotations
  deployment.yaml         # per component (probes, preStop drain, securityContext)
  service.yaml            # ClusterIP per component
  hpa.yaml                # CPU autoscaling where configured
  keda-scaledobject.yaml  # Kafka-lag autoscaling for consumers
  pdb.yaml                # availability budgets
  ingress.yaml            # dashboard + api hosts
  networkpolicy.yaml      # default-deny + egress to data plane/external
  servicemonitor.yaml     # Prometheus scraping
  cronjob.yaml            # reconciliation / rollups / retention
  migration-job.yaml      # pre-install/pre-upgrade DB migrations
```

## Values reference
See `values.yaml` (annotated). Per-component knobs: `replicas`, `resources`,
`hpa`, `keda`, `pdb`, `ingress`, `env`, `args`, `imageTag`.
