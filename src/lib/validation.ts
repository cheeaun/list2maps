// Input validation for the public API routes.
// Keeps outbound fetches confined to Google, bounds KV keys/values, and
// prevents protobuf-parameter injection in the place-details template.

import type { HoursRequest } from './google';

export const FID_RE = /^\/g\/[A-Za-z0-9_-]{1,128}$/;
const CID_RE = /^-?\d{1,20}$/;
const MAX_LIST_INPUT = 2048;
const MAX_NAME = 1000;

export class ValidationError extends Error {}

function isGoogleHost(host: string): boolean {
  const h = host.toLowerCase();
  return h === 'google.com' || h.endsWith('.google.com');
}

/** Validate a pasted list reference before any outbound fetch. */
export function validateListInput(input: string): void {
  const trimmed = input.trim();
  if (!trimmed) throw new ValidationError('Empty list link.');
  if (trimmed.length > MAX_LIST_INPUT) {
    throw new ValidationError('List link is too long.');
  }
  if (/^[A-Za-z0-9_-]{10,}$/.test(trimmed) || trimmed.includes('!11m2!2s')) {
    return; // bare list id or google.com/maps list URL — resolveListId parses it directly
  }
  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    throw new ValidationError('Paste a maps.app.goo.gl link, a google.com/maps list URL, or a bare list id.');
  }
  if (
    url.protocol !== 'https:' ||
    !(url.hostname.toLowerCase() === 'maps.app.goo.gl' || isGoogleHost(url.hostname))
  ) {
    throw new ValidationError('Only Google Maps links are supported.');
  }
}

/** Only follow redirect targets on Google's own hosts. */
export function validateRedirectLocation(loc: string): void {
  if (!loc) return;
  let url: URL;
  try {
    url = new URL(loc);
  } catch {
    throw new ValidationError('Unexpected redirect target.');
  }
  if (url.protocol !== 'https:' || !isGoogleHost(url.hostname)) {
    throw new ValidationError('Unexpected redirect target.');
  }
}

function validTimezone(tz: string): boolean {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

/** Validate + parse the query parameters of /api/hours and /api/hours-batch. */
export function validateHoursQuery(q: {
  fid?: string | null;
  name?: string | null;
  lat?: string | number | null;
  lng?: string | number | null;
  cid1?: string | null;
  cid2?: string | null;
  tz?: string | null;
}): HoursRequest {
  const fid = q.fid ?? '';
  if (!FID_RE.test(fid)) {
    throw new ValidationError('Provide a valid ?fid=/g/... feature id.');
  }
  // Google place names can embed line breaks (from list notes).
  const name = (q.name ?? '').replace(/[\r\n\0]+/g, ' ').trim();
  if (!name || name.length > MAX_NAME) {
    throw new ValidationError('Provide a valid place ?name (1–1000 characters).');
  }
  const cid1 = q.cid1 ?? '';
  const cid2 = q.cid2 ?? '';
  if (!CID_RE.test(cid1) || !CID_RE.test(cid2)) {
    throw new ValidationError('Provide valid ?cid1 and ?cid2 for the place.');
  }
  const lat = Number(q.lat);
  const lng = Number(q.lng);
  if (
    q.lat === undefined ||
    q.lat === null ||
    q.lat === '' ||
    q.lng === undefined ||
    q.lng === null ||
    q.lng === '' ||
    !Number.isFinite(lat) ||
    !Number.isFinite(lng) ||
    lat < -90 ||
    lat > 90 ||
    lng < -180 ||
    lng > 180
  ) {
    throw new ValidationError('lat/lng must be valid coordinates.');
  }
  const tz = q.tz || 'Asia/Singapore';
  if (!validTimezone(tz)) {
    throw new ValidationError('Invalid time zone.');
  }
  return {
    fid,
    name,
    lat,
    lng,
    cid: [cid1, cid2],
    timezone: tz,
  };
}
