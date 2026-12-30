// GET /api/hours?fid=/g/...&name=...&lat=...&lng=...&cid1=...&cid2=...&tz=...
//
// One preview/place call per place via the server proxy, returning the
// parsed 7-day opening hours (plus the ChIJ place id when found).
// SWR-cached in KV keyed by the /g/ feature id: fresh 4h, stale served
// + background refresh up to 24h.
//
// Places without a /g/ feature id (custom pins) cannot have hours
// fetched — the client must not call this for them.

import { defineHandler } from 'void';
import { swrGet } from '../../src/lib/cache';
import { fetchPlaceHours } from '../../src/lib/google';
import { checkRateLimit, clientIp } from '../../src/lib/ratelimit';
import { validateHoursQuery } from '../../src/lib/validation';

export const GET = defineHandler(async (c) => {
  const limit = checkRateLimit('hours', clientIp((n) => c.req.header(n)), 600);
  if (!limit.ok) {
    c.header('Retry-After', String(limit.retryAfter));
    return c.json({ error: 'Too many requests. Try again shortly.' }, 429);
  }
  let req;
  try {
    req = validateHoursQuery({
      fid: c.req.query('fid'),
      name: c.req.query('name'),
      lat: c.req.query('lat'),
      lng: c.req.query('lng'),
      cid1: c.req.query('cid1'),
      cid2: c.req.query('cid2'),
      tz: c.req.query('tz'),
    });
  } catch (err) {
    return c.json(
      { error: err instanceof Error ? err.message : 'Invalid request.' },
      400,
    );
  }

  try {
    const result = await swrGet(`hours:${req.fid}`, () => fetchPlaceHours(req), c);
    return c.json({
      data: result.data,
      cached: result.cached,
      stale: result.stale,
      fetchedAt: result.fetchedAt,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return c.json({ error: message }, 502);
  }
});
