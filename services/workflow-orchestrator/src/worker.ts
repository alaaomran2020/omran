/** Temporal worker: registers workflows + activities and polls the task queue. */
import { NativeConnection, Worker } from '@temporalio/worker';
import * as activities from './activities.js';
import { ingestPost } from './workflows/ingest-post.js';

const address = process.env.TEMPORAL_ADDRESS ?? 'temporal:7233';
const namespace = process.env.TEMPORAL_NAMESPACE ?? 'default';
const taskQueue = process.env.TEMPORAL_TASK_QUEUE ?? 'ingest-post';

const connection = await NativeConnection.connect({ address });

const worker = await Worker.create({
  connection,
  namespace,
  taskQueue,
  workflowsPath: new URL('./workflows', import.meta.url).pathname,
  activities,
});

console.log(`[worker] polling ${address} namespace=${namespace} queue=${taskQueue}`);
await worker.run();
