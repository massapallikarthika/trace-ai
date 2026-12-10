import express from 'express';
import {
  createRequireFirebaseAuth,
  type AuthedRequest,
  type VerifyIdTokenFn,
} from './authMiddleware.ts';
import { formatGeminiError, type GenerateContentFn } from './forensicEngine.ts';
import {
  approveVerificationAndIssueCode,
  confirmHandoverWithRecoveryCode,
  evaluateClaimantAnswers,
  fetchClaimantRecoveryCode,
  generateEvidenceGroundedChallenge,
  SecurityHttpError,
  VerificationSecurityStore,
} from './verificationSecurity.ts';

export interface VerificationRouterOptions {
  sealKey: Buffer;
  hmacKey: Buffer;
  store: VerificationSecurityStore;
  verifyIdTokenFn?: VerifyIdTokenFn;
  getOptionalGenerateContent: () => GenerateContentFn | undefined;
  timeoutMs?: number;
  nowFn?: () => number;
}

export function createVerificationRouter(opts: VerificationRouterOptions) {
  const router = express.Router();
  const requireAuth = createRequireFirebaseAuth(opts.verifyIdTokenFn);

  const handleError = (err: unknown, res: express.Response) => {
    if (err instanceof SecurityHttpError) {
      res.status(err.status).json({
        error: err.message,
        code: err.code,
        ...(err.details || {}),
      });
      return;
    }
    const formatted = formatGeminiError(err);
    res.status(formatted.status).json({ error: formatted.message });
  };

  // Generate evidence-grounded verification challenge (Finder or Designated Reviewer ONLY)
  router.post('/generate-challenge', requireAuth, async (req: AuthedRequest, res) => {
    try {
      const result = await generateEvidenceGroundedChallenge(
        req.authUser!,
        req.body ?? {},
        {
          sealKey: opts.sealKey,
          store: opts.store,
          generateContent: opts.getOptionalGenerateContent(),
          timeoutMs: opts.timeoutMs,
          nowFn: opts.nowFn,
        }
      );
      res.json(result);
    } catch (err) {
      handleError(err, res);
    }
  });

  // Evaluate claimant answers strictly against confirmed clues (Claimant ONLY, max 3 attempts)
  router.post('/evaluate', requireAuth, async (req: AuthedRequest, res) => {
    try {
      const result = await evaluateClaimantAnswers(
        req.authUser!,
        req.body ?? {},
        {
          sealKey: opts.sealKey,
          store: opts.store,
          generateContent: opts.getOptionalGenerateContent(),
          timeoutMs: opts.timeoutMs,
          nowFn: opts.nowFn,
        }
      );
      res.json(result);
    } catch (err) {
      handleError(err, res);
    }
  });

  // Approve ownership & issue cryptographically random single-use 15-minute recovery code
  router.post('/approve', requireAuth, (req: AuthedRequest, res) => {
    try {
      const result = approveVerificationAndIssueCode(req.authUser!, req.body ?? {}, {
        sealKey: opts.sealKey,
        hmacKey: opts.hmacKey,
        store: opts.store,
        nowFn: opts.nowFn,
      });
      res.json(result);
    } catch (err) {
      handleError(err, res);
    }
  });

  // Claimant-only retrieval of active 15-minute recovery code for physical handover
  router.get('/claimant-code', requireAuth, (req: AuthedRequest, res) => {
    try {
      const matchId = String(req.query.matchId || '').trim();
      if (!matchId) {
        res.status(400).json({ error: 'matchId query parameter is required.' });
        return;
      }
      const result = fetchClaimantRecoveryCode(req.authUser!, matchId, {
        sealKey: opts.sealKey,
        store: opts.store,
        nowFn: opts.nowFn,
      });
      res.json(result);
    } catch (err) {
      handleError(err, res);
    }
  });

  // Handover confirmation using single-use code (Finder or Designated Reviewer ONLY)
  router.post('/confirm-handover', requireAuth, (req: AuthedRequest, res) => {
    try {
      const result = confirmHandoverWithRecoveryCode(req.authUser!, req.body ?? {}, {
        sealKey: opts.sealKey,
        hmacKey: opts.hmacKey,
        store: opts.store,
        nowFn: opts.nowFn,
      });
      res.json(result);
    } catch (err) {
      handleError(err, res);
    }
  });

  // Legacy unauthenticated code issuance route explicitly disabled (fail closed)
  router.post('/issue-recovery-code', requireAuth, (_req, res) => {
    res.status(403).json({
      error:
        'Unverified recovery code issuance is disabled. Complete authorized verification and call /api/agents/verify/approve.',
      code: 'LEGACY_ENDPOINT_DISABLED',
    });
  });

  return router;
}
