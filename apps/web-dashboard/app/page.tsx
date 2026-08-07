'use client';

import { useQuery } from '@tanstack/react-query';

/**
 * Dashboard shell. Phase 1: pipeline health + live feed; approvals page
 * (/approvals) renders the queue with approve/reject/edit actions.
 */
export default function HomePage() {
  const { data, isLoading } = useQuery({
    queryKey: ['health'],
    queryFn: () => fetch('/api/health').then((r) => r.json()),
  });

  return (
    <section className="space-y-6">
      <div className="rounded-lg border bg-white p-6 shadow-sm">
        <h1 className="text-xl font-semibold">Pipeline status</h1>
        {isLoading ? <p className="mt-2 text-sm text-gray-500">loading…</p> : <pre className="mt-2 text-sm">{JSON.stringify(data, null, 2)}</pre>}
        <p className="mt-4 text-xs text-gray-400">
          Feed, approval queue, product library, settings and analytics land in phase 1 — see{' '}
          <code>docs/architecture.md §5</code>.
        </p>
      </div>
    </section>
  );
}
