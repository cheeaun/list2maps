// Country / timezone derivation from coordinates and address.
// Address is a strong signal when it names a country; otherwise coordinates
// are used. Large multi-timezone countries are split by longitude, and any
// remaining coordinate gets a longitude-based fixed-offset zone so time
// filters still work for lists outside the mapped country set.
// `approx: true` means the zone is inferred rather than exact (DST borders
// and sub-country exceptions are approximated).

export interface GeoResult {
  country: string | null;
  timezone: string | null;
  approx: boolean;
}

export const COUNTRY_TIMEZONES: Record<string, string> = {
  SG: 'Asia/Singapore',
  MY: 'Asia/Kuala_Lumpur',
  ID: 'Asia/Jakarta',
  TH: 'Asia/Bangkok',
  VN: 'Asia/Ho_Chi_Minh',
  PH: 'Asia/Manila',
  KH: 'Asia/Phnom_Penh',
  LA: 'Asia/Vientiane',
  MM: 'Asia/Yangon',
  HK: 'Asia/Hong_Kong',
  MO: 'Asia/Macau',
  TW: 'Asia/Taipei',
  CN: 'Asia/Shanghai',
  JP: 'Asia/Tokyo',
  KR: 'Asia/Seoul',
  IN: 'Asia/Kolkata',
  PK: 'Asia/Karachi',
  BD: 'Asia/Dhaka',
  LK: 'Asia/Colombo',
  NP: 'Asia/Kathmandu',
  AE: 'Asia/Dubai',
  SA: 'Asia/Riyadh',
  IL: 'Asia/Jerusalem',
  TR: 'Europe/Istanbul',
  GB: 'Europe/London',
  IE: 'Europe/Dublin',
  NL: 'Europe/Amsterdam',
  BE: 'Europe/Brussels',
  FR: 'Europe/Paris',
  DE: 'Europe/Berlin',
  CH: 'Europe/Zurich',
  AT: 'Europe/Vienna',
  IT: 'Europe/Rome',
  ES: 'Europe/Madrid',
  PT: 'Europe/Lisbon',
  DK: 'Europe/Copenhagen',
  SE: 'Europe/Stockholm',
  NO: 'Europe/Oslo',
  FI: 'Europe/Helsinki',
  PL: 'Europe/Warsaw',
  CZ: 'Europe/Prague',
  HU: 'Europe/Budapest',
  GR: 'Europe/Athens',
  RO: 'Europe/Bucharest',
  UA: 'Europe/Kyiv',
  IS: 'Atlantic/Reykjavik',
  ZA: 'Africa/Johannesburg',
  EG: 'Africa/Cairo',
  KE: 'Africa/Nairobi',
  NG: 'Africa/Lagos',
  MA: 'Africa/Casablanca',
  AU: 'Australia/Sydney',
  NZ: 'Pacific/Auckland',
  US: 'America/New_York',
  CA: 'America/Toronto',
  MX: 'America/Mexico_City',
  BR: 'America/Sao_Paulo',
  AR: 'America/Argentina/Buenos_Aires',
  CL: 'America/Santiago',
  CO: 'America/Bogota',
  PE: 'America/Lima',
  RU: 'Europe/Moscow',
};

// Smaller / more specific regions come first; broader boxes after.
// (lat_min, lat_max, lng_min, lng_max).
const COUNTRY_BBOXES: Array<[string, number, number, number, number]> = [
  ['SG', 1.22, 1.47, 103.60, 104.05],
  ['HK', 22.15, 22.60, 113.80, 114.50],
  ['MO', 22.10, 22.25, 113.50, 113.65],
  ['TW', 21.90, 25.40, 119.90, 122.10],
  ['MY', 0.80, 7.50, 99.50, 105.00],
  ['TH', 5.00, 21.00, 97.00, 106.00],
  ['VN', 8.00, 23.40, 102.10, 109.60],
  ['JP', 24.00, 46.00, 122.90, 146.00],
  ['KR', 33.00, 38.60, 125.00, 129.60],
  ['PH', 4.50, 21.20, 116.00, 126.50],
  ['ID', -11.00, 6.20, 95.00, 141.00],
  ['CN', 18.00, 54.00, 73.50, 135.00],
  ['IN', 6.50, 37.50, 68.00, 97.50],
  ['AE', 22.50, 26.10, 51.50, 56.50],
  ['IL', 29.40, 33.40, 34.20, 35.60],
  ['GB', 49.90, 58.70, -5.70, 1.80],
  ['IE', 51.30, 55.50, -10.70, -5.30],
  ['NL', 50.70, 53.60, 3.30, 7.20],
  ['BE', 49.40, 51.60, 2.50, 6.50],
  ['CH', 45.80, 47.90, 5.90, 10.60],
  ['AT', 46.30, 49.10, 9.50, 17.20],
  ['DK', 54.50, 57.80, 8.00, 15.20],
  ['SE', 55.30, 69.10, 10.90, 24.20],
  ['NO', 57.90, 71.20, 4.50, 31.20],
  ['FI', 59.70, 70.10, 20.50, 31.60],
  ['PT', 36.90, 42.20, -9.60, -6.10],
  ['ES', 35.90, 43.90, -9.50, 4.40],
  ['FR', 41.30, 51.20, -5.20, 9.70],
  ['DE', 47.20, 55.10, 5.80, 15.10],
  ['IT', 36.50, 47.20, 6.60, 18.60],
  ['PL', 49.00, 54.90, 14.10, 24.20],
  ['CZ', 48.50, 51.10, 12.10, 18.90],
  ['GR', 34.80, 41.80, 19.30, 29.70],
  ['IS', 63.30, 66.60, -24.60, -13.40],
  ['US', 24.00, 50.00, -125.00, -66.00],
  ['US', 51.00, 72.00, -180.00, -130.00], // Alaska
  ['US', 18.00, 23.00, -161.00, -154.00], // Hawaii
  ['CA', 41.00, 84.00, -141.00, -52.00],
  ['MX', 14.00, 33.00, -118.00, -86.00],
  ['BR', -34.00, 6.00, -74.00, -34.00],
  ['AR', -56.00, -22.00, -74.00, -53.00],
  ['CL', -56.00, -17.00, -76.00, -66.00],
  ['CO', -4.00, 13.00, -82.00, -66.00],
  ['PE', -18.00, 0.00, -82.00, -68.00],
  ['AU', -44.00, -10.00, 112.00, 154.00],
  ['NZ', -48.00, -34.00, 165.00, 179.00],
  ['ZA', -35.00, -22.00, 16.00, 33.00],
  ['EG', 21.70, 32.00, 24.70, 36.90],
  ['KE', -5.00, 5.50, 33.80, 42.00],
  ['NG', 4.00, 14.00, 2.60, 14.70],
  ['MA', 27.60, 36.00, -13.20, -1.00],
  ['RU', 41.00, 82.00, 19.00, 180.00],
];

export function countryFromCoords(
  lat: number | null,
  lng: number | null,
): string | null {
  if (lat === null || lng === null) return null;
  for (const [code, laMin, laMax, lnMin, lnMax] of COUNTRY_BBOXES) {
    if (lat >= laMin && lat <= laMax && lng >= lnMin && lng <= lnMax) {
      return code;
    }
  }
  return null;
}

const COUNTRY_NAMES: Record<string, string> = {
  singapore: 'SG',
  malaysia: 'MY',
  indonesia: 'ID',
  thailand: 'TH',
  vietnam: 'VN',
  'viet nam': 'VN',
  philippines: 'PH',
  cambodia: 'KH',
  laos: 'LA',
  myanmar: 'MM',
  'hong kong': 'HK',
  macao: 'MO',
  macau: 'MO',
  taiwan: 'TW',
  china: 'CN',
  japan: 'JP',
  'south korea': 'KR',
  korea: 'KR',
  india: 'IN',
  pakistan: 'PK',
  bangladesh: 'BD',
  'sri lanka': 'LK',
  nepal: 'NP',
  'united arab emirates': 'AE',
  uae: 'AE',
  'saudi arabia': 'SA',
  israel: 'IL',
  turkiye: 'TR',
  turkey: 'TR',
  'united kingdom': 'GB',
  uk: 'GB',
  england: 'GB',
  scotland: 'GB',
  wales: 'GB',
  ireland: 'IE',
  netherlands: 'NL',
  belgium: 'BE',
  france: 'FR',
  germany: 'DE',
  switzerland: 'CH',
  austria: 'AT',
  italy: 'IT',
  spain: 'ES',
  portugal: 'PT',
  denmark: 'DK',
  sweden: 'SE',
  norway: 'NO',
  finland: 'FI',
  poland: 'PL',
  czechia: 'CZ',
  'czech republic': 'CZ',
  greece: 'GR',
  iceland: 'IS',
  ukraine: 'UA',
  'south africa': 'ZA',
  egypt: 'EG',
  kenya: 'KE',
  nigeria: 'NG',
  morocco: 'MA',
  australia: 'AU',
  'new zealand': 'NZ',
  'united states': 'US',
  usa: 'US',
  'united states of america': 'US',
  canada: 'CA',
  mexico: 'MX',
  brazil: 'BR',
  argentina: 'AR',
  chile: 'CL',
  colombia: 'CO',
  peru: 'PE',
  russia: 'RU',
};

export function countryFromAddress(address: string): string | null {
  const parts = address
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean);
  // Check from the end: addresses usually put the country last.
  for (const part of parts.reverse()) {
    const normalized = part.toLowerCase().replace(/\.$/, '').trim();
    let code = COUNTRY_NAMES[normalized];
    if (code) return code;
    // Addresses often end with "Singapore 828629" or "Germany 10115".
    const withPostal = normalized.match(/^([a-z ]+?)\s+\d{3,10}$/);
    if (withPostal) {
      code = COUNTRY_NAMES[withPostal[1].trim()];
      if (code) return code;
    }
  }
  return null;
}

function timezoneForCountry(
  country: string,
  lat: number | null,
  lng: number | null,
): { timezone: string; approx: boolean } | null {
  const tz = COUNTRY_TIMEZONES[country];
  if (lng === null || lat === null) return tz ? { timezone: tz, approx: false } : null;

  switch (country) {
    case 'US':
      if (lat < 23.5 && lng < -154) return { timezone: 'Pacific/Honolulu', approx: false };
      if (lng < -141) return { timezone: 'America/Anchorage', approx: false };
      if (lat >= 31 && lat <= 37 && lng >= -114.8 && lng <= -109.0) {
        return { timezone: 'America/Phoenix', approx: true }; // Arizona
      }
      if (lng < -112) return { timezone: 'America/Los_Angeles', approx: true };
      if (lng < -102) return { timezone: 'America/Denver', approx: true };
      if (lng < -90) return { timezone: 'America/Chicago', approx: true };
      return { timezone: 'America/New_York', approx: true };
    case 'CA':
      if (lng < -130) return { timezone: 'America/Vancouver', approx: true };
      if (lng < -115) return { timezone: 'America/Edmonton', approx: true };
      if (lng < -100) return { timezone: 'America/Winnipeg', approx: true };
      if (lng < -61) return { timezone: 'America/Toronto', approx: true };
      if (lng < -55.5) return { timezone: 'America/Halifax', approx: true };
      return { timezone: 'America/St_Johns', approx: true };
    case 'AU':
      if (lng < 129) {
        return lat > -26
          ? { timezone: 'Australia/Darwin', approx: true }
          : { timezone: 'Australia/Perth', approx: true };
      }
      if (lng < 138) return { timezone: 'Australia/Adelaide', approx: true };
      if (lat > -30 && lng < 141.5) return { timezone: 'Australia/Brisbane', approx: true };
      return { timezone: 'Australia/Sydney', approx: true };
    case 'ID':
      if (lng < 117.5) return { timezone: 'Asia/Jakarta', approx: true };
      if (lng < 132) return { timezone: 'Asia/Makassar', approx: true };
      return { timezone: 'Asia/Jayapura', approx: true };
    case 'ES':
      if (lng < -15) return { timezone: 'Atlantic/Canary', approx: true };
      return { timezone: 'Europe/Madrid', approx: false };
    case 'PT':
      if (lng < -25) return { timezone: 'Atlantic/Azores', approx: true };
      if (lng < -14) return { timezone: 'Atlantic/Madeira', approx: true };
      return { timezone: 'Europe/Lisbon', approx: false };
    case 'MX':
      if (lng < -113) return { timezone: 'America/Tijuana', approx: true };
      if (lng < -108) return { timezone: 'America/Hermosillo', approx: true };
      if (lng < -90) return { timezone: 'America/Mexico_City', approx: true };
      return { timezone: 'America/Cancun', approx: true };
    case 'BR':
      if (lng < -60) return { timezone: 'America/Manaus', approx: true };
      return { timezone: 'America/Sao_Paulo', approx: true };
    case 'RU':
      if (lng < 40) return { timezone: 'Europe/Moscow', approx: true };
      if (lng < 60) return { timezone: 'Asia/Yekaterinburg', approx: true };
      if (lng < 90) return { timezone: 'Asia/Novosibirsk', approx: true };
      if (lng < 115) return { timezone: 'Asia/Irkutsk', approx: true };
      if (lng < 140) return { timezone: 'Asia/Yakutsk', approx: true };
      if (lng < 160) return { timezone: 'Asia/Vladivostok', approx: true };
      return { timezone: 'Asia/Kamchatka', approx: true };
    default:
      return tz ? { timezone: tz, approx: false } : null;
  }
}

/** Approximate fixed-offset IANA zone from longitude (Etc/GMT has inverted sign). */
function approxTimezoneFromLongitude(lng: number): string {
  const offset = Math.max(-12, Math.min(14, Math.round(lng / 15)));
  return `Etc/GMT${offset >= 0 ? '-' : '+'}${Math.abs(offset)}`;
}

/** Country code, then IANA timezone (refined by coordinates for big countries). */
export function countryAndTimezone(
  lat: number | null,
  lng: number | null,
  address: string,
): GeoResult {
  const country = countryFromAddress(address) ?? countryFromCoords(lat, lng);
  const resolved = country
    ? timezoneForCountry(country, lat, lng)
    : lng !== null
      ? { timezone: approxTimezoneFromLongitude(lng), approx: true }
      : null;
  return {
    country,
    timezone: resolved?.timezone ?? null,
    approx: resolved?.approx ?? false,
  };
}
