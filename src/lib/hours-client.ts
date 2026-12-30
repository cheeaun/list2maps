// Client-side hours fetching against the /api/hours and /api/hours-batch
// proxy routes.

import type { HoursBatchItemResult, HoursQuery, PlaceEntry, PlaceHours } from './types';

const BATCH_SIZE = 20;
const MAX_RETRIES = 2;

/** Google's place endpoint throttled/failed; retry later, don't cache as "no hours". */
export class HoursUnavailableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'HoursUnavailableError';
  }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function toHoursQuery(place: PlaceEntry): HoursQuery | null {
  if (
    !place.fid ||
    place.cid[0] === null ||
    place.cid[1] === null ||
    place.lat === null ||
    place.lng === null
  ) {
    return null;
  }
  return {
    fid: place.fid,
    name: place.name,
    lat: place.lat,
    lng: place.lng,
    cid1: place.cid[0],
    cid2: place.cid[1],
    tz: place.timezone ?? 'Asia/Singapore',
  };
}

/** One place's hours via the proxy (server caches each place 4h). */
export async function fetchHours(place: PlaceEntry): Promise<PlaceHours> {
  const q = toHoursQuery(place);
  if (!q) throw new Error('Place has no /g/ feature id, CID or coordinates.');
  const params = new URLSearchParams({
    fid: q.fid,
    name: q.name,
    lat: String(q.lat),
    lng: String(q.lng),
    cid1: q.cid1!,
    cid2: q.cid2!,
    tz: q.tz!,
  });
  const r = await fetch(`/api/hours?${params.toString()}`);
  const j = (await r.json()) as {
    error?: string;
    data?: PlaceHours;
    unavailable?: boolean;
  };
  if (!r.ok) {
    if (j.unavailable || r.status === 429 || r.status === 503) {
      throw new HoursUnavailableError(j.error ?? `HTTP ${r.status}`);
    }
    throw new Error(j.error ?? `HTTP ${r.status}`);
  }
  return j.data as PlaceHours;
}

export interface BatchProgress {
  done: number;
  total: number;
  /** Number of places whose hours could not be fetched (throttled/failed). */
  failed?: number;
}

/**
 * Fetch hours for every qualifying place that has no result yet, in
 * batches of 20 with low concurrency and exponential backoff + jitter.
 * Failures are left out of the result map so they can be retried later,
 * never cached as "hours not listed". Calls onProgress after each batch.
 */
export async function fetchHoursBatch(
  places: PlaceEntry[],
  known: Record<string, PlaceHours>,
  opts: {
    concurrency?: number;
    onProgress?: (p: BatchProgress) => void;
    isCancelled?: () => boolean;
  } = {},
): Promise<Record<string, PlaceHours>> {
  const queries: HoursQuery[] = [];
  for (const p of places) {
    const q = toHoursQuery(p);
    if (q && !known[q.fid]) queries.push(q);
  }
  const total = queries.length;
  if (total === 0) return { ...known };

  const results: Record<string, PlaceHours> = { ...known };
  const chunks: HoursQuery[][] = [];
  for (let i = 0; i < queries.length; i += BATCH_SIZE) {
    chunks.push(queries.slice(i, i + BATCH_SIZE));
  }
  let next = 0;
  let done = 0;
  const failed = new Set<string>();

  const worker = async () => {
    while (next < chunks.length) {
      if (opts.isCancelled?.()) return;
      const chunk = chunks[next++];
      let pending = chunk.map((q) => q.fid);

      for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
        if (opts.isCancelled?.()) return;
        if (attempt > 0) {
          await sleep((attempt === 1 ? 800 : 2400) + Math.random() * 400);
          if (opts.isCancelled?.()) return;
        }
        const stillFailed: string[] = [];
        try {
          const r = await fetch('/api/hours-batch', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ items: chunk }),
          });
          if (r.ok) {
            const j = (await r.json()) as { results: HoursBatchItemResult[] };
            if (!opts.isCancelled?.()) {
              for (const item of j.results ?? []) {
                if (item.ok && item.data) results[item.fid] = item.data;
                else stillFailed.push(item.fid);
              }
            }
          } else {
            stillFailed.push(...pending);
          }
        } catch {
          stillFailed.push(...pending);
        }
        pending = stillFailed;
        if (pending.length === 0) break;
      }

      if (!opts.isCancelled?.()) {
        for (const fid of pending) failed.add(fid);
        done += chunk.length;
        opts.onProgress?.({ done, total, failed: failed.size });
      }
    }
  };

  await Promise.all(
    Array.from({ length: Math.min(opts.concurrency ?? 2, chunks.length) }, worker),
  );
  return results;
}
