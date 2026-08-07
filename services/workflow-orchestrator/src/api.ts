/** Control API: approval decisions -> Temporal signals; queue reads. */
import express from 'express';
import { Client, Connection } from '@temporalio/client';
import pino from 'pino';

const log = pino({ level: process.env.LOG_LEVEL ?? 'info' });
const app = express();
app.use(express.json({ limit: '1mb' }));

const connection = await Connection.connect({ address: process.env.TEMPORAL_ADDRESS ?? 'temporal:7233' });
const client = new Client({ connection, namespace: process.env.TEMPORAL_NAMESPACE ?? 'default' });
const taskQueue = process.env.TEMPORAL_TASK_QUEUE ?? 'ingest-post';

type Decision =
  | { kind: 'approved' }
  | { kind: 'rejected'; reason: string }
  | { kind: 'edited'; patch: Record<string, unknown> };

async function signalDecision(workflowId: string, decision: Decision) {
  const handle = client.workflow.getHandle(workflowId);
  await handle.signal('approval-decision', decision);
}

app.post('/approvals/:workflowId/approve', async (req, res) => {
  await signalDecision(req.params.workflowId, { kind: 'approved' });
  res.json({ ok: true });
});

app.post('/approvals/:workflowId/reject', async (req, res) => {
  await signalDecision(req.params.workflowId, { kind: 'rejected', reason: req.body?.reason ?? 'no-reason' });
  res.json({ ok: true });
});

app.post('/approvals/:workflowId/edit', async (req, res) => {
  await signalDecision(req.params.workflowId, { kind: 'edited', patch: req.body?.patch ?? {} });
  res.json({ ok: true });
});

app.get('/approvals', async (_req, res) => {
  // phase 1: read approval_tasks projection (Postgres owned by this service)
  res.json({ tasks: [], note: 'projection wiring in phase 1' });
});

app.get('/health', (_req, res) => res.json({ status: 'ok' }));

const port = Number(process.env.PORT ?? 8081);
app.listen(port, '0.0.0.0', () => log.info({ port }, 'orchestrator control API listening'));
