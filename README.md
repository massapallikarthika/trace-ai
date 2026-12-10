# TRACE AI — Autonomous Forensic Intelligence & Recovery System

> **Every lost object leaves a trail.**  
> Built for **NIAT Annamacharya PromptWars** (*Challenge: The Lost & Found Detective*).  
> An India-first agentic Lost & Found investigation platform uniting multimodal Gemini AI forensics, cognitive witness memory reconstruction in Indian Standard Time (`Asia/Kolkata`), private digital item passports, and cryptographically secured ownership verification.

---

## Table of Contents

1. [Project Overview & Problem Statement](#project-overview--problem-statement)
2. [Real-World Use Cases](#real-world-use-cases)
3. [Four-Agent Forensic Architecture](#four-agent-forensic-architecture)
4. [System Architecture Diagram](#system-architecture-diagram)
5. [Five-Channel Forensic Matching Methodology](#five-channel-forensic-matching-methodology)
6. [India-First Geo & Time System](#india-first-geo--time-system)
7. [Firestore Database Structure](#firestore-database-structure)
8. [API Routes Overview](#api-routes-overview)
9. [Security, Privacy & Verification Guarantees](#security-privacy--verification-guarantees)
10. [Technology Stack](#technology-stack)
11. [Installation, Environment & Local Development](#installation-environment--local-development)
12. [Running Tests, Security Rules & Verification Gates](#running-tests-security-rules--verification-gates)
13. [Deploying to Google Cloud Run](#deploying-to-google-cloud-run)
14. [Assumptions, Known Limitations & Future Improvements](#assumptions-known-limitations--future-improvements)

---

## Project Overview & Problem Statement

Conventional Lost & Found noticeboards fail for four structural reasons:
1. **Unstructured Text Noise**: Vague posts ("Lost black bag near station") break keyword matching and bury legitimate leads.
2. **Missing Evidence Distortion**: Systems without explicit evidence-coverage tracking either silently drop incomplete reports or fabricate false confidence when photos are missing.
3. **Weak Ownership Verification**: Broadcasting identifying details publicly enables fraudulent claims, while unverified direct chat puts finders and claimants in awkward disputes.
4. **No Memory Recovery Workflow**: Distressed users often cannot pinpoint where an object slipped out during multi-leg commutes (hostel -> RTC bus -> railway platform -> auto-rickshaw).

**TRACE AI** addresses all four problems with an auditable **Modern Forensic Bureau & Digital Detective Studio** workspace—combining warm archival ivory paper (`#F5F2E9`), terracotta accents (`#C4512D`), forest green clearance indicators (`#263A32`), and structured investigative workflows built on Firebase Authentication, Cloud Firestore, Express, and Gemini AI (`@google/genai`).

---

## Real-World Use Cases

- **Student Losing a Campus ID Card or Notebook**: Reports the loss using Indian hostel/campus place tags (`Hostel`, `College / University Campus`) and IST 12-hour timestamps, while Agent 1 checks incoming found items along matching city/district/PIN records without fabricating matches when photographs are absent.
- **Traveller Losing a Backpack or Headphones in Indian Transit**: Uses **Agent 2 (Memory Reconstruction)** to step backward across Metro stations, TSRTC/APSRTC/KSRTC buses, and railway platforms in `Asia/Kolkata` (IST), then converts the confirmed route directly into a structured Lost Dossier.
- **Finder Without Owner Contact Information**: Uploads a found item photograph and seals non-public private clues (e.g., contents inside a pouch, engravings, IMEI suffix) inside `cases/{caseId}/private_secrets`. Agent 4 issues questions strictly from those sealed clues—never leaking expected answers publicly.
- **User With Incomplete Evidence (No Photo or Approximate Time)**: Submits a report with an approximate IST band (such as *Late Night Crossing Midnight: 10:00 PM – 04:00 AM IST*) and locality/PIN code only; TRACE awards `0/35` for the missing photo channel and lowers **Evidence Coverage** honestly rather than inflating Similarity Score.

---

## Four-Agent Forensic Architecture

| Agent | Role | Core Capabilities | Fallback & Honesty Behavior |
| --- | --- | --- | --- |
| **Agent 1 · Forensic Detective** | Automated intake & pairwise evidence scoring | Extracts brand/model, colors, material, scratches, stickers, damage via `/api/agents/forensic-extract` and scores Lost vs. Found compatibility across 5 weighted channels via `/api/agents/forensic-compare`. | `30s` per-request timeout, `75s` scan cap, max 2 retries honoring `Retry-After` on `503`/`429`, fallback to `gemini-3.5-flash-lite`, then deterministic **Limited Non-AI Analysis**—never hangs on `"Scanning..."`. |
| **Agent 2 · Memory Reconstruction** | Cognitive trail interview in IST | Conducts calm, step-by-step recall interviews (`/api/agents/memory-interview`), separates `confirmed` facts from `inferred` transitions, suggests realistic Indian transit help desks, and pre-fills Lost Dossiers. | Validates Gemini JSON strictly; on `503`/unconfigured outages logs witness testimony verbatim as a `confirmed` timeline entry under **Limited Non-AI Analysis**. |
| **Agent 3 · Digital Item Fingerprint** | Pre-loss owner Digital Item Vault | Registers multi-angle photos, owner-annotated wear marks, purchase dates, and private receipts into isolated `vault_items` passports (`/api/agents/vault-fingerprint`) with deterministic `FP-...` hashes, allowing pre-loss matching against active Found reports. | Explicitly labels fingerprints as supporting visual evidence (never unique biometric ID) and falls back deterministically if AI is unavailable. |
| **Agent 4 · Ownership Verification** | Evidence-grounded challenge & handover security | Generates questions strictly from sealed finder clues (`/api/agents/verify/generate-challenge`), evaluates answers (`/evaluate`), enforces a 3-attempt limit, blocks claimant self-approval (`/approve`), and issues single-use 15-minute handover codes (`/claimant-code`, `/confirm-handover`). | Returns `"Insufficient Evidence — Manual Review Required"` when private clues are absent; never auto-approves on AI errors (`aiUnavailable: true`). |

---

## System Architecture Diagram

```mermaid
flowchart LR
  User["Authenticated Browser Client<br/>(React 19 + TypeScript + Vite + Tailwind)"] -->|Google Sign-In / ID Token| Auth["Firebase Authentication"]
  User -->|Read/Write Dossiers, Vault, Matches, Alerts| DB["Cloud Firestore<br/>(Enforced by firestore.rules)"]
  User -->|JSON / Base64 + Bearer Token| API["Express Server (server.ts)<br/>Rate Limiters + Security Headers + Auth Middleware"]

  API --> Engine["server/forensicEngine.ts<br/>Agent 1 (Extract & Compare)"]
  API --> Orch["server/agentsOrchestrator.ts<br/>Agents 2 & 3 + Validation"]
  API --> Verify["server/verificationSecurity.ts<br/>Agent 4 AES-256-GCM Vault & Ledger"]

  Engine -->|@google/genai primary + fallback| Gemini["Gemini API<br/>gemini-4-hydrogen / gemini-3.5-flash-lite"]
  Orch -->|@google/genai + JSON schema validation| Gemini
  Verify -->|@google/genai evaluation + secret redaction| Gemini
```

---

## Five-Channel Forensic Matching Methodology

Agent 1 scores candidate pairs across **5 transparent channels** totaling `100` possible points, while separately tracking **Evidence Coverage (`0–100%`)**:

1. **Image Evidence (`35 pts`)**: Multimodal visual comparison when both Lost and Found dossiers carry valid images. Missing photos yield `0/35` and deduct `35%` from Evidence Coverage.
2. **Description Similarity (`20 pts`)**: Category-aware lexical and semantic alignment across physical traits, wear terms, and hardware descriptions.
3. **Distinctive Markings (`20 pts`)**: Corroboration of scratches, stickers, decals, engravings, and structural damage.
4. **Location Proximity (`15 pts`)**: Haversine distance when optional coordinates are attached, or normalized Indian administrative alignment (PIN code, locality, landmark, normalized city/district, state).
5. **Time Compatibility (`10 pts`)**: IST/UTC chronology verification ensuring the Found time window aligns sensibly with or follows the Lost window (rejecting impossible pre-loss finds unless anchored by a pre-loss Vault passport purchase date).

---

## India-First Geo & Time System

- **Timezone (`Asia/Kolkata`, UTC+05:30)**: All user-facing dates display in `DD/MM/YYYY` and 12-hour `AM/PM IST` format; internal records convert to UTC `ISO-8601` and Firestore `serverTimestamp()`. Supports exact clock times and 7 approximate IST bands (including midnight-crossing windows).
- **Geographic Coverage**: All **28 Indian States & 8 Union Territories**, validated 6-digit Indian PIN codes (`/^[1-9][0-9]{5}$/`), Indian transit/campus place types, optional browser GPS capture, and Google Maps verification links.
- **Administrative Place Normalization (`src/lib/indianGeoTime.ts`)**: Normalizes regional renames and district prefixes during formatting, filtering, and matching—such as `Kadapa` / `Y.S.R. Kadapa` / `Cuddapah`, `Bengaluru` / `Bangalore`, `Mumbai` / `Bombay`, `Prayagraj` / `Allahabad`, `Chennai` / `Madras`, `Kolkata` / `Calcutta`, and `Gurugram` / `Gurgaon`.

---

## Firestore Database Structure

| Collection / Subcollection | Purpose | Access Policy (`firestore.rules`) |
| --- | --- | --- |
| `users/{userId}` | Member profile & display metadata | Owner read/update (`displayName` only); role locked to `member` unless admin |
| `admins/{uid}` | Designated Bureau reviewer allowlist | Self/admin `get`; client list/write blocked |
| `cases/{caseId}` | Public Lost & Found investigation dossiers (`TR-2026-XXXX`) | Signed-in read for bureau-visible cases or owner; immutable `ownerId`/`caseNumber`/`type` |
| `cases/{caseId}/private_secrets/{secretId}` | Confidential finder/owner clues (`serialOrEngraving`, `hiddenContents`, `secretDetails`) | Strictly isolated to case owner or designated admin |
| `vault_items/{itemId}` | Agent 3 private Digital Ownership Passports (`DV-2026-XXXX`) | Strictly isolated to `ownerId` (or admin) |
| `matches/{matchId}` | Forensic Lost ↔ Found candidate matches & 5-channel breakdowns | Strictly scoped to `participantIds` (`lostOwnerId`, `foundOwnerId`) or admin; claimant cannot mark `verified`/`recovered` |
| `verifications/{verificationId}` | Agent 4 challenge questions, attempt history, sealed rubric/decision tokens, recovery hashes | Strictly participant-scoped; claimant can only increment `attemptCount` up to 3 (`evaluated`/`flagged`) and can never write `approved`, `recoveryCodeHash`, or `recovered` |
| `interviews/{interviewId}` | Agent 2 cognitive interview transcripts & timelines | Strictly isolated to `ownerId` |
| `notifications/{notificationId}` | Cross-account Bureau alerts (`match_found`, `verification_requested`, `verification_result`, `recovery_update`) | Readable by recipient; cross-account creation allowed only between verified match participants |

---

## API Routes Overview

| Method & Endpoint | Auth & Rate Limit | Responsibility |
| --- | --- | --- |
| `GET /api/health` | Public | Liveness & Gemini configuration check (`{ ok, aiConfigured, time }`) |
| `POST /api/agents/forensic-extract` | `agents` limiter (45 req/min/IP) | Extracts structured `ForensicProfile` with path/MIME-safe image resolution & deterministic fallback |
| `POST /api/agents/forensic-compare` | `agents` limiter (45 req/min/IP) | Evaluates pairwise compatibility + 5-channel score breakdown with deterministic fallback |
| `POST /api/agents/memory-interview` | `agents` limiter (45 req/min/IP) | Advances Agent 2 IST memory timeline with schema validation & deterministic fallback |
| `POST /api/agents/vault-fingerprint` | `agents` limiter (45 req/min/IP) | Extracts visual passport traits & SHA-256 `FP-...` signature |
| `POST /api/agents/verify/generate-challenge` | Firebase ID Token + `verify` limiter (25 req/min/IP) + `no-store` | Authorized finder/reviewer creates AES-256-GCM sealed challenge from private clues (or returns `insufficient_evidence`) |
| `POST /api/agents/verify/evaluate` | Firebase ID Token + `verify` limiter + `no-store` | Claimant-only evaluation against sealed rubric, anti-injection check, secret redaction, 3-attempt lock |
| `POST /api/agents/verify/approve` | Firebase ID Token + `verify` limiter + `no-store` | Authorized finder (or designated reviewer with audit fields) approves passing claim & generates 15-min HMAC-hashed recovery code |
| `GET /api/agents/verify/claimant-code` | Firebase ID Token + `verify` limiter + `no-store` | Allows solely the authenticated claimant (`caller.uid === claimantId`) to reveal their unredeemed code |
| `POST /api/agents/verify/confirm-handover` | Firebase ID Token + `verify` limiter + `no-store` | Authorized finder/reviewer redeems claimant's single-use code (`crypto.timingSafeEqual`, max 3 code tries) |

---

## Security, Privacy & Verification Guarantees

- **Zero Client-Side Secrets**: `GEMINI_API_KEY` and `TRACE_SEAL_SECRET` stay strictly inside Node server memory/env vars.
- **Prompt Injection Defense**: All untrusted user text and claimant replies are stripped of control characters, wrapped inside `<untrusted_input>...</untrusted_input>` boundaries (`server/validation.ts`), checked for injection patterns, and scrubbed via `redactPrivateSecrets()` before returning outputs.
- **Cryptographic Custody & Atomic Ledger**: Challenges and recovery codes are sealed with `AES-256-GCM`, hashed with `HMAC-SHA256`, compared using `crypto.timingSafeEqual`, persisted via atomic `.tmp` + rename (`VerificationSecurityStore`), and automatically pruned post-expiry.
- **Image & Path Confinement**: Uploaded images are MIME-checked (`jpeg`/`png`/`webp`), bounded (`<= 550 KB` decoded server-side), and local reference specimens are strictly confined inside `/src/assets/images/`.
- **HTTP Hardening**: `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`, `X-Powered-By` disabled, `trust proxy` enabled for Cloud Run IP rate limiting, and `Cache-Control: no-store` on all `/api/agents/verify/*` routes.

---

## Technology Stack

- **Frontend**: React 19, TypeScript (strict mode), Vite, Tailwind CSS v4, Lucide icons, Motion
- **Backend**: Node.js 22 native TypeScript (`server.ts`), Express 4
- **AI**: Google Gemini API (`@google/genai` SDK) using `gemini-4-hydrogen` + `gemini-3.5-flash-lite`
- **Identity & Data**: Firebase Authentication (Google Sign-In + Admin/ID Token verification), Cloud Firestore + `firestore.rules`
- **Deployment Target**: Docker + Google Cloud Run (`asia-east1`)

---

## Installation, Environment & Local Development

### Prerequisites
- **Node.js 22+** (`v22.23+`) and **npm**

### 1. Install Dependencies
```bash
npm install
```

### 2. Configure Environment Variables
Copy `.env.example` to `.env`:
```bash
cp .env.example .env
```

| Variable | Required | Purpose |
| --- | --- | --- |
| `GEMINI_API_KEY` | Recommended | Enables Gemini Flash multimodal extraction, comparison, memory interview, and vault fingerprinting. Without it, routes degrade safely to Limited Non-AI Analysis. |
| `TRACE_SEAL_SECRET` | Recommended in Prod | 32+ char secret for AES-256-GCM sealing and HMAC-SHA256 recovery code hashing. Generate a persistent secret in Cloud Run so issued tokens survive restarts. |
| `TRACE_REVIEWER_EMAILS` | Optional | Comma-separated email allowlist for Designated Bureau Reviewers in exceptional manual review overrides. |
| `PORT` | Optional | HTTP port (`3000` locally, `8080` on Cloud Run). |
| `APP_URL` | Optional | Hosted public service URL. |
| `VITE_GOOGLE_MAPS_API_KEY` | Optional | Build-time key for inline Google Maps Embed previews (search links always work without a key). |

### 3. Run Locally
```bash
npm run dev
```
Open `http://localhost:3000`.

---

## Running Tests, Security Rules & Verification Gates

```bash
# 1. Strict TypeScript check (noUnusedLocals, noUnusedParameters, strict)
npm run lint

# 2. Firestore security rules ESLint audit
npx eslint firestore.rules

# 3. Automated test suite (Resilience, Geo/IST, Agent 4 Security, Validation & Workflows)
npx tsx --test tests/forensicEngine.test.ts tests/agent4Security.test.ts tests/workflowAndValidation.test.ts firestore.rules.test.ts

# 4. Production Vite bundle
npm run build

# 5. Production Cloud Run-style server boot check
NODE_ENV=production PORT=8080 npm start
```

---

## Deploying to Google Cloud Run

> **Existing Deployment Targets (Preserve Exactly)**:
> - **GitHub Repository**: `https://github.com/massapallikarthika/trace-ai.git` (branch: `main`)
> - **Cloud Run Region**: `asia-east1`
> - **Cloud Run Service URL**: `https://trace-ai-autonomous-forensic-intelligence-re-xkcl-725483488120.asia-east1.run.app`
> - **Persistence Note for Agent 4 Recovery Ledger**: `VerificationSecurityStore` writes `.trace-verify-ledger.json` locally on the container filesystem. Keep `--max-instances=1` (or back the store with Cloud Firestore/Redis) and preserve existing `GEMINI_API_KEY`, `TRACE_SEAL_SECRET`, and Firebase configuration.

```bash
# Deploy updates to the existing Cloud Run service in asia-east1 (preserving existing env vars & secrets)
gcloud run deploy <EXISTING_CLOUD_RUN_SERVICE_NAME> \
  --source . \
  --region asia-east1 \
  --platform managed \
  --port 8080 \
  --max-instances 1
```

After updating the existing service:
1. Verify the Cloud Run hostname (`trace-ai-autonomous-forensic-intelligence-re-xkcl-725483488120.asia-east1.run.app`) remains listed under **Firebase Console -> Authentication -> Settings -> Authorized domains**.
2. Confirm `GEMINI_API_KEY` has no browser-only HTTP referrer restriction (since `server.ts` calls Gemini from the server).

---

## Assumptions, Known Limitations & Future Improvements

- **Assumptions**: Users authenticate with a verified Google email account via Firebase Auth; single-instance Cloud Run (`--max-instances=1`) hosts the local verification ledger file alongside Cloud Firestore.
- **Known Limitations**:
  - `VerificationSecurityStore` keeps the authoritative server-side verification ledger in `.trace-verify-ledger.json`; scaling horizontally beyond 1 instance requires migrating that ledger to Cloud Firestore Admin SDK or Cloud Memorystore.
  - Matching scans run from the client coordinator against open Bureau cases capped per batch so scans stay within the 75-second budget; very large registries (10,000+ cases) would benefit from server-side indexed candidate pre-filtering or vector embeddings.
  - Firestore emulator rules tests require Java/Firebase Emulator to run live rule assertions; without a local emulator running, rule tests validate syntax/structure or skip emulator assertions gracefully.
- **Planned Improvements**:
  - Move `VerificationSecurityStore` state directly into Cloud Firestore via `firebase-admin` for stateless multi-instance Cloud Run autoscaling.
  - Add server-side vector/trigram candidate pre-filtering (`pgvector` or Firestore vector search) for city-scale Lost & Found inventories.
  - Add automated Playwright end-to-end tests running against Firebase Auth & Firestore emulators in CI.
