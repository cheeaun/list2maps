// Best-effort per-isolate rate limiting for public API routes.
// Cloudflare Workers isolates are short-lived, so this is a abuse damper
// rather than a hard global quota; KV-backed limits can be added if needed.

interface Window {
  count: number;
  resetAt: number;
}

const windows = new Map<string, Window>();

export function checkRateLimit(
  bucket: string,
  ip: string,
  limit: number,
  windowMs = 60_000,
): { ok: boolean; retryAfter: number } {
  const now = Date.now();
  if (windows.size > 5000) {
    for (const [k, v] of windows) if (v.resetAt <= now) windows.delete(k);
  }
  const key = `${bucket}:${ip}`;
  const current = windows.get(key);
  if (!current || current.resetAt <= now) {
    windows.set(key, { count: 1, resetAt: now + windowMs });
    return { ok: true, retryAfter: 0 };
  }
  if (current.count >= limit) {
    return { ok: false, retryAfter: Math.ceil((current.resetAt - now) / 1000) };
  }
  current.count += 1;
  return { ok: true, retryAfter: 0 };
}

export function clientIp(header: (name: string) => string | undefined): string {
  return (
    header('cf-connecting-ip') ??
    header('x-forwarded-for')?.split(',')[0]?.trim() ??
    'local'
  );
}
