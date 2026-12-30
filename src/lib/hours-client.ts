// Client-side hours fetching against the /api/hours and /api/hours-batch
// proxy routes.

import type { HoursBatchItemResult, HoursQuery, PlaceEntry, PlaceHours } from './types';

const BATCH_SIZE = 20;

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
  const j = (await r.json()) as { error?: string; data?: PlaceHours };
  if (!r.ok) throw new Error(j.error ?? `HTTP ${r.status}`);
  return j.data as PlaceHours;
}

export interface BatchProgress {
  done: number;
  total: number;
}

/**
 * Fetch hours for every qualifying place that has no result yet, in
 * batches of 20 with bounded chunk concurrency. Transient failures are
 * left out of the result map so they can be retried later, rather than
 * being mistaken for "hours not listed". Calls onProgress after each batch.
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

  const worker = async () => {
    while (next < chunks.length) {
      if (opts.isCancelled?.()) return;
      const chunk = chunks[next++];
      if (!opts.isCancelled?.()) {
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
              }
            }
          }
        } catch {
          // Network error: leave these places unrecorded so a later pass retries.
        }
      }
      done += chunk.length;
      if (!opts.isCancelled?.()) opts.onProgress?.({ done, total });
    }
  };

  await Promise.all(
    Array.from({ length: Math.min(opts.concurrency ?? 3, chunks.length) }, worker),
  );
  return results;
}
