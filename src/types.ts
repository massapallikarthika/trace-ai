export type CaseType = 'lost' | 'found';
export type CaseStatus = 'open' | 'matched' | 'verifying' | 'recovered' | 'closed';
export type CaseVisibility = 'bureau' | 'private';

export interface ForensicProfile {
  category: string;
  brandModel: string;
  primaryColor: string;
  secondaryColor: string;
  shape: string;
  material: string;
  scratches: string[];
  stickers: string[];
  damage: string[];
  distinctiveMarks: string[];
  confidenceNotes: string;
}

export interface InvestigationCase {
  id: string;
  caseNumber: string;
  type: CaseType;
  ownerId: string;
  ownerLabel: string;
  visibility: CaseVisibility;
  status: CaseStatus;
  title: string;
  category: string;
  description: string;
  locationName: string;
  country?: string;
  state?: string;
  district?: string;
  city?: string;
  locality?: string;
  landmark?: string;
  pinCode?: string;
  placeType?: string;
  hasCoordinates?: boolean;
  latitude: number;
  longitude: number;
  eventTimestamp: string;
  eventUtcTimestamp?: unknown;
  eventTimeStartUtc?: string;
  eventTimeEndUtc?: string;
  isApproximateTime?: boolean;
  timeRangeLabel?: string;
  imageSrc: string;
  forensicProfile: ForensicProfile;
  linkedVaultId?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface CasePrivateSecret {
  caseId: string;
  ownerId: string;
  secretDetails: string;
  serialOrEngraving: string;
  hiddenContents: string;
}

export interface DistinctiveMarkAnnotation {
  id: string;
  label: string;
  locationOnItem: string;
  severity: 'minor' | 'distinctive' | 'permanent';
  source: 'ai' | 'owner';
}

export interface VaultItem {
  id: string;
  registrationId: string;
  ownerId: string;
  name: string;
  category: string;
  brandModel: string;
  purchaseDate: string;
  visualCharacteristics: ForensicProfile;
  distinctiveMarks: DistinctiveMarkAnnotation[];
  privateOwnershipEvidence: string;
  imageGallery: string[];
  fingerprintHash: string;
  status: 'protected' | 'lost_reported' | 'recovered';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface EvidenceChannelScore {
  channel: 'image' | 'description' | 'location' | 'time' | 'distinctiveMarks';
  label: string;
  weight: number;
  score: number;
  status: 'matched' | 'partial' | 'conflict' | 'missing';
  detail: string;
}

export interface ForensicBreakdown {
  image: EvidenceChannelScore;
  description: EvidenceChannelScore;
  location: EvidenceChannelScore;
  time: EvidenceChannelScore;
  distinctiveMarks: EvidenceChannelScore;
}

export type AnalysisMode = 'ai_flash' | 'ai_fallback_lite' | 'deterministic_limited';

export type ScanStage =
  | 'Retrieving candidate cases'
  | 'Comparing available evidence'
  | 'Calculating compatibility'
  | 'Saving potential matches'
  | 'Investigation complete';

export interface ScanProgressState {
  caseId: string;
  stage: ScanStage;
  processed: number;
  total: number;
  detail?: string;
}

export interface ScanSummary {
  caseId: string;
  scannedCount: number;
  matchesFound: number;
  newMatchesSaved: number;
  incompatibleSkipped: number;
  usedLimitedAnalysis: boolean;
  notice: string;
  error?: string;
}

export interface ForensicMatch {
  id: string;
  lostCaseId: string;
  foundCaseId: string;
  lostOwnerId: string;
  foundOwnerId: string;
  participantIds: string[];
  overallScore: number;
  evidenceCoverage: number;
  breakdown: ForensicBreakdown;
  matchingCharacteristics: string[];
  conflictingCharacteristics: string[];
  missingEvidence: string[];
  recommendedAction: string;
  analysisMode?: AnalysisMode;
  analysisNotice?: string;
  status: 'candidate' | 'verifying' | 'verified' | 'rejected' | 'recovered';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface VerificationQuestion {
  id: string;
  prompt: string;
  focusArea: string;
  whyAsked: string;
}

export interface AttemptAuditEntry {
  attemptNumber: number;
  timestampUtc: string;
  timestampIst: string;
  consistencyScore: number;
  fraudRiskLevel: 'low' | 'elevated' | 'high';
  passed: boolean;
  aiUnavailable: boolean;
  indicators: string[];
}

export interface ManualReviewAuditRecord {
  reviewerUid: string;
  reviewerEmail: string;
  reviewReason: string;
  independentEvidenceSummary: string;
  reviewedAtUtc: string;
  reviewedAtIst: string;
  previousStatus: string;
  previousConsistencyScore: number;
}

export interface OwnershipVerification {
  id: string;
  matchId: string;
  lostOwnerId: string;
  foundOwnerId: string;
  participantIds: string[];
  initiatorId: string;
  claimantId: string;
  questions: VerificationQuestion[];
  sealedRubricToken: string;
  claimantAnswers: string[];
  fraudRiskLevel: 'pending' | 'low' | 'elevated' | 'high';
  consistencyScore: number;
  fraudSignals: string[];
  evaluationSummary: string;
  handoffPlan: string;
  verificationPassed?: boolean;
  insufficientEvidence?: boolean;
  aiUnavailable?: boolean;
  attemptCount?: number;
  maxAttempts?: number;
  attemptHistory?: AttemptAuditEntry[];
  sealedDecisionToken?: string;
  recoveryCode?: string;
  recoveryCodeHash?: string;
  recoveryCodeHint?: string;
  recoveryCodeIssuedAt?: unknown;
  recoveryCodeExpiresAt?: unknown;
  handoverConfirmedAt?: string;
  manualReviewAudit?: ManualReviewAuditRecord;
  status:
    | 'pending_claimant'
    | 'insufficient_evidence'
    | 'evaluated'
    | 'approved'
    | 'flagged'
    | 'recovered';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface TimelineEntry {
  id: string;
  timeLabel: string;
  activity: string;
  location: string;
  source: 'confirmed' | 'inferred';
  notes: string;
}

export interface SuggestedSearchLocation {
  placeName: string;
  reasoning: string;
  priority: 'primary' | 'secondary';
}

export interface InterviewTurn {
  role: 'agent' | 'witness';
  text: string;
  focus?: string;
}

export interface MemoryInterview {
  id: string;
  ownerId: string;
  itemSummary: string;
  status: 'in_progress' | 'completed' | 'converted';
  turns: InterviewTurn[];
  timeline: TimelineEntry[];
  confirmedFacts: string[];
  uncertainInfo: string[];
  suggestedLocations: SuggestedSearchLocation[];
  generatedCaseId: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface BureauNotification {
  id: string;
  userId: string;
  actorId: string;
  title: string;
  message: string;
  type: 'match_found' | 'verification_requested' | 'verification_result' | 'recovery_update';
  relatedCaseId: string;
  relatedMatchId: string;
  read: boolean;
  createdAt?: unknown;
}
