import { useEffect, useState } from 'react';
import { Check, ShieldAlert, ShieldCheck } from 'lucide-react';
import {
  createBureauNotification,
  createVerificationChallenge,
  fetchCasePrivateSecret,
  getFirebaseAuthHeaders,
  isCurrentUserDesignatedReviewer,
  submitVerificationEvaluation,
  updateMatchStatus,
  updateOwnCaseStatus,
  updateVerificationDecision,
} from '../../lib/bureauService.ts';
import { DEFAULT_HANDOFF_PLAN } from '../../lib/caseConstants.ts';
import { formatIstDateTime } from '../../lib/indianGeoTime.ts';
import type {
  ForensicMatch,
  InvestigationCase,
  OwnershipVerification,
} from '../../types.ts';

interface Agent4VerificationPanelProps {
  match: ForensicMatch;
  lostCase: InvestigationCase;
  foundCase: InvestigationCase;
  activeVerification?: OwnershipVerification;
  currentUserId: string;
  onRefresh: () => Promise<void>;
}

export function Agent4VerificationPanel({
  match,
  lostCase,
  foundCase,
  activeVerification,
  currentUserId,
  onRefresh,
}: Agent4VerificationPanelProps) {
  const [answers, setAnswers] = useState<string[]>(['', '', '']);
  const [handoffPlan, setHandoffPlan] = useState(DEFAULT_HANDOFF_PLAN);
  const [claimantCode, setClaimantCode] = useState<{
    code: string;
    hint: string;
    expiresAtIst: string;
  } | null>(null);
  const [claimantCodeNote, setClaimantCodeNote] = useState('');
  const [submittedHandoverCode, setSubmittedHandoverCode] = useState('');
  const [manualReviewReason, setManualReviewReason] = useState('');
  const [manualEvidenceSummary, setManualEvidenceSummary] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (activeVerification?.handoffPlan) {
      setHandoffPlan(activeVerification.handoffPlan);
    }
    if (activeVerification?.questions?.length) {
      setAnswers((prev) => activeVerification.questions.map((_, idx) => prev[idx] || ''));
    }
  }, [activeVerification]);

  const isSameAccountMatch = match.lostOwnerId === match.foundOwnerId;
  const isLostClaimant = currentUserId === match.lostOwnerId;
  const isAuthorizedFinder = currentUserId === match.foundOwnerId && !isLostClaimant;
  const isDesignatedReviewer = isCurrentUserDesignatedReviewer() && !isLostClaimant;
  const canReviewOrApprove = isAuthorizedFinder || isDesignatedReviewer;

  const attemptsUsed = activeVerification?.attemptCount ?? 0;
  const maxAttempts = activeVerification?.maxAttempts ?? 3;
  const attemptsRemaining = Math.max(0, maxAttempts - attemptsUsed);

  const canClaimantAnswer = Boolean(
    activeVerification &&
      isLostClaimant &&
      !activeVerification.insufficientEvidence &&
      !activeVerification.verificationPassed &&
      activeVerification.status !== 'approved' &&
      activeVerification.status !== 'flagged' &&
      activeVerification.status !== 'recovered' &&
      activeVerification.questions.length > 0 &&
      attemptsUsed < maxAttempts &&
      (activeVerification.status === 'pending_claimant' || activeVerification.status === 'evaluated')
  );

  const normalApprovalEligible = Boolean(
    activeVerification &&
      canReviewOrApprove &&
      !isLostClaimant &&
      activeVerification.status === 'evaluated' &&
      activeVerification.verificationPassed === true &&
      !activeVerification.insufficientEvidence &&
      !activeVerification.aiUnavailable &&
      activeVerification.fraudRiskLevel !== 'high'
  );

  const handleLaunchChallenge = async () => {
    if (isLostClaimant || !canReviewOrApprove || isSameAccountMatch) {
      setError('Claimants cannot initiate verification challenges for their own claims.');
      return;
    }
    setError('');
    setBusy(true);
    try {
      let privateSecrets = null;
      if (currentUserId === foundCase.ownerId) {
        privateSecrets = await fetchCasePrivateSecret(foundCase.id);
      }

      const headers = await getFirebaseAuthHeaders();
      const res = await fetch('/api/agents/verify/generate-challenge', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          matchId: match.id,
          lostCase,
          foundCase,
          privateSecrets,
        }),
      });
      if (!res.ok) {
        const j = await res.json().catch(() => ({}));
        throw new Error(j.error || 'Could not generate verification challenge.');
      }
      const data = await res.json();

      if (data.insufficientEvidence) {
        await createVerificationChallenge({
          matchId: match.id,
          lostOwnerId: match.lostOwnerId,
          foundOwnerId: match.foundOwnerId,
          participantIds: match.participantIds,
          initiatorId: currentUserId,
          claimantId: match.lostOwnerId,
          questions: [],
          sealedRubricToken: '',
          sealedDecisionToken: data.sealedDecisionToken || '',
          claimantAnswers: [],
          fraudRiskLevel: 'pending',
          consistencyScore: 0,
          fraudSignals: [
            'No confirmed private finder clues or independently verified ownership evidence on record.',
          ],
          evaluationSummary: data.message || 'Insufficient Evidence — Manual Review Required.',
          handoffPlan: '',
          insufficientEvidence: true,
          verificationPassed: false,
          aiUnavailable: false,
          attemptCount: 0,
          maxAttempts: 3,
          attemptHistory: [],
          status: 'insufficient_evidence',
        });

        await updateMatchStatus(
          match.id,
          'verifying',
          'Insufficient Evidence — Manual Review Required. Normal ownership approval is disabled.'
        );
      } else {
        await createVerificationChallenge({
          matchId: match.id,
          lostOwnerId: match.lostOwnerId,
          foundOwnerId: match.foundOwnerId,
          participantIds: match.participantIds,
          initiatorId: currentUserId,
          claimantId: match.lostOwnerId,
          questions: data.questions,
          sealedRubricToken: data.sealedRubricToken,
          claimantAnswers: [],
          fraudRiskLevel: 'pending',
          consistencyScore: 0,
          fraudSignals: [],
          evaluationSummary: '',
          handoffPlan: '',
          insufficientEvidence: false,
          verificationPassed: false,
          aiUnavailable: false,
          attemptCount: 0,
          maxAttempts: data.maxAttempts || 3,
          attemptHistory: [],
          status: 'pending_claimant',
        });

        await updateMatchStatus(
          match.id,
          'verifying',
          'Evidence-grounded verification challenge issued. Awaiting claimant responses.'
        );

        await createBureauNotification({
          userId: match.lostOwnerId,
          actorId: currentUserId,
          title: `Ownership verification requested for ${lostCase.caseNumber}`,
          message:
            'Answer the evidence-grounded verification questions on the Investigation Board (up to 3 attempts).',
          type: 'verification_requested',
          relatedCaseId: lostCase.id,
          relatedMatchId: match.id,
          read: false,
        });
      }

      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to initiate verification.');
    } finally {
      setBusy(false);
    }
  };

  const handleSubmitAnswers = async () => {
    if (!activeVerification || !isLostClaimant) return;
    const trimmedAnswers = activeVerification.questions.map((_, idx) => (answers[idx] || '').trim());
    if (trimmedAnswers.length === 0 || trimmedAnswers.some((a) => !a)) {
      setError('Please answer all verification questions before submitting.');
      return;
    }
    setError('');
    setBusy(true);
    try {
      const headers = await getFirebaseAuthHeaders();
      const res = await fetch('/api/agents/verify/evaluate', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          questions: activeVerification.questions,
          sealedRubricToken: activeVerification.sealedRubricToken,
          claimantAnswers: trimmedAnswers,
          lostCase,
          foundCase,
        }),
      });
      if (!res.ok) {
        const j = await res.json().catch(() => ({}));
        throw new Error(j.error || 'Verification evaluation failed.');
      }
      const evalData = await res.json();
      await submitVerificationEvaluation(activeVerification.id, {
        claimantAnswers: trimmedAnswers,
        fraudRiskLevel: evalData.fraudRiskLevel,
        consistencyScore: evalData.consistencyScore,
        fraudSignals: evalData.fraudSignals || [],
        evaluationSummary: evalData.evaluationSummary,
        verificationPassed: Boolean(evalData.passed),
        aiUnavailable: Boolean(evalData.aiUnavailable),
        attemptCount: Number(evalData.attemptsUsed),
        attemptHistory: evalData.attemptLog || [],
        sealedDecisionToken: evalData.sealedDecisionToken,
        status: evalData.status,
      });

      if (activeVerification.foundOwnerId !== currentUserId) {
        await createBureauNotification({
          userId: activeVerification.foundOwnerId,
          actorId: currentUserId,
          title: evalData.aiUnavailable
            ? `Verification pending manual review (${lostCase.caseNumber})`
            : `Claimant attempt ${evalData.attemptsUsed}/3 recorded (${evalData.consistencyScore}/100)`,
          message: evalData.passed
            ? 'Claimant passed evidence-grounded screening. Review the Investigation Board to approve and issue a 15-minute recovery code.'
            : 'Claimant submission recorded with review indicators. Normal approval remains blocked unless verification criteria are met.',
          type: 'verification_result',
          relatedCaseId: foundCase.id,
          relatedMatchId: match.id,
          read: false,
        });
      }

      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to evaluate answers.');
    } finally {
      setBusy(false);
    }
  };

  const handleApproveClaim = async (approvalMode: 'normal' | 'exceptional_manual_review') => {
    if (!activeVerification || !canReviewOrApprove || isLostClaimant) return;
    if (approvalMode === 'exceptional_manual_review') {
      if (!isDesignatedReviewer) {
        setError('Exceptional manual review is restricted strictly to designated Bureau reviewers.');
        return;
      }
      if (manualReviewReason.trim().length < 8 || manualEvidenceSummary.trim().length < 15) {
        setError(
          'Exceptional manual review requires a documented reason (min 8 chars) and independently validated evidence summary (min 15 chars).'
        );
        return;
      }
    }

    setError('');
    setBusy(true);
    try {
      const headers = await getFirebaseAuthHeaders();
      const approveRes = await fetch('/api/agents/verify/approve', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          matchId: match.id,
          claimantId: activeVerification.claimantId,
          foundOwnerId: activeVerification.foundOwnerId,
          approvalMode,
          sealedDecisionToken: activeVerification.sealedDecisionToken,
          ...(approvalMode === 'exceptional_manual_review'
            ? {
                reviewReason: manualReviewReason.trim(),
                independentEvidenceSummary: manualEvidenceSummary.trim(),
              }
            : {}),
        }),
      });
      if (!approveRes.ok) {
        const j = await approveRes.json().catch(() => ({}));
        throw new Error(j.error || 'Approval blocked by security policy.');
      }
      const approveData = await approveRes.json();

      await updateVerificationDecision(activeVerification.id, 'approved', handoffPlan, {
        recoveryCodeHash: approveData.recoveryCodeHash,
        recoveryCodeHint: approveData.recoveryCodeHint,
        issuedAtUtc: approveData.issuedAtUtc,
        expiresAtMs: Number(approveData.expiresAtMs),
        ...(approveData.manualReviewAudit ? { manualReviewAudit: approveData.manualReviewAudit } : {}),
      });

      await updateMatchStatus(
        match.id,
        'verified',
        'Ownership approved. Single-use recovery code active for 15 minutes (IST) for physical handoff verification.'
      );

      await createBureauNotification({
        userId: activeVerification.claimantId,
        actorId: currentUserId,
        title: `15-Minute Recovery Code Ready (${lostCase.caseNumber})`,
        message: `Open the Investigation Board to reveal your single-use handoff code before ${approveData.expiresAtIst}.`,
        type: 'recovery_update',
        relatedCaseId: lostCase.id,
        relatedMatchId: match.id,
        read: false,
      });

      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to approve verification.');
    } finally {
      setBusy(false);
    }
  };

  const handleFlagClaim = async () => {
    if (!activeVerification || !canReviewOrApprove || isLostClaimant) return;
    setError('');
    setBusy(true);
    try {
      await updateVerificationDecision(activeVerification.id, 'flagged', handoffPlan);
      await updateMatchStatus(
        match.id,
        'rejected',
        'Claim flagged for review indicators and withheld from recovery release.'
      );
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to flag claim.');
    } finally {
      setBusy(false);
    }
  };

  const handleRevealClaimantCode = async () => {
    if (!isLostClaimant) return;
    setError('');
    setClaimantCodeNote('');
    setBusy(true);
    try {
      const headers = await getFirebaseAuthHeaders();
      const res = await fetch(
        `/api/agents/verify/claimant-code?matchId=${encodeURIComponent(match.id)}`,
        { headers }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setClaimantCode(null);
        setClaimantCodeNote(data.error || 'Could not retrieve active recovery code.');
        return;
      }
      setClaimantCode({
        code: data.recoveryCode,
        hint: data.recoveryCodeHint,
        expiresAtIst: data.expiresAtIst,
      });
    } catch (err) {
      setClaimantCodeNote(err instanceof Error ? err.message : 'Failed to fetch recovery code.');
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmHandover = async () => {
    if (!activeVerification || !canReviewOrApprove || isLostClaimant) return;
    if (!submittedHandoverCode.trim()) {
      setError('Enter the single-use recovery code presented by the claimant.');
      return;
    }
    setError('');
    setBusy(true);
    try {
      const headers = await getFirebaseAuthHeaders();
      const res = await fetch('/api/agents/verify/confirm-handover', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          matchId: match.id,
          submittedCode: submittedHandoverCode.trim(),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || 'Handover code confirmation failed.');
      }

      await updateVerificationDecision(
        activeVerification.id,
        'recovered',
        undefined,
        undefined,
        { handoverConfirmedAt: data.redeemedAtUtc }
      );
      await updateMatchStatus(
        match.id,
        'recovered',
        `Handover confirmed at ${data.redeemedAtIst} using single-use recovery code. Case recovered.`
      );
      if (foundCase.ownerId === currentUserId) {
        await updateOwnCaseStatus(foundCase.id, 'recovered');
      }
      setSubmittedHandoverCode('');
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to confirm handover.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="bg-white border border-[#D5D1C6] p-6 lg:p-8 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-[#D5D1C6]">
        <div>
          <p className="font-mono text-xs uppercase tracking-[0.18em] text-[#263A32] mb-1">
            Agent 4 · Ownership Verification &amp; Review Controls
          </p>
          <h2 className="font-serif text-2xl font-semibold">
            Evidence-Grounded Challenge &amp; Recovery Protocol
          </h2>
        </div>

        {!activeVerification && canReviewOrApprove && !isSameAccountMatch && !isLostClaimant && (
          <button
            type="button"
            onClick={handleLaunchChallenge}
            disabled={busy}
            className="px-5 py-2.5 bg-[#263A32] text-white text-xs font-semibold hover:bg-[#1a2923] disabled:opacity-50 cursor-pointer"
          >
            {busy ? 'Generating Sealed Challenge...' : 'Launch Verification Challenge'}
          </button>
        )}
      </div>

      {error && (
        <p role="alert" className="text-sm text-[#C4512D] border border-[#C4512D] bg-[#F5F2E9] px-4 py-2.5">
          {error}
        </p>
      )}

      {isSameAccountMatch && (
        <div className="border border-[#D5D1C6] bg-[#F5F2E9] p-4 text-xs font-mono text-[#22221F] space-y-1">
          <p className="uppercase text-[#C4512D] font-semibold">Self-Verification Restricted</p>
          <p className="text-[#66665D]">
            Both the lost and found reports belong to the same account. Claimants cannot launch challenges or approve their own claims—verification requires a separate finder account or an independent Bureau reviewer.
          </p>
        </div>
      )}

      {!activeVerification ? (
        <p className="text-sm text-[#66665D] leading-relaxed max-w-2xl">
          {isLostClaimant
            ? 'Awaiting verification challenge from the authorized finder or a designated Bureau reviewer. Claimants cannot self-issue or approve ownership challenges.'
            : 'Launching a verification challenge inspects confirmed private finder clues and verified ownership records to generate grounded questions. If no private clues exist, manual review is required.'}
        </p>
      ) : (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4 bg-[#F5F2E9] border border-[#D5D1C6] p-4 font-mono text-xs">
            <span>Challenge Status: {activeVerification.status.toUpperCase()}</span>
            <span className="tabular-nums">
              Attempts Used: <strong>{attemptsUsed} / {maxAttempts}</strong>
              {attemptsRemaining > 0 && !activeVerification.verificationPassed ? ` (${attemptsRemaining} remaining)` : ''}
            </span>
            <span>
              Review Level:{' '}
              <strong
                className={
                  activeVerification.fraudRiskLevel === 'high'
                    ? 'text-[#C4512D]'
                    : activeVerification.fraudRiskLevel === 'low'
                    ? 'text-[#263A32]'
                    : 'text-[#22221F]'
                }
              >
                {activeVerification.fraudRiskLevel.toUpperCase()}
              </strong>
            </span>
            {activeVerification.status !== 'pending_claimant' &&
              activeVerification.status !== 'insufficient_evidence' && (
                <span className="tabular-nums">
                  Clue Match Score: <strong>{activeVerification.consistencyScore}/100</strong>
                </span>
              )}
          </div>

          {(activeVerification.status === 'insufficient_evidence' || activeVerification.insufficientEvidence) && (
            <div className="border border-[#C4512D] bg-[#F5F2E9] p-5 space-y-2">
              <div className="flex items-center gap-2 font-mono text-xs uppercase text-[#C4512D] font-semibold">
                <ShieldAlert size={16} aria-hidden="true" />
                <span>Insufficient Evidence — Manual Review Required.</span>
              </div>
              <p className="text-sm text-[#22221F] leading-relaxed">
                No confirmed private clues or independently verified ownership evidence were supplied for this item. Automated question generation, normal ownership approval, and recovery code issuance are blocked.
              </p>
            </div>
          )}

          {activeVerification.questions.length > 0 && (
            <div className="space-y-4">
              {activeVerification.questions.map((q, idx) => {
                const inputId = `verify-answer-${q.id}`;
                return (
                  <div key={q.id} className="border border-[#D5D1C6] p-4 space-y-2">
                    <div className="flex items-center justify-between font-mono text-xs text-[#66665D]">
                      <span>Question 0{idx + 1} · {q.focusArea}</span>
                    </div>
                    <label htmlFor={inputId} className="block font-serif text-lg text-[#22221F]">
                      {q.prompt}
                    </label>
                    <p className="text-xs text-[#66665D]">Grounding: {q.whyAsked}</p>

                    {canClaimantAnswer ? (
                      <textarea
                        id={inputId}
                        rows={2}
                        value={answers[idx] || ''}
                        onChange={(e) => {
                          const next = [...answers];
                          next[idx] = e.target.value;
                          setAnswers(next);
                        }}
                        placeholder="Enter details you recall from private ownership..."
                        className="w-full mt-2 px-3 py-2 text-sm bg-[#F5F2E9]/40 border border-[#D5D1C6]"
                      />
                    ) : (
                      <div className="mt-2 p-3 bg-[#F5F2E9] border border-[#D5D1C6] text-sm">
                        <span className="font-mono text-[11px] uppercase text-[#66665D] block mb-1">
                          Latest Claimant Submission
                        </span>
                        {activeVerification.claimantAnswers[idx] || 'Awaiting claimant submission'}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {canClaimantAnswer && (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="font-mono text-xs text-[#66665D]">
                Attempt {attemptsUsed + 1} of {maxAttempts} · Answers are graded strictly against confirmed private clues.
              </p>
              <button
                type="button"
                onClick={handleSubmitAnswers}
                disabled={busy}
                className="px-5 py-2.5 bg-[#C4512D] text-white text-xs font-semibold hover:bg-[#a84222] disabled:opacity-50 cursor-pointer"
              >
                {busy ? 'Evaluating Against Private Clues...' : 'Submit Verification Answers'}
              </button>
            </div>
          )}

          {activeVerification.status !== 'pending_claimant' && (
            <div className="border border-[#D5D1C6] p-5 space-y-4 bg-[#F5F2E9]/50">
              <div className="flex items-center gap-2 font-mono text-xs uppercase tracking-wider">
                {activeVerification.verificationPassed ? (
                  <>
                    <ShieldCheck size={16} className="text-[#263A32]" aria-hidden="true" />
                    <span className="text-[#263A32]">
                      Confirmed Clue Match · Eligible for Authorized Finder Approval
                    </span>
                  </>
                ) : (
                  <>
                    <ShieldAlert size={16} className="text-[#C4512D]" aria-hidden="true" />
                    <span className="text-[#C4512D]">
                      {activeVerification.aiUnavailable
                        ? 'AI Verification Unavailable · Manual Review Required (Not Approved)'
                        : 'Verification Not Passed · Review Indicators Present'}
                    </span>
                  </>
                )}
              </div>

              <p className="text-sm text-[#22221F] leading-relaxed">
                {activeVerification.evaluationSummary}
              </p>

              {activeVerification.fraudSignals.length > 0 && (
                <div>
                  <p className="font-mono text-xs uppercase text-[#66665D] mb-1.5">
                    Review Indicators (Signals Requiring Assessment)
                  </p>
                  <ul className="space-y-1 text-xs text-[#22221F]">
                    {activeVerification.fraudSignals.map((sig, i) => (
                      <li key={i}>· {sig}</li>
                    ))}
                  </ul>
                </div>
              )}

              {activeVerification.attemptHistory && activeVerification.attemptHistory.length > 0 && (
                <div className="border-t border-[#D5D1C6] pt-3 space-y-2">
                  <p className="font-mono text-[11px] uppercase text-[#66665D]">
                    Recorded Verification Attempts (IST)
                  </p>
                  <div className="space-y-1.5 font-mono text-xs">
                    {activeVerification.attemptHistory.map((att) => (
                      <div
                        key={att.attemptNumber}
                        className="flex flex-wrap items-center justify-between gap-2 bg-white border border-[#D5D1C6] px-3 py-2"
                      >
                        <span>
                          Attempt #{att.attemptNumber} · {att.timestampIst}
                        </span>
                        <span className={att.passed ? 'text-[#263A32] font-semibold' : 'text-[#C4512D]'}>
                          {att.aiUnavailable
                            ? 'AI UNAVAILABLE'
                            : `${att.consistencyScore}/100 (${att.passed ? 'PASSED' : 'NOT PASSED'})`}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {activeVerification.manualReviewAudit && (
                <div className="border border-[#263A32] bg-white p-4 space-y-1 text-xs">
                  <p className="font-mono uppercase text-[#263A32] font-semibold">
                    Designated Reviewer Manual Audit Record
                  </p>
                  <p className="font-mono text-[#66665D]">
                    Reviewer: {activeVerification.manualReviewAudit.reviewerEmail} ·{' '}
                    {activeVerification.manualReviewAudit.reviewedAtIst}
                  </p>
                  <p className="text-[#22221F]">
                    <strong>Reason:</strong> {activeVerification.manualReviewAudit.reviewReason}
                  </p>
                  <p className="text-[#22221F]">
                    <strong>Independent Evidence Validated:</strong>{' '}
                    {activeVerification.manualReviewAudit.independentEvidenceSummary}
                  </p>
                </div>
              )}

              {activeVerification.status === 'approved' && (
                <div className="border border-[#263A32] bg-white p-5 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3 font-mono text-xs">
                    <div>
                      <span className="text-[#66665D] uppercase block">
                        Single-Use Handover Code Window (15 Min · IST)
                      </span>
                      <span className="text-sm font-semibold text-[#263A32]">
                        {activeVerification.recoveryCodeHint || 'TR-••••-••••-••••'}
                      </span>
                    </div>
                    {activeVerification.recoveryCodeExpiresAt ? (
                      <div className="text-right">
                        <span className="text-[#66665D] uppercase block">Expires At (IST)</span>
                        <span className="text-[#22221F] tabular-nums font-semibold">
                          {formatIstDateTime(activeVerification.recoveryCodeExpiresAt)}
                        </span>
                      </div>
                    ) : null}
                  </div>

                  {isLostClaimant && (
                    <div className="border-t border-[#ECE7DA] pt-3 space-y-3">
                      <p className="text-xs text-[#66665D]">
                        Present this single-use code to the finder at the neutral handover point within 15 minutes so they can confirm custody release.
                      </p>
                      {claimantCode ? (
                        <div className="bg-[#F5F2E9] border border-[#263A32] p-3 flex flex-wrap items-center justify-between gap-2 font-mono">
                          <span className="text-lg font-semibold tracking-wider text-[#263A32]">
                            {claimantCode.code}
                          </span>
                          <span className="text-xs text-[#66665D]">
                            Valid until {claimantCode.expiresAtIst}
                          </span>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={handleRevealClaimantCode}
                          disabled={busy}
                          className="px-4 py-2 bg-[#263A32] text-white text-xs font-semibold hover:bg-[#1b2a24] disabled:opacity-50 cursor-pointer"
                        >
                          {busy ? 'Retrieving Code...' : 'Reveal Single-Use 15-Min Handover Code'}
                        </button>
                      )}
                      {claimantCodeNote && (
                        <p role="alert" className="text-xs font-mono text-[#C4512D]">
                          {claimantCodeNote}
                        </p>
                      )}
                    </div>
                  )}

                  {canReviewOrApprove && !isLostClaimant && (
                    <div className="border-t border-[#ECE7DA] pt-3 space-y-3">
                      <label
                        htmlFor="handover-code-input"
                        className="block font-mono text-xs uppercase text-[#66665D]"
                      >
                        Enter Claimant&apos;s Single-Use Handover Code to Confirm Recovery
                      </label>
                      <div className="flex flex-wrap gap-3">
                        <input
                          id="handover-code-input"
                          type="text"
                          value={submittedHandoverCode}
                          onChange={(e) => setSubmittedHandoverCode(e.target.value)}
                          placeholder="TR-XXXX-XXXX-XXXX"
                          className="flex-1 min-w-[220px] px-3 py-2 text-sm font-mono uppercase bg-[#F5F2E9]/40 border border-[#D5D1C6]"
                        />
                        <button
                          type="button"
                          onClick={handleConfirmHandover}
                          disabled={busy}
                          className="px-5 py-2.5 bg-[#C4512D] text-white text-xs font-semibold hover:bg-[#a84222] disabled:opacity-50 cursor-pointer"
                        >
                          {busy ? 'Verifying Handover Code...' : 'Verify Handover & Mark Recovered'}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {activeVerification.status === 'recovered' && (
                <div className="border border-[#263A32] bg-white p-4 font-mono text-xs flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[#263A32] font-semibold">
                    ITEM RECOVERED · SINGLE-USE CODE REDEEMED
                  </span>
                  {activeVerification.handoverConfirmedAt && (
                    <span className="text-[#66665D]">
                      Handover Confirmed (IST): {formatIstDateTime(activeVerification.handoverConfirmedAt)}
                    </span>
                  )}
                </div>
              )}

              {canReviewOrApprove &&
                !isLostClaimant &&
                activeVerification.status !== 'approved' &&
                activeVerification.status !== 'recovered' && (
                  <div className="pt-4 border-t border-[#D5D1C6] space-y-4">
                    <div className="space-y-2">
                      <label
                        htmlFor="handoff-plan-input"
                        className="block font-mono text-xs uppercase text-[#66665D]"
                      >
                        Safe Neutral Handoff Protocol (IST)
                      </label>
                      <input
                        id="handoff-plan-input"
                        type="text"
                        value={handoffPlan}
                        onChange={(e) => setHandoffPlan(e.target.value)}
                        className="w-full px-3 py-2 text-sm bg-white border border-[#D5D1C6]"
                      />
                    </div>

                    {!normalApprovalEligible && (
                      <p className="text-xs font-mono text-[#C4512D] bg-white border border-[#D5D1C6] p-3">
                        Normal approval and recovery code generation are blocked because verification has not passed confirmed private evidence checks, attempts were flagged, or AI verification was unavailable.
                      </p>
                    )}

                    <div className="flex flex-wrap items-center gap-3">
                      {normalApprovalEligible && (
                        <button
                          type="button"
                          onClick={() => handleApproveClaim('normal')}
                          disabled={busy}
                          className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#263A32] text-white text-xs font-semibold hover:bg-[#1b2a24] disabled:opacity-50 cursor-pointer"
                        >
                          <Check size={14} aria-hidden="true" />
                          Approve Ownership &amp; Issue 15-Min Code
                        </button>
                      )}
                      {activeVerification.status !== 'flagged' && (
                        <button
                          type="button"
                          onClick={handleFlagClaim}
                          disabled={busy}
                          className="px-4 py-2 bg-white border border-[#C4512D] text-[#C4512D] text-xs font-semibold hover:bg-[#F5F2E9] disabled:opacity-50 cursor-pointer"
                        >
                          Flag / Hold Claim
                        </button>
                      )}
                    </div>

                    {isDesignatedReviewer && !normalApprovalEligible && (
                      <div className="border border-[#22221F] bg-white p-4 space-y-3">
                        <p className="font-mono text-xs uppercase tracking-wider text-[#22221F] font-semibold">
                          Designated Reviewer · Exceptional Manual Review Override
                        </p>
                        <p className="text-xs text-[#66665D]">
                          Permitted only with independently validated ownership evidence (e.g., purchase invoice, Aadhaar/police GD match, IMEI/serial proof). Recorded in a permanent audit log.
                        </p>
                        <div>
                          <label htmlFor="manual-review-reason" className="sr-only">
                            Documented override reason
                          </label>
                          <input
                            id="manual-review-reason"
                            type="text"
                            value={manualReviewReason}
                            onChange={(e) => setManualReviewReason(e.target.value)}
                            placeholder="Documented override reason (min 8 characters)"
                            className="w-full px-3 py-2 text-xs bg-[#F5F2E9]/40 border border-[#D5D1C6]"
                          />
                        </div>
                        <div>
                          <label htmlFor="manual-evidence-summary" className="sr-only">
                            Summary of independently validated ownership evidence
                          </label>
                          <textarea
                            id="manual-evidence-summary"
                            rows={2}
                            value={manualEvidenceSummary}
                            onChange={(e) => setManualEvidenceSummary(e.target.value)}
                            placeholder="Summary of independently validated ownership evidence (min 15 characters)"
                            className="w-full px-3 py-2 text-xs bg-[#F5F2E9]/40 border border-[#D5D1C6]"
                          />
                        </div>
                        <button
                          type="button"
                          onClick={() => handleApproveClaim('exceptional_manual_review')}
                          disabled={busy}
                          className="px-4 py-2 bg-[#22221F] text-white text-xs font-semibold hover:bg-[#3a3a35] disabled:opacity-50 cursor-pointer"
                        >
                          Record Audit &amp; Approve Exceptional Manual Review
                        </button>
                      </div>
                    )}
                  </div>
                )}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
