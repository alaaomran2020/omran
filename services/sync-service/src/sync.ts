/** Diff-and-apply logic for post -> store sync. */
import type { Logger } from 'pino';

export async function applyPostUpdate(topic: string, event: Record<string, unknown>): Promise<{
  topic: string;
  event: Record<string, unknown>;
} | null> {
  // TODO(phase 2):
  //  - post.updated  -> fetch store_mappings, compute diff, adapter.update, emit product.updated
  //  - post.deleted  -> adapter.disable, emit product.disabled
  //  - record sync_jobs row (direction, diff, state)
  return null;
}

export function summarizeLogger(log: Logger) {
  return log;
}
