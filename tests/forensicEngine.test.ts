import assert from 'node:assert/strict';
import test from 'node:test';
import {
  computeDeterministicMatch,
  extractDeterministicProfile,
} from '../src/lib/forensicScoring.ts';
import { runMatchingScan } from '../src/lib/matchingPipeline.ts';
import {
  callGeminiWithResilience,
  DEFAULT_AI_TIMEOUT_MS,
  FALLBACK_FLASH_MODEL,
  parseRetryAfterMs,
  PRIMARY_FLASH_MODEL,
  runForensicCompareWithFallback,
  runForensicExtractWithFallback,
} from '../server/forensicEngine.ts';
import type {
  BureauNotification,
  ForensicMatch,
  InvestigationCase,
  ScanStage,
} from '../src/types.ts';

function makeCase(overrides: Partial<InvestigationCase> = {}): InvestigationCase {
  return {
    id: 'case-lost-1',
    caseNumber: 'TR-2026-1001',
    type: 'lost',
    ownerId: 'user-lost',
    ownerLabel: 'Aarav',
    visibility: 'bureau',
    status: 'open',
    title: 'Vintage 35mm Rangefinder Camera',
    category: 'Camera & Optics',
    description:
      'Silver and black mechanical rangefinder camera with worn cognac leather strap and brass corner scuff.',
    locationName: 'Secunderabad Junction Platform 1, Hyderabad, Telangana – 500003',
    country: 'India',
    state: 'Telangana',
    district: 'Hyderabad',
    city: 'Hyderabad',
    locality: 'Secunderabad Junction',
    landmark: 'Platform 1 Foot-Over-Bridge',
    pinCode: '500003',
    placeType: 'Railway Station',
    hasCoordinates: true,
    latitude: 17.4344,
    longitude: 78.5013,
    eventTimestamp: '2026-12-09T04:00:00.000Z',
    eventTimeStartUtc: '2026-12-09T04:00:00.000Z',
    eventTimeEndUtc: '2026-12-09T04:00:00.000Z',
    imageSrc: '/src/assets/images/evidence_leather_camera_1796879184510.jpg',
    forensicProfile: {
      category: 'Camera & Optics',
      brandModel: 'Classic 35mm Rangefinder',
      primaryColor: 'Silver',
      secondaryColor: 'Black / Cognac',
      shape: 'Rectangular camera body',
      material: 'Brushed metal and leather',
      scratches: ['Brass scuff on top-left corner plate'],
      stickers: [],
      damage: ['Light wear on leather strap'],
      distinctiveMarks: ['Double-rivet cognac leather strap'],
      confidenceNotes: 'Clear daylight visual features.',
    },
    ...overrides,
  };
}

test('Resilience constants enforce 30s AI timeout and valid non-deprecated Flash models', () => {
  assert.equal(DEFAULT_AI_TIMEOUT_MS, 30_000);
  assert.equal(PRIMARY_FLASH_MODEL, 'gemini-4-hydrogen');
  assert.equal(FALLBACK_FLASH_MODEL, 'gemini-3.5-flash-lite');
});

test('503/429 handling: retries up to 2 times with exponential backoff, respects Retry-After, and falls back to Flash Lite', async () => {
  const modelsCalled: string[] = [];
  const sleeps: number[] = [];
  const logs: Array<Record<string, unknown>> = [];

  const result = await callGeminiWithResilience<{ ok: boolean }>({
    operationName: 'test-503-fallback',
    timeoutMs: 2_000,
    maxRetries: 2,
    baseBackoffMs: 100,
    sleepFn: async (ms) => {
      sleeps.push(ms);
    },
    logger: (_lvl, event) => logs.push(event),
    buildRequest: () => ({ contents: 'test' }),
    generateContent: async (req) => {
      modelsCalled.push(req.model);
      if (req.model === PRIMARY_FLASH_MODEL) {
        if (modelsCalled.length === 1) {
          const err = new Error('503 UNAVAILABLE');
          (err as Error & { headers?: Record<string, string> }).headers = { 'retry-after': '0.3' };
          throw err;
        }
        throw Object.assign(new Error('503 UNAVAILABLE'), { status: 503 });
      }
      return { text: JSON.stringify({ ok: true }) };
    },
  });

  // Primary called 3 times (initial + 2 retries), then fallback called once
  assert.deepEqual(modelsCalled, [
    PRIMARY_FLASH_MODEL,
    PRIMARY_FLASH_MODEL,
    PRIMARY_FLASH_MODEL,
    FALLBACK_FLASH_MODEL,
  ]);
  assert.equal(sleeps.length, 2);
  // First sleep honored Retry-After (300ms), second used exponential backoff (~200ms + jitter)
  assert.equal(sleeps[0], 300);
  assert.ok(sleeps[1] >= 200);
  assert.equal(result.usedFallbackModel, true);
  assert.equal(result.modelUsed, FALLBACK_FLASH_MODEL);
  assert.equal(result.data.ok, true);
  assert.ok(logs.some((l) => l.model === FALLBACK_FLASH_MODEL && l.outcome === 'ok'));
});

test('parseRetryAfterMs extracts seconds and ms hints safely', () => {
  assert.equal(parseRetryAfterMs({ retryAfter: '4' }), 4000);
  assert.equal(parseRetryAfterMs({ headers: { get: (k: string) => (k === 'retry-after' ? '2' : null) } }), 2000);
  assert.equal(parseRetryAfterMs(new Error('RESOURCE_EXHAUSTED retry-after: 3s')), 3000);
  assert.equal(parseRetryAfterMs(new Error('Random failure')), null);
});

test('Timeout protection + deterministic Limited Non-AI Analysis fallback on hung Gemini request', async () => {
  const lost = makeCase();
  const found = makeCase({
    id: 'case-found-1',
    caseNumber: 'TR-2026-2002',
    type: 'found',
    ownerId: 'user-found',
    eventTimestamp: '2026-12-09T07:30:00.000Z',
    eventTimeStartUtc: '2026-12-09T07:30:00.000Z',
    eventTimeEndUtc: '2026-12-09T07:30:00.000Z',
  });

  const startedAt = Date.now();
  const res = await runForensicCompareWithFallback({
    lostCase: lost,
    foundCase: found,
    timeoutMs: 120,
    maxRetries: 1,
    baseBackoffMs: 20,
    sleepFn: async () => {},
    logger: () => {},
    generateContent: (_req, signal) =>
      new Promise((_resolve, reject) => {
        signal?.addEventListener('abort', () => reject(new Error('Aborted due to timeout')));
      }),
  });
  const elapsed = Date.now() - startedAt;

  assert.ok(elapsed < 1500, `Expected fast bounded timeout fallback, got ${elapsed}ms`);
  assert.equal(res.analysisMode, 'deterministic_limited');
  assert.match(res.analysisNotice, /Limited Non-AI Analysis/i);
  assert.equal(res.isCompatible, true);
  assert.ok(res.overallScore >= 60);
});

test('Forensic intake falls back to deterministic extraction when Gemini returns 503 UNAVAILABLE', async () => {
  const out = await runForensicExtractWithFallback({
    title: 'Charcoal Sony Headphones with Decal',
    category: 'Electronics & Audio',
    description: 'Charcoal polycarbonate over-ear headphones with a terracotta sticker and minor scratch on headband.',
    locationName: 'Bengaluru Metro',
    maxRetries: 1,
    baseBackoffMs: 10,
    sleepFn: async () => {},
    logger: () => {},
    generateContent: async () => {
      throw Object.assign(new Error('503 UNAVAILABLE'), { status: 503 });
    },
  });

  assert.equal(out.analysisMode, 'deterministic_limited');
  assert.match(out.analysisNotice, /Limited Non-AI Analysis/i);
  assert.equal(out.profile.primaryColor, 'Charcoal');
  assert.ok(out.profile.stickers.length >= 1);
  assert.ok(out.profile.scratches.length >= 1);
  // Must not fabricate brandModel if absent or unconfirmed
  assert.equal(extractDeterministicProfile({ title: 'Keyring', category: 'Keys & Accessories', description: 'Found near gate.' }).brandModel, 'Unknown');
});

test('Missing photographs reduce Evidence Coverage separately from Similarity Score and never fabricate visual alignment', () => {
  const lostNoPhoto = makeCase({ imageSrc: '' });
  const foundWithPhoto = makeCase({
    id: 'case-found-2',
    caseNumber: 'TR-2026-2003',
    type: 'found',
    ownerId: 'user-found',
    eventTimestamp: '2026-12-09T06:00:00.000Z',
    eventTimeStartUtc: '2026-12-09T06:00:00.000Z',
    eventTimeEndUtc: '2026-12-09T06:00:00.000Z',
  });

  const scored = computeDeterministicMatch(lostNoPhoto, foundWithPhoto, {
    visualAlignment: 0.99,
    matchingMarkNotes: ['Brass scuff aligns'],
  });

  assert.equal(scored.breakdown.image.status, 'missing');
  assert.equal(scored.breakdown.image.score, 0);
  assert.equal(scored.evidenceCoverage, 65);
  assert.ok(scored.overallScore > 0 && scored.overallScore <= 65);
  assert.ok(scored.missingEvidence.some((m) => /no photograph/i.test(m)));
});

test('Chronological, geographical, and category incompatibilities are strictly rejected', () => {
  // 1. Chronological conflict (found 24h before lost)
  const lostLater = makeCase({
    eventTimestamp: '2026-12-09T10:00:00.000Z',
    eventTimeStartUtc: '2026-12-09T10:00:00.000Z',
    eventTimeEndUtc: '2026-12-09T10:00:00.000Z',
  });
  const foundEarlier = makeCase({
    id: 'case-found-chrono',
    type: 'found',
    ownerId: 'user-found',
    eventTimestamp: '2026-12-08T08:00:00.000Z',
    eventTimeStartUtc: '2026-12-08T08:00:00.000Z',
    eventTimeEndUtc: '2026-12-08T08:00:00.000Z',
  });
  const chronoRes = computeDeterministicMatch(lostLater, foundEarlier);
  assert.equal(chronoRes.isCompatible, false);
  assert.equal(chronoRes.breakdown.time.status, 'conflict');

  // 2. Geographical conflict (Hyderabad vs New Delhi, ~1250km apart)
  const lostHyd = makeCase();
  const foundDelhi = makeCase({
    id: 'case-found-geo',
    type: 'found',
    ownerId: 'user-found',
    state: 'Delhi (NCT)',
    city: 'New Delhi',
    locationName: 'Delhi University North Campus',
    latitude: 28.6892,
    longitude: 77.2116,
    eventTimestamp: '2026-12-09T06:00:00.000Z',
    eventTimeStartUtc: '2026-12-09T06:00:00.000Z',
    eventTimeEndUtc: '2026-12-09T06:00:00.000Z',
  });
  const geoRes = computeDeterministicMatch(lostHyd, foundDelhi);
  assert.equal(geoRes.isCompatible, false);
  assert.equal(geoRes.breakdown.location.status, 'conflict');

  // 3. Category conflict (Camera vs Watch even at same GPS & time)
  const foundWatchSamePlace = makeCase({
    id: 'case-found-cat',
    type: 'found',
    ownerId: 'user-found',
    title: 'Field Watch',
    category: 'Watches & Jewelry',
    forensicProfile: {
      category: 'Watches & Jewelry',
      brandModel: 'Field Watch',
      primaryColor: 'Olive',
      secondaryColor: 'Steel',
      shape: 'Round',
      material: 'Steel',
      scratches: [],
      stickers: [],
      damage: [],
      distinctiveMarks: [],
      confidenceNotes: '',
    },
    eventTimestamp: '2026-12-09T05:00:00.000Z',
    eventTimeStartUtc: '2026-12-09T05:00:00.000Z',
    eventTimeEndUtc: '2026-12-09T05:00:00.000Z',
  });
  const catRes = computeDeterministicMatch(lostHyd, foundWatchSamePlace);
  assert.equal(catRes.isCompatible, false);
});

test('Successful 5-stage scan, duplicate scan lock, and duplicate notification prevention', async () => {
  const lost = makeCase();
  const found = makeCase({
    id: 'case-found-match',
    caseNumber: 'TR-2026-3003',
    type: 'found',
    ownerId: 'user-found',
    eventTimestamp: '2026-12-09T06:00:00.000Z',
    eventTimeStartUtc: '2026-12-09T06:00:00.000Z',
    eventTimeEndUtc: '2026-12-09T06:00:00.000Z',
  });

  const stagesSeen: ScanStage[] = [];
  const storedMatches = new Map<string, ForensicMatch>();
  const notificationsCreated: Array<Omit<BureauNotification, 'id' | 'createdAt'>> = [];
  const lockSet = new Set<string>();

  const deps = {
    activeLockSet: lockSet,
    fetchBureauCasesFn: async () => [lost, found],
    compareFetchFn: async () => {
      const result = computeDeterministicMatch(lost, found, {
        visualAlignment: 0.9,
        matchingMarkNotes: ['Top-plate brass wear aligns'],
      });
      return new Response(
        JSON.stringify({
          ...result,
          analysisMode: 'ai_flash',
          analysisNotice: 'Analyzed with gemini-4-hydrogen.',
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    },
    saveMatchFn: async (m: Omit<ForensicMatch, 'id' | 'createdAt' | 'updatedAt'>) => {
      const id = `m-${m.lostCaseId}-${m.foundCaseId}`;
      const isNew = !storedMatches.has(id);
      const saved: ForensicMatch = { id, ...m };
      storedMatches.set(id, saved);
      return { match: saved, isNew };
    },
    createNotificationFn: async (n: Omit<BureauNotification, 'id' | 'createdAt'>) => {
      notificationsCreated.push(n);
    },
  };

  // Run first scan & concurrent second scan
  const [firstRun, concurrentRun] = await Promise.all([
    runMatchingScan({
      targetCase: lost,
      currentUserId: lost.ownerId,
      notifyRecipient: 'both',
      onProgress: (p) => stagesSeen.push(p.stage),
      deps,
    }),
    runMatchingScan({
      targetCase: lost,
      currentUserId: lost.ownerId,
      notifyRecipient: 'both',
      deps,
    }),
  ]);

  assert.equal(concurrentRun.savedMatches.length, 0);
  assert.match(concurrentRun.summary.notice, /already in progress/i);

  assert.ok(stagesSeen.includes('Retrieving candidate cases'));
  assert.ok(stagesSeen.includes('Comparing available evidence'));
  assert.ok(stagesSeen.includes('Calculating compatibility'));
  assert.ok(stagesSeen.includes('Saving potential matches'));
  assert.equal(stagesSeen[stagesSeen.length - 1], 'Investigation complete');

  assert.equal(firstRun.summary.matchesFound, 1);
  assert.equal(firstRun.summary.newMatchesSaved, 1);
  assert.equal(notificationsCreated.length, 2); // One for lostOwner, one for foundOwner
  assert.equal(lockSet.has(lost.id), false);

  // Re-run scan manually -> refreshes candidate match without creating duplicate matches or duplicate notifications
  const rerun = await runMatchingScan({
    targetCase: lost,
    currentUserId: lost.ownerId,
    notifyRecipient: 'both',
    deps,
  });
  assert.equal(rerun.summary.matchesFound, 1);
  assert.equal(rerun.summary.newMatchesSaved, 0);
  assert.equal(storedMatches.size, 1);
  assert.equal(notificationsCreated.length, 2);
});

test('Empty candidate list finishes cleanly with 0 matches and no stuck state', async () => {
  const lost = makeCase();
  const stages: ScanStage[] = [];
  const lockSet = new Set<string>();

  const res = await runMatchingScan({
    targetCase: lost,
    currentUserId: lost.ownerId,
    onProgress: (p) => stages.push(p.stage),
    deps: {
      activeLockSet: lockSet,
      fetchBureauCasesFn: async () => [lost],
    },
  });

  assert.equal(res.summary.matchesFound, 0);
  assert.equal(res.summary.error, undefined);
  assert.match(res.summary.notice, /No compatible matches found/i);
  assert.equal(stages[stages.length - 1], 'Investigation complete');
  assert.equal(lockSet.has(lost.id), false);
});

test('Firestore permission failure resets active lock cleanly and returns error summary', async () => {
  const lost = makeCase();
  const lockSet = new Set<string>();

  const res = await runMatchingScan({
    targetCase: lost,
    currentUserId: lost.ownerId,
    deps: {
      activeLockSet: lockSet,
      fetchBureauCasesFn: async () => {
        throw new Error('Missing or insufficient permissions (permission-denied)');
      },
    },
  });

  assert.equal(lockSet.has(lost.id), false);
  assert.ok(res.summary.error);
  assert.match(res.summary.error, /permission-denied/i);
});

test('Indian place alias normalization aligns Kadapa / Y.S.R. Kadapa / Cuddapah and renames', async () => {
  const geo = await import('../src/lib/indianGeoTime.ts');
  const scoring = await import('../src/lib/forensicScoring.ts');

  assert.equal(geo.normalizeIndianPlaceName('Kadapa'), 'kadapa');
  assert.equal(geo.normalizeIndianPlaceName('Y.S.R. Kadapa'), 'kadapa');
  assert.equal(geo.normalizeIndianPlaceName('YSR Kadapa District'), 'kadapa');
  assert.equal(geo.normalizeIndianPlaceName('Cuddapah'), 'kadapa');
  assert.equal(geo.areIndianLocationsEquivalent('Kadapa', 'Y.S.R. Kadapa'), true);
  assert.equal(geo.areIndianLocationsEquivalent('Bengaluru Urban', 'Bangalore'), true);
  assert.equal(geo.areIndianLocationsEquivalent('Prayagraj', 'Allahabad'), true);

  assert.equal(
    geo.matchesIndianPlaceQuery('kadapa', ['Y.S.R. Kadapa', 'Andhra Pradesh']),
    true
  );
  assert.equal(
    geo.matchesIndianPlaceQuery('Y.S.R. Kadapa', ['Kadapa Railway Station']),
    true
  );

  // formatIndianLocationLine should avoid redundant "Kadapa, Y.S.R. Kadapa Dist."
  const formatted = geo.formatIndianLocationLine({
    city: 'Kadapa',
    district: 'Y.S.R. Kadapa',
    state: 'Andhra Pradesh',
    pinCode: '516001',
  });
  assert.equal(formatted, 'Kadapa, Andhra Pradesh – 516001');

  // Lost in Kadapa vs Found in Y.S.R. Kadapa (different GPS-less city/district format) must align with zero city conflict
  const lostKadapa = makeCase({
    state: 'Andhra Pradesh',
    district: 'Y.S.R. Kadapa',
    city: 'Kadapa',
    locality: 'Seven Roads Circle',
    landmark: 'APS RTC Bus Stand',
    pinCode: '516001',
    locationName: 'Seven Roads Circle, Kadapa, Andhra Pradesh – 516001',
    hasCoordinates: false,
    latitude: 0,
    longitude: 0,
  });
  const foundYsr = makeCase({
    id: 'case-found-ysr',
    type: 'found',
    ownerId: 'user-finder-kadapa',
    state: 'Andhra Pradesh',
    district: 'Y.S.R. Kadapa',
    city: 'Y.S.R. Kadapa',
    locality: 'Kadapa Junction',
    landmark: 'Main Gate',
    pinCode: '516001',
    locationName: 'Kadapa Junction, Y.S.R. Kadapa, Andhra Pradesh – 516001',
    hasCoordinates: false,
    latitude: 0,
    longitude: 0,
    eventTimestamp: '2026-12-09T06:00:00.000Z',
    eventTimeStartUtc: '2026-12-09T06:00:00.000Z',
    eventTimeEndUtc: '2026-12-09T06:00:00.000Z',
  });

  const geoAligned = scoring.computeDeterministicMatch(lostKadapa, foundYsr);
  assert.equal(geoAligned.isCompatible, true);
  assert.equal(
    geoAligned.conflictingCharacteristics.some((c) => /city mismatch/i.test(c)),
    false
  );
  assert.ok(geoAligned.breakdown.location.score >= 12);
});

test('Agent 3 Vault match anchors on acquisition date so pre-existing Found items are not rejected chronologically', async () => {
  const { matchVaultItemAgainstFoundCases } = await import('../src/lib/forensicScoring.ts');

  const preRegisteredCamera = {
    name: 'Vintage 35mm Rangefinder Camera',
    category: 'Camera & Optics',
    brandModel: 'Classic 35mm Rangefinder',
    purchaseDate: '2025-05-10',
    distinctiveMarks: [{ label: 'Double-rivet cognac leather strap', locationOnItem: 'Side lug' }],
    imageGallery: ['/src/assets/images/evidence_leather_camera_1796879184510.jpg'],
    visualCharacteristics: {
      category: 'Camera & Optics',
      brandModel: 'Classic 35mm Rangefinder',
      primaryColor: 'Silver',
      secondaryColor: 'Black / Cognac',
      shape: 'Rectangular camera body',
      material: 'Brushed metal and leather',
      scratches: ['Brass scuff on top-left corner plate'],
      stickers: [],
      damage: ['Light wear on leather strap'],
      distinctiveMarks: ['Double-rivet cognac leather strap'],
      confidenceNotes: 'Pre-registered passport',
    },
  };

  // Found 6 months ago (would have failed if pseudoLost used new Date().toISOString())
  const olderFound = makeCase({
    id: 'case-found-old',
    caseNumber: 'TR-2026-2901',
    type: 'found',
    ownerId: 'user-finder-hyd',
    eventTimestamp: '2026-06-01T06:00:00.000Z',
    eventTimeStartUtc: '2026-06-01T06:00:00.000Z',
    eventTimeEndUtc: '2026-06-01T06:00:00.000Z',
  });

  const hits = matchVaultItemAgainstFoundCases(preRegisteredCamera, [olderFound], 25);
  assert.equal(hits.length, 1);
  assert.equal(hits[0].foundCase.id, 'case-found-old');
  assert.ok(hits[0].score >= 50);
});

test('Cross-account automatic matching delivers notifications to both separated user accounts', async () => {
  const userALost = makeCase({ id: 'lost-user-a', ownerId: 'account-A', caseNumber: 'TR-A-01' });
  const userBFound = makeCase({
    id: 'found-user-b',
    ownerId: 'account-B',
    type: 'found',
    caseNumber: 'TR-B-02',
    eventTimestamp: '2026-12-09T06:30:00.000Z',
    eventTimeStartUtc: '2026-12-09T06:30:00.000Z',
    eventTimeEndUtc: '2026-12-09T06:30:00.000Z',
  });

  const delivered: Array<Omit<BureauNotification, 'id' | 'createdAt'>> = [];

  await runMatchingScan({
    targetCase: userBFound,
    currentUserId: 'account-B',
    notifyRecipient: 'both',
    deps: {
      activeLockSet: new Set(),
      fetchBureauCasesFn: async () => [userALost, userBFound],
      compareFetchFn: async () =>
        new Response(
          JSON.stringify({
            ...computeDeterministicMatch(userALost, userBFound),
            analysisMode: 'deterministic_limited',
          }),
          { status: 200 }
        ),
      saveMatchFn: async (m) => ({
        match: { id: 'match-ab-1', ...m },
        isNew: true,
      }),
      createNotificationFn: async (n) => {
        delivered.push(n);
      },
    },
  });

  const recipientIds = delivered.map((n) => n.userId).sort();
  assert.deepEqual(recipientIds, ['account-A', 'account-B']);
  const notifA = delivered.find((n) => n.userId === 'account-A')!;
  const notifB = delivered.find((n) => n.userId === 'account-B')!;
  assert.equal(notifA.relatedCaseId, 'lost-user-a');
  assert.equal(notifB.relatedCaseId, 'found-user-b');
});
