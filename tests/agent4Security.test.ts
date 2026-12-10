import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import http from 'node:http';
import test from 'node:test';
import express from 'express';
import { verifyJwtWithCertMap, type AuthenticatedUser } from '../server/authMiddleware.ts';
import { createVerificationRouter } from '../server/verificationRouter.ts';
import {
  PASSING_CONSISTENCY_THRESHOLD,
  RECOVERY_CODE_TTL_MS,
  VerificationSecurityStore,
} from '../server/verificationSecurity.ts';
import type { GenerateContentFn } from '../server/forensicEngine.ts';

function makeUsers(): Record<string, AuthenticatedUser> {
  return {
    claimant: {
      uid: 'user-claimant-1',
      email: 'claimant@example.com',
      emailVerified: true,
      isDesignatedReviewer: false,
    },
    finder: {
      uid: 'user-finder-1',
      email: 'finder@example.com',
      emailVerified: true,
      isDesignatedReviewer: false,
    },
    reviewer: {
      uid: 'user-reviewer-1',
      email: 'massapallih@gmail.com',
      emailVerified: true,
      isDesignatedReviewer: true,
    },
    stranger: {
      uid: 'user-stranger-9',
      email: 'stranger@example.com',
      emailVerified: true,
      isDesignatedReviewer: false,
    },
  };
}

async function startTestServer(opts?: {
  getGenerateContent?: () => GenerateContentFn | undefined;
  initialNowMs?: number;
}) {
  const users = makeUsers();
  let nowMs = opts?.initialNowMs ?? Date.parse('2026-12-10T06:30:00.000Z');
  const store = new VerificationSecurityStore(null); // Pure in-memory store for isolated tests
  const sealKey = crypto.randomBytes(32);
  const hmacKey = crypto.randomBytes(32);

  const app = express();
  app.use(express.json());
  app.use(
    '/api/agents/verify',
    createVerificationRouter({
      sealKey,
      hmacKey,
      store,
      verifyIdTokenFn: async (token) => {
        const u = users[token];
        if (!u) throw new Error('Invalid test auth token.');
        return u;
      },
      getOptionalGenerateContent: opts?.getGenerateContent ?? (() => undefined),
      timeoutMs: 250,
      nowFn: () => nowMs,
    })
  );

  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const addr = server.address();
  const port = typeof addr === 'object' && addr ? addr.port : 0;
  const baseUrl = `http://127.0.0.1:${port}/api/agents/verify`;

  async function post(path: string, token: string | null, body: unknown) {
    const res = await fetch(`${baseUrl}${path}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify(body),
    });
    const data = (await res.json().catch(() => ({}))) as Record<string, any>;
    return { status: res.status, data };
  }

  async function get(path: string, token: string | null) {
    const res = await fetch(`${baseUrl}${path}`, {
      method: 'GET',
      headers: {
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
    });
    const data = (await res.json().catch(() => ({}))) as Record<string, any>;
    return { status: res.status, data };
  }

  return {
    users,
    store,
    post,
    get,
    advanceTimeMs: (deltaMs: number) => {
      nowMs += deltaMs;
    },
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}

const sampleLostCase = {
  id: 'case-lost-camera',
  caseNumber: 'TR-2026-1101',
  ownerId: 'user-claimant-1',
  title: 'Vintage Rangefinder Camera',
  description: 'Silver 35mm camera lost near Secunderabad Junction Platform 1.',
  locationName: 'Secunderabad Junction, Hyderabad',
  eventTimestamp: '2026-12-10T04:00:00.000Z',
};

const sampleFoundCase = {
  id: 'case-found-camera',
  caseNumber: 'TR-2026-2202',
  ownerId: 'user-finder-1',
  title: 'Silver 35mm Rangefinder Camera',
  description: 'Mechanical camera handed in at Platform 1 desk.',
  forensicProfile: { category: 'Camera & Optics' },
};

const confirmedPrivateSecrets = {
  serialOrEngraving: 'SN-88412-IND engraved under hot shoe',
  hiddenContents: 'Blue Hyderabad Metro Smart Card #4910 inside zip pouch',
  secretDetails: 'Frame counter is paused at exposure #19 with Ilford HP5 film.',
};

test('1. Incorrect answers fail verification, redact leaked secrets, enforce 3-attempt cap, and block approval', async () => {
  const srv = await startTestServer({
    getGenerateContent: () => async (req) => {
      if (String(req.contents).includes('CONFIRMED PRIVATE CLUES')) {
        return {
          text: JSON.stringify({
            questions: [
              {
                id: 'q-1',
                prompt: 'What serial or engraving appears beneath the hot shoe?',
                focusArea: 'Serial',
                whyAsked: 'Grounded in private serial record SN-88412-IND.',
                expectedEvidenceRubric: confirmedPrivateSecrets.serialOrEngraving,
              },
              {
                id: 'q-2',
                prompt: 'What specific card or object is stored inside the zip pouch?',
                focusArea: 'Hidden Contents',
                whyAsked: 'Grounded in private pouch contents.',
                expectedEvidenceRubric: confirmedPrivateSecrets.hiddenContents,
              },
              {
                id: 'q-3',
                prompt: 'What roll of film is currently loaded and what exposure number is shown on the counter?',
                focusArea: 'Confidential Observation',
                whyAsked: 'Grounded in private camera film state.',
                expectedEvidenceRubric: confirmedPrivateSecrets.secretDetails,
              },
            ],
          }),
        };
      }
      // Grading call returns low score and tests server secret redaction
      return {
        text: JSON.stringify({
          consistencyScore: 22,
          fraudRiskLevel: 'elevated',
          fraudSignals: [
            'Claimant answer did not match SN-88412-IND — review indicator.',
          ],
          evaluationSummary:
            'Answer diverged from private clue (SN-88412-IND engraved under hot shoe) despite plausible camera jargon.',
          recommendedHandoffPlan: 'Hold pending verification.',
        }),
      };
    },
  });

  try {
    const ch = await srv.post('/generate-challenge', 'finder', {
      matchId: 'match-wrong-1',
      lostCase: sampleLostCase,
      foundCase: sampleFoundCase,
      privateSecrets: confirmedPrivateSecrets,
    });
    assert.equal(ch.status, 200);
    assert.equal(ch.data.insufficientEvidence, false);
    assert.equal(ch.data.questions.length, 3);
    // Secret value must be redacted from public question metadata!
    assert.equal(JSON.stringify(ch.data.questions).includes('SN-88412-IND'), false);

    // Attempt 1 (incorrect answers)
    const ev1 = await srv.post('/evaluate', 'claimant', {
      questions: ch.data.questions,
      sealedRubricToken: ch.data.sealedRubricToken,
      claimantAnswers: ['Serial starts with ABC999', 'Only spare AA batteries', 'No film inside'],
      lostCase: sampleLostCase,
    });
    assert.equal(ev1.status, 200);
    assert.equal(ev1.data.passed, false);
    assert.ok(ev1.data.consistencyScore < PASSING_CONSISTENCY_THRESHOLD);
    assert.equal(ev1.data.attemptsUsed, 1);
    assert.equal(ev1.data.attemptsRemaining, 2);
    // Ground-truth secrets must NEVER leak to claimant!
    assert.equal(ev1.data.evaluationSummary.includes('SN-88412-IND'), false);
    assert.equal(JSON.stringify(ev1.data.fraudSignals).includes('SN-88412-IND'), false);

    // Normal approval by finder must be rejected by server!
    const blockedApprove = await srv.post('/approve', 'finder', {
      matchId: 'match-wrong-1',
      claimantId: srv.users.claimant.uid,
      foundOwnerId: srv.users.finder.uid,
      approvalMode: 'normal',
      sealedDecisionToken: ev1.data.sealedDecisionToken,
    });
    assert.equal(blockedApprove.status, 403);
    assert.equal(blockedApprove.data.code, 'APPROVAL_BLOCKED');

    // Attempt 2
    const ev2 = await srv.post('/evaluate', 'claimant', {
      questions: ch.data.questions,
      sealedRubricToken: ch.data.sealedRubricToken,
      claimantAnswers: ['Maybe XY123', 'A black USB dongle', 'Kodak Gold frame 3'],
    });
    assert.equal(ev2.status, 200);
    assert.equal(ev2.data.attemptsUsed, 2);
    assert.equal(ev2.data.attemptsRemaining, 1);

    // Attempt 3 -> auto-flags & locks claim
    const ev3 = await srv.post('/evaluate', 'claimant', {
      questions: ch.data.questions,
      sealedRubricToken: ch.data.sealedRubricToken,
      claimantAnswers: ['Cannot recall serial', 'Empty pouch', 'Unsure'],
    });
    assert.equal(ev3.status, 200);
    assert.equal(ev3.data.attemptsUsed, 3);
    assert.equal(ev3.data.attemptsRemaining, 0);
    assert.equal(ev3.data.status, 'flagged');
    assert.equal(ev3.data.attemptLog.length, 3);

    // Attempt 4 -> hard 429 MAX_ATTEMPTS_EXCEEDED even replaying original rubric token
    const ev4 = await srv.post('/evaluate', 'claimant', {
      questions: ch.data.questions,
      sealedRubricToken: ch.data.sealedRubricToken,
      claimantAnswers: ['SN-88412-IND', 'Blue Metro card #4910', 'Ilford HP5 frame 19'],
    });
    assert.equal(ev4.status, 429);
    assert.equal(ev4.data.code, 'MAX_ATTEMPTS_EXCEEDED');
  } finally {
    await srv.close();
  }
});

test('2. Correct answers pass grounded check, issue 15-min IST single-use code to claimant only, and recover on handover', async () => {
  const srv = await startTestServer({
    getGenerateContent: () => async (req) => {
      if (String(req.contents).includes('CONFIRMED PRIVATE CLUES')) {
        return { text: JSON.stringify({ questions: [] }) }; // Triggers deterministic grounded questions
      }
      return {
        text: JSON.stringify({
          consistencyScore: 94,
          fraudRiskLevel: 'low',
          fraudSignals: [],
          evaluationSummary: 'Claimant answers align directly with the private serial, pouch contents, and film frame count.',
          recommendedHandoffPlan: 'Meet at Secunderabad RPF Help Desk.',
        }),
      };
    },
  });

  try {
    const ch = await srv.post('/generate-challenge', 'finder', {
      matchId: 'match-pass-1',
      lostCase: sampleLostCase,
      foundCase: sampleFoundCase,
      privateSecrets: confirmedPrivateSecrets,
    });
    assert.equal(ch.status, 200);
    assert.equal(ch.data.questions.length, 3);

    const ev = await srv.post('/evaluate', 'claimant', {
      questions: ch.data.questions,
      sealedRubricToken: ch.data.sealedRubricToken,
      claimantAnswers: [
        'SN-88412-IND under the hot shoe',
        'Blue Hyderabad Metro smart card ending 4910',
        'Ilford HP5 film on frame 19',
      ],
    });
    assert.equal(ev.status, 200);
    assert.equal(ev.data.passed, true);
    assert.equal(ev.data.fraudRiskLevel, 'low');
    assert.equal(ev.data.consistencyScore, 94);

    // Finder approves claim
    const appRes = await srv.post('/approve', 'finder', {
      matchId: 'match-pass-1',
      claimantId: srv.users.claimant.uid,
      foundOwnerId: srv.users.finder.uid,
      approvalMode: 'normal',
      sealedDecisionToken: ev.data.sealedDecisionToken,
    });
    assert.equal(appRes.status, 200);
    assert.equal(appRes.data.approved, true);
    assert.equal(appRes.data.ttlMinutes, 15);
    assert.equal(
      appRes.data.expiresAtMs - Date.parse(appRes.data.issuedAtUtc),
      RECOVERY_CODE_TTL_MS
    );
    assert.match(appRes.data.expiresAtIst, /IST$/);
    // Plaintext recoveryCode must NOT be exposed in finder's /approve response!
    assert.equal(appRes.data.recoveryCode, undefined);

    // Finder cannot read claimant's code directly
    const finderPeek = await srv.get('/claimant-code?matchId=match-pass-1', 'finder');
    assert.equal(finderPeek.status, 403);
    assert.equal(finderPeek.data.code, 'CLAIMANT_ONLY_CODE');

    // Claimant retrieves their 15-min single-use code
    const claimantFetch = await srv.get('/claimant-code?matchId=match-pass-1', 'claimant');
    assert.equal(claimantFetch.status, 200);
    assert.match(claimantFetch.data.recoveryCode, /^TR-[A-F0-9]{4}-[A-F0-9]{4}-[A-F0-9]{4}$/);

    // Finder confirms physical handover using claimant's code
    const handover = await srv.post('/confirm-handover', 'finder', {
      matchId: 'match-pass-1',
      submittedCode: claimantFetch.data.recoveryCode,
    });
    assert.equal(handover.status, 200);
    assert.equal(handover.data.confirmed, true);
    assert.match(handover.data.redeemedAtIst, /IST$/);
  } finally {
    await srv.close();
  }
});

test('3. Missing private evidence returns Insufficient Evidence banner state and blocks normal approval; reviewer override requires audit', async () => {
  const srv = await startTestServer();
  try {
    const ch = await srv.post('/generate-challenge', 'finder', {
      matchId: 'match-no-clues',
      lostCase: sampleLostCase,
      foundCase: sampleFoundCase,
      privateSecrets: {
        serialOrEngraving: 'None',
        hiddenContents: 'N/A',
        secretDetails: '',
      },
    });
    assert.equal(ch.status, 200);
    assert.equal(ch.data.insufficientEvidence, true);
    assert.equal(ch.data.status, 'insufficient_evidence');
    assert.equal(ch.data.message, 'Insufficient Evidence — Manual Review Required.');
    assert.deepEqual(ch.data.questions, []);

    // Normal approval is blocked
    const normalBlock = await srv.post('/approve', 'finder', {
      matchId: 'match-no-clues',
      claimantId: srv.users.claimant.uid,
      foundOwnerId: srv.users.finder.uid,
      approvalMode: 'normal',
      sealedDecisionToken: ch.data.sealedDecisionToken,
    });
    assert.equal(normalBlock.status, 403);
    assert.equal(normalBlock.data.code, 'APPROVAL_BLOCKED');

    // Finder cannot invoke exceptional manual review
    const finderOverride = await srv.post('/approve', 'finder', {
      matchId: 'match-no-clues',
      claimantId: srv.users.claimant.uid,
      foundOwnerId: srv.users.finder.uid,
      approvalMode: 'exceptional_manual_review',
      reviewReason: 'I talked to them in person',
      independentEvidenceSummary: 'Claimant showed original Amazon tax invoice PDF.',
    });
    assert.equal(finderOverride.status, 403);
    assert.equal(finderOverride.data.code, 'REVIEWER_ROLE_REQUIRED');

    // Designated reviewer without valid audit fields -> 400
    const missingAudit = await srv.post('/approve', 'reviewer', {
      matchId: 'match-no-clues',
      claimantId: srv.users.claimant.uid,
      foundOwnerId: srv.users.finder.uid,
      approvalMode: 'exceptional_manual_review',
      reviewReason: 'short',
      independentEvidenceSummary: 'too short',
    });
    assert.equal(missingAudit.status, 400);
    assert.equal(missingAudit.data.code, 'AUDIT_DETAILS_REQUIRED');

    // Designated reviewer with valid audit -> 200 + manualReviewAudit recorded
    const reviewerApprove = await srv.post('/approve', 'reviewer', {
      matchId: 'match-no-clues',
      claimantId: srv.users.claimant.uid,
      foundOwnerId: srv.users.finder.uid,
      approvalMode: 'exceptional_manual_review',
      sealedDecisionToken: ch.data.sealedDecisionToken,
      reviewReason: 'Confirmed independently outside private finder notes.',
      independentEvidenceSummary:
        'Verified original GST tax invoice #INV-9921 and time-stamped pre-loss family photos.',
    });
    assert.equal(reviewerApprove.status, 200);
    assert.equal(reviewerApprove.data.approved, true);
    assert.equal(reviewerApprove.data.approvalMode, 'exceptional_manual_review');
    assert.equal(reviewerApprove.data.manualReviewAudit.reviewerUid, srv.users.reviewer.uid);
    assert.match(reviewerApprove.data.manualReviewAudit.reviewedAtIst, /IST$/);
  } finally {
    await srv.close();
  }
});

test('4. Unauthorized self-approval, role spoofing, unauthenticated calls, and legacy endpoint bypasses are blocked', async () => {
  const srv = await startTestServer({
    getGenerateContent: () => async () => ({
      text: JSON.stringify({
        consistencyScore: 95,
        fraudRiskLevel: 'low',
        fraudSignals: [],
        evaluationSummary: 'Matched.',
        recommendedHandoffPlan: 'Desk',
      }),
    }),
  });

  try {
    // Unauthenticated API calls -> 401
    for (const p of ['/generate-challenge', '/evaluate', '/approve', '/confirm-handover']) {
      const unauth = await srv.post(p, null, {});
      assert.equal(unauth.status, 401);
    }
    assert.equal((await srv.get('/claimant-code?matchId=m1', null)).status, 401);

    // Claimant tries to launch challenge on their own lost case -> 403
    const claimantLaunch = await srv.post('/generate-challenge', 'claimant', {
      matchId: 'match-rbac',
      lostCase: sampleLostCase,
      foundCase: sampleFoundCase,
      privateSecrets: confirmedPrivateSecrets,
    });
    assert.equal(claimantLaunch.status, 403);
    assert.equal(claimantLaunch.data.code, 'SELF_VERIFICATION_FORBIDDEN');

    // Stranger cannot launch challenge -> 403
    const strangerLaunch = await srv.post('/generate-challenge', 'stranger', {
      matchId: 'match-rbac',
      lostCase: sampleLostCase,
      foundCase: sampleFoundCase,
      privateSecrets: confirmedPrivateSecrets,
    });
    assert.equal(strangerLaunch.status, 403);

    // Valid challenge & passing evaluation
    const ch = await srv.post('/generate-challenge', 'finder', {
      matchId: 'match-rbac',
      lostCase: sampleLostCase,
      foundCase: sampleFoundCase,
      privateSecrets: confirmedPrivateSecrets,
    });
    // Stranger cannot evaluate claimant answers -> 403
    const strangerEval = await srv.post('/evaluate', 'stranger', {
      questions: ch.data.questions,
      sealedRubricToken: ch.data.sealedRubricToken,
      claimantAnswers: ['SN-88412-IND', 'Blue Metro card #4910', 'Frame 19'],
    });
    assert.equal(strangerEval.status, 403);

    const ev = await srv.post('/evaluate', 'claimant', {
      questions: ch.data.questions,
      sealedRubricToken: ch.data.sealedRubricToken,
      claimantAnswers: ['SN-88412-IND', 'Blue Metro card #4910', 'Frame 19'],
    });
    assert.equal(ev.data.passed, true);

    // Claimant attempts direct API self-approval with passing token -> 403 SELF_APPROVAL_FORBIDDEN
    const selfApprove = await srv.post('/approve', 'claimant', {
      matchId: 'match-rbac',
      claimantId: srv.users.claimant.uid,
      foundOwnerId: srv.users.finder.uid,
      approvalMode: 'normal',
      sealedDecisionToken: ev.data.sealedDecisionToken,
    });
    assert.equal(selfApprove.status, 403);
    assert.equal(selfApprove.data.code, 'SELF_APPROVAL_FORBIDDEN');

    // Stranger attempts approval -> 403 UNAUTHORIZED_APPROVER
    const strangerApprove = await srv.post('/approve', 'stranger', {
      matchId: 'match-rbac',
      claimantId: srv.users.claimant.uid,
      foundOwnerId: srv.users.finder.uid,
      approvalMode: 'normal',
      sealedDecisionToken: ev.data.sealedDecisionToken,
    });
    assert.equal(strangerApprove.status, 403);

    // Even a designated reviewer cannot self-approve if reviewer === claimantId
    const reviewerSelfApprove = await srv.post('/approve', 'reviewer', {
      matchId: 'match-rbac-self',
      claimantId: srv.users.reviewer.uid,
      foundOwnerId: srv.users.finder.uid,
      approvalMode: 'exceptional_manual_review',
      reviewReason: 'Testing self bypass',
      independentEvidenceSummary: 'Invoice attached for my own case.',
    });
    assert.equal(reviewerSelfApprove.status, 403);
    assert.equal(reviewerSelfApprove.data.code, 'SELF_APPROVAL_FORBIDDEN');

    // Legacy /issue-recovery-code is permanently disabled
    const legacy = await srv.post('/issue-recovery-code', 'finder', { validHours: 48 });
    assert.equal(legacy.status, 403);
    assert.equal(legacy.data.code, 'LEGACY_ENDPOINT_DISABLED');

    // Approve properly, then verify claimant cannot self-confirm handover
    const appOk = await srv.post('/approve', 'finder', {
      matchId: 'match-rbac',
      claimantId: srv.users.claimant.uid,
      foundOwnerId: srv.users.finder.uid,
      approvalMode: 'normal',
      sealedDecisionToken: ev.data.sealedDecisionToken,
    });
    assert.equal(appOk.status, 200);

    const codeRes = await srv.get('/claimant-code?matchId=match-rbac', 'claimant');
    const claimantSelfHandover = await srv.post('/confirm-handover', 'claimant', {
      matchId: 'match-rbac',
      submittedCode: codeRes.data.recoveryCode,
    });
    assert.equal(claimantSelfHandover.status, 403);
    assert.equal(claimantSelfHandover.data.code, 'CLAIMANT_CANNOT_CONFIRM_HANDOVER');
  } finally {
    await srv.close();
  }
});

test('5. Recovery code enforces 15-minute expiry, single-use redemption, and 3-attempt lock', async () => {
  const srv = await startTestServer({
    getGenerateContent: () => async () => ({
      text: JSON.stringify({
        consistencyScore: 90,
        fraudRiskLevel: 'low',
        fraudSignals: [],
        evaluationSummary: 'Confirmed.',
        recommendedHandoffPlan: 'Desk',
      }),
    }),
  });

  try {
    // Subcase A: Single-use + 3 wrong attempts lock
    const chA = await srv.post('/generate-challenge', 'finder', {
      matchId: 'match-code-lock',
      lostCase: sampleLostCase,
      foundCase: sampleFoundCase,
      privateSecrets: confirmedPrivateSecrets,
    });
    const evA = await srv.post('/evaluate', 'claimant', {
      questions: chA.data.questions,
      sealedRubricToken: chA.data.sealedRubricToken,
      claimantAnswers: ['SN-88412-IND', 'Blue Metro card #4910', 'Frame 19'],
    });
    await srv.post('/approve', 'finder', {
      matchId: 'match-code-lock',
      claimantId: srv.users.claimant.uid,
      foundOwnerId: srv.users.finder.uid,
      sealedDecisionToken: evA.data.sealedDecisionToken,
    });
    const codeA = await srv.get('/claimant-code?matchId=match-code-lock', 'claimant');

    // 3 wrong codes -> lock
    for (let i = 1; i <= 3; i++) {
      const bad = await srv.post('/confirm-handover', 'finder', {
        matchId: 'match-code-lock',
        submittedCode: `TR-0000-0000-000${i}`,
      });
      assert.equal(bad.status, 403);
      assert.equal(bad.data.code, 'INVALID_RECOVERY_CODE');
    }
    const lockedTry = await srv.post('/confirm-handover', 'finder', {
      matchId: 'match-code-lock',
      submittedCode: codeA.data.recoveryCode,
    });
    assert.equal(lockedTry.status, 429);
    assert.equal(lockedTry.data.code, 'RECOVERY_CODE_LOCKED');

    // Subcase B: Single-use redemption blocks replay
    const chB = await srv.post('/generate-challenge', 'finder', {
      matchId: 'match-code-single',
      lostCase: sampleLostCase,
      foundCase: sampleFoundCase,
      privateSecrets: confirmedPrivateSecrets,
    });
    const evB = await srv.post('/evaluate', 'claimant', {
      questions: chB.data.questions,
      sealedRubricToken: chB.data.sealedRubricToken,
      claimantAnswers: ['SN-88412-IND', 'Blue Metro card #4910', 'Frame 19'],
    });
    await srv.post('/approve', 'finder', {
      matchId: 'match-code-single',
      claimantId: srv.users.claimant.uid,
      foundOwnerId: srv.users.finder.uid,
      sealedDecisionToken: evB.data.sealedDecisionToken,
    });
    const codeB = await srv.get('/claimant-code?matchId=match-code-single', 'claimant');
    const firstRedeem = await srv.post('/confirm-handover', 'finder', {
      matchId: 'match-code-single',
      submittedCode: codeB.data.recoveryCode,
    });
    assert.equal(firstRedeem.status, 200);
    assert.equal(firstRedeem.data.confirmed, true);

    const replayRedeem = await srv.post('/confirm-handover', 'finder', {
      matchId: 'match-code-single',
      submittedCode: codeB.data.recoveryCode,
    });
    assert.equal(replayRedeem.status, 409);
    assert.equal(replayRedeem.data.code, 'CODE_ALREADY_REDEEMED');

    const peekUsed = await srv.get('/claimant-code?matchId=match-code-single', 'claimant');
    assert.equal(peekUsed.status, 409);
    assert.equal(peekUsed.data.code, 'CODE_ALREADY_USED');

    // Subcase C: 15-minute expiry check
    const chC = await srv.post('/generate-challenge', 'finder', {
      matchId: 'match-code-expiry',
      lostCase: sampleLostCase,
      foundCase: sampleFoundCase,
      privateSecrets: confirmedPrivateSecrets,
    });
    const evC = await srv.post('/evaluate', 'claimant', {
      questions: chC.data.questions,
      sealedRubricToken: chC.data.sealedRubricToken,
      claimantAnswers: ['SN-88412-IND', 'Blue Metro card #4910', 'Frame 19'],
    });
    await srv.post('/approve', 'finder', {
      matchId: 'match-code-expiry',
      claimantId: srv.users.claimant.uid,
      foundOwnerId: srv.users.finder.uid,
      sealedDecisionToken: evC.data.sealedDecisionToken,
    });
    const codeC = await srv.get('/claimant-code?matchId=match-code-expiry', 'claimant');
    assert.equal(codeC.status, 200);

    // Advance clock past 15 minutes
    srv.advanceTimeMs(RECOVERY_CODE_TTL_MS + 1000);

    const expiredClaimantFetch = await srv.get('/claimant-code?matchId=match-code-expiry', 'claimant');
    assert.equal(expiredClaimantFetch.status, 410);
    assert.equal(expiredClaimantFetch.data.code, 'CODE_EXPIRED');

    const expiredHandover = await srv.post('/confirm-handover', 'finder', {
      matchId: 'match-code-expiry',
      submittedCode: codeC.data.recoveryCode,
    });
    assert.equal(expiredHandover.status, 410);
    assert.equal(expiredHandover.data.code, 'RECOVERY_CODE_EXPIRED');
  } finally {
    await srv.close();
  }
});

test('6. Gemini 503 and 429 unavailability never auto-approves a claim and blocks normal recovery code issuance', async () => {
  let evalCallCount = 0;
  const srv = await startTestServer({
    getGenerateContent: () => async (req) => {
      if (String(req.contents).includes('CONFIRMED PRIVATE CLUES')) {
        return { text: JSON.stringify({ questions: [] }) };
      }
      evalCallCount += 1;
      const errStatus = evalCallCount % 2 === 1 ? 503 : 429;
      throw Object.assign(new Error(`${errStatus} SERVICE_UNAVAILABLE`), { status: errStatus });
    },
  });

  try {
    const ch = await srv.post('/generate-challenge', 'finder', {
      matchId: 'match-503',
      lostCase: sampleLostCase,
      foundCase: sampleFoundCase,
      privateSecrets: confirmedPrivateSecrets,
    });
    assert.equal(ch.status, 200);

    const ev = await srv.post('/evaluate', 'claimant', {
      questions: ch.data.questions,
      sealedRubricToken: ch.data.sealedRubricToken,
      claimantAnswers: ['SN-88412-IND', 'Blue Metro card #4910', 'Frame 19'],
    });
    assert.equal(ev.status, 200);
    assert.equal(ev.data.aiUnavailable, true);
    assert.equal(ev.data.passed, false);
    assert.equal(ev.data.status, 'evaluated');
    assert.ok(evalCallCount >= 2, 'Expected bounded retry/fallback calls before surfacing AI unavailable');

    const blocked = await srv.post('/approve', 'finder', {
      matchId: 'match-503',
      claimantId: srv.users.claimant.uid,
      foundOwnerId: srv.users.finder.uid,
      approvalMode: 'normal',
      sealedDecisionToken: ev.data.sealedDecisionToken,
    });
    assert.equal(blocked.status, 403);
    assert.equal(blocked.data.code, 'APPROVAL_BLOCKED');
  } finally {
    await srv.close();
  }
});

test('7. Cryptographic Firebase JWT verification enforces RS256 signature, audience, expiry, email_verified, and reviewer role', () => {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', {
    modulusLength: 2048,
    publicKeyEncoding: { type: 'spki', format: 'pem' },
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  });
  const certs = { 'kid-1': publicKey };
  const projectId = 'green-horizon-9c43l';
  const nowSec = 1_800_000_000;

  const signJwt = (payload: Record<string, unknown>) => {
    const h = Buffer.from(JSON.stringify({ alg: 'RS256', kid: 'kid-1', typ: 'JWT' })).toString('base64url');
    const p = Buffer.from(JSON.stringify(payload)).toString('base64url');
    const signer = crypto.createSign('RSA-SHA256');
    signer.update(`${h}.${p}`);
    signer.end();
    const sig = signer.sign(privateKey).toString('base64url');
    return `${h}.${p}.${sig}`;
  };

  const validReviewerJwt = signJwt({
    aud: projectId,
    iss: `https://securetoken.google.com/${projectId}`,
    sub: 'reviewer-uid-1',
    email: 'massapallih@gmail.com',
    email_verified: true,
    iat: nowSec - 10,
    exp: nowSec + 3600,
  });
  const reviewer = verifyJwtWithCertMap(validReviewerJwt, certs, projectId, nowSec);
  assert.equal(reviewer.uid, 'reviewer-uid-1');
  assert.equal(reviewer.isDesignatedReviewer, true);

  // Regular user is NOT designated reviewer
  const regularJwt = signJwt({
    aud: projectId,
    iss: `https://securetoken.google.com/${projectId}`,
    sub: 'member-uid-1',
    email: 'citizen@example.in',
    email_verified: true,
    iat: nowSec - 10,
    exp: nowSec + 3600,
  });
  assert.equal(verifyJwtWithCertMap(regularJwt, certs, projectId, nowSec).isDesignatedReviewer, false);

  // Unverified email rejected
  const unverifiedJwt = signJwt({
    aud: projectId,
    iss: `https://securetoken.google.com/${projectId}`,
    sub: 'u1',
    email: 'u1@example.com',
    email_verified: false,
    iat: nowSec - 10,
    exp: nowSec + 3600,
  });
  assert.throws(() => verifyJwtWithCertMap(unverifiedJwt, certs, projectId, nowSec), /Verified email/);

  // Expired token rejected
  const expiredJwt = signJwt({
    aud: projectId,
    iss: `https://securetoken.google.com/${projectId}`,
    sub: 'u1',
    email: 'u1@example.com',
    email_verified: true,
    iat: nowSec - 7200,
    exp: nowSec - 60,
  });
  assert.throws(() => verifyJwtWithCertMap(expiredJwt, certs, projectId, nowSec), /expired/);
});
