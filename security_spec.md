# TRACE AI Security Specification & Payload TDD

## 1. Data Invariants
1. **Identity Integrity**: Every user-owned document (`users`, `cases`, `private_secrets`, `vault_items`, `interviews`, `notifications`) must enforce `ownerId == request.auth.uid` (or `userId == request.auth.uid`) on creation and keep ownership immutable on update.
2. **Private Vault & Secret Isolation**: `vault_items` and `cases/{caseId}/private_secrets` are strictly isolated to the owning user (`request.auth.uid == resource.data.ownerId`), preventing any other user from reading private serial numbers, hidden markings, or ownership proof.
3. **Referential Match Integrity**: A `matches` document cannot exist unless both `lostCaseId` and `foundCaseId` reference existing `cases` documents whose `ownerId` values match `lostOwnerId` and `foundOwnerId`, and the creator is one of the two participants.
4. **Verification Terminal Locking**: Once an `OwnershipVerification` reaches `recovered` or `approved`, or a `ForensicMatch` reaches `recovered`, non-admin users cannot revert or overwrite terminal outcome states.
5. **Temporal Integrity**: `createdAt` and `updatedAt` must strictly equal `request.time`.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Identity Spoofing on Case Creation**: `{ ownerId: "victim-uid", title: "Camera", ... }` sent by `"attacker-uid"` -> Rejected (`ownerId != request.auth.uid`).
2. **Role Self-Elevation**: `{ uid: "attacker-uid", displayName: "Attacker", role: "admin", ... }` -> Rejected (`role != 'member'`).
3. **Ghost Field Shadow Update**: `updateDoc(caseRef, { title: "Updated", isAdminVerified: true })` -> Rejected (`affectedKeys().hasOnly(...)` & `hasOnly(...)` schema check).
4. **Unverified Email Write**: Authenticated token with `email_verified: false` attempting `create` on `cases` -> Rejected (`isVerified()` check).
5. **Vault Cross-User List Scrape**: `getDocs(collection(db, "vault_items"))` without owner constraint or as non-owner -> Rejected (`resource.data.ownerId == request.auth.uid`).
6. **Private Secret Snooping**: `getDoc(doc(db, "cases/c1/private_secrets/details"))` by finder or claimant who is not `c1.ownerId` -> Rejected (Master Gate `get(/cases/c1).data.ownerId == request.auth.uid`).
7. **Orphan Match Injection**: Creating `matches/m1` pointing to non-existent `lostCaseId: "fake-id"` -> Rejected (`exists()` referential check).
8. **Third-Party Match Fabrication**: `"attacker-uid"` creating a match between `"user-a"` and `"user-b"` -> Rejected (`request.auth.uid in incoming().participantIds`).
9. **Resource Exhaustion / ID Poisoning**: Document ID of 2000 characters or `description` > 2000 chars -> Rejected (`isValidId()` and `.size()` limits).
10. **Array Type Poisoning**: `matchingCharacteristics: [12345]` instead of strings or > 15 items -> Rejected (Total Array Guarding).
11. **Temporal Backdating**: `{ createdAt: "2020-01-01T00:00:00Z" }` -> Rejected (`createdAt == request.time`).
12. **Unsolicited Notification Spam**: `"attacker-uid"` creating a notification for `"victim-uid"` without a shared `relatedMatchId` -> Rejected (Master Gate match participant check).
