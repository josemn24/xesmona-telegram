// The admin metrics API (ADR 0020), mounted by the server at /api/games/admin. Every request
// carries the raw initData; the server validates it and checks the user is an admin.
import { initData } from '@tma.js/sdk-react';
import type { AdminMetrics, AdminPeriodDays } from '@xesmona/games/api';

const TIMEOUT_MS = 10_000;

export class AdminApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
  ) {
    super(`${status} ${code}`);
  }
}

export async function fetchMetrics(days: AdminPeriodDays): Promise<AdminMetrics> {
  let res: Response;
  try {
    res = await fetch(`/api/games/admin/metrics?days=${days}`, {
      headers: { authorization: `tma ${initData.raw() ?? ''}` },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch {
    throw new AdminApiError(0, 'offline');
  }
  const body = (await res.json().catch(() => ({}))) as { code?: string };
  if (!res.ok) throw new AdminApiError(res.status, body.code ?? 'error');
  return body as AdminMetrics;
}
