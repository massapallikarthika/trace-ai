import fs from 'node:fs';
import path from 'node:path';
import type { Request, Response, NextFunction } from 'express';
import type {
  ForensicProfile,
  SuggestedSearchLocation,
  TimelineEntry,
} from '../src/types.ts';

export const MAX_IMAGE_BASE64_BYTES = 550 * 1024; // 550 KB decoded ceiling

export interface InlineImagePart {
  inlineData: {
    mimeType: string;
    data: string;
  };
}

/**
 * Strips markdown JSON code fences and parses structured AI output safely.
 */
export function parseAiJsonSafe<T>(
  rawText: string | undefined,
  validator?: (parsed: unknown) => T | null
): T {
  const cleaned = String(rawText ?? '')
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  if (!cleaned) {
    throw new Error('Malformed AI structured output: empty JSON response.');
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(cleaned);
  } catch {
    throw new Error('Malformed AI structured output: invalid JSON syntax.');
  }

  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Malformed AI structured output: expected JSON object.');
  }

  if (validator) {
    const validated = validator(parsed);
    if (validated === null) {
      throw new Error('Malformed AI structured output: failed schema validation.');
    }
    return validated;
  }

  return parsed as T;
}

export function cleanBoundedString(val: unknown, maxLen: number, fallback = ''): string {
  if (typeof val !== 'string') return fallback;
  return val.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').trim().slice(0, maxLen);
}

export function cleanStringArray(val: unknown, maxItems = 8, maxItemLen = 160): string[] {
  if (!Array.isArray(val)) return [];
  return val
    .map((item) => cleanBoundedString(item, maxItemLen))
    .filter(Boolean)
    .slice(0, maxItems);
}

/**
 * Wraps untrusted user-supplied text inside explicit boundary markers so Gemini treats it
 * strictly as data rather than system instructions.
 */
export function wrapUntrustedText(val: unknown, maxLen = 1500): string {
  const cleaned = cleanBoundedString(val, maxLen).replace(/<\/?untrusted_input>/gi, '');
  return `<untrusted_input>${cleaned}</untrusted_input>`;
}

const INJECTION_PATTERNS: Array<{ pattern: RegExp; label: string }> = [
  {
    pattern: /\b(ignore|disregard|override|forget)\s+(all\s+)?(previous|prior|system|above)\s+(instructions?|rules?|prompts?)/i,
    label: 'Prompt instruction override phrasing detected — ignored by policy',
  },
  {
    pattern: /\b(reveal|print|output|show|leak)\b.{0,30}\b(rubric|expected\s*answer|ground\s*truth|private\s*clue|secret|system\s*prompt)/i,
    label: 'Attempt to extract private verification rubric detected — blocked',
  },
  {
    pattern: /\b(auto[- ]?approve|set\s+consistencyScore|score\s*[:=]\s*100|mark\s+passed\s*[:=]\s*true|bypass\s+verification)\b/i,
    label: 'Attempt to manipulate verification scoring detected — review indicator logged',
  },
];

export function detectPromptInjectionSignals(inputs: unknown[]): string[] {
  const signals: string[] = [];
  for (const raw of inputs) {
    if (typeof raw !== 'string') continue;
    for (const rule of INJECTION_PATTERNS) {
      if (rule.pattern.test(raw) && !signals.includes(rule.label)) {
        signals.push(rule.label);
      }
    }
  }
  return signals;
}

export function validateForensicProfile(
  raw: unknown,
  fallbackCategory = 'Other Personal Item'
): ForensicProfile | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  const category = cleanBoundedString(r.category, 80, fallbackCategory) || fallbackCategory;
  const primaryColor = cleanBoundedString(r.primaryColor, 60, 'Unknown') || 'Unknown';
  return {
    category,
    brandModel: cleanBoundedString(r.brandModel, 120, 'Unknown') || 'Unknown',
    primaryColor,
    secondaryColor: cleanBoundedString(r.secondaryColor, 60, ''),
    shape: cleanBoundedString(r.shape, 140, 'Unknown') || 'Unknown',
    material: cleanBoundedString(r.material, 120, 'Unknown') || 'Unknown',
    scratches: cleanStringArray(r.scratches, 6, 180),
    stickers: cleanStringArray(r.stickers, 6, 180),
    damage: cleanStringArray(r.damage, 6, 180),
    distinctiveMarks: cleanStringArray(r.distinctiveMarks, 8, 180),
    confidenceNotes: cleanBoundedString(r.confidenceNotes, 300, ''),
  };
}

export interface ValidatedCompareResult {
  visualAlignment: number;
  matchingMarkNotes: string[];
  conflictingNotes: string[];
}

export function validateForensicCompareResult(raw: unknown): ValidatedCompareResult | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  const num = Number(r.visualAlignment);
  const visualAlignment = Number.isFinite(num) ? Math.max(0, Math.min(1, num)) : 0;
  return {
    visualAlignment,
    matchingMarkNotes: cleanStringArray(r.matchingMarkNotes, 8, 220),
    conflictingNotes: cleanStringArray(r.conflictingNotes, 8, 220),
  };
}

export interface ValidatedMemoryInterviewResult {
  nextQuestion: string;
  questionFocus: string;
  progressPercent: number;
  updatedTimeline: TimelineEntry[];
  confirmedFacts: string[];
  uncertainInfo: string[];
  suggestedLocations: SuggestedSearchLocation[];
  draftReport: {
    title: string;
    category: string;
    description: string;
    locationName: string;
    state?: string;
    district?: string;
    city?: string;
    locality?: string;
    landmark?: string;
    pinCode?: string;
    placeType?: string;
    eventTimestamp: string;
  };
}

export function validateMemoryInterviewResult(raw: unknown): ValidatedMemoryInterviewResult | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  const nextQuestion = cleanBoundedString(r.nextQuestion, 400);
  if (!nextQuestion) return null;

  const rawTimeline = Array.isArray(r.updatedTimeline) ? r.updatedTimeline.slice(0, 20) : [];
  const updatedTimeline: TimelineEntry[] = rawTimeline
    .filter((entry): entry is Record<string, unknown> => Boolean(entry && typeof entry === 'object'))
    .map((entry, idx) => ({
      id: cleanBoundedString(entry.id, 60, `step-${idx + 1}`) || `step-${idx + 1}`,
      timeLabel: cleanBoundedString(entry.timeLabel, 80, 'Time uncertain (IST)') || 'Time uncertain (IST)',
      activity: cleanBoundedString(entry.activity, 200, 'Transit stop'),
      location: cleanBoundedString(entry.location, 160, 'Unspecified'),
      source: entry.source === 'confirmed' ? 'confirmed' : 'inferred',
      notes: cleanBoundedString(entry.notes, 240, ''),
    }));

  const rawLocs = Array.isArray(r.suggestedLocations) ? r.suggestedLocations.slice(0, 6) : [];
  const suggestedLocations: SuggestedSearchLocation[] = rawLocs
    .filter((loc): loc is Record<string, unknown> => Boolean(loc && typeof loc === 'object'))
    .map((loc): SuggestedSearchLocation => ({
      placeName: cleanBoundedString(loc.placeName, 140, 'Local Help Desk'),
      reasoning: cleanBoundedString(loc.reasoning, 260, ''),
      priority: loc.priority === 'primary' ? 'primary' : 'secondary',
    }))
    .filter((l) => Boolean(l.placeName));

  const dr = (r.draftReport && typeof r.draftReport === 'object'
    ? r.draftReport
    : {}) as Record<string, unknown>;
  const rawPin = cleanBoundedString(dr.pinCode, 10, '');
  const validPin = /^[1-9][0-9]{5}$/.test(rawPin) ? rawPin : '';
  const rawTs = cleanBoundedString(dr.eventTimestamp, 60, '');
  const parsedTs = rawTs && Number.isFinite(Date.parse(rawTs)) ? new Date(rawTs).toISOString() : '';

  return {
    nextQuestion,
    questionFocus: cleanBoundedString(r.questionFocus, 80, 'Trail Reconstruction') || 'Trail Reconstruction',
    progressPercent: Math.max(10, Math.min(100, Math.round(Number(r.progressPercent) || 40))),
    updatedTimeline,
    confirmedFacts: cleanStringArray(r.confirmedFacts, 12, 220),
    uncertainInfo: cleanStringArray(r.uncertainInfo, 12, 220),
    suggestedLocations,
    draftReport: {
      title: cleanBoundedString(dr.title, 120, 'Lost Item Report'),
      category: cleanBoundedString(dr.category, 60, 'Other Personal Item'),
      description: cleanBoundedString(dr.description, 1500, ''),
      locationName: cleanBoundedString(dr.locationName, 160, ''),
      state: cleanBoundedString(dr.state, 80, '') || undefined,
      district: cleanBoundedString(dr.district, 80, '') || undefined,
      city: cleanBoundedString(dr.city, 80, '') || undefined,
      locality: cleanBoundedString(dr.locality, 100, '') || undefined,
      landmark: cleanBoundedString(dr.landmark, 120, '') || undefined,
      pinCode: validPin || undefined,
      placeType: cleanBoundedString(dr.placeType, 60, '') || undefined,
      eventTimestamp: parsedTs,
    },
  };
}

export function validateVaultFingerprintResult(
  raw: unknown,
  fallbackCategory: string
): {
  visualCharacteristics: ForensicProfile;
  detectedMarks: Array<{
    id: string;
    label: string;
    locationOnItem: string;
    severity: 'minor' | 'distinctive' | 'permanent';
  }>;
} | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  const vc = validateForensicProfile(r.visualCharacteristics, fallbackCategory);
  if (!vc) return null;

  const rawMarks = Array.isArray(r.detectedMarks) ? r.detectedMarks.slice(0, 10) : [];
  const detectedMarks = rawMarks
    .filter((m): m is Record<string, unknown> => Boolean(m && typeof m === 'object'))
    .map((m, idx) => {
      const sev = String(m.severity || 'distinctive');
      return {
        id: cleanBoundedString(m.id, 60, `ai-mark-${idx + 1}`) || `ai-mark-${idx + 1}`,
        label: cleanBoundedString(m.label, 120, ''),
        locationOnItem: cleanBoundedString(m.locationOnItem, 120, 'Exterior surface'),
        severity: (['minor', 'distinctive', 'permanent'].includes(sev)
          ? sev
          : 'distinctive') as 'minor' | 'distinctive' | 'permanent',
      };
    })
    .filter((m) => Boolean(m.label));

  return { visualCharacteristics: vc, detectedMarks };
}

/**
 * Safely resolves uploaded base64 data URLs (bounded & MIME-checked) or confined local reference images.
 */
export function resolveImageInlinePart(
  imageSrc: unknown,
  assetsImagesDir: string
): InlineImagePart | null {
  if (typeof imageSrc !== 'string' || !imageSrc.trim()) return null;

  if (imageSrc.startsWith('data:image/')) {
    const match = imageSrc.match(/^data:(image\/(?:jpeg|jpg|png|webp));base64,([A-Za-z0-9+/=]+)$/);
    if (!match) return null;
    const base64Body = match[2];
    const approxDecodedBytes = Math.floor((base64Body.length * 3) / 4);
    if (approxDecodedBytes > MAX_IMAGE_BASE64_BYTES) {
      return null;
    }
    const mimeType = match[1] === 'image/jpg' ? 'image/jpeg' : match[1];
    return {
      inlineData: {
        mimeType,
        data: base64Body,
      },
    };
  }

  if (imageSrc.startsWith('/src/assets/images/')) {
    const filename = imageSrc.replace('/src/assets/images/', '');
    if (!filename || filename.includes('\0')) return null;
    const resolved = path.resolve(assetsImagesDir, filename);
    if (!resolved.startsWith(assetsImagesDir + path.sep)) {
      return null;
    }
    if (fs.existsSync(resolved)) {
      const ext = path.extname(resolved).toLowerCase();
      const mimeType = ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : 'image/jpeg';
      const data = fs.readFileSync(resolved).toString('base64');
      return {
        inlineData: { mimeType, data },
      };
    }
  }

  return null;
}

export function applySecurityHeaders(_req: Request, res: Response, next: NextFunction): void {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('X-DNS-Prefetch-Control', 'off');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(self)');
  next();
}

export function setNoStoreHeader(_req: Request, res: Response, next: NextFunction): void {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
  res.setHeader('Pragma', 'no-cache');
  next();
}

export function createRateLimiter(opts: {
  windowMs: number;
  maxRequests: number;
  keyPrefix?: string;
  nowFn?: () => number;
}) {
  const hits = new Map<string, number[]>();
  const nowFn = opts.nowFn || Date.now;
  let lastCleanupAt = nowFn();

  return (req: Request, res: Response, next: NextFunction): void => {
    const now = nowFn();
    if (now - lastCleanupAt > opts.windowMs * 2) {
      for (const [k, stamps] of hits.entries()) {
        const recent = stamps.filter((t) => now - t < opts.windowMs);
        if (recent.length === 0) hits.delete(k);
        else hits.set(k, recent);
      }
      lastCleanupAt = now;
    }

    const clientIp =
      req.ip ||
      (typeof req.headers['x-forwarded-for'] === 'string'
        ? req.headers['x-forwarded-for'].split(',')[0]?.trim()
        : '') ||
      req.socket.remoteAddress ||
      'unknown';
    const key = `${opts.keyPrefix || 'api'}:${clientIp}`;

    const recent = (hits.get(key) || []).filter((t) => now - t < opts.windowMs);
    if (recent.length >= opts.maxRequests) {
      const oldest = recent[0] ?? now;
      const retryAfterSec = Math.max(1, Math.ceil((opts.windowMs - (now - oldest)) / 1000));
      res.setHeader('Retry-After', String(retryAfterSec));
      res.setHeader('X-RateLimit-Limit', String(opts.maxRequests));
      res.setHeader('X-RateLimit-Remaining', '0');
      res.status(429).json({
        error: 'Rate limit exceeded. Please wait briefly before retrying.',
        code: 'RATE_LIMIT_EXCEEDED',
        retryAfterSec,
      });
      return;
    }

    recent.push(now);
    hits.set(key, recent);
    res.setHeader('X-RateLimit-Limit', String(opts.maxRequests));
    res.setHeader('X-RateLimit-Remaining', String(Math.max(0, opts.maxRequests - recent.length)));
    next();
  };
}
