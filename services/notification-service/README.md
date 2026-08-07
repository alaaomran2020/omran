# notification-service

**Role:** Consumes pipeline outcome events and delivers **Slack / email / in-app** notifications: approval requests, publish results, failures, DLQ alerts, daily digest.

**Language/stack:** TypeScript · Node 22 · kafkajs · Slack Web API (webhook) · nodemailer

## Rules (config-driven)
| Event | Channel |
|---|---|
| `product.approved` / `product.published` | Slack #pipeline (optional) |
| `product.publish_failed` | Slack #alerts + email to page owner |
| `product.rejected` (auto) | in-app only |
| DLQ depth > 0 (15 min) | Slack #alerts |
| Daily digest | email (published count, cost, failures) |

## Configuration
`SLACK_WEBHOOK_URL`, `SMTP_*` (dev: MailHog at `http://localhost:8025`).

## Local
```bash
pnpm dev
pnpm test
```
