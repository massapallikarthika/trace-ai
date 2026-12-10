# TRACE AI — Autonomous Forensic Intelligence & Recovery System

> **Every lost object leaves a trail.**  
> An India-first agentic Lost & Found investigation platform uniting multimodal Gemini AI forensics, memory reconstruction in Indian Standard Time (`Asia/Kolkata`), pre-loss visual item passports, and cryptographically secured ownership verification.

---

## Table of Contents

1. [The Problem & Solution](#the-problem--solution)
2. [Editorial Forensic Design Philosophy](#editorial-forensic-design-philosophy)
3. [The Four Specialized AI Agents](#the-four-specialized-ai-agents)
4. [India-First Geo & Time Architecture](#india-first-geo--time-architecture)
5. [System Architecture](#system-architecture)
6. [Google Technology Stack](#google-technology-stack)
7. [Security, Privacy & Verification Guarantees](#security-privacy--verification-guarantees)
8. [Local Development Setup](#local-development-setup)
9. [Running Automated Tests, Security Rules & Production Build](#running-automated-tests-security-rules--production-build)
10. [Deploying to Google Cloud Run](#deploying-to-google-cloud-run)
11. [GitHub Deployment Hygiene](#github-deployment-hygiene)

---

## The Problem & Solution

Traditional Lost & Found noticeboards rely on vague one-line text posts ("Lost wallet near station") and expose private finder details prematurely, creating false claims, high-noise search results, and unresolved handovers.

**TRACE AI** replaces passive bulletin boards with a structured four-agent forensic workflow:
- Converts unstructured descriptions and evidence photographs into structured physical traits (scratches, stickers, material, wear, micro-marks).
- Automatically scans new Lost and Found dossiers against open Bureau records with strict chronological, geographical, and category compatibility checks.
- Separates **Similarity Score** from **Evidence Coverage** so missing photographs never fabricate visual match confidence.
- Isolates private finder clues inside a server-side AES-256-GCM sealed vault and issues a single-use, 15-minute recovery code only after independent verification succeeds.

---

## Editorial Forensic Design Philosophy

TRACE AI is designed as a **Modern Forensic Bureau & Digital Detective Studio**—combining warm archival ivory paper (`#FAF7F2`), terracotta seals (`#B84A39`), forest green clearance indicators (`#2E5339`), and charcoal ink (`#1F2421`) with structured investigative typography rather than dark neon SaaS dashboards.

---

## The Four Specialized AI Agents

### 1. Agent 1 — Forensic Detective (Automated Evidence Matching)
- **Intake Extraction (`/api/agents/forensic-extract`)**: Analyzes uploaded item photographs and descriptions via Gemini Flash (`gemini-4-hydrogen` with automatic fallback to `gemini-3.5-flash-lite`) to extract category, color, material, scratches, stickers, damage, and distinctive marks.
- **Pairwise Comparison (`/api/agents/forensic-compare`)**: Scores Lost vs. Found pairs across 5 weighted channels:
  1. Image Evidence (`35%`)
  2. Description Similarity (`20%`)
  3. Location Proximity (`15%`)
  4. Time Compatibility (`10%`)
  5. Distinctive Markings (`20%`)
- **Resilience**: Enforces a 30-second per-request AI timeout, a 75-second overall scan deadline, max 2 retries with exponential backoff honoring `Retry-After` on HTTP `503`/`429`, and deterministic **Limited Non-AI Analysis** fallback if Gemini is unreachable—never hanging on `"Scanning..."` or fabricating results.

### 2. Agent 2 — Memory Reconstruction (IST Timeline Builder)
- **Adaptive Interview (`/api/agents/memory-interview`)**: Conducts a step-by-step chronological interview anchored in **Indian Standard Time (`Asia/Kolkata`)**—reconstructing transit stops (trains, metro stations, auto-rickshaws, colleges, temples, malls), time windows (`DD/MM/YYYY · 12-hour AM/PM`), and likely search zones.
- **One-Click Dossier Draft**: Converts the reconstructed route, landmark, district, state, PIN code, and IST window directly into a pre-filled Lost Item Dossier.

### 3. Agent 3 — Digital Item Fingerprint (Private Pre-Loss Vault)
- **Visual Passport (`/api/agents/vault-fingerprint`)**: Allows owners to pre-register high-value belongings (cameras, laptops, headphones, jewellery, documents) before loss occurs, extracting structural wear patterns and generating a deterministic `FP-...` fingerprint hash stored privately under the user's Firestore account (`vaultItems`).
- **Pre-Loss Found Matching**: Compares pre-registered vault passports against active Found cases using acquisition-date IST anchoring so older open Found dossiers are evaluated accurately without false chronological rejection.

### 4. Agent 4 — Privacy-Preserving Ownership Verification (`/api/agents/verify/*`)
- **Evidence-Grounded Questions (`/generate-challenge`)**: Generates ownership verification questions strictly from confirmed private clues submitted by the finder (sealed with AES-256-GCM on the server) or independently verified evidence. Displays `"Insufficient Evidence — Manual Review Required"` if private clues are absent.
- **Role-Based Authorization**: Protected by Firebase ID Token verification (`server/authMiddleware.ts`). Claimants can submit answers (`/evaluate`) but are blocked server-side (`403`) from generating rubrics, seeing private clues/expected answers, approving their own claims, or confirming handovers.
- **3-Attempt Lockout & Anti-Injection**: Enforces a hard 3-attempt limit per claimant per match (`423 LOCKED`), detects prompt-injection attempts, and blocks approval whenever verification fails or evidence is insufficient.
- **Single-Use Recovery Code (`/approve`, `/claimant-code`, `/confirm-handover`)**: Issues a cryptographically random, HMAC-SHA256-verified recovery code (`TRC-XXXX-XXXX`) with a strict 15-minute expiry, readable only by the verified claimant and invalidated immediately upon physical handover confirmation by the finder or designated reviewer.

---

## India-First Geo & Time Architecture

- **Timezone**: `Asia/Kolkata` (IST, `UTC+05:30`) across all UI inputs, greetings, timelines, and display formatters (`DD/MM/YYYY · hh:mm AM/PM IST`). All records persist internally in UTC (`ISO-8601` / Firestore `serverTimestamp()`).
- **Midnight & Approximate Windows**: Supports exact IST clock times plus 7 approximate windows (e.g., *Late Night Crossing Midnight: 10:00 PM – 04:00 AM IST*).
- **All 28 States & 8 Union Territories**: Full administrative coverage, 6-digit Indian PIN code validation (`/^[1-9][0-9]{5}$/`), Indian public place categories, optional browser GPS, and Google Maps link/embed support.
- **Administrative Place Normalization (`src/lib/indianGeoTime.ts`)**: Normalizes historical and administrative aliases during matching, formatting, and search—including `Kadapa` ↔ `Y.S.R. Kadapa` ↔ `Cuddapah`, `Bengaluru` ↔ `Bangalore`, `Mumbai` ↔ `Bombay`, `Prayagraj` ↔ `Allahabad`, `Chennai` ↔ `Madras`, `Kolkata` ↔ `Calcutta`, and `Gurugram` ↔ `Gurgaon`.

---

## System Architecture

```
Browser (React 19 + TypeScript + Vite + Tailwind CSS)
  │
  ├── Firebase Auth (Google Sign-In -> ID Token Bearer Header)
  ├── Cloud Firestore (cases, forensicMatches, vaultItems, notifications, handovers)
  │     └── Enforced by firestore.rules + ESLint Security Rules check
  │
  └── Express API Server (server.ts — Node 22 native TypeScript)
        ├── GET  /api/health
        ├── POST /api/agents/forensic-extract     (Gemini + deterministic fallback)
        ├── POST /api/agents/forensic-compare     (Gemini + 5-channel scorer)
        ├── POST /api/agents/memory-interview     (Agent 2 IST reconstruction)
        ├── POST /api/agents/vault-fingerprint    (Agent 3 passport + deterministic fallback)
        └── /api/agents/verify/*                  (Agent 4 AES-256-GCM sealed ledger + RBAC)
```

---

## Google Technology Stack

- **Gemini API (`@google/genai`)**: Server-side multimodal analysis via `gemini-4-hydrogen` and `gemini-3.5-flash-lite` (no API keys in client bundle).
- **Firebase Authentication**: Google Sign-In with server-verified ID tokens for protected Agent 4 routes.
- **Cloud Firestore**: Persistent storage for dossiers, candidate matches, cross-account notifications, handover logs, and private owner Vault items.
- **Google Maps**: Coordinates & landmark links (`google.com/maps/search/?api=1&query=...` plus optional Maps Embed API preview).
- **Google Cloud Run**: Single-container Node 22 Express + compiled Vite static frontend deployment.

---

## Security, Privacy & Verification Guarantees

- `GEMINI_API_KEY`, `TRACE_SEAL_SECRET`, and private finder verification rubrics remain strictly server-side.
- `firestore.rules` restricts private `vaultItems` to `request.auth.uid == userId`, restricts `forensicMatches` and `handovers` to case participants, and prevents unauthorized case mutations.
- No fabricated AI outputs or simulated match percentages are generated on outages; deterministic scoring runs locally/server-side under explicit **Limited Non-AI Analysis** labeling.

---

## Local Development Setup

### Prerequisites
- **Node.js 22+** (`v22.23+` recommended for native TypeScript execution via `node server.ts`)
- **npm**

### 1. Install Dependencies
```bash
npm install
```

### 2. Configure Environment Variables
Copy `.env.example` to `.env` and fill in your values:

```bash
cp .env.example .env
```

| Variable | Required | Purpose |
| --- | --- | --- |
| `GEMINI_API_KEY` | Recommended | Enables Gemini Flash multimodal extraction, comparison, memory interview, and vault fingerprinting. Without it, extraction/comparison/vault fall back to Limited Non-AI Analysis. |
| `PORT` | Optional | Server port (`3000` locally, `8080` on Cloud Run). |
| `TRACE_SEAL_SECRET` | Recommended in Prod | Secret seed used for AES-256-GCM clue sealing and HMAC recovery tokens. Set a fixed random 32+ char string in Cloud Run so tokens survive restarts. |
| `TRACE_REVIEWER_EMAILS` | Optional | Comma-separated emails authorized as Bureau Manual Reviewers in Agent 4 exceptional review flows. |
| `APP_URL` | Optional | Public URL where the service is hosted. |
| `VITE_GOOGLE_MAPS_API_KEY` | Optional | Build-time key for inline Google Maps Embed previews. Standard Maps search links always work without a key. |

### 3. Start Local Dev Server
```bash
npm run dev
```
Open `http://localhost:3000`.

---

## Running Automated Tests, Security Rules & Production Build

Run the complete verification suite before deploying:

```bash
# 1. TypeScript typecheck
npm run lint

# 2. Firestore Security Rules ESLint validation
npx eslint firestore.rules

# 3. Automated unit & security tests (Node test runner + tsx)
npx tsx --test tests/forensicEngine.test.ts tests/agent4Security.test.ts firestore.rules.test.ts

# 4. Production frontend bundle + static assets
npm run build

# 5. Start production server (serves dist/ + /api/*)
NODE_ENV=production PORT=8080 npm start
```

---

## Deploying to Google Cloud Run

The repository includes a production `Dockerfile`, `.dockerignore`, `GET /api/health`, and `start` script (`node server.ts`).

### 1. Build & Deploy from Source
> **Important for Agent 4 In-Memory/Local Ledger Persistence**: Because Agent 4 stores sealed verification state in `.trace-verify-ledger.json` on the container filesystem, deploy with `--max-instances=1` (or mount persistent storage) and set a fixed `TRACE_SEAL_SECRET`.

```bash
gcloud run deploy trace-ai \
  --source . \
  --region asia-south1 \
  --platform managed \
  --allow-unauthenticated \
  --port 8080 \
  --max-instances 1 \
  --set-env-vars "NODE_ENV=production" \
  --set-secrets "GEMINI_API_KEY=GEMINI_API_KEY:latest,TRACE_SEAL_SECRET=TRACE_SEAL_SECRET:latest"
```

### 2. Post-Deploy Firebase Authentication Step (Required for Google Sign-In)
After Cloud Run prints your service URL (e.g., `https://trace-ai-xxxxx-el.a.run.app`):
1. Open **Firebase Console** (`projectId` configured in `firebase-applet-config.json`).
2. Go to **Authentication → Settings → Authorized domains**.
3. Add your Cloud Run hostname (`trace-ai-xxxxx-el.a.run.app`) so Google Sign-In popups work outside AI Studio.
4. Ensure your Gemini API key in Cloud Run has no AI Studio-only HTTP referrer restriction (since `server.ts` calls Gemini server-side using `process.env.GEMINI_API_KEY`).

---

## GitHub Deployment Hygiene

- Keeps repository footprint lean (well under **10 MB** excluding `node_modules` and `dist`).
- `.gitignore` and `.dockerignore` exclude `.env`, `node_modules/`, `dist/`, and local `.trace-verify-ledger.json` runtime ledgers.
- Never commit `.env` or secret credentials to version control.
