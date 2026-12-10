import { useEffect, useState } from 'react';
import { ArrowLeft, Check, ExternalLink, ShieldAlert, ShieldCheck } from 'lucide-react';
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
} from '../lib/bureauService.ts';
import {
  buildGoogleMapsSearchUrl,
  formatIndianLocationLine,
  formatIstDateTime,
  getGoogleMapsEmbedUrl,
} from '../lib/indianGeoTime.ts';
import type {
  EvidenceChannelScore,
  ForensicMatch,
  InvestigationCase,
  OwnershipVerification,
} from '../types.ts';

interface InvestigationBoardProps {
  match: ForensicMatch | null;
  soloCase: InvestigationCase | null;
  allCases: InvestigationCase[];
  verifications: OwnershipVerification[];
  currentUserId: string;
  onBack: () => void;
  onRefresh: () => Promise<void>;
}

export function InvestigationBoard({
  match,
  soloCase,
  allCases,
  verifications,
  currentUserId,
  onBack,
  onRefresh,
}: InvestigationBoardProps) {
  const lostCase = match
    ? allCases.find((c) => c.id === match.lostCaseId)
    : soloCase?.type === 'lost'
    ? soloCase
    : undefined;
  const foundCase = match
    ? allCases.find((c) => c.id === match.foundCaseId)
    : soloCase?.type === 'found'
    ? soloCase
    : undefined;

  const [selectedChannel, setSelectedChannel] = useState<keyof NonNullable<ForensicMatch['breakdown']>>('image');
  const [answers, setAnswers] = useState<string[]>(['', '', '']);
  const [handoffPlan, setHandoffPlan] = useState(
    'Meet at the nearest Railway Station RPF Help Desk, Metro Customer Care Counter, or Police Station during daylight hours (09:00 AM – 06:00 PM IST).'
  );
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

  const activeVerification = match
    ? verifications.find((v) => v.matchId === match.id)
    : undefined;

  useEffect(() => {
    if (activeVerification?.handoffPlan) {
      setHandoffPlan(activeVerification.handoffPlan);
    }
    if (activeVerification?.questions?.length) {
      setAnswers((prev) =>
        activeVerification.questions.map((_, idx) => prev[idx] || '')
      );
    }
  }, [activeVerification]);

  // If inspecting a single case without a match yet, display the Forensic Dossier Inspection Table
  if (!match && soloCase) {
    const fp = soloCase.forensicProfile;
    return (
      <div className="max-w-[1200px] mx-auto px-6 py-10 space-y-8">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-2 text-xs font-mono text-[#66665D] hover:text-[#22221F] cursor-pointer"
        >
          <ArrowLeft size={14} />
          Back to Recovery Bureau
        </button>

        <div className="bg-white border border-[#D5D1C6] p-8 grid grid-cols-1 lg:grid-cols-12 gap-8">
          <div className="lg:col-span-5 space-y-4">
            <div className="flex items-center justify-between font-mono text-xs text-[#66665D]">
              <span>{soloCase.caseNumber}</span>
              <span className="archival-stamp text-[10px] text-[#22221F]">{soloCase.type.toUpperCase()}</span>
            </div>
            {soloCase.imageSrc ? (
              <img
                src={soloCase.imageSrc}
                alt={soloCase.title}
                referrerPolicy="no-referrer"
                className="w-full aspect-[4/3] object-cover border border-[#D5D1C6]"
              />
            ) : (
              <div className="w-full aspect-[4/3] bg-[#F5F2E9] border border-dashed border-[#D5D1C6] flex items-center justify-center p-6 text-center">
                <span className="font-mono text-xs text-[#66665D]">No evidence photograph uploaded</span>
              </div>
            )}
            <div className="text-xs font-mono text-[#66665D] space-y-1.5">
              <p>
                Location: {formatIndianLocationLine(soloCase)}
                {soloCase.placeType ? ` (${soloCase.placeType})` : ''}
              </p>
              <p>
                Time (IST):{' '}
                {formatIstDateTime(soloCase.eventTimeStartUtc || soloCase.eventTimestamp, {
                  isApproximate: soloCase.isApproximateTime,
                  timeRangeLabel: soloCase.timeRangeLabel,
                })}
              </p>
              <p>
                GPS Coordinates:{' '}
                {soloCase.hasCoordinates !== false &&
                (Math.abs(soloCase.latitude) > 0.0001 || Math.abs(soloCase.longitude) > 0.0001)
                  ? `${soloCase.latitude.toFixed(4)}, ${soloCase.longitude.toFixed(4)}`
                  : 'Not provided (locality comparison only)'}
              </p>
              <p>Status: {soloCase.status.toUpperCase()}</p>
              <a
                href={buildGoogleMapsSearchUrl({
                  hasCoordinates: soloCase.hasCoordinates !== false,
                  latitude: soloCase.latitude,
                  longitude: soloCase.longitude,
                  queryText: formatIndianLocationLine(soloCase),
                })}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-[#263A32] hover:underline pt-1"
              >
                View Location in Google Maps
                <ExternalLink size={12} />
              </a>
            </div>
            {(() => {
              const soloMap = getGoogleMapsEmbedUrl({
                hasCoordinates: soloCase.hasCoordinates !== false,
                latitude: soloCase.latitude,
                longitude: soloCase.longitude,
                queryText: formatIndianLocationLine(soloCase),
              });
              return soloMap ? (
                <div className="border border-[#D5D1C6] h-44 w-full overflow-hidden">
                  <iframe
                    title="Case Location Map"
                    src={soloMap}
                    className="w-full h-full border-0"
                    loading="lazy"
                    referrerPolicy="no-referrer-when-downgrade"
                  />
                </div>
              ) : null;
            })()}
          </div>

          <div className="lg:col-span-7 space-y-6">
            <div>
              <p className="font-mono text-xs uppercase tracking-widest text-[#C4512D] mb-1">
                Agent 1 · Extracted Forensic Profile
              </p>
              <h1 className="font-serif text-3xl font-semibold">{soloCase.title}</h1>
              <p className="text-sm text-[#66665D] mt-2 leading-relaxed">{soloCase.description}</p>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-4 border-t border-b border-[#D5D1C6] py-5 text-sm">
              <div>
                <p className="font-mono text-[11px] uppercase text-[#66665D]">Category</p>
                <p className="font-medium mt-0.5">{fp.category || soloCase.category}</p>
              </div>
              <div>
                <p className="font-mono text-[11px] uppercase text-[#66665D]">Brand / Model</p>
                <p className="font-medium mt-0.5">{fp.brandModel || 'Unknown'}</p>
              </div>
              <div>
                <p className="font-mono text-[11px] uppercase text-[#66665D]">Colors</p>
                <p className="font-medium mt-0.5">
                  {fp.primaryColor}
                  {fp.secondaryColor ? ` / ${fp.secondaryColor}` : ''}
                </p>
              </div>
              <div>
                <p className="font-mono text-[11px] uppercase text-[#66665D]">Material</p>
                <p className="font-medium mt-0.5">{fp.material || 'Unknown'}</p>
              </div>
              <div className="col-span-2">
                <p className="font-mono text-[11px] uppercase text-[#66665D]">Shape / Structure</p>
                <p className="font-medium mt-0.5">{fp.shape || 'Unknown'}</p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 text-sm">
              <div>
                <p className="font-mono text-xs uppercase text-[#263A32] mb-2">Scratches &amp; Damage</p>
                <ul className="space-y-1 text-[#66665D]">
                  {[...(fp.scratches || []), ...(fp.damage || [])].length === 0 ? (
                    <li>None documented</li>
                  ) : (
                    [...(fp.scratches || []), ...(fp.damage || [])].map((s, idx) => <li key={idx}>· {s}</li>)
                  )}
                </ul>
              </div>
              <div>
                <p className="font-mono text-xs uppercase text-[#263A32] mb-2">Stickers &amp; Distinctive Marks</p>
                <ul className="space-y-1 text-[#66665D]">
                  {[...(fp.stickers || []), ...(fp.distinctiveMarks || [])].length === 0 ? (
                    <li>None documented</li>
                  ) : (
                    [...(fp.stickers || []), ...(fp.distinctiveMarks || [])].map((s, idx) => <li key={idx}>· {s}</li>)
                  )}
                </ul>
              </div>
            </div>

            <p className="text-xs font-mono text-[#66665D] bg-[#F5F2E9] border border-[#D5D1C6] p-3">
              Extractor Note: {fp.confidenceNotes}
            </p>
          </div>
        </div>
      </div>
    );
  }

  if (!match || !lostCase || !foundCase) {
    return (
      <div className="max-w-[1200px] mx-auto px-6 py-12">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-2 text-xs font-mono text-[#66665D] hover:text-[#22221F] mb-6 cursor-pointer"
        >
          <ArrowLeft size={14} />
          Back to Recovery Bureau
        </button>
        <div className="bg-white border border-[#D5D1C6] p-8">
          <p className="text-sm text-[#66665D]">This investigation match record could not be loaded.</p>
        </div>
      </div>
    );
  }

  const channels: EvidenceChannelScore[] = [
    match.breakdown.image,
    match.breakdown.description,
    match.breakdown.location,
    match.breakdown.time,
    match.breakdown.distinctiveMarks,
  ];
  const inspectedChannel = match.breakdown[selectedChannel];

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
          evaluationSummary:
            data.message || 'Insufficient Evidence — Manual Review Required.',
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
    const trimmedAnswers = activeVerification.questions.map((_, idx) =>
      (answers[idx] || '').trim()
    );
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
    <div className="max-w-[1200px] mx-auto px-6 py-10 space-y-10">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-2 text-xs font-mono text-[#66665D] hover:text-[#22221F] cursor-pointer"
        >
          <ArrowLeft size={14} />
          Back to Recovery Bureau
        </button>

        <div className="flex items-center gap-3 font-mono text-xs">
          <span className="text-[#66665D]">
            {lostCase.caseNumber} ↔ {foundCase.caseNumber}
          </span>
          <span className="archival-stamp text-[10px] text-[#C4512D]">{match.status.toUpperCase()}</span>
        </div>
      </div>

      {/* DIGITAL EVIDENCE TABLE */}
      <section className="bg-white border border-[#D5D1C6] p-6 lg:p-8 space-y-8">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 pb-6 border-b border-[#D5D1C6]">
          <div>
            <p className="font-mono text-xs uppercase tracking-[0.18em] text-[#C4512D] mb-1">
              Agent 1 · Forensic Investigation Board
            </p>
            <h1 className="font-serif text-3xl font-semibold">Side-by-Side Evidence Table</h1>
          </div>

          <div className="flex items-center gap-8">
            <div>
              <p className="font-mono text-[11px] uppercase tracking-wider text-[#66665D]">
                Similarity / Evidence Score
              </p>
              <p className="font-mono text-3xl font-semibold tabular-nums text-[#22221F]">
                {match.overallScore}
                <span className="text-sm text-[#66665D]">/100</span>
              </p>
            </div>
            <div>
              <p className="font-mono text-[11px] uppercase tracking-wider text-[#66665D]">
                Evidence Coverage
              </p>
              <p className="font-mono text-3xl font-semibold tabular-nums text-[#263A32]">
                {match.evidenceCoverage}%
              </p>
            </div>
          </div>
        </div>

        {match.analysisMode === 'deterministic_limited' && (
          <div className="border border-[#C4512D] bg-[#F5F2E9] px-4 py-3 flex flex-wrap items-center justify-between gap-2">
            <span className="archival-stamp text-[10px] text-[#C4512D]">Limited Non-AI Analysis</span>
            <p className="text-xs font-mono text-[#22221F]">
              {match.analysisNotice ||
                'Evaluated using deterministic attributes, text similarity, Indian location, chronology, and markings while Gemini AI was unavailable.'}
            </p>
          </div>
        )}

        {/* Left / Center Connecting Spine / Right */}
        <div className="grid grid-cols-1 lg:grid-cols-11 gap-6 items-center">
          {/* Lost Item */}
          <div className="lg:col-span-4 border border-[#D5D1C6] p-4 bg-[#F5F2E9]/50 space-y-3">
            <div className="flex items-center justify-between font-mono text-xs">
              <span className="text-[#C4512D] font-semibold">LOST REPORT</span>
              <span>{lostCase.caseNumber}</span>
            </div>
            {lostCase.imageSrc ? (
              <img
                src={lostCase.imageSrc}
                alt={lostCase.title}
                referrerPolicy="no-referrer"
                className="w-full aspect-[4/3] object-cover border border-[#D5D1C6]"
              />
            ) : (
              <div className="w-full aspect-[4/3] bg-[#F5F2E9] border border-dashed border-[#D5D1C6] flex items-center justify-center p-4 text-center">
                <span className="font-mono text-xs text-[#66665D]">No Lost Photograph Provided</span>
              </div>
            )}
            <h2 className="font-serif text-lg font-medium">{lostCase.title}</h2>
            <div className="font-mono text-xs text-[#66665D] space-y-1">
              <p>
                {formatIndianLocationLine(lostCase)}
                {lostCase.placeType ? ` (${lostCase.placeType})` : ''}
              </p>
              <p className="tabular-nums">
                {formatIstDateTime(lostCase.eventTimeStartUtc || lostCase.eventTimestamp, {
                  isApproximate: lostCase.isApproximateTime,
                  timeRangeLabel: lostCase.timeRangeLabel,
                })}
              </p>
            </div>
            <p className="text-xs text-[#66665D] leading-relaxed">{lostCase.description}</p>
          </div>

          {/* Center Connecting Evidence Lines */}
          <div className="lg:col-span-3 flex flex-col items-center justify-center py-2">
            <svg viewBox="0 0 220 150" className="w-full max-w-[220px] h-auto" aria-hidden="true">
              {channels.map((ch, idx) => {
                const y = 18 + idx * 28;
                const strokeColor =
                  ch.status === 'matched'
                    ? '#263A32'
                    : ch.status === 'conflict'
                    ? '#C4512D'
                    : ch.status === 'missing'
                    ? '#D5D1C6'
                    : '#66665D';
                return (
                  <g key={ch.channel}>
                    <line
                      x1="6"
                      y1={y}
                      x2="214"
                      y2={y}
                      stroke={strokeColor}
                      strokeWidth={selectedChannel === ch.channel ? '2.4' : '1.4'}
                      strokeDasharray={ch.status === 'missing' ? '4 4' : undefined}
                    />
                    <circle cx="6" cy={y} r="3" fill={strokeColor} />
                    <circle cx="214" cy={y} r="3" fill={strokeColor} />
                    <rect x="64" y={y - 9} width="92" height="18" fill="#FFFFFF" stroke={strokeColor} strokeWidth="0.9" />
                    <text
                      x="110"
                      y={y + 3}
                      textAnchor="middle"
                      fontFamily="IBM Plex Mono, monospace"
                      fontSize="8.5"
                      fill="#22221F"
                    >
                      {ch.score}/{ch.weight} {ch.channel.slice(0, 5).toUpperCase()}
                    </text>
                  </g>
                );
              })}
            </svg>
            <p className="text-[11px] font-mono text-center text-[#66665D] mt-2">
              Not a probability of ownership
            </p>
          </div>

          {/* Found Item */}
          <div className="lg:col-span-4 border border-[#D5D1C6] p-4 bg-[#F5F2E9]/50 space-y-3">
            <div className="flex items-center justify-between font-mono text-xs">
              <span className="text-[#263A32] font-semibold">FOUND REPORT</span>
              <span>{foundCase.caseNumber}</span>
            </div>
            {foundCase.imageSrc ? (
              <img
                src={foundCase.imageSrc}
                alt={foundCase.title}
                referrerPolicy="no-referrer"
                className="w-full aspect-[4/3] object-cover border border-[#D5D1C6]"
              />
            ) : (
              <div className="w-full aspect-[4/3] bg-[#F5F2E9] border border-dashed border-[#D5D1C6] flex items-center justify-center p-4 text-center">
                <span className="font-mono text-xs text-[#66665D]">No Found Photograph Provided</span>
              </div>
            )}
            <h2 className="font-serif text-lg font-medium">{foundCase.title}</h2>
            <div className="font-mono text-xs text-[#66665D] space-y-1">
              <p>
                {formatIndianLocationLine(foundCase)}
                {foundCase.placeType ? ` (${foundCase.placeType})` : ''}
              </p>
              <p className="tabular-nums">
                {formatIstDateTime(foundCase.eventTimeStartUtc || foundCase.eventTimestamp, {
                  isApproximate: foundCase.isApproximateTime,
                  timeRangeLabel: foundCase.timeRangeLabel,
                })}
              </p>
            </div>
            <p className="text-xs text-[#66665D] leading-relaxed">{foundCase.description}</p>
          </div>
        </div>

        {/* Interactive Channel Selector & Breakdown Card */}
        <div className="border-t border-[#D5D1C6] pt-6 space-y-5">
          <div className="flex flex-wrap items-center gap-2">
            {channels.map((ch) => (
              <button
                key={ch.channel}
                type="button"
                onClick={() => setSelectedChannel(ch.channel)}
                className={`px-3.5 py-2 text-xs font-mono border transition-colors cursor-pointer ${
                  selectedChannel === ch.channel
                    ? 'bg-[#22221F] text-white border-[#22221F]'
                    : 'bg-[#F5F2E9] text-[#22221F] border-[#D5D1C6] hover:bg-[#ECE7DA]'
                }`}
              >
                {ch.label} ({ch.score}/{ch.weight})
              </button>
            ))}
          </div>

          <div className="border border-[#D5D1C6] p-5 bg-[#F5F2E9]/40 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <p className="font-mono text-xs uppercase text-[#66665D]">
                Channel Inspection · {inspectedChannel.label} · Status: {inspectedChannel.status.toUpperCase()}
              </p>
              <p className="text-sm text-[#22221F]">{inspectedChannel.detail}</p>
            </div>
            <span className="font-mono text-2xl font-semibold tabular-nums text-[#263A32] shrink-0">
              {inspectedChannel.score} / {inspectedChannel.weight} pts
            </span>
          </div>
        </div>

        {/* Matching / Conflicting / Missing Evidence Grid */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 border-t border-[#D5D1C6] pt-6">
          <div>
            <h3 className="font-mono text-xs uppercase tracking-wider text-[#263A32] mb-2.5">
              Matching Characteristics
            </h3>
            <ul className="space-y-1.5 text-sm text-[#22221F]">
              {match.matchingCharacteristics.length === 0 ? (
                <li className="text-[#66665D]">No corroborated attributes recorded.</li>
              ) : (
                match.matchingCharacteristics.map((item, i) => <li key={i}>· {item}</li>)
              )}
            </ul>
          </div>

          <div>
            <h3 className="font-mono text-xs uppercase tracking-wider text-[#C4512D] mb-2.5">
              Conflicting Characteristics
            </h3>
            <ul className="space-y-1.5 text-sm text-[#C4512D]">
              {match.conflictingCharacteristics.length === 0 ? (
                <li className="text-[#66665D]">No direct physical contradictions detected.</li>
              ) : (
                match.conflictingCharacteristics.map((item, i) => <li key={i}>· {item}</li>)
              )}
            </ul>
          </div>

          <div>
            <h3 className="font-mono text-xs uppercase tracking-wider text-[#66665D] mb-2.5">
              Missing Evidence
            </h3>
            <ul className="space-y-1.5 text-sm text-[#66665D]">
              {match.missingEvidence.length === 0 ? (
                <li>All 5 weighted channels supplied comparable data.</li>
              ) : (
                match.missingEvidence.map((item, i) => <li key={i}>· {item}</li>)
              )}
            </ul>
          </div>
        </div>

        {/* Investigation Timeline & Recommended Action */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 border-t border-[#D5D1C6] pt-6">
          <div className="lg:col-span-7">
            <h3 className="font-mono text-xs uppercase tracking-wider text-[#66665D] mb-3">
              Investigation Timeline (IST · Asia/Kolkata)
            </h3>
            <div className="space-y-2 font-mono text-xs">
              <div className="flex items-center justify-between gap-2 border-b border-[#ECE7DA] pb-1.5">
                <span className="text-[#C4512D]">01. Reported Loss ({lostCase.caseNumber})</span>
                <span className="tabular-nums text-right">
                  {formatIstDateTime(lostCase.eventTimeStartUtc || lostCase.eventTimestamp, {
                    isApproximate: lostCase.isApproximateTime,
                    timeRangeLabel: lostCase.timeRangeLabel,
                  })}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2 border-b border-[#ECE7DA] pb-1.5">
                <span className="text-[#263A32]">02. Reported Found ({foundCase.caseNumber})</span>
                <span className="tabular-nums text-right">
                  {formatIstDateTime(foundCase.eventTimeStartUtc || foundCase.eventTimestamp, {
                    isApproximate: foundCase.isApproximateTime,
                    timeRangeLabel: foundCase.timeRangeLabel,
                  })}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[#22221F]">03. Forensic Match Logged</span>
                <span className="tabular-nums">{match.status.toUpperCase()}</span>
              </div>
            </div>
          </div>

          <div className="lg:col-span-5 bg-[#F5F2E9] border border-[#D5D1C6] p-4">
            <p className="font-mono text-xs uppercase tracking-wider text-[#263A32] mb-1">
              Recommended Next Action
            </p>
            <p className="text-sm text-[#22221F] leading-relaxed">{match.recommendedAction}</p>
          </div>
        </div>
      </section>

      {/* AGENT 4: OWNERSHIP VERIFICATION & FRAUD DETECTION */}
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
          <p className="text-sm text-[#C4512D] border border-[#C4512D] bg-[#F5F2E9] px-4 py-2.5">{error}</p>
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

            {/* Insufficient Evidence Gate */}
            {(activeVerification.status === 'insufficient_evidence' || activeVerification.insufficientEvidence) && (
              <div className="border border-[#C4512D] bg-[#F5F2E9] p-5 space-y-2">
                <div className="flex items-center gap-2 font-mono text-xs uppercase text-[#C4512D] font-semibold">
                  <ShieldAlert size={16} />
                  <span>Insufficient Evidence — Manual Review Required.</span>
                </div>
                <p className="text-sm text-[#22221F] leading-relaxed">
                  No confirmed private clues or independently verified ownership evidence were supplied for this item. Automated question generation, normal ownership approval, and recovery code issuance are blocked.
                </p>
              </div>
            )}

            {/* Questions & Answers (strictly when questions exist) */}
            {activeVerification.questions.length > 0 && (
              <div className="space-y-4">
                {activeVerification.questions.map((q, idx) => (
                  <div key={q.id} className="border border-[#D5D1C6] p-4 space-y-2">
                    <div className="flex items-center justify-between font-mono text-xs text-[#66665D]">
                      <span>Question 0{idx + 1} · {q.focusArea}</span>
                    </div>
                    <p className="font-serif text-lg text-[#22221F]">{q.prompt}</p>
                    <p className="text-xs text-[#66665D]">Grounding: {q.whyAsked}</p>

                    {canClaimantAnswer ? (
                      <textarea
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
                ))}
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

            {/* Evaluation Summary & Attempt Audit Log */}
            {activeVerification.status !== 'pending_claimant' && (
              <div className="border border-[#D5D1C6] p-5 space-y-4 bg-[#F5F2E9]/50">
                <div className="flex items-center gap-2 font-mono text-xs uppercase tracking-wider">
                  {activeVerification.verificationPassed ? (
                    <>
                      <ShieldCheck size={16} className="text-[#263A32]" />
                      <span className="text-[#263A32]">
                        Confirmed Clue Match · Eligible for Authorized Finder Approval
                      </span>
                    </>
                  ) : (
                    <>
                      <ShieldAlert size={16} className="text-[#C4512D]" />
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

                {/* Approved State: Role-Separated 15-Minute Recovery Code & Physical Handover Confirmation */}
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
                          <p className="text-xs font-mono text-[#C4512D]">{claimantCodeNote}</p>
                        )}
                      </div>
                    )}

                    {canReviewOrApprove && !isLostClaimant && (
                      <div className="border-t border-[#ECE7DA] pt-3 space-y-3">
                        <label className="block font-mono text-xs uppercase text-[#66665D]">
                          Enter Claimant&apos;s Single-Use Handover Code to Confirm Recovery
                        </label>
                        <div className="flex flex-wrap gap-3">
                          <input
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

                {/* Reviewer / Authorized Finder Approval Controls (STRICTLY REMOVED FOR CLAIMANTS) */}
                {canReviewOrApprove &&
                  !isLostClaimant &&
                  activeVerification.status !== 'approved' &&
                  activeVerification.status !== 'recovered' && (
                    <div className="pt-4 border-t border-[#D5D1C6] space-y-4">
                      <div className="space-y-2">
                        <label className="block font-mono text-xs uppercase text-[#66665D]">
                          Safe Neutral Handoff Protocol (IST)
                        </label>
                        <input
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
                            <Check size={14} />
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

                      {/* Exceptional Manual Review — Designated Reviewer Only */}
                      {isDesignatedReviewer && !normalApprovalEligible && (
                        <div className="border border-[#22221F] bg-white p-4 space-y-3">
                          <p className="font-mono text-xs uppercase tracking-wider text-[#22221F] font-semibold">
                            Designated Reviewer · Exceptional Manual Review Override
                          </p>
                          <p className="text-xs text-[#66665D]">
                            Permitted only with independently validated ownership evidence (e.g., purchase invoice, Aadhaar/police GD match, IMEI/serial proof). Recorded in a permanent audit log.
                          </p>
                          <input
                            type="text"
                            value={manualReviewReason}
                            onChange={(e) => setManualReviewReason(e.target.value)}
                            placeholder="Documented override reason (min 8 characters)"
                            className="w-full px-3 py-2 text-xs bg-[#F5F2E9]/40 border border-[#D5D1C6]"
                          />
                          <textarea
                            rows={2}
                            value={manualEvidenceSummary}
                            onChange={(e) => setManualEvidenceSummary(e.target.value)}
                            placeholder="Summary of independently validated ownership evidence (min 15 characters)"
                            className="w-full px-3 py-2 text-xs bg-[#F5F2E9]/40 border border-[#D5D1C6]"
                          />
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
    </div>
  );
}
