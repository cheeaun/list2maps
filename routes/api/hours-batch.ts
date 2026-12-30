// POST /api/hours-batch  { items: [{ fid, name, lat, lng, cid1, cid2, tz }] }
//
// Bounded batch version of /api/hours: up to 20 places per request,
// fetched with bounded concurrency and individually SWR-cached in KV.
// Lets the client fetch hours for a whole list without one HTTP request
// per place, while keeping rate limiting effective.

import { defineHandler } from 'void';
import { swrGet } from '../../src/lib/cache';
import { UpstreamUnavailableError } from '../../src/lib/errors';
import { fetchPlaceHours } from '../../src/lib/google';
import { checkRateLimit, clientIp } from '../../src/lib/ratelimit';
import { validateHoursQuery } from '../../src/lib/validation';
import { HOURS_SWR } from './hours';
import type { HoursBatchItemResult } from '../../src/lib/types';

const MAX_ITEMS = 20;
const CONCURRENCY = 3;

export const POST = defineHandler(async (c) => {
  const limit = checkRateLimit('hours-batch', clientIp((n) => c.req.header(n)), 60);
  if (!limit.ok) {
    c.header('Retry-After', String(limit.retryAfter));
    return c.json({ error: 'Too many requests. Try again shortly.' }, 429);
  }
  let body: { items?: unknown };
  try {
    body = (await c.req.json()) as { items?: unknown };
  } catch {
    return c.json({ error: 'Expected a JSON body with { items: [...] }.' }, 400);
  }
  if (!Array.isArray(body.items) || body.items.length === 0) {
    return c.json({ error: 'Provide 1–20 items.' }, 400);
  }
  if (body.items.length > MAX_ITEMS) {
    return c.json({ error: `At most ${MAX_ITEMS} items per batch.` }, 400);
  }

  const requests: ReturnType<typeof validateHoursQuery>[] = [];
  const seen = new Set<string>();
  for (const item of body.items) {
    if (!item || typeof item !== 'object') {
      return c.json({ error: 'Each item must be an object.' }, 400);
    }
    let req;
    try {
      req = validateHoursQuery(item as Record<string, unknown>);
    } catch (err) {
      return c.json(
        { error: err instanceof Error ? err.message : 'Invalid item.' },
        400,
      );
    }
    if (seen.has(req.fid)) continue;
    seen.add(req.fid);
    requests.push(req);
  }

  const results: HoursBatchItemResult[] = new Array(requests.length);
  let next = 0;
  const worker = async () => {
    while (next < requests.length) {
      const i = next++;
      const req = requests[i];
      try {
        const r = await swrGet(
          `hours:${req.fid}`,
          () => fetchPlaceHours(req),
          c,
          HOURS_SWR,
        );
        results[i] = { fid: req.fid, ok: true, data: r.data };
      } catch (err) {
        results[i] = {
          fid: req.fid,
          ok: false,
          unavailable: err instanceof UpstreamUnavailableError,
          error: err instanceof Error ? err.message : String(err),
        };
      }
    }
  };
  await Promise.all(
    Array.from({ length: Math.min(CONCURRENCY, requests.length) }, worker),
  );
  return c.json({ results });
});
