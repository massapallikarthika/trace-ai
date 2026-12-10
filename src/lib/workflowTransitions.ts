import type { CaseStatus, ForensicMatch, OwnershipVerification } from '../types.ts';

const CASE_TRANSITIONS: Record<CaseStatus, readonly CaseStatus[]> = {
  open: ['open', 'matched', 'verifying', 'recovered', 'closed'],
  matched: ['matched', 'verifying', 'recovered', 'closed'],
  verifying: ['verifying', 'matched', 'recovered', 'closed'],
  recovered: ['recovered'],
  closed: ['closed'],
};

const MATCH_TRANSITIONS: Record<ForensicMatch['status'], readonly ForensicMatch['status'][]> = {
  candidate: ['candidate', 'verifying', 'rejected'],
  verifying: ['verifying', 'verified', 'rejected'],
  verified: ['verified', 'recovered', 'rejected'],
  rejected: ['rejected'],
  recovered: ['recovered'],
};

const VERIFICATION_TRANSITIONS: Record<
  OwnershipVerification['status'],
  readonly OwnershipVerification['status'][]
> = {
  pending_claimant: ['pending_claimant', 'evaluated', 'flagged', 'insufficient_evidence'],
  insufficient_evidence: ['insufficient_evidence', 'approved', 'flagged'],
  evaluated: ['evaluated', 'approved', 'flagged'],
  flagged: ['flagged', 'approved'],
  approved: ['approved', 'recovered', 'flagged'],
  recovered: ['recovered'],
};

export function canTransitionCaseStatus(from: CaseStatus, to: CaseStatus): boolean {
  return CASE_TRANSITIONS[from]?.includes(to) ?? false;
}

export function canTransitionMatchStatus(
  from: ForensicMatch['status'],
  to: ForensicMatch['status']
): boolean {
  return MATCH_TRANSITIONS[from]?.includes(to) ?? false;
}

export function canTransitionVerificationStatus(
  from: OwnershipVerification['status'],
  to: OwnershipVerification['status']
): boolean {
  return VERIFICATION_TRANSITIONS[from]?.includes(to) ?? false;
}
