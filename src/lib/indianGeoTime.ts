export const INDIAN_STATES_AND_UTS = [
  // 28 States
  { name: 'Andhra Pradesh', type: 'State' as const },
  { name: 'Arunachal Pradesh', type: 'State' as const },
  { name: 'Assam', type: 'State' as const },
  { name: 'Bihar', type: 'State' as const },
  { name: 'Chhattisgarh', type: 'State' as const },
  { name: 'Goa', type: 'State' as const },
  { name: 'Gujarat', type: 'State' as const },
  { name: 'Haryana', type: 'State' as const },
  { name: 'Himachal Pradesh', type: 'State' as const },
  { name: 'Jharkhand', type: 'State' as const },
  { name: 'Karnataka', type: 'State' as const },
  { name: 'Kerala', type: 'State' as const },
  { name: 'Madhya Pradesh', type: 'State' as const },
  { name: 'Maharashtra', type: 'State' as const },
  { name: 'Manipur', type: 'State' as const },
  { name: 'Meghalaya', type: 'State' as const },
  { name: 'Mizoram', type: 'State' as const },
  { name: 'Nagaland', type: 'State' as const },
  { name: 'Odisha', type: 'State' as const },
  { name: 'Punjab', type: 'State' as const },
  { name: 'Rajasthan', type: 'State' as const },
  { name: 'Sikkim', type: 'State' as const },
  { name: 'Tamil Nadu', type: 'State' as const },
  { name: 'Telangana', type: 'State' as const },
  { name: 'Tripura', type: 'State' as const },
  { name: 'Uttar Pradesh', type: 'State' as const },
  { name: 'Uttarakhand', type: 'State' as const },
  { name: 'West Bengal', type: 'State' as const },
  // 8 Union Territories
  { name: 'Andaman and Nicobar Islands', type: 'Union Territory' as const },
  { name: 'Chandigarh', type: 'Union Territory' as const },
  { name: 'Dadra and Nagar Haveli and Daman and Diu', type: 'Union Territory' as const },
  { name: 'Delhi (NCT)', type: 'Union Territory' as const },
  { name: 'Jammu and Kashmir', type: 'Union Territory' as const },
  { name: 'Ladakh', type: 'Union Territory' as const },
  { name: 'Lakshadweep', type: 'Union Territory' as const },
  { name: 'Puducherry', type: 'Union Territory' as const },
] as const;

export const INDIAN_STATE_NAMES: string[] = INDIAN_STATES_AND_UTS.map((s) => s.name);

export const INDIAN_PLACE_TYPES = [
  'Railway Station',
  'Metro Station',
  'Bus Stand (RTC / ISBT)',
  'Airport',
  'College / University',
  'Hostel / PG',
  'Shopping Mall',
  'Temple / Religious Site',
  'Market / Commercial Area',
  'Hospital / Civic Office',
  'Other Public Place',
] as const;

export const IST_TIMEZONE = 'Asia/Kolkata';
const IST_OFFSET_MINUTES = 330; // UTC+05:30

export interface IstApproxWindow {
  id: string;
  label: string;
  shortRange: string;
  startHour24: number;
  startMinute: number;
  durationMinutes: number; // Supports crossing midnight cleanly
}

export const IST_APPROX_WINDOWS: IstApproxWindow[] = [
  {
    id: 'early_morning',
    label: 'Early Morning (04:00 AM – 08:00 AM IST)',
    shortRange: '04:00 AM – 08:00 AM IST',
    startHour24: 4,
    startMinute: 0,
    durationMinutes: 240,
  },
  {
    id: 'morning',
    label: 'Morning (08:00 AM – 12:00 PM IST)',
    shortRange: '08:00 AM – 12:00 PM IST',
    startHour24: 8,
    startMinute: 0,
    durationMinutes: 240,
  },
  {
    id: 'afternoon',
    label: 'Afternoon (12:00 PM – 04:00 PM IST)',
    shortRange: '12:00 PM – 04:00 PM IST',
    startHour24: 12,
    startMinute: 0,
    durationMinutes: 240,
  },
  {
    id: 'evening',
    label: 'Evening (04:00 PM – 08:00 PM IST)',
    shortRange: '04:00 PM – 08:00 PM IST',
    startHour24: 16,
    startMinute: 0,
    durationMinutes: 240,
  },
  {
    id: 'night',
    label: 'Night (08:00 PM – 12:00 AM IST)',
    shortRange: '08:00 PM – 12:00 AM IST',
    startHour24: 20,
    startMinute: 0,
    durationMinutes: 240,
  },
  {
    id: 'late_night',
    label: 'Late Night Crossing Midnight (10:00 PM – 04:00 AM IST)',
    shortRange: '10:00 PM – 04:00 AM IST (next day)',
    startHour24: 22,
    startMinute: 0,
    durationMinutes: 360,
  },
  {
    id: 'full_day',
    label: 'Sometime During This Date (12:00 AM – 11:59 PM IST)',
    shortRange: 'Approximate Date Only (IST)',
    startHour24: 0,
    startMinute: 0,
    durationMinutes: 1439,
  },
];

export function isValidIndianPinCode(pin: string): boolean {
  return /^[1-9][0-9]{5}$/.test(pin.trim());
}

/**
 * Extract date/time parts of any Date or timestamp strictly in Asia/Kolkata (IST, UTC+05:30).
 */
export function getIstParts(input: Date | string | number | unknown): {
  year: number;
  month: number;
  day: number;
  hour24: number;
  minute: number;
  hour12: number;
  period: 'AM' | 'PM';
  isoDateInput: string; // YYYY-MM-DD in IST for <input type="date">
  ddmmyyyy: string;
  time12h: string;
} | null {
  let ms = Number.NaN;
  if (input instanceof Date) {
    ms = input.getTime();
  } else if (typeof input === 'number') {
    ms = input;
  } else if (typeof input === 'string') {
    const trimmed = input.trim();
    if (!trimmed) return null;
    // Handle YYYY-MM-DD (date-only) as IST midnight
    if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
      const [y, m, d] = trimmed.split('-').map(Number);
      ms = Date.UTC(y, m - 1, d, 0, 0, 0) - IST_OFFSET_MINUTES * 60 * 1000;
    } else if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(trimmed)) {
      // Legacy bare datetime-local without offset -> interpret as IST
      const [datePart, timePart] = trimmed.split('T');
      const [y, m, d] = datePart.split('-').map(Number);
      const [hh, mm] = timePart.split(':').map(Number);
      ms = Date.UTC(y, m - 1, d, hh, mm, 0) - IST_OFFSET_MINUTES * 60 * 1000;
    } else {
      ms = Date.parse(trimmed);
    }
  } else if (
    typeof input === 'object' &&
    input !== null &&
    'toMillis' in input &&
    typeof (input as { toMillis: () => number }).toMillis === 'function'
  ) {
    ms = (input as { toMillis: () => number }).toMillis();
  }

  if (!Number.isFinite(ms)) return null;

  // Shift UTC ms by +05:30 and inspect UTC getters so result is timezone-independent
  const istShifted = new Date(ms + IST_OFFSET_MINUTES * 60 * 1000);
  const year = istShifted.getUTCFullYear();
  const month = istShifted.getUTCMonth() + 1;
  const day = istShifted.getUTCDate();
  const hour24 = istShifted.getUTCHours();
  const minute = istShifted.getUTCMinutes();
  const period: 'AM' | 'PM' = hour24 >= 12 ? 'PM' : 'AM';
  const hour12 = hour24 % 12 === 0 ? 12 : hour24 % 12;

  const dd = String(day).padStart(2, '0');
  const mm = String(month).padStart(2, '0');
  const hh12 = String(hour12).padStart(2, '0');
  const minStr = String(minute).padStart(2, '0');

  return {
    year,
    month,
    day,
    hour24,
    minute,
    hour12,
    period,
    isoDateInput: `${year}-${mm}-${dd}`,
    ddmmyyyy: `${dd}/${mm}/${year}`,
    time12h: `${hh12}:${minStr} ${period}`,
  };
}

export function formatIstDate(input: Date | string | number | unknown): string {
  const parts = getIstParts(input);
  if (!parts) return typeof input === 'string' && input.trim() ? input : 'Unknown date';
  return parts.ddmmyyyy;
}

export function formatIstDateTime(
  input: Date | string | number | unknown,
  options?: { isApproximate?: boolean; timeRangeLabel?: string }
): string {
  const parts = getIstParts(input);
  if (!parts) return typeof input === 'string' && input.trim() ? input : 'Timestamp unavailable';
  if (options?.isApproximate && options.timeRangeLabel) {
    return `${parts.ddmmyyyy} · ${options.timeRangeLabel}`;
  }
  return `${parts.ddmmyyyy} · ${parts.time12h} IST`;
}

export function getCurrentIstDefaults(): {
  dateInput: string;
  hour12: number;
  minute: number;
  period: 'AM' | 'PM';
} {
  const parts = getIstParts(new Date())!;
  return {
    dateInput: parts.isoDateInput,
    hour12: parts.hour12,
    minute: parts.minute,
    period: parts.period,
  };
}

export function getIstGreeting(): string {
  const parts = getIstParts(new Date());
  const hr = parts ? parts.hour24 : 12;
  if (hr < 12) return 'Good morning';
  if (hr < 17) return 'Good afternoon';
  return 'Good evening';
}

/**
 * Converts an IST calendar date (YYYY-MM-DD) + 12-hour IST clock time into a UTC ISO string.
 * Handles midnight & date rollovers accurately without relying on browser local timezone.
 */
export function istExactToUtcIso(
  istDateYyyyMmDd: string,
  hour12: number,
  minute: number,
  period: 'AM' | 'PM'
): string {
  const [y, m, d] = istDateYyyyMmDd.split('-').map(Number);
  if (!y || !m || !d) {
    return new Date().toISOString();
  }
  let h24 = hour12 % 12;
  if (period === 'PM') h24 += 12;
  const utcMs = Date.UTC(y, m - 1, d, h24, minute, 0, 0) - IST_OFFSET_MINUTES * 60 * 1000;
  return new Date(utcMs).toISOString();
}

/**
 * Converts an IST calendar date (YYYY-MM-DD) + approximate IST window into UTC start & end ISO strings.
 * Correctly crosses midnight into the next UTC/IST day when duration spans past 00:00 IST.
 */
export function istWindowToUtcRange(
  istDateYyyyMmDd: string,
  windowId: string
): { startUtcIso: string; endUtcIso: string; timeRangeLabel: string } {
  const win = IST_APPROX_WINDOWS.find((w) => w.id === windowId) || IST_APPROX_WINDOWS[1];
  const [y, m, d] = istDateYyyyMmDd.split('-').map(Number);
  if (!y || !m || !d) {
    const now = new Date();
    return {
      startUtcIso: now.toISOString(),
      endUtcIso: new Date(now.getTime() + win.durationMinutes * 60 * 1000).toISOString(),
      timeRangeLabel: win.shortRange,
    };
  }
  const startUtcMs =
    Date.UTC(y, m - 1, d, win.startHour24, win.startMinute, 0, 0) - IST_OFFSET_MINUTES * 60 * 1000;
  const endUtcMs = startUtcMs + win.durationMinutes * 60 * 1000;
  return {
    startUtcIso: new Date(startUtcMs).toISOString(),
    endUtcIso: new Date(endUtcMs).toISOString(),
    timeRangeLabel: win.shortRange,
  };
}

export function formatDurationDifference(diffMs: number): string {
  const absMins = Math.round(Math.abs(diffMs) / (1000 * 60));
  if (absMins < 60) {
    return `${absMins} minute${absMins === 1 ? '' : 's'}`;
  }
  const hrs = Math.floor(absMins / 60);
  const mins = absMins % 60;
  if (hrs < 24) {
    return mins > 0
      ? `${hrs} hour${hrs === 1 ? '' : 's'} ${mins} min`
      : `${hrs} hour${hrs === 1 ? '' : 's'}`;
  }
  const days = Math.floor(hrs / 24);
  const remHrs = hrs % 24;
  return remHrs > 0
    ? `${days} day${days === 1 ? '' : 's'} ${remHrs} hr${remHrs === 1 ? '' : 's'}`
    : `${days} day${days === 1 ? '' : 's'}`;
}

export function formatDistanceMetersKm(km: number): string {
  if (!Number.isFinite(km) || km < 0) return 'Distance unavailable';
  const meters = Math.round(km * 1000);
  if (meters < 1000) {
    return `${meters} m`;
  }
  if (km < 10) {
    return `${km.toFixed(2)} km (${meters.toLocaleString('en-IN')} m)`;
  }
  return `${km.toFixed(1)} km`;
}

const INDIAN_PLACE_ALIAS_MAP: Record<string, string> = {
  // Andhra Pradesh & Telangana
  'kadapa': 'kadapa',
  'ysr kadapa': 'kadapa',
  'y s r kadapa': 'kadapa',
  'ysr': 'kadapa',
  'y s r': 'kadapa',
  'cuddapah': 'kadapa',
  'visakhapatnam': 'visakhapatnam',
  'vishakhapatnam': 'visakhapatnam',
  'vizag': 'visakhapatnam',
  'waltair': 'visakhapatnam',
  'vijayawada': 'vijayawada',
  'bezawada': 'vijayawada',
  'ananthapuramu': 'anantapur',
  'anantapuramu': 'anantapur',
  'anantapur': 'anantapur',
  'tirupati': 'tirupati',
  'rajahmundry': 'rajamahendravaram',
  'rajamahendravaram': 'rajamahendravaram',
  'nellore': 'nellore',
  'sps nellore': 'nellore',
  'spsr nellore': 'nellore',
  'sri potti sriramulu nellore': 'nellore',
  'ntr': 'vijayawada',
  // Karnataka
  'bengaluru': 'bengaluru',
  'bangalore': 'bengaluru',
  'mysuru': 'mysuru',
  'mysore': 'mysuru',
  'mangaluru': 'mangaluru',
  'mangalore': 'mangaluru',
  'dakshina kannada': 'mangaluru',
  'belagavi': 'belagavi',
  'belgaum': 'belagavi',
  'kalaburagi': 'kalaburagi',
  'gulbarga': 'kalaburagi',
  'vijayapura': 'vijayapura',
  'bijapur': 'vijayapura',
  'shivamogga': 'shivamogga',
  'shimoga': 'shivamogga',
  'hubballi': 'hubballi',
  'hubli': 'hubballi',
  'tumakuru': 'tumakuru',
  'tumkur': 'tumakuru',
  // Maharashtra, Gujarat, Delhi, UP, TN, Kerala, WB, Odisha
  'mumbai': 'mumbai',
  'bombay': 'mumbai',
  'mumbai suburban': 'mumbai',
  'mumbai city': 'mumbai',
  'pune': 'pune',
  'poona': 'pune',
  'chhatrapati sambhajinagar': 'chhatrapati sambhajinagar',
  'aurangabad': 'chhatrapati sambhajinagar',
  'vadodara': 'vadodara',
  'baroda': 'vadodara',
  'ahmedabad': 'ahmedabad',
  'amdavad': 'ahmedabad',
  'delhi': 'delhi',
  'new delhi': 'delhi',
  'delhi nct': 'delhi',
  'nct of delhi': 'delhi',
  'gurugram': 'gurugram',
  'gurgaon': 'gurugram',
  'prayagraj': 'prayagraj',
  'allahabad': 'prayagraj',
  'varanasi': 'varanasi',
  'banaras': 'varanasi',
  'benares': 'varanasi',
  'kashi': 'varanasi',
  'ayodhya': 'ayodhya',
  'faizabad': 'ayodhya',
  'narmadapuram': 'narmadapuram',
  'hoshangabad': 'narmadapuram',
  'chennai': 'chennai',
  'madras': 'chennai',
  'tiruchirappalli': 'tiruchirappalli',
  'trichy': 'tiruchirappalli',
  'thiruvananthapuram': 'thiruvananthapuram',
  'trivandrum': 'thiruvananthapuram',
  'kochi': 'kochi',
  'cochin': 'kochi',
  'ernakulam': 'kochi',
  'kozhikode': 'kozhikode',
  'calicut': 'kozhikode',
  'thrissur': 'thrissur',
  'trichur': 'thrissur',
  'kolkata': 'kolkata',
  'calcutta': 'kolkata',
  'puducherry': 'puducherry',
  'pondicherry': 'puducherry',
};

const PLACE_NOISE_SUFFIXES =
  /\b(?:district|dist\.?|dt\.?|urban|rural|suburban|metropolitan|city|town|village|municipal corporation|corporation|mandal|tehsil|taluk|taluka|nct)\b/gi;

/**
 * Normalizes Indian city, town, district, and state names for reliable forensic matching
 * and search (e.g., "Y.S.R. Kadapa District" and "Cuddapah" both normalize to "kadapa").
 */
export function normalizeIndianPlaceName(input?: string): string {
  if (!input || typeof input !== 'string') return '';
  let cleaned = input
    .toLowerCase()
    .replace(/\([^)]*\)/g, ' ')
    .replace(/[.'’]/g, ' ')
    .replace(/[-_/]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (!cleaned) return '';
  if (INDIAN_PLACE_ALIAS_MAP[cleaned]) {
    return INDIAN_PLACE_ALIAS_MAP[cleaned];
  }

  cleaned = cleaned
    .replace(PLACE_NOISE_SUFFIXES, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (!cleaned) return '';
  if (INDIAN_PLACE_ALIAS_MAP[cleaned]) {
    return INDIAN_PLACE_ALIAS_MAP[cleaned];
  }

  // Strip leading administrative honorific initials like "y s r " or "ysr "
  const withoutHonorific = cleaned
    .replace(/^(?:y\s*s\s*r|ysr|dr|sri|shri|sardar|s\s*p\s*s\s*r?)\s+/i, '')
    .trim();
  if (withoutHonorific && INDIAN_PLACE_ALIAS_MAP[withoutHonorific]) {
    return INDIAN_PLACE_ALIAS_MAP[withoutHonorific];
  }

  return withoutHonorific || cleaned;
}

export function areIndianLocationsEquivalent(a?: string, b?: string): boolean {
  const normA = normalizeIndianPlaceName(a);
  const normB = normalizeIndianPlaceName(b);
  if (!normA || !normB) return false;
  return normA === normB;
}

export function matchesIndianPlaceQuery(queryText: string, fields: Array<string | undefined>): boolean {
  const rawQuery = queryText.trim().toLowerCase();
  if (!rawQuery) return true;
  const normQuery = normalizeIndianPlaceName(rawQuery);
  return fields.some((field) => {
    if (!field) return false;
    const lowerField = field.toLowerCase();
    if (lowerField.includes(rawQuery)) return true;
    const normField = normalizeIndianPlaceName(field);
    return Boolean(normQuery && normField && (normField.includes(normQuery) || normQuery.includes(normField)));
  });
}

export function formatIndianLocationLine(loc: {
  locationName?: string;
  locality?: string;
  landmark?: string;
  city?: string;
  district?: string;
  state?: string;
  pinCode?: string;
}): string {
  const cityClean = loc.city?.trim() || '';
  const districtClean = loc.district?.trim() || '';
  const showDistrict =
    Boolean(districtClean) &&
    (!cityClean || !areIndianLocationsEquivalent(cityClean, districtClean));

  const parts = [
    loc.landmark?.trim(),
    loc.locality?.trim(),
    cityClean,
    showDistrict ? `${districtClean} Dist.` : '',
    loc.state?.trim(),
  ].filter(Boolean);

  if (parts.length === 0) return loc.locationName || 'Location unspecified';
  const base = parts.join(', ');
  return loc.pinCode?.trim() ? `${base} – ${loc.pinCode.trim()}` : base;
}

export function buildGoogleMapsSearchUrl(opts: {
  hasCoordinates?: boolean;
  latitude?: number;
  longitude?: number;
  queryText?: string;
}): string {
  if (
    opts.hasCoordinates &&
    typeof opts.latitude === 'number' &&
    typeof opts.longitude === 'number' &&
    (opts.latitude !== 0 || opts.longitude !== 0)
  ) {
    return `https://www.google.com/maps/search/?api=1&query=${opts.latitude},${opts.longitude}`;
  }
  const q = encodeURIComponent(opts.queryText || 'India');
  return `https://www.google.com/maps/search/?api=1&query=${q}`;
}

export function getGoogleMapsEmbedUrl(opts: {
  hasCoordinates?: boolean;
  latitude?: number;
  longitude?: number;
  queryText?: string;
}): string | null {
  const apiKey = (import.meta as unknown as { env?: Record<string, string> }).env?.VITE_GOOGLE_MAPS_API_KEY;
  if (!apiKey || !apiKey.trim()) return null;

  if (
    opts.hasCoordinates &&
    typeof opts.latitude === 'number' &&
    typeof opts.longitude === 'number' &&
    (opts.latitude !== 0 || opts.longitude !== 0)
  ) {
    return `https://www.google.com/maps/embed/v1/place?key=${encodeURIComponent(apiKey)}&q=${opts.latitude},${opts.longitude}&zoom=15`;
  }
  if (opts.queryText?.trim()) {
    return `https://www.google.com/maps/embed/v1/place?key=${encodeURIComponent(apiKey)}&q=${encodeURIComponent(`${opts.queryText}, India`)}&zoom=13`;
  }
  return null;
}
