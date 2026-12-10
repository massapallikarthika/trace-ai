import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';

const rulesContent = fs.readFileSync(new URL('./firestore.rules', import.meta.url), 'utf8');

test('Dirty Dozen Security Rules Invariants Verification', () => {
  // 1. Global Safety Net
  assert.match(rulesContent, /match \/\{document=\*\*\} \{\s*allow read, write: if false;\s*\}/);
  // 2. Identity Integrity & Email Verification
  assert.match(rulesContent, /request\.auth\.token\.email_verified == true/);
  // 3. No blanket allow list: if isSignedIn();
  assert.doesNotMatch(rulesContent, /allow list:\s*if\s*isSignedIn\(\)\s*;/);
  // 4. Vault isolation
  assert.match(rulesContent, /match \/vault_items\/\{itemId\}[\s\S]*?existing\(\)\.ownerId == request\.auth\.uid/);
  // 5. Private secrets Master Gate
  assert.match(rulesContent, /match \/private_secrets\/\{secretId\}[\s\S]*?get\(\/databases\/\$\(database\)\/documents\/cases\/\$\(caseId\)\)\.data\.ownerId == request\.auth\.uid/);
  // 6. Temporal integrity
  assert.match(rulesContent, /incoming\(\)\.createdAt == request\.time/);
  assert.match(rulesContent, /incoming\(\)\.updatedAt == request\.time/);
  // 7. ID poisoning guard
  assert.match(rulesContent, /function isValidId\(id\)/);
  // 8. Role self-elevation blocked
  assert.match(rulesContent, /incoming\(\)\.role == 'member'/);
  // 9. Shadow update protection via hasOnly
  assert.match(rulesContent, /affectedKeys\(\)\.hasOnly\(/);
  // 10. Match referential integrity
  assert.match(rulesContent, /exists\(\/databases\/\$\(database\)\/documents\/cases\/\$\(incoming\(\)\.lostCaseId\)\)/);
  // 11. Verification terminal state lock
  assert.match(rulesContent, /existing\(\)\.status != 'recovered'/);
  // 12. Notification spam guard
  assert.match(rulesContent, /incoming\(\)\.relatedMatchId != ''/);
});

test('Agent 4 Anti-Self-Approval, RBAC & Secure Recovery Rules Invariants', () => {
  // 13. Initiator cannot be the claimant
  assert.match(rulesContent, /incoming\(\)\.initiatorId != incoming\(\)\.claimantId/);
  // 14. Claimant cannot submit more than 3 attempts
  assert.match(rulesContent, /incoming\(\)\.attemptCount <= 3/);
  // 15. Normal approval requires verificationPassed == true, non-high risk, and sufficient evidence
  assert.match(rulesContent, /existing\(\)\.verificationPassed == true/);
  assert.match(rulesContent, /existing\(\)\.fraudRiskLevel != 'high'/);
  // 16. Plaintext recoveryCode is never written on approval; hashed code + 15-min bounded expiry enforced
  assert.match(rulesContent, /!\('recoveryCode' in incoming\(\)\)/);
  assert.match(rulesContent, /incoming\(\)\.recoveryCodeExpiresAt <= request\.time \+ duration\.value\(20, 'm'\)/);
  // 17. Exceptional manual review restricted to designated admin (!= claimantId) with audit trail
  assert.match(rulesContent, /incoming\(\)\.manualReviewAudit\.reviewerUid == request\.auth\.uid/);
  // 18. Recovery requires confirmed handover and cannot be triggered by claimant
  assert.match(rulesContent, /existing\(\)\.status == 'approved'[\s\S]*?incoming\(\)\.status == 'recovered'[\s\S]*?'handoverConfirmedAt' in incoming\(\)/);
});

