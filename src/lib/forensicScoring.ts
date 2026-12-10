import type {
  EvidenceChannelScore,
  ForensicBreakdown,
  ForensicProfile,
  InvestigationCase,
} from '../types.ts';
import {
  areIndianLocationsEquivalent,
  formatDistanceMetersKm,
  formatDurationDifference,
  formatIndianLocationLine,
  isValidIndianPinCode,
  normalizeIndianPlaceName,
} from './indianGeoTime.ts';

function normalizeTokens(input: string): string[] {
  return input
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 2 && !STOP_WORDS.has(w));
}

const STOP_WORDS = new Set([
  'the', 'and', 'with', 'for', 'near', 'from', 'that', 'this', 'have', 'was',
  'were', 'been', 'into', 'onto', 'about', 'small', 'large', 'item', 'lost', 'found',
  'india', 'dist', 'district', 'state', 'road', 'nagar', 'unknown', 'none',
]);

function jaccardSimilarity(a: string[], b: string[]): number {
  if (a.length === 0 || b.length === 0) return 0;
  const setA = new Set(a);
  const setB = new Set(b);
  let intersection = 0;
  for (const t of setA) {
    if (setB.has(t)) intersection++;
  }
  const union = new Set([...setA, ...setB]).size;
  return union === 0 ? 0 : intersection / union;
}

export function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function isNonEmpty(val?: string): boolean {
  return Boolean(
    val &&
      val.trim().length > 0 &&
      val.trim().toLowerCase() !== 'unknown' &&
      val.trim().toLowerCase() !== 'unidentified'
  );
}

function parseUtcTimestampMs(raw?: unknown): number {
  if (!raw) return Number.NaN;
  if (typeof raw === 'number' && Number.isFinite(raw)) return raw;
  if (raw instanceof Date) return raw.getTime();
  if (
    typeof raw === 'object' &&
    raw !== null &&
    'toMillis' in raw &&
    typeof (raw as { toMillis: () => number }).toMillis === 'function'
  ) {
    return (raw as { toMillis: () => number }).toMillis();
  }
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) return Number.NaN;
    // Interpret bare YYYY-MM-DDTHH:mm as IST (+05:30)
    if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(trimmed)) {
      return Date.parse(`${trimmed}:00+05:30`);
    }
    return Date.parse(trimmed);
  }
  return Number.NaN;
}

function resolveTimeWindow(c: Pick<
  InvestigationCase,
  'eventTimestamp' | 'eventUtcTimestamp' | 'eventTimeStartUtc' | 'eventTimeEndUtc' | 'isApproximateTime'
>): { startMs: number; endMs: number; isApproximate: boolean } | null {
  const candidates = [
    parseUtcTimestampMs(c.eventTimeStartUtc),
    parseUtcTimestampMs(c.eventUtcTimestamp),
    parseUtcTimestampMs(c.eventTimestamp),
  ];
  const startMs = candidates.find((v) => Number.isFinite(v));

  if (startMs === undefined || !Number.isFinite(startMs)) return null;

  const endParsed = parseUtcTimestampMs(c.eventTimeEndUtc);
  const endMs = Number.isFinite(endParsed) && endParsed >= startMs ? endParsed : startMs;

  return {
    startMs,
    endMs,
    isApproximate: Boolean(c.isApproximateTime || endMs > startMs),
  };
}

function hasUsableCoordinates(
  c: Pick<InvestigationCase, 'hasCoordinates' | 'latitude' | 'longitude'>
): boolean {
  if (c.hasCoordinates === false) return false;
  if (!Number.isFinite(c.latitude) || !Number.isFinite(c.longitude)) return false;
  return Math.abs(c.latitude) > 0.0001 || Math.abs(c.longitude) > 0.0001;
}

const KNOWN_COLORS = [
  'charcoal', 'black', 'silver', 'grey', 'gray', 'white', 'cream', 'ivory',
  'brown', 'cognac', 'tan', 'blue', 'navy', 'green', 'olive', 'red', 'terracotta',
  'copper', 'gold', 'brass', 'yellow', 'orange', 'maroon', 'beige',
];

const KNOWN_MATERIALS = [
  'leather', 'metal', 'stainless steel', 'steel', 'aluminum', 'aluminium', 'brass',
  'chrome', 'plastic', 'polycarbonate', 'canvas', 'fabric', 'glass', 'wood', 'nylon',
];

/**
 * Deterministic fallback profile extractor when Gemini AI is unavailable.
 * Extracts only traits explicitly stated in submitted text without inventing marks.
 */
export function extractDeterministicProfile(input: {
  title: string;
  category: string;
  description: string;
  hasImage?: boolean;
}): ForensicProfile {
  const combined = `${input.title || ''} ${input.description || ''}`;
  const lower = combined.toLowerCase();

  const foundColors = KNOWN_COLORS.filter((col) => new RegExp(`\\b${col}\\b`, 'i').test(lower));
  const foundMaterials = KNOWN_MATERIALS.filter((mat) => new RegExp(`\\b${mat}\\b`, 'i').test(lower));

  const sentences = combined
    .split(/[.!?\n;]+/)
    .map((s) => s.trim())
    .filter(Boolean);

  const scratches = sentences.filter((s) => /\b(scratch|scratches|scuff|scuffed|rub|nick)\b/i.test(s)).slice(0, 4);
  const stickers = sentences.filter((s) => /\b(sticker|decal|label|badge|patch)\b/i.test(s)).slice(0, 4);
  const damage = sentences.filter((s) => /\b(dent|crack|chipped|chip|tear|torn|fray|broken|worn|patina)\b/i.test(s)).slice(0, 4);
  const distinctiveMarks = sentences
    .filter((s) => /\b(engraved|engraving|initial|strap|buckle|ribbon|charm|tag|monogram|case|cover|keychain)\b/i.test(s))
    .slice(0, 4);

  return {
    category: (input.category || 'Other Personal Item').trim(),
    brandModel: 'Unknown',
    primaryColor: foundColors[0] ? foundColors[0][0].toUpperCase() + foundColors[0].slice(1) : 'Unknown',
    secondaryColor: foundColors[1] ? foundColors[1][0].toUpperCase() + foundColors[1].slice(1) : '',
    shape: 'Unknown',
    material: foundMaterials.length > 0 ? foundMaterials.join(', ') : 'Unknown',
    scratches,
    stickers,
    damage,
    distinctiveMarks,
    confidenceNotes: input.hasImage
      ? 'Limited Non-AI Analysis: Extracted deterministically from text only; image visual scan skipped while AI service was unavailable.'
      : 'Limited Non-AI Analysis: Extracted deterministically from text description without photograph or AI visual analysis.',
  };
}

export interface DeterministicMatchResult {
  overallScore: number;
  evidenceCoverage: number;
  isCompatible: boolean;
  incompatibilityReason?: string;
  breakdown: ForensicBreakdown;
  matchingCharacteristics: string[];
  conflictingCharacteristics: string[];
  missingEvidence: string[];
  recommendedAction: string;
}

export type MatchableCaseInput = Pick<
  InvestigationCase,
  | 'title'
  | 'category'
  | 'description'
  | 'locationName'
  | 'state'
  | 'district'
  | 'city'
  | 'locality'
  | 'landmark'
  | 'pinCode'
  | 'placeType'
  | 'hasCoordinates'
  | 'latitude'
  | 'longitude'
  | 'eventTimestamp'
  | 'eventUtcTimestamp'
  | 'eventTimeStartUtc'
  | 'eventTimeEndUtc'
  | 'isApproximateTime'
  | 'timeRangeLabel'
  | 'imageSrc'
  | 'forensicProfile'
>;

function checkCategoryCompatibility(lost: MatchableCaseInput, found: MatchableCaseInput): {
  compatible: boolean;
  reason?: string;
  aligned: boolean;
} {
  const lCat = (lost.forensicProfile?.category || lost.category || '').trim().toLowerCase();
  const fCat = (found.forensicProfile?.category || found.category || '').trim().toLowerCase();
  if (!isNonEmpty(lCat) || !isNonEmpty(fCat)) return { compatible: true, aligned: false };
  if (lCat === 'other personal item' || fCat === 'other personal item') {
    return { compatible: true, aligned: lCat === fCat };
  }
  if (lCat === fCat) return { compatible: true, aligned: true };

  const sim = jaccardSimilarity(normalizeTokens(lCat), normalizeTokens(fCat));
  if (sim > 0) return { compatible: true, aligned: true };

  return {
    compatible: false,
    aligned: false,
    reason: `Item categories are incompatible ("${lost.category}" vs "${found.category}").`,
  };
}

export function computeDeterministicMatch(
  lost: MatchableCaseInput,
  found: MatchableCaseInput,
  aiSemanticBoost?: {
    matchingMarkNotes?: string[];
    conflictingNotes?: string[];
    visualAlignment?: number; // 0 to 1
  }
): DeterministicMatchResult {
  const matching: string[] = [];
  const conflicting: string[] = [];
  const missing: string[] = [];

  const lp: ForensicProfile = lost.forensicProfile || {
    category: lost.category,
    brandModel: 'Unknown',
    primaryColor: 'Unknown',
    secondaryColor: '',
    shape: 'Unknown',
    material: 'Unknown',
    scratches: [],
    stickers: [],
    damage: [],
    distinctiveMarks: [],
    confidenceNotes: '',
  };
  const fp: ForensicProfile = found.forensicProfile || {
    category: found.category,
    brandModel: 'Unknown',
    primaryColor: 'Unknown',
    secondaryColor: '',
    shape: 'Unknown',
    material: 'Unknown',
    scratches: [],
    stickers: [],
    damage: [],
    distinctiveMarks: [],
    confidenceNotes: '',
  };

  const categoryCheck = checkCategoryCompatibility(lost, found);
  if (!categoryCheck.compatible && categoryCheck.reason) {
    conflicting.push(categoryCheck.reason);
  }

  // 1. IMAGE / VISUAL EVIDENCE (Weight: 35%)
  // Photographs are strictly checked separately from text descriptions so missing photos
  // accurately reduce Evidence Coverage rather than inflating visual points.
  let imageChannel: EvidenceChannelScore;
  const hasLostPhoto = Boolean(lost.imageSrc && lost.imageSrc.trim().length > 0);
  const hasFoundPhoto = Boolean(found.imageSrc && found.imageSrc.trim().length > 0);

  if (!hasLostPhoto || !hasFoundPhoto) {
    missing.push(
      !hasLostPhoto && !hasFoundPhoto
        ? 'Photographs missing from both dossiers; visual image comparison could not run.'
        : !hasLostPhoto
        ? 'Lost-item dossier has no photograph uploaded.'
        : 'Found-item dossier has no photograph uploaded.'
    );
    imageChannel = {
      channel: 'image',
      label: 'Image Evidence',
      weight: 35,
      score: 0,
      status: 'missing',
      detail: 'One or both dossiers omit an evidence photograph (0/35; reduces evidence coverage by 35%).',
    };
  } else {
    let visualPts = 0;
    if (categoryCheck.aligned) {
      visualPts += 10;
      matching.push(`Item category aligns (${fp.category || found.category})`);
    } else if (!categoryCheck.compatible) {
      conflicting.push(`Category mismatch: lost "${lp.category || lost.category}" vs found "${fp.category || found.category}"`);
    }

    if (isNonEmpty(lp.brandModel) && isNonEmpty(fp.brandModel)) {
      const brandSim = jaccardSimilarity(normalizeTokens(lp.brandModel), normalizeTokens(fp.brandModel));
      if (brandSim >= 0.4) {
        visualPts += 8;
        matching.push(`Brand/model match (${fp.brandModel})`);
      } else {
        conflicting.push(`Brand/model differs: "${lp.brandModel}" vs "${fp.brandModel}"`);
      }
    } else {
      missing.push('Brand or model not conclusively identified on both items.');
    }

    if (isNonEmpty(lp.primaryColor) && isNonEmpty(fp.primaryColor)) {
      const colorSim = jaccardSimilarity(
        normalizeTokens(`${lp.primaryColor} ${lp.secondaryColor}`),
        normalizeTokens(`${fp.primaryColor} ${fp.secondaryColor}`)
      );
      if (colorSim > 0) {
        visualPts += Math.round(9 * Math.min(1, colorSim * 1.4));
        matching.push(
          `Color palette consistent (${fp.primaryColor}${fp.secondaryColor ? ` / ${fp.secondaryColor}` : ''})`
        );
      } else {
        conflicting.push(`Primary color discrepancy: "${lp.primaryColor}" vs "${fp.primaryColor}"`);
      }
    }

    if (isNonEmpty(lp.material) && isNonEmpty(fp.material)) {
      const matSim = jaccardSimilarity(
        normalizeTokens(`${lp.material} ${lp.shape}`),
        normalizeTokens(`${fp.material} ${fp.shape}`)
      );
      if (matSim > 0) {
        visualPts += Math.round(5 * Math.min(1, matSim * 1.5));
        matching.push(`Material & form factor consistent (${fp.material})`);
      }
    }

    if (typeof aiSemanticBoost?.visualAlignment === 'number' && Number.isFinite(aiSemanticBoost.visualAlignment)) {
      const clampedAlignment = Math.max(0, Math.min(1, aiSemanticBoost.visualAlignment));
      visualPts = Math.min(35, Math.round(visualPts * 0.65 + clampedAlignment * 35 * 0.35));
    }

    visualPts = Math.min(35, visualPts);
    imageChannel = {
      channel: 'image',
      label: 'Image Evidence',
      weight: 35,
      score: visualPts,
      status: visualPts >= 24 ? 'matched' : visualPts >= 12 ? 'partial' : 'conflict',
      detail: `Scored ${visualPts}/35 across photograph traits, category, brand/model, color palette, and material.`,
    };
  }

  // 2. DESCRIPTION SIMILARITY (Weight: 20%)
  let descChannel: EvidenceChannelScore;
  const lostTokens = normalizeTokens(
    `${lost.title} ${lost.description} ${lp.primaryColor} ${lp.material} ${lp.brandModel}`
  );
  const foundTokens = normalizeTokens(
    `${found.title} ${found.description} ${fp.primaryColor} ${fp.material} ${fp.brandModel}`
  );

  if (lostTokens.length < 2 || foundTokens.length < 2) {
    missing.push('Narrative description too sparse on one or both records for reliable text comparison.');
    descChannel = {
      channel: 'description',
      label: 'Description Similarity',
      weight: 20,
      score: 0,
      status: 'missing',
      detail: 'Narrative description insufficient to evaluate.',
    };
  } else {
    const sim = jaccardSimilarity(lostTokens, foundTokens);
    const descScore = Math.min(20, Math.round(sim * 28));
    if (descScore >= 10) {
      matching.push('Written descriptions share substantial physical terminology');
    }
    descChannel = {
      channel: 'description',
      label: 'Description Similarity',
      weight: 20,
      score: descScore,
      status: descScore >= 13 ? 'matched' : descScore >= 6 ? 'partial' : 'conflict',
      detail: `Lexical & attribute overlap yielded ${descScore}/20 points.`,
    };
  }

  // 3. LOCATION PROXIMITY (Weight: 15%) — India-First Haversine + Administrative Hierarchy
  let locChannel: EvidenceChannelScore;
  const lostLabel = formatIndianLocationLine(lost);
  const foundLabel = formatIndianLocationLine(found);
  const bothHaveCoords = hasUsableCoordinates(lost) && hasUsableCoordinates(found);

  if (bothHaveCoords) {
    const km = haversineKm(lost.latitude, lost.longitude, found.latitude, found.longitude);
    const formattedDist = formatDistanceMetersKm(km);
    let locScore = 0;
    if (km <= 0.8) locScore = 15;
    else if (km <= 2.5) locScore = 12;
    else if (km <= 8) locScore = 9;
    else if (km <= 25) locScore = 5;
    else if (km <= 60) locScore = 2;
    else {
      locScore = 0;
      conflicting.push(
        `Geographical incompatibility: ${formattedDist} straight-line separation between "${lostLabel}" and "${foundLabel}".`
      );
    }
    if (locScore >= 9) {
      matching.push(`Location proximity within ${formattedDist} (${foundLabel})`);
    }
    locChannel = {
      channel: 'location',
      label: 'Location Proximity',
      weight: 15,
      score: locScore,
      status: locScore >= 11 ? 'matched' : locScore >= 2 ? 'partial' : 'conflict',
      detail: `Straight-line Haversine distance: ${formattedDist} between "${lostLabel}" and "${foundLabel}".`,
    };
  } else {
    const hasAnyLocText =
      isNonEmpty(lost.locationName) ||
      isNonEmpty(lost.city) ||
      isNonEmpty(lost.district) ||
      isNonEmpty(lost.state) ||
      isNonEmpty(lost.pinCode);
    const hasFoundLocText =
      isNonEmpty(found.locationName) ||
      isNonEmpty(found.city) ||
      isNonEmpty(found.district) ||
      isNonEmpty(found.state) ||
      isNonEmpty(found.pinCode);

    if (!hasAnyLocText || !hasFoundLocText) {
      missing.push('Location metadata and GPS coordinates missing on one or both records.');
      locChannel = {
        channel: 'location',
        label: 'Location Proximity',
        weight: 15,
        score: 0,
        status: 'missing',
        detail: 'No comparable Indian locality, city, or coordinate metadata provided.',
      };
    } else {
      missing.push(
        'Exact GPS coordinates unavailable for one or both records; locality evaluated with positional uncertainty.'
      );

      let hierarchyPts = 0;
      const notes: string[] = [];

      const lState = normalizeIndianPlaceName(lost.state);
      const fState = normalizeIndianPlaceName(found.state);
      let statesConflict = false;
      if (lState && fState) {
        if (lState === fState) {
          hierarchyPts += 2;
          notes.push(`same state (${found.state})`);
        } else {
          statesConflict = true;
          conflicting.push(`State mismatch: reported lost in ${lost.state} vs found in ${found.state}`);
        }
      }

      const lDist = (lost.district || '').trim();
      const fDist = (found.district || '').trim();
      const lCity = (lost.city || '').trim();
      const fCity = (found.city || '').trim();

      const cityMatchesCity = Boolean(lCity && fCity && areIndianLocationsEquivalent(lCity, fCity));
      const distMatchesDist = Boolean(lDist && fDist && areIndianLocationsEquivalent(lDist, fDist));
      const crossCityDistrictMatch = Boolean(
        (lCity && fDist && areIndianLocationsEquivalent(lCity, fDist)) ||
          (lDist && fCity && areIndianLocationsEquivalent(lDist, fCity))
      );

      if (cityMatchesCity) {
        hierarchyPts += 4;
        notes.push(`same city/town (${found.city})`);
      } else if (distMatchesDist) {
        hierarchyPts += 3;
        notes.push(`same district (${found.district})`);
      } else if (crossCityDistrictMatch) {
        hierarchyPts += 3;
        notes.push(`aligned Indian city/district (${found.city || found.district})`);
      } else if (lCity && fCity) {
        conflicting.push(`City mismatch: "${lost.city}" vs "${found.city}"`);
      }

      const lPin = (lost.pinCode || '').trim();
      const fPin = (found.pinCode || '').trim();
      if (isValidIndianPinCode(lPin) && isValidIndianPinCode(fPin)) {
        if (lPin === fPin) {
          hierarchyPts += 4;
          notes.push(`exact PIN code ${fPin}`);
        } else if (lPin.slice(0, 3) === fPin.slice(0, 3)) {
          hierarchyPts += 2;
          notes.push(`adjacent postal zone (${lPin.slice(0, 3)}xxx)`);
        }
      }

      const lostPlaceText = `${lost.locationName} ${lost.locality || ''} ${lost.landmark || ''} ${lost.placeType || ''}`;
      const foundPlaceText = `${found.locationName} ${found.locality || ''} ${found.landmark || ''} ${found.placeType || ''}`;
      const placeSim = jaccardSimilarity(normalizeTokens(lostPlaceText), normalizeTokens(foundPlaceText));
      if (placeSim > 0) {
        hierarchyPts += Math.min(4, Math.round(placeSim * 7));
      }

      const cappedLocScore = statesConflict ? 0 : Math.min(12, hierarchyPts);
      if (cappedLocScore >= 7) {
        matching.push(
          `Locality/corridor alignment (${notes.length > 0 ? notes.join(', ') : foundLabel}; exact GPS unavailable)`
        );
      }

      locChannel = {
        channel: 'location',
        label: 'Location Proximity',
        weight: 15,
        score: cappedLocScore,
        status: cappedLocScore >= 3 ? 'partial' : 'conflict',
        detail: `Exact coordinates missing — straight-line distance unverified. Administrative comparison (${notes.join(', ') || 'no overlap'}) yielded ${cappedLocScore}/15 between "${lostLabel}" and "${foundLabel}".`,
      };
    }
  }

  // 4. TIME COMPATIBILITY (Weight: 10%) — Normalized UTC Comparison (IST-converted)
  let timeChannel: EvidenceChannelScore;
  const lostWin = resolveTimeWindow(lost);
  const foundWin = resolveTimeWindow(found);

  if (!lostWin || !foundWin) {
    missing.push('Valid IST/UTC loss or recovery timestamp missing.');
    timeChannel = {
      channel: 'time',
      label: 'Time Compatibility',
      weight: 10,
      score: 0,
      status: 'missing',
      detail: 'Timestamp unavailable or unparseable on one or both files.',
    };
  } else {
    const windowsOverlap = lostWin.startMs <= foundWin.endMs && foundWin.startMs <= lostWin.endMs;
    const rawDiffMs = foundWin.startMs - lostWin.endMs;
    const earliestPossibleGapMs = foundWin.endMs - lostWin.startMs;

    let timeScore = 0;
    let status: EvidenceChannelScore['status'] = 'matched';
    let detail = '';

    if (earliestPossibleGapMs < -1000 * 60 * 60 * 12) {
      timeScore = 0;
      status = 'conflict';
      detail = `Chronological incompatibility: Found report precedes the earliest lost timestamp by ${formatDurationDifference(earliestPossibleGapMs)}.`;
      conflicting.push(detail);
    } else if (windowsOverlap) {
      timeScore = 10;
      status = 'matched';
      detail = 'Reported lost and found windows overlap directly in IST/UTC chronology.';
      matching.push('Chronological windows overlap directly');
    } else if (rawDiffMs >= -1000 * 60 * 60 * 6 && rawDiffMs <= 1000 * 60 * 60 * 24) {
      timeScore = 10;
      status = 'matched';
      const elapsed = rawDiffMs >= 0 ? formatDurationDifference(rawDiffMs) : 'within same 6-hour margin';
      detail = `Recovery occurred ${elapsed} relative to reported loss window (midnight-safe UTC calculation).`;
      matching.push(`Chronological window compatible (${elapsed})`);
    } else if (rawDiffMs > 0 && rawDiffMs <= 1000 * 60 * 60 * 96) {
      timeScore = 7;
      status = 'partial';
      const elapsed = formatDurationDifference(rawDiffMs);
      detail = `Recovery occurred ${elapsed} after reported loss window.`;
      matching.push(`Chronological window plausible (${elapsed} elapsed)`);
    } else if (rawDiffMs > 0 && rawDiffMs <= 1000 * 60 * 60 * 24 * 15) {
      timeScore = 4;
      status = 'partial';
      detail = `Recovery occurred ${formatDurationDifference(rawDiffMs)} after reported loss.`;
    } else if (rawDiffMs > 0) {
      timeScore = 2;
      status = 'partial';
      detail = `Extended elapsed interval (${formatDurationDifference(rawDiffMs)} after reported loss).`;
    } else {
      timeScore = 3;
      status = 'partial';
      detail = `Found time sits ${formatDurationDifference(rawDiffMs)} earlier than exact lost timestamp (check approximate time).`;
    }

    timeChannel = {
      channel: 'time',
      label: 'Time Compatibility',
      weight: 10,
      score: timeScore,
      status,
      detail,
    };
  }

  // 5. DISTINCTIVE PHYSICAL MARKINGS (Weight: 20%)
  let marksChannel: EvidenceChannelScore;
  const lostMarks = [...(lp.scratches || []), ...(lp.stickers || []), ...(lp.damage || []), ...(lp.distinctiveMarks || [])].filter(Boolean);
  const foundMarks = [...(fp.scratches || []), ...(fp.stickers || []), ...(fp.damage || []), ...(fp.distinctiveMarks || [])].filter(Boolean);

  if (lostMarks.length === 0 || foundMarks.length === 0) {
    missing.push(
      lostMarks.length === 0 && foundMarks.length === 0
        ? 'Neither dossier documents distinctive physical markings (scratches, stickers, wear).'
        : lostMarks.length === 0
        ? 'Lost-item dossier lacks recorded distinctive marks to verify against found evidence.'
        : 'Found-item dossier lacks recorded distinctive marks.'
    );
    marksChannel = {
      channel: 'distinctiveMarks',
      label: 'Distinctive Markings',
      weight: 20,
      score: 0,
      status: 'missing',
      detail: 'Cannot evaluate distinctive markings when one or both files record none.',
    };
  } else {
    const lostMarkTokens = normalizeTokens(lostMarks.join(' '));
    const foundMarkTokens = normalizeTokens(foundMarks.join(' '));
    const markSim = jaccardSimilarity(lostMarkTokens, foundMarkTokens);
    let marksScore = Math.min(20, Math.round(markSim * 34));

    if (aiSemanticBoost?.matchingMarkNotes && aiSemanticBoost.matchingMarkNotes.length > 0) {
      marksScore = Math.max(marksScore, Math.min(20, 10 + aiSemanticBoost.matchingMarkNotes.length * 4));
      for (const note of aiSemanticBoost.matchingMarkNotes) {
        if (!matching.includes(note)) matching.push(note);
      }
    } else if (marksScore >= 10) {
      matching.push(`Distinctive physical markings align (${foundMarks.slice(0, 2).join('; ')})`);
    }

    if (aiSemanticBoost?.conflictingNotes) {
      for (const c of aiSemanticBoost.conflictingNotes) {
        if (!conflicting.includes(c)) conflicting.push(c);
      }
    }

    marksChannel = {
      channel: 'distinctiveMarks',
      label: 'Distinctive Markings',
      weight: 20,
      score: marksScore,
      status: marksScore >= 13 ? 'matched' : marksScore >= 6 ? 'partial' : 'conflict',
      detail: `Evaluated ${lostMarks.length} lost mark(s) against ${foundMarks.length} found mark(s) (${marksScore}/20).`,
    };
  }

  // Deterministic compatibility validation (never force matches across incompatible cases)
  let isCompatible = true;
  let incompatibilityReason: string | undefined;

  if (!categoryCheck.compatible) {
    isCompatible = false;
    incompatibilityReason = categoryCheck.reason;
  } else if (timeChannel.status === 'conflict') {
    isCompatible = false;
    incompatibilityReason = timeChannel.detail;
  } else if (locChannel.status === 'conflict') {
    isCompatible = false;
    incompatibilityReason = locChannel.detail;
  }

  const channels = [imageChannel, descChannel, locChannel, timeChannel, marksChannel];
  const rawScore = channels.reduce((sum, ch) => sum + ch.score, 0);
  const evidenceCoverage = channels.reduce((sum, ch) => sum + (ch.status === 'missing' ? 0 : ch.weight), 0);

  // If object-level channels show zero alignment (no visual, description, or mark overlap), do not promote pure co-location
  const objectSignalPts = imageChannel.score + descChannel.score + marksChannel.score;
  if (isCompatible && objectSignalPts === 0 && !categoryCheck.aligned) {
    isCompatible = false;
    incompatibilityReason = 'Insufficient physical, descriptive, or category correspondence between items.';
  }

  const overallScore = isCompatible ? rawScore : Math.min(rawScore, 15);

  let recommendedAction = 'Hold for additional evidence before initiating verification.';
  if (!isCompatible) {
    recommendedAction = `Excluded as incompatible: ${incompatibilityReason || 'Chronological, geographical, or category conflict.'}`;
  } else if (evidenceCoverage < 55) {
    recommendedAction =
      'Evidence coverage is limited. Request clear close-up photographs or distinctive mark details before scoring further.';
  } else if (conflicting.length >= 2 && overallScore < 50) {
    recommendedAction =
      'Material conflicts detected across key attributes. Exclude candidate unless new evidence resolves discrepancies.';
  } else if (overallScore >= 65 && evidenceCoverage >= 70) {
    recommendedAction =
      'Strong multi-channel corroboration. Initiate Agent 4 Ownership Verification challenge to confirm claimant.';
  } else if (overallScore >= 30) {
    recommendedAction =
      'Moderate corroboration. Inspect evidence board carefully and verify missing or partial attributes via challenge questions.';
  }

  return {
    overallScore,
    evidenceCoverage,
    isCompatible,
    incompatibilityReason,
    breakdown: {
      image: imageChannel,
      description: descChannel,
      location: locChannel,
      time: timeChannel,
      distinctiveMarks: marksChannel,
    },
    matchingCharacteristics: matching.slice(0, 12),
    conflictingCharacteristics: conflicting.slice(0, 12),
    missingEvidence: missing.slice(0, 12),
    recommendedAction,
  };
}

export function matchVaultItemAgainstFoundCases(
  item: {
    name: string;
    category: string;
    brandModel: string;
    purchaseDate: string;
    distinctiveMarks: Array<{ label: string; locationOnItem?: string }>;
    imageGallery: string[];
    visualCharacteristics: ForensicProfile;
  },
  bureauCases: InvestigationCase[],
  threshold = 25
): Array<{ foundCase: InvestigationCase; score: number; coverage: number }> {
  const openFound = bureauCases.filter(
    (c) => c.type === 'found' && c.status !== 'recovered' && c.status !== 'closed'
  );
  // Anchor Vault acquisition date in IST midnight -> UTC ISO so pre-loss passports are
  // never falsely excluded as chronologically later than existing Found items.
  const rawDate = (item.purchaseDate || '').trim();
  const acquisitionIso = /^\d{4}-\d{2}-\d{2}$/.test(rawDate)
    ? new Date(`${rawDate}T00:00:00+05:30`).toISOString()
    : '2020-01-01T00:00:00.000Z';

  const pseudoLost: MatchableCaseInput = {
    title: item.name,
    category: item.category,
    description: `${item.brandModel} ${item.distinctiveMarks
      .map((m) => `${m.label}${m.locationOnItem ? ` (${m.locationOnItem})` : ''}`)
      .join(' ')}`,
    locationName: '',
    hasCoordinates: false,
    latitude: 0,
    longitude: 0,
    eventTimestamp: acquisitionIso,
    eventTimeStartUtc: acquisitionIso,
    eventTimeEndUtc: acquisitionIso,
    imageSrc: item.imageGallery[0] || '',
    forensicProfile: item.visualCharacteristics,
  };

  return openFound
    .map((foundCase) => {
      const scored = computeDeterministicMatch(pseudoLost, foundCase);
      return {
        foundCase,
        score: scored.overallScore,
        coverage: scored.evidenceCoverage,
        isCompatible: scored.isCompatible,
      };
    })
    .filter((h) => h.isCompatible && h.score >= threshold)
    .sort((a, b) => b.score - a.score)
    .map(({ foundCase, score, coverage }) => ({ foundCase, score, coverage }));
}
