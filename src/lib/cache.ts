// SWR cache over Cloudflare KV (via `void/kv`).
//
// Chee's spec: cache for 4 hours. Implemented as stale-while-revalidate:
//   - age < freshSeconds: serve the cached value, no upstream call.
//   - freshSeconds <= age < staleSeconds: serve the cached value AND
//     refresh in the background (ExecutionContext.waitUntil, when available).
//   - age >= staleSeconds (or missing): fetch live; if that fails and a
//     stale value exists, serve the stale value instead of erroring.
// The KV entry lives staleSeconds; freshness windows are enforced in code
// via the stored fetchedAt timestamp. Place hours use longer windows
// because opening hours rarely change mid-week.

import { kv } from 'void/kv';
import { UpstreamUnavailableError } from './errors';

export const FRESH_SECONDS = 4 * 3600;
const STALE_SECONDS = 24 * 3600;

export interface SwrOptions {
  freshSeconds?: number;
  staleSeconds?: number;
}

interface Envelope<T> {
  fetchedAt: number; // epoch ms
  data: T;
}

export interface SwrResult<T> {
  data: T;
  cached: boolean;
  stale: boolean;
  fetchedAt: string; // ISO timestamp of the data being served
}

type WaitUntilable = {
  executionCtx?: { waitUntil?: (p: Promise<unknown>) => void };
};

export async function swrGet<T>(
  key: string,
  fetcher: () => Promise<T>,
  ctx?: WaitUntilable,
  opts: SwrOptions = {},
): Promise<SwrResult<T>> {
  if (key.length > 512) throw new Error('Cache key too long.');
  const freshSeconds = opts.freshSeconds ?? FRESH_SECONDS;
  const staleSeconds = opts.staleSeconds ?? STALE_SECONDS;
  const raw = await kv.get<Envelope<T>>(key);
  const now = Date.now();

  const refresh = async (): Promise<Envelope<T>> => {
    const data = await fetcher();
    const env: Envelope<T> = { fetchedAt: Date.now(), data };
    await kv.put(key, env, { ttl: staleSeconds });
    return env;
  };

  // Upstream throttling is propagated so routes can answer 503
  // `unavailable: true` and clients can retry instead of caching a stub.
  const refreshSafe = async (): Promise<Envelope<T> | null> => {
    try {
      return await refresh();
    } catch (err) {
      if (err instanceof UpstreamUnavailableError) throw err;
      return null;
    }
  };

  if (raw) {
    const ageSeconds = (now - raw.fetchedAt) / 1000;
    if (ageSeconds < freshSeconds) {
      return {
        data: raw.data,
        cached: true,
        stale: false,
        fetchedAt: new Date(raw.fetchedAt).toISOString(),
      };
    }
    if (ageSeconds < staleSeconds) {
      // Stale but servable: refresh in the background, don't block.
      // Call waitUntil as a method on executionCtx: detaching it loses
      // `this` and workerd throws "Illegal invocation".
      const ignored = refreshSafe().catch(() => null);
      if (ctx?.executionCtx?.waitUntil) {
        ctx.executionCtx.waitUntil(ignored);
      } else {
        void ignored;
      }
      return {
        data: raw.data,
        cached: true,
        stale: true,
        fetchedAt: new Date(raw.fetchedAt).toISOString(),
      };
    }
    // Expired: fetch live, fall back to the expired value on failure.
    let fresh: Envelope<T> | null = null;
    try {
      fresh = await refreshSafe();
    } catch {
      fresh = null;
    }
    if (fresh) {
      return {
        data: fresh.data,
        cached: false,
        stale: false,
        fetchedAt: new Date(fresh.fetchedAt).toISOString(),
      };
    }
    return {
      data: raw.data,
      cached: true,
      stale: true,
      fetchedAt: new Date(raw.fetchedAt).toISOString(),
    };
  }

  const fresh = await refreshSafe();
  if (!fresh) throw new Error('Upstream fetch failed and nothing is cached yet.');
  return {
    data: fresh.data,
    cached: false,
    stale: false,
    fetchedAt: new Date(fresh.fetchedAt).toISOString(),
  };
}
