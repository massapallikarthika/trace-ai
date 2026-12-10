import { computeDeterministicMatch, type DeterministicMatchResult } from './forensicScoring.ts';
import type {
  AnalysisMode,
  BureauNotification,
  ForensicMatch,
  InvestigationCase,
  ScanProgressState,
  ScanSummary,
} from '../types.ts';

export const SCAN_REQUEST_TIMEOUT_MS = 32_000;
export const SCAN_OVERALL_DEADLINE_MS = 75_000;
export const MATCH_SCORE_THRESHOLD = 30;

interface ComparePayload extends DeterministicMatchResult {
  analysisMode?: AnalysisMode;
  analysisNotice?: string;
}

export interface RunMatchingScanDeps {
  fetchBureauCasesFn?: () => Promise<InvestigationCase[]>;
  compareFetchFn?: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;
  saveMatchFn?: (
    match: Omit<ForensicMatch, 'id' | 'createdAt' | 'updatedAt'>
  ) => Promise<{ match: ForensicMatch; isNew: boolean }>;
  createNotificationFn?: (input: Omit<BureauNotification, 'id' | 'createdAt'>) => Promise<void>;
  activeLockSet?: Set<string>;
  requestTimeoutMs?: number;
  overallDeadlineMs?: number;
  nowFn?: () => number;
}

const defaultActiveScans = new Set<string>();

export async function runWithAbortTimeout<T>(
  timeoutMs: number,
  fn: (signal: AbortSignal) => Promise<T>
): Promise<T> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      fn(controller.signal),
      new Promise<T>((_resolve, reject) => {
        timer = setTimeout(() => {
          controller.abort();
          reject(new Error(`Request timed out after ${timeoutMs}ms`));
        }, timeoutMs);
      }),
    ]);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

export async function runMatchingScan(params: {
  targetCase: InvestigationCase;
  currentUserId: string;
  existingMatches?: ForensicMatch[];
  existingNotifications?: BureauNotification[];
  notifyRecipient?: 'scanner' | 'counterparty' | 'both';
  onProgress?: (state: ScanProgressState) => void;
  deps?: RunMatchingScanDeps;
}): Promise<{ summary: ScanSummary; savedMatches: ForensicMatch[] }> {
  const {
    targetCase,
    currentUserId,
    existingNotifications = [],
    notifyRecipient = 'scanner',
    onProgress,
    deps = {},
  } = params;

  const lockSet = deps.activeLockSet || defaultActiveScans;
  if (lockSet.has(targetCase.id)) {
    return {
      summary: {
        caseId: targetCase.id,
        scannedCount: 0,
        matchesFound: 0,
        newMatchesSaved: 0,
        incompatibleSkipped: 0,
        usedLimitedAnalysis: false,
        notice: 'A match scan is already in progress for this dossier.',
      },
      savedMatches: [],
    };
  }

  lockSet.add(targetCase.id);

  const nowFn = deps.nowFn || Date.now;
  const overallDeadlineMs = deps.overallDeadlineMs ?? SCAN_OVERALL_DEADLINE_MS;
  const requestTimeoutMs = deps.requestTimeoutMs ?? SCAN_REQUEST_TIMEOUT_MS;
  const deadlineAtMs = nowFn() + overallDeadlineMs;

  const fetchCasesFn =
    deps.fetchBureauCasesFn || (async () => (await import('./bureauService.ts')).fetchBureauCases());
  const compareFetchFn = deps.compareFetchFn || fetch;
  const saveMatchFn =
    deps.saveMatchFn ||
    (async (m: Omit<ForensicMatch, 'id' | 'createdAt' | 'updatedAt'>) =>
      (await import('./bureauService.ts')).saveForensicMatch(m));
  const createNotificationFn =
    deps.createNotificationFn ||
    (async (n: Omit<BureauNotification, 'id' | 'createdAt'>) =>
      (await import('./bureauService.ts')).createBureauNotification(n));

  const savedMatches: ForensicMatch[] = [];
  let scannedCount = 0;
  let incompatibleSkipped = 0;
  let newMatchesSaved = 0;
  let usedLimitedAnalysis = false;
  let scanError: string | undefined;

  const existingNotifKeys = new Set(
    existingNotifications
      .filter((n) => n.relatedMatchId && n.userId)
      .map((n) => `${n.userId}:${n.relatedMatchId}`)
  );

  const emit = (
    stage: ScanProgressState['stage'],
    processed: number,
    total: number,
    detail?: string
  ) => {
    onProgress?.({
      caseId: targetCase.id,
      stage,
      processed,
      total,
      detail,
    });
  };

  try {
    // Stage 1: Retrieving candidate cases
    emit('Retrieving candidate cases', 0, 0, 'Querying active Indian Bureau dossiers...');
    const bureauCases = await fetchCasesFn();

    const oppositeType = targetCase.type === 'lost' ? 'found' : 'lost';
    const oppositeOpen = bureauCases.filter(
      (c) =>
        c.id !== targetCase.id &&
        c.type === oppositeType &&
        c.status !== 'recovered' &&
        c.status !== 'closed'
    );

    if (oppositeOpen.length === 0) {
      emit('Investigation complete', 0, 0, 'No open opposite-type dossiers exist yet.');
      return {
        summary: {
          caseId: targetCase.id,
          scannedCount: 0,
          matchesFound: 0,
          newMatchesSaved: 0,
          incompatibleSkipped: 0,
          usedLimitedAnalysis: false,
          notice: `No compatible matches found. There are currently no open ${oppositeType} dossiers in the Bureau.`,
        },
        savedMatches: [],
      };
    }

    // Pre-filter chronologically, geographically, and categorically incompatible dossiers deterministically
    const compatibleCandidates: InvestigationCase[] = [];
    for (const candidate of oppositeOpen) {
      const lostCase = targetCase.type === 'lost' ? targetCase : candidate;
      const foundCase = targetCase.type === 'found' ? targetCase : candidate;
      const preCheck = computeDeterministicMatch(lostCase, foundCase);
      if (!preCheck.isCompatible) {
        incompatibleSkipped++;
      } else {
        compatibleCandidates.push(candidate);
      }
    }

    const candidatesToCompare = compatibleCandidates.slice(0, 8);
    if (candidatesToCompare.length === 0) {
      emit(
        'Investigation complete',
        0,
        0,
        `Excluded ${incompatibleSkipped} chronologically, geographically, or categorically incompatible dossiers.`
      );
      return {
        summary: {
          caseId: targetCase.id,
          scannedCount: 0,
          matchesFound: 0,
          newMatchesSaved: 0,
          incompatibleSkipped,
          usedLimitedAnalysis: false,
          notice: `No compatible matches found. Evaluated ${oppositeOpen.length} ${oppositeType} record(s); ${incompatibleSkipped} excluded due to chronological, geographical, or category incompatibility.`,
        },
        savedMatches: [],
      };
    }

    // Stage 2 & 3: Comparing available evidence & Calculating compatibility
    const verifiedCandidates: Array<{
      candidate: InvestigationCase;
      lostCase: InvestigationCase;
      foundCase: InvestigationCase;
      scored: ComparePayload;
    }> = [];

    for (let idx = 0; idx < candidatesToCompare.length; idx++) {
      const remainingMs = deadlineAtMs - nowFn();
      if (remainingMs <= 300) {
        usedLimitedAnalysis = true;
        break;
      }

      const candidate = candidatesToCompare[idx];
      const lostCase = targetCase.type === 'lost' ? targetCase : candidate;
      const foundCase = targetCase.type === 'found' ? targetCase : candidate;

      emit(
        'Comparing available evidence',
        idx + 1,
        candidatesToCompare.length,
        `Inspecting ${candidate.caseNumber} (${idx + 1}/${candidatesToCompare.length})...`
      );
      scannedCount++;

      let scored: ComparePayload;
      try {
        const callTimeout = Math.max(200, Math.min(requestTimeoutMs, remainingMs));
        const res = await runWithAbortTimeout(callTimeout, (signal) =>
          compareFetchFn('/api/agents/forensic-compare', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              lostCase,
              foundCase,
              scanDeadlineAtMs: deadlineAtMs,
            }),
            signal,
          })
        );

        if (!res.ok) {
          throw new Error(`Compare HTTP ${res.status}`);
        }
        scored = (await res.json()) as ComparePayload;
      } catch {
        // Bounded client/network fallback to deterministic scoring (never hangs, never fabricates)
        const deterministic = computeDeterministicMatch(lostCase, foundCase);
        scored = {
          ...deterministic,
          analysisMode: 'deterministic_limited',
          analysisNotice:
            'Limited Non-AI Analysis: Evaluated deterministically from attributes, description, Indian location, chronology, and markings after AI request timeout/failure.',
        };
      }

      if (scored.analysisMode === 'deterministic_limited') {
        usedLimitedAnalysis = true;
      }

      emit(
        'Calculating compatibility',
        idx + 1,
        candidatesToCompare.length,
        `Verified compatibility & coverage for ${candidate.caseNumber}`
      );

      const isCompatible = scored.isCompatible !== false;
      if (!isCompatible) {
        incompatibleSkipped++;
        continue;
      }

      if (scored.overallScore >= MATCH_SCORE_THRESHOLD) {
        verifiedCandidates.push({ candidate, lostCase, foundCase, scored });
      }
    }

    // Stage 4: Saving potential matches
    if (verifiedCandidates.length > 0) {
      emit(
        'Saving potential matches',
        0,
        verifiedCandidates.length,
        `Saving ${verifiedCandidates.length} compatible match(es)...`
      );

      for (let i = 0; i < verifiedCandidates.length; i++) {
        const { candidate, lostCase, foundCase, scored } = verifiedCandidates[i];
        emit(
          'Saving potential matches',
          i + 1,
          verifiedCandidates.length,
          `Recording ${lostCase.caseNumber} ↔ ${foundCase.caseNumber}...`
        );

        const { match: savedMatch, isNew } = await saveMatchFn({
          lostCaseId: lostCase.id,
          foundCaseId: foundCase.id,
          lostOwnerId: lostCase.ownerId,
          foundOwnerId: foundCase.ownerId,
          participantIds: [lostCase.ownerId, foundCase.ownerId],
          overallScore: scored.overallScore,
          evidenceCoverage: scored.evidenceCoverage,
          breakdown: scored.breakdown,
          matchingCharacteristics: scored.matchingCharacteristics,
          conflictingCharacteristics: scored.conflictingCharacteristics,
          missingEvidence: scored.missingEvidence,
          recommendedAction: scored.recommendedAction,
          analysisMode: scored.analysisMode || 'ai_flash',
          analysisNotice: scored.analysisNotice,
          status: 'candidate',
        });

        savedMatches.push(savedMatch);
        if (isNew) {
          newMatchesSaved++;
          const targets = new Set<string>();
          if (notifyRecipient === 'scanner' || notifyRecipient === 'both') {
            targets.add(currentUserId);
          }
          if (notifyRecipient === 'counterparty' || notifyRecipient === 'both') {
            targets.add(candidate.ownerId);
          }

          for (const recipientId of targets) {
            const dedupeKey = `${recipientId}:${savedMatch.id}`;
            if (existingNotifKeys.has(dedupeKey)) continue;
            existingNotifKeys.add(dedupeKey);

            await createNotificationFn({
              userId: recipientId,
              actorId: currentUserId,
              title: `Potential match for ${
                recipientId === candidate.ownerId ? candidate.caseNumber : targetCase.caseNumber
              }`,
              message: `${lostCase.caseNumber} ↔ ${foundCase.caseNumber} scored ${scored.overallScore}/100 with ${scored.evidenceCoverage}% evidence coverage.${
                scored.analysisMode === 'deterministic_limited' ? ' (Limited Non-AI Analysis)' : ''
              }`,
              type: 'match_found',
              relatedCaseId: recipientId === candidate.ownerId ? candidate.id : targetCase.id,
              relatedMatchId: savedMatch.id,
              read: false,
            });
          }
        }
      }
    } else {
      emit('Saving potential matches', 0, 0, 'No compatible matches above threshold to save.');
    }

    // Stage 5: Investigation complete
    emit('Investigation complete', candidatesToCompare.length, candidatesToCompare.length, 'Scan finished.');

    let notice: string;
    if (savedMatches.length === 0) {
      notice = `No compatible matches found after scanning ${scannedCount} compatible candidate(s)${
        incompatibleSkipped > 0 ? ` (${incompatibleSkipped} rejected as incompatible)` : ''
      }.${usedLimitedAnalysis ? ' Ran under Limited Non-AI Analysis.' : ''}`;
    } else {
      notice = `Found ${savedMatches.length} potential match(es) (${newMatchesSaved} newly logged).${
        usedLimitedAnalysis
          ? ' Limited Non-AI Analysis was used because Gemini AI was temporarily unavailable.'
          : ''
      }`;
    }

    return {
      summary: {
        caseId: targetCase.id,
        scannedCount,
        matchesFound: savedMatches.length,
        newMatchesSaved,
        incompatibleSkipped,
        usedLimitedAnalysis,
        notice,
      },
      savedMatches,
    };
  } catch (err) {
    scanError = err instanceof Error ? err.message : 'Forensic scan failed unexpectedly.';
    emit('Investigation complete', scannedCount, scannedCount, scanError);
    return {
      summary: {
        caseId: targetCase.id,
        scannedCount,
        matchesFound: savedMatches.length,
        newMatchesSaved,
        incompatibleSkipped,
        usedLimitedAnalysis,
        notice: `Scan interrupted: ${scanError}`,
        error: scanError,
      },
      savedMatches,
    };
  } finally {
    lockSet.delete(targetCase.id);
  }
}
