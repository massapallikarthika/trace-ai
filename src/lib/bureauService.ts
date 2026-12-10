import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  deleteDoc,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from './firebase.ts';
import { formatIndianLocationLine } from './indianGeoTime.ts';
import { canTransitionCaseStatus, canTransitionMatchStatus } from './workflowTransitions.ts';
import type {
  BureauNotification,
  CasePrivateSecret,
  CaseStatus,
  CaseType,
  ForensicMatch,
  ForensicProfile,
  InvestigationCase,
  MemoryInterview,
  OwnershipVerification,
  VaultItem,
} from '../types.ts';

function toMillis(ts: unknown): number {
  if (!ts) return 0;
  if (typeof ts === 'object' && ts !== null && 'toMillis' in ts && typeof (ts as { toMillis: () => number }).toMillis === 'function') {
    return (ts as { toMillis: () => number }).toMillis();
  }
  if (typeof ts === 'string') {
    const parsed = Date.parse(ts);
    return Number.isNaN(parsed) ? 0 : parsed;
  }
  return 0;
}

function sortByNewest<T extends { createdAt?: unknown }>(items: T[]): T[] {
  return [...items].sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt));
}

function clip(val: string, maxLen: number): string {
  return (val || '').trim().slice(0, maxLen);
}

function generateId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}-${Date.now()}-${rand}`;
}

export function generateCaseNumber(): string {
  const num = Math.floor(1000 + Math.random() * 8999);
  return `TR-2026-${num}`;
}

export function generateRegistrationId(): string {
  const num = Math.floor(1000 + Math.random() * 8999);
  return `DV-2026-${num}`;
}

export async function ensureUserProfile(): Promise<void> {
  const user = auth.currentUser;
  if (!user) return;
  const path = `users/${user.uid}`;
  try {
    const ref = doc(db, 'users', user.uid);
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        uid: user.uid,
        displayName: clip(user.displayName || 'Bureau Member', 80),
        role: 'member',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function fetchBureauCases(): Promise<InvestigationCase[]> {
  if (!auth.currentUser) return [];
  const path = 'cases';
  try {
    const q = query(
      collection(db, path),
      where('visibility', '==', 'bureau'),
      limit(60)
    );
    const snap = await getDocs(q);
    return sortByNewest(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<InvestigationCase, 'id'>) })));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function fetchUserCases(uid: string): Promise<InvestigationCase[]> {
  const path = 'cases';
  try {
    const q = query(
      collection(db, path),
      where('ownerId', '==', uid),
      limit(50)
    );
    const snap = await getDocs(q);
    return sortByNewest(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<InvestigationCase, 'id'>) })));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function createInvestigationCase(input: {
  type: CaseType;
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
  eventTimeStartUtc?: string;
  eventTimeEndUtc?: string;
  isApproximateTime?: boolean;
  timeRangeLabel?: string;
  imageSrc: string;
  forensicProfile: ForensicProfile;
  linkedVaultId?: string;
  privateSecret?: {
    secretDetails: string;
    serialOrEngraving: string;
    hiddenContents: string;
  };
}): Promise<InvestigationCase> {
  const user = auth.currentUser;
  if (!user) throw new Error('Sign in required to open a case.');
  const caseId = generateId('case');
  const caseNumber = generateCaseNumber();

  const startUtcIso = input.eventTimeStartUtc || input.eventTimestamp;
  const parsedMs = Date.parse(startUtcIso);
  const utcDate = Number.isFinite(parsedMs) ? new Date(parsedMs) : new Date();
  const normalizedStartUtc = utcDate.toISOString();
  const endUtcIso = input.eventTimeEndUtc || normalizedStartUtc;

  const hasCoords = Boolean(
    input.hasCoordinates &&
      Number.isFinite(input.latitude) &&
      Number.isFinite(input.longitude) &&
      (Math.abs(input.latitude) > 0.0001 || Math.abs(input.longitude) > 0.0001)
  );

  const formattedLocationName =
    input.locationName.trim() ||
    formatIndianLocationLine({
      locality: input.locality,
      landmark: input.landmark,
      city: input.city,
      district: input.district,
      state: input.state,
      pinCode: input.pinCode,
    });

  const payload = {
    caseNumber,
    type: input.type,
    ownerId: user.uid,
    ownerLabel: clip(user.displayName || 'Verified Member', 80),
    visibility: 'bureau' as const,
    status: 'open' as const,
    title: clip(input.title, 120),
    category: clip(input.category, 60),
    description: clip(input.description, 2000),
    locationName: clip(formattedLocationName, 160),
    country: clip(input.country || 'India', 40),
    state: clip(input.state || '', 80),
    district: clip(input.district || '', 80),
    city: clip(input.city || '', 80),
    locality: clip(input.locality || '', 100),
    landmark: clip(input.landmark || '', 120),
    pinCode: clip(input.pinCode || '', 10),
    placeType: clip(input.placeType || '', 60),
    hasCoordinates: hasCoords,
    latitude: hasCoords ? input.latitude : 0,
    longitude: hasCoords ? input.longitude : 0,
    eventTimestamp: clip(normalizedStartUtc, 40),
    eventUtcTimestamp: Timestamp.fromDate(utcDate),
    eventTimeStartUtc: clip(normalizedStartUtc, 40),
    eventTimeEndUtc: clip(endUtcIso, 40),
    isApproximateTime: Boolean(input.isApproximateTime),
    timeRangeLabel: clip(input.timeRangeLabel || '', 80),
    imageSrc: clip(input.imageSrc, 250000),
    forensicProfile: input.forensicProfile,
    ...(input.linkedVaultId ? { linkedVaultId: clip(input.linkedVaultId, 128) } : {}),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'cases', caseId), payload);
    if (
      input.privateSecret &&
      (input.privateSecret.secretDetails.trim() ||
        input.privateSecret.serialOrEngraving.trim() ||
        input.privateSecret.hiddenContents.trim())
    ) {
      await setDoc(doc(db, 'cases', caseId, 'private_secrets', 'details'), {
        caseId,
        ownerId: user.uid,
        secretDetails: clip(input.privateSecret.secretDetails, 1500),
        serialOrEngraving: clip(input.privateSecret.serialOrEngraving, 200),
        hiddenContents: clip(input.privateSecret.hiddenContents, 500),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    return {
      id: caseId,
      ...payload,
      eventUtcTimestamp: normalizedStartUtc,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `cases/${caseId}`);
  }
}

export async function fetchCasePrivateSecret(caseId: string): Promise<CasePrivateSecret | null> {
  const path = `cases/${caseId}/private_secrets/details`;
  try {
    const snap = await getDoc(doc(db, 'cases', caseId, 'private_secrets', 'details'));
    if (!snap.exists()) return null;
    return snap.data() as CasePrivateSecret;
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }
}

export async function updateOwnCaseStatus(caseId: string, status: CaseStatus): Promise<void> {
  const path = `cases/${caseId}`;
  try {
    const snap = await getDoc(doc(db, 'cases', caseId));
    if (snap.exists()) {
      const currentStatus = (snap.data() as { status?: CaseStatus }).status;
      if (currentStatus && !canTransitionCaseStatus(currentStatus, status)) {
        throw new Error(`Invalid case workflow transition from "${currentStatus}" to "${status}".`);
      }
    }
    await updateDoc(doc(db, 'cases', caseId), {
      status,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function fetchUserMatches(uid: string): Promise<ForensicMatch[]> {
  const path = 'matches';
  try {
    const q = query(
      collection(db, path),
      where('participantIds', 'array-contains', uid),
      limit(60)
    );
    const snap = await getDocs(q);
    return sortByNewest(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ForensicMatch, 'id'>) })));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function saveForensicMatch(
  match: Omit<ForensicMatch, 'id' | 'createdAt' | 'updatedAt'>
): Promise<{ match: ForensicMatch; isNew: boolean }> {
  const matchId = `m-${match.lostCaseId}-${match.foundCaseId}`.slice(0, 120);
  const path = `matches/${matchId}`;
  try {
    const existingSnap = await getDoc(doc(db, 'matches', matchId));
    const clippedAnalysisNotice = match.analysisNotice ? clip(match.analysisNotice, 300) : undefined;
    if (existingSnap.exists()) {
      const existingData = existingSnap.data() as Omit<ForensicMatch, 'id'>;
      // Only refresh candidate matches; never overwrite verifying/verified/rejected/recovered records
      if (existingData.status === 'candidate') {
        await updateDoc(doc(db, 'matches', matchId), {
          overallScore: match.overallScore,
          evidenceCoverage: match.evidenceCoverage,
          breakdown: match.breakdown,
          matchingCharacteristics: match.matchingCharacteristics.slice(0, 15),
          conflictingCharacteristics: match.conflictingCharacteristics.slice(0, 15),
          missingEvidence: match.missingEvidence.slice(0, 15),
          recommendedAction: clip(match.recommendedAction, 400),
          ...(match.analysisMode ? { analysisMode: match.analysisMode } : {}),
          ...(clippedAnalysisNotice ? { analysisNotice: clippedAnalysisNotice } : {}),
          updatedAt: serverTimestamp(),
        });
        return {
          match: {
            id: existingSnap.id,
            ...existingData,
            overallScore: match.overallScore,
            evidenceCoverage: match.evidenceCoverage,
            breakdown: match.breakdown,
            matchingCharacteristics: match.matchingCharacteristics.slice(0, 15),
            conflictingCharacteristics: match.conflictingCharacteristics.slice(0, 15),
            missingEvidence: match.missingEvidence.slice(0, 15),
            recommendedAction: clip(match.recommendedAction, 400),
            analysisMode: match.analysisMode || existingData.analysisMode,
            analysisNotice: clippedAnalysisNotice || existingData.analysisNotice,
            updatedAt: new Date().toISOString(),
          },
          isNew: false,
        };
      }
      return {
        match: { id: existingSnap.id, ...existingData },
        isNew: false,
      };
    }
    const payload = {
      ...match,
      matchingCharacteristics: match.matchingCharacteristics.slice(0, 15),
      conflictingCharacteristics: match.conflictingCharacteristics.slice(0, 15),
      missingEvidence: match.missingEvidence.slice(0, 15),
      recommendedAction: clip(match.recommendedAction, 400),
      ...(match.analysisMode ? { analysisMode: match.analysisMode } : {}),
      ...(clippedAnalysisNotice ? { analysisNotice: clippedAnalysisNotice } : {}),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    await setDoc(doc(db, 'matches', matchId), payload);
    return {
      match: {
        id: matchId,
        ...payload,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      },
      isNew: true,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function updateMatchStatus(
  matchId: string,
  status: ForensicMatch['status'],
  recommendedAction: string
): Promise<void> {
  const path = `matches/${matchId}`;
  try {
    const snap = await getDoc(doc(db, 'matches', matchId));
    if (snap.exists()) {
      const currentStatus = (snap.data() as { status?: ForensicMatch['status'] }).status;
      if (currentStatus && !canTransitionMatchStatus(currentStatus, status)) {
        throw new Error(`Invalid match workflow transition from "${currentStatus}" to "${status}".`);
      }
    }
    await updateDoc(doc(db, 'matches', matchId), {
      status,
      recommendedAction: clip(recommendedAction, 400),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function fetchUserVaultItems(uid: string): Promise<VaultItem[]> {
  const path = 'vault_items';
  try {
    const q = query(
      collection(db, path),
      where('ownerId', '==', uid),
      limit(50)
    );
    const snap = await getDocs(q);
    return sortByNewest(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<VaultItem, 'id'>) })));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function createVaultItem(input: Omit<VaultItem, 'id' | 'registrationId' | 'ownerId' | 'createdAt' | 'updatedAt'>): Promise<VaultItem> {
  const user = auth.currentUser;
  if (!user) throw new Error('Sign in required to register item in Digital Vault.');
  const itemId = generateId('vault');
  const registrationId = generateRegistrationId();
  const payload = {
    registrationId,
    ownerId: user.uid,
    name: clip(input.name, 120),
    category: clip(input.category, 60),
    brandModel: clip(input.brandModel, 120),
    purchaseDate: clip(input.purchaseDate, 40),
    visualCharacteristics: input.visualCharacteristics,
    distinctiveMarks: input.distinctiveMarks.slice(0, 12),
    privateOwnershipEvidence: clip(input.privateOwnershipEvidence, 2000),
    imageGallery: input.imageGallery.slice(0, 4).map((s) => clip(s, 200000)),
    fingerprintHash: clip(input.fingerprintHash, 128),
    status: input.status,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'vault_items', itemId), payload);
    return {
      id: itemId,
      ...payload,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `vault_items/${itemId}`);
  }
}

export async function updateVaultItemStatus(itemId: string, status: VaultItem['status']): Promise<void> {
  try {
    await updateDoc(doc(db, 'vault_items', itemId), {
      status,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `vault_items/${itemId}`);
  }
}

export async function deleteVaultItem(itemId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'vault_items', itemId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `vault_items/${itemId}`);
  }
}

export async function fetchUserVerifications(uid: string): Promise<OwnershipVerification[]> {
  const path = 'verifications';
  try {
    const q = query(
      collection(db, path),
      where('participantIds', 'array-contains', uid),
      limit(50)
    );
    const snap = await getDocs(q);
    return sortByNewest(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<OwnershipVerification, 'id'>) })));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function getFirebaseAuthHeaders(): Promise<Record<string, string>> {
  const user = auth.currentUser;
  if (!user) throw new Error('Authentication required. Please sign in to continue.');
  const token = await user.getIdToken();
  return {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${token}`,
  };
}

export function isCurrentUserDesignatedReviewer(): boolean {
  const email = auth.currentUser?.email?.trim().toLowerCase() || '';
  return email === 'massapallih@gmail.com';
}

export async function createVerificationChallenge(
  input: Omit<OwnershipVerification, 'id' | 'createdAt' | 'updatedAt'>
): Promise<OwnershipVerification> {
  const verificationId = generateId('ver');
  const payload = {
    ...input,
    questions: input.questions.slice(0, 5),
    sealedRubricToken: clip(input.sealedRubricToken, 8000),
    claimantAnswers: input.claimantAnswers.slice(0, 5),
    fraudSignals: input.fraudSignals.slice(0, 10),
    evaluationSummary: clip(input.evaluationSummary, 1500),
    handoffPlan: clip(input.handoffPlan, 1000),
    ...(input.sealedDecisionToken
      ? { sealedDecisionToken: clip(input.sealedDecisionToken, 8000) }
      : {}),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'verifications', verificationId), payload);
    return {
      id: verificationId,
      ...payload,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `verifications/${verificationId}`);
  }
}

export async function submitVerificationEvaluation(
  verificationId: string,
  data: {
    claimantAnswers: string[];
    fraudRiskLevel: OwnershipVerification['fraudRiskLevel'];
    consistencyScore: number;
    fraudSignals: string[];
    evaluationSummary: string;
    verificationPassed: boolean;
    aiUnavailable: boolean;
    attemptCount: number;
    attemptHistory: NonNullable<OwnershipVerification['attemptHistory']>;
    sealedDecisionToken: string;
    status: 'evaluated' | 'flagged';
  }
): Promise<void> {
  const path = `verifications/${verificationId}`;
  try {
    await updateDoc(doc(db, 'verifications', verificationId), {
      claimantAnswers: data.claimantAnswers.slice(0, 5),
      fraudRiskLevel: data.fraudRiskLevel,
      consistencyScore: data.consistencyScore,
      fraudSignals: data.fraudSignals.slice(0, 10),
      evaluationSummary: clip(data.evaluationSummary, 1500),
      verificationPassed: Boolean(data.verificationPassed),
      aiUnavailable: Boolean(data.aiUnavailable),
      attemptCount: Math.max(1, Math.min(3, Math.trunc(data.attemptCount))),
      attemptHistory: data.attemptHistory.slice(0, 5),
      sealedDecisionToken: clip(data.sealedDecisionToken, 8000),
      status: data.status,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function updateVerificationDecision(
  verificationId: string,
  status: 'approved' | 'flagged' | 'recovered',
  handoffPlan?: string,
  recoveryRelease?: {
    recoveryCodeHash: string;
    recoveryCodeHint: string;
    issuedAtUtc: string;
    expiresAtMs: number;
    manualReviewAudit?: NonNullable<OwnershipVerification['manualReviewAudit']>;
  },
  handoverConfirmation?: {
    handoverConfirmedAt: string;
  }
): Promise<void> {
  const path = `verifications/${verificationId}`;
  try {
    if (status === 'recovered') {
      if (!handoverConfirmation?.handoverConfirmedAt) {
        throw new Error('Server-verified handover confirmation timestamp is required to mark an item recovered.');
      }
      await updateDoc(doc(db, 'verifications', verificationId), {
        handoverConfirmedAt: clip(handoverConfirmation.handoverConfirmedAt, 40),
        status: 'recovered',
        updatedAt: serverTimestamp(),
      });
      return;
    }

    await updateDoc(doc(db, 'verifications', verificationId), {
      ...(handoffPlan !== undefined ? { handoffPlan: clip(handoffPlan, 1000) } : {}),
      ...(recoveryRelease
        ? {
            recoveryCodeHash: clip(recoveryRelease.recoveryCodeHash, 128),
            recoveryCodeHint: clip(recoveryRelease.recoveryCodeHint, 32),
            recoveryCodeIssuedAt: Timestamp.fromDate(new Date(recoveryRelease.issuedAtUtc)),
            recoveryCodeExpiresAt: Timestamp.fromMillis(recoveryRelease.expiresAtMs),
            ...(recoveryRelease.manualReviewAudit
              ? { manualReviewAudit: recoveryRelease.manualReviewAudit }
              : {}),
          }
        : {}),
      status,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function fetchUserInterviews(uid: string): Promise<MemoryInterview[]> {
  const path = 'interviews';
  try {
    const q = query(
      collection(db, path),
      where('ownerId', '==', uid),
      limit(30)
    );
    const snap = await getDocs(q);
    return sortByNewest(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<MemoryInterview, 'id'>) })));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function saveMemoryInterview(
  interviewId: string | null,
  data: Omit<MemoryInterview, 'id' | 'createdAt' | 'updatedAt'>
): Promise<MemoryInterview> {
  const id = interviewId || generateId('int');
  const path = `interviews/${id}`;
  try {
    if (!interviewId) {
      const payload = {
        ...data,
        itemSummary: clip(data.itemSummary, 300),
        turns: data.turns.slice(0, 24),
        timeline: data.timeline.slice(0, 20),
        confirmedFacts: data.confirmedFacts.slice(0, 20),
        uncertainInfo: data.uncertainInfo.slice(0, 20),
        suggestedLocations: data.suggestedLocations.slice(0, 10),
        generatedCaseId: clip(data.generatedCaseId, 128),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      await setDoc(doc(db, 'interviews', id), payload);
      return { id, ...payload, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() };
    } else {
      await updateDoc(doc(db, 'interviews', id), {
        itemSummary: clip(data.itemSummary, 300),
        status: data.status,
        turns: data.turns.slice(0, 24),
        timeline: data.timeline.slice(0, 20),
        confirmedFacts: data.confirmedFacts.slice(0, 20),
        uncertainInfo: data.uncertainInfo.slice(0, 20),
        suggestedLocations: data.suggestedLocations.slice(0, 10),
        generatedCaseId: clip(data.generatedCaseId, 128),
        updatedAt: serverTimestamp(),
      });
      return { id, ...data };
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function fetchUserNotifications(uid: string): Promise<BureauNotification[]> {
  const path = 'notifications';
  try {
    const q = query(
      collection(db, path),
      where('userId', '==', uid),
      limit(30)
    );
    const snap = await getDocs(q);
    return sortByNewest(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<BureauNotification, 'id'>) })));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function createBureauNotification(
  input: Omit<BureauNotification, 'id' | 'createdAt'>
): Promise<void> {
  const id = generateId('notif');
  try {
    await setDoc(doc(db, 'notifications', id), {
      ...input,
      title: clip(input.title, 140),
      message: clip(input.message, 500),
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `notifications/${id}`);
  }
}

export async function markNotificationRead(id: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'notifications', id), { read: true });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `notifications/${id}`);
  }
}

export async function seedReferenceBureauCases(): Promise<InvestigationCase[]> {
  const user = auth.currentUser;
  if (!user) throw new Error('Sign in required.');

  const nowMs = Date.now();
  const samples = [
    {
      type: 'found' as const,
      title: 'Vintage 35mm Rangefinder Camera (Cognac Strap)',
      category: 'Camera & Optics',
      description:
        'Silver and black mechanical rangefinder camera found resting on a granite bench near Platform 1 Foot-Over-Bridge at Secunderabad Junction. Worn brown leather strap with brass rivets and a noticeable brass-colored scuff on the top-left corner plate.',
      locationName: 'Secunderabad Railway Station Platform 1, Hyderabad, Telangana – 500003',
      country: 'India',
      state: 'Telangana',
      district: 'Hyderabad',
      city: 'Hyderabad',
      locality: 'Secunderabad Junction',
      landmark: 'Platform 1 Foot-Over-Bridge & RPF Help Desk',
      pinCode: '500003',
      placeType: 'Railway Station',
      hasCoordinates: true,
      latitude: 17.4344,
      longitude: 78.5013,
      eventTimestamp: new Date(nowMs - 1000 * 60 * 60 * 5).toISOString(),
      imageSrc: '/src/assets/images/evidence_leather_camera_1796879184510.jpg',
      forensicProfile: {
        category: 'Camera & Optics',
        brandModel: 'Classic 35mm Rangefinder M-Series',
        primaryColor: 'Silver',
        secondaryColor: 'Black / Cognac Leather',
        shape: 'Rectangular mechanical camera body with protruding 35mm lens hood',
        material: 'Brushed chrome metal, vulcanite grip, stitched leather',
        scratches: ['Brass wear chip on top-left corner near frame lever'],
        stickers: [],
        damage: ['Light patina and edge wear on leather strap eyelets'],
        distinctiveMarks: ['35mm Summicron-style vented lens hood', 'Double-rivet cognac leather strap'],
        confidenceNotes: 'Clear daylight photograph with unobstructed top-plate wear.',
      },
      privateSecret: {
        secretDetails: 'A partially exposed roll of Ilford HP5 400 black-and-white film is loaded inside; frame counter is on #19.',
        serialOrEngraving: '1024508 engraved on accessory shoe mount',
        hiddenContents: 'Small yellow filter ring inside front lens cap',
      },
    },
    {
      type: 'found' as const,
      title: 'Brushed Steel Mechanical Field Watch (Olive Strap)',
      category: 'Watches & Jewelry',
      description:
        'Analog mechanical field watch with cream dial and olive woven canvas strap turned in at the Central Library Reading Room Help Desk, Delhi University North Campus. Faint hairline bezel scuff near the 2 o-clock marker.',
      locationName: 'Delhi University North Campus Central Library, Delhi (NCT) – 110007',
      country: 'India',
      state: 'Delhi (NCT)',
      district: 'North Delhi',
      city: 'New Delhi',
      locality: 'University Enclave, North Campus',
      landmark: 'Central Library Reading Room Desk 4',
      pinCode: '110007',
      placeType: 'College / University',
      hasCoordinates: true,
      latitude: 28.6892,
      longitude: 77.2116,
      eventTimestamp: new Date(nowMs - 1000 * 60 * 60 * 14).toISOString(),
      imageSrc: '/src/assets/images/evidence_mechanical_watch_1796879184208.jpg',
      forensicProfile: {
        category: 'Watches & Jewelry',
        brandModel: 'Automatic Field Watch (17 Jewels)',
        primaryColor: 'Cream / Brushed Steel',
        secondaryColor: 'Olive Green',
        shape: 'Round 38mm watch case with two-piece canvas strap',
        material: 'Brushed stainless steel, woven canvas, mineral crystal',
        scratches: ['Hairline scuff on upper-right bezel near 2 o-clock'],
        stickers: [],
        damage: ['Minor fraying along olive strap keeper edge'],
        distinctiveMarks: ['Red-tipped seconds hand', '24-hour inner track numerals'],
        confidenceNotes: 'High-clarity dial and strap weave visible.',
      },
      privateSecret: {
        secretDetails: 'Caseback carries faint watchmaker service etching from Chandni Chowk dated October 2024.',
        serialOrEngraving: 'Initials R.K. scratched lightly inside lower lug',
        hiddenContents: 'None',
      },
    },
    {
      type: 'found' as const,
      title: 'Matte Charcoal Wireless Headphones with Geometric Sticker',
      category: 'Electronics & Audio',
      description:
        'Over-ear noise-cancelling headphones found near Gate B / Purple Line concourse after alighting at Indiranagar Namma Metro Station, Bengaluru. Features a distinctive terracotta-copper geometric triangle decal on the right earcup.',
      locationName: 'Indiranagar Namma Metro Station, Bengaluru, Karnataka – 560038',
      country: 'India',
      state: 'Karnataka',
      district: 'Bengaluru Urban',
      city: 'Bengaluru',
      locality: 'Indiranagar 100 Feet Road',
      landmark: 'Namma Metro Purple Line Concourse Desk',
      pinCode: '560038',
      placeType: 'Metro Station',
      hasCoordinates: true,
      latitude: 12.9784,
      longitude: 77.6387,
      eventTimestamp: new Date(nowMs - 1000 * 60 * 60 * 20).toISOString(),
      imageSrc: '/src/assets/images/evidence_headphones_case_1796879184567.jpg',
      forensicProfile: {
        category: 'Electronics & Audio',
        brandModel: 'Sony WH-Series Over-Ear Wireless Headphones',
        primaryColor: 'Matte Charcoal Black',
        secondaryColor: 'Terracotta Copper',
        shape: 'Over-ear folding headband with oval earcups',
        material: 'Matte polycarbonate, synthetic leather earpads, brushed metal hinge',
        scratches: ['Light rub mark along left headband slider'],
        stickers: ['Terracotta geometric triangle decal centered on outer earcup'],
        damage: [],
        distinctiveMarks: ['USB-C braided charging cable bundled alongside'],
        confidenceNotes: 'Earcup decal and model branding clearly visible.',
      },
      privateSecret: {
        secretDetails: 'Bluetooth device pairing name is customized to a personal studio label.',
        serialOrEngraving: 'Tiny nick on inner right earcup foam seam',
        hiddenContents: 'Braided USB-C cable tied with matte black cord',
      },
    },
    {
      type: 'found' as const,
      title: 'Forest Green Brass Fountain Pen & Cream Pocket Journal',
      category: 'Stationery & Documents',
      description:
        'Faceted dark green and knurled brass fountain pen found beside a cream pebbled leather pocket notebook at a courtyard table near Fergusson College Road, Shivajinagar, Pune.',
      locationName: 'FC Road, Shivajinagar, Pune, Maharashtra – 411004',
      country: 'India',
      state: 'Maharashtra',
      district: 'Pune',
      city: 'Pune',
      locality: 'Shivajinagar / FC Road',
      landmark: 'Opposite Fergusson College Main Gate',
      pinCode: '411004',
      placeType: 'College / University',
      hasCoordinates: true,
      latitude: 18.5228,
      longitude: 73.8414,
      eventTimestamp: new Date(nowMs - 1000 * 60 * 60 * 28).toISOString(),
      imageSrc: '/src/assets/images/evidence_fountain_pen_1796879185327.jpg',
      forensicProfile: {
        category: 'Stationery & Documents',
        brandModel: 'Kaweco-style Faceted Fountain Pen & Leather Journal',
        primaryColor: 'Forest Green',
        secondaryColor: 'Brushed Brass / Cream',
        shape: 'Octagonal pocket fountain pen paired with A6 rounded-corner notebook',
        material: 'Anodized aluminum, brass grip section, pebbled leather',
        scratches: ['Patina and micro-scratches on knurled brass grip'],
        stickers: [],
        damage: ['Corner scuffing on lower spine of cream notebook'],
        distinctiveMarks: ['Gold-plated steel nib', 'Black elastic closure band'],
        confidenceNotes: 'Both pen and journal photographed together on desk.',
      },
      privateSecret: {
        secretDetails: 'Inside front cover has an architectural sketch and a 3-word handwritten note.',
        serialOrEngraving: 'Nib size F engraved with dark teal ink residue',
        hiddenContents: 'Folded museum entry ticket tucked inside back pocket',
      },
    },
  ];

  const created: InvestigationCase[] = [];
  for (const s of samples) {
    const c = await createInvestigationCase(s);
    created.push(c);
  }
  return created;
}
