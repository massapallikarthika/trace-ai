import 'dotenv/config';
import express from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { createServer as createViteServer } from 'vite';
import { GoogleGenAI, Type } from '@google/genai';
import {
  callGeminiWithResilience,
  DEFAULT_AI_TIMEOUT_MS,
  extractErrorStatus,
  formatGeminiError,
  runForensicCompareWithFallback,
  runForensicExtractWithFallback,
  type GenerateContentFn,
} from './server/forensicEngine.ts';
import { extractDeterministicProfile } from './src/lib/forensicScoring.ts';
import { createVerificationRouter } from './server/verificationRouter.ts';
import { VerificationSecurityStore } from './server/verificationSecurity.ts';

const PORT = Number(process.env.PORT || 3000);
const SEAL_SECRET_SEED = process.env.TRACE_SEAL_SECRET || crypto.randomBytes(32).toString('hex');
const SEAL_KEY = crypto.createHash('sha256').update(SEAL_SECRET_SEED).digest();
const HMAC_KEY = crypto.createHash('sha256').update(`${SEAL_SECRET_SEED}:recovery-hmac`).digest();
const verificationStore = new VerificationSecurityStore();
const FIREBASE_PROJECT_ID = (() => {
  try {
    const cfg = JSON.parse(
      fs.readFileSync(path.resolve(process.cwd(), 'firebase-applet-config.json'), 'utf8')
    ) as { projectId?: string };
    return cfg.projectId || '';
  } catch {
    return '';
  }
})();

const ASSETS_IMAGES_DIR = path.resolve(process.cwd(), 'src', 'assets', 'images');

function getOptionalGenerateContent(): GenerateContentFn | undefined {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return undefined;
  }
  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });

  return (req, signal) =>
    ai.models.generateContent({
      model: req.model,
      contents: req.contents as never,
      config: {
        ...(req.config || {}),
        abortSignal: signal,
      } as never,
    });
}

function requireGenerateContent(): GenerateContentFn {
  const fn = getOptionalGenerateContent();
  if (!fn) {
    throw new Error('GEMINI_API_KEY is not configured in Settings > Secrets.');
  }
  return fn;
}

function resolveImageInlinePart(imageSrc?: string): { inlineData: { mimeType: string; data: string } } | null {
  if (!imageSrc || typeof imageSrc !== 'string') return null;

  if (imageSrc.startsWith('data:image/')) {
    const match = imageSrc.match(/^data:(image\/(?:jpeg|jpg|png|webp));base64,([A-Za-z0-9+/=]+)$/);
    if (!match) return null;
    const mimeType = match[1] === 'image/jpg' ? 'image/jpeg' : match[1];
    return {
      inlineData: {
        mimeType,
        data: match[2],
      },
    };
  }

  if (imageSrc.startsWith('/src/assets/images/')) {
    const filename = imageSrc.replace('/src/assets/images/', '');
    const resolved = path.resolve(ASSETS_IMAGES_DIR, filename);
    if (!resolved.startsWith(ASSETS_IMAGES_DIR + path.sep)) {
      return null;
    }
    if (fs.existsSync(resolved)) {
      const ext = path.extname(resolved).toLowerCase();
      const mimeType = ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : 'image/jpeg';
      const data = fs.readFileSync(resolved).toString('base64');
      return {
        inlineData: { mimeType, data },
      };
    }
  }

  return null;
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '4mb' }));

  app.get('/api/health', (_req, res) => {
    const apiKey = process.env.GEMINI_API_KEY;
    res.json({
      ok: true,
      service: 'trace-ai-bureau',
      timezone: 'Asia/Kolkata',
      geminiConfigured: Boolean(apiKey && apiKey !== 'MY_GEMINI_API_KEY'),
      firebaseConfigured: Boolean(FIREBASE_PROJECT_ID),
      timestampUtc: new Date().toISOString(),
    });
  });

  // --- AGENT 1: FORENSIC EXTRACTION ---
  app.post('/api/agents/forensic-extract', async (req, res) => {
    try {
      const { imageSrc, title, category, description, locationName } = req.body ?? {};
      if (!String(title || '').trim() && !String(description || '').trim()) {
        res.status(400).json({ error: 'Item title or description is required.' });
        return;
      }

      const imagePart = resolveImageInlinePart(imageSrc);
      const result = await runForensicExtractWithFallback({
        title: String(title || ''),
        category: String(category || ''),
        description: String(description || ''),
        locationName: String(locationName || ''),
        imagePart,
        generateContent: getOptionalGenerateContent(),
        timeoutMs: DEFAULT_AI_TIMEOUT_MS,
      });

      res.json(result);
    } catch (err) {
      const formatted = formatGeminiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // --- AGENT 1: PAIRWISE FORENSIC COMPARISON ---
  app.post('/api/agents/forensic-compare', async (req, res) => {
    try {
      const { lostCase, foundCase, scanDeadlineAtMs } = req.body ?? {};
      if (!lostCase || !foundCase) {
        res.status(400).json({ error: 'Both lostCase and foundCase are required.' });
        return;
      }

      const parts: Array<{ text?: string; inlineData?: { mimeType: string; data: string } }> = [];
      const lostImg = resolveImageInlinePart(lostCase.imageSrc);
      const foundImg = resolveImageInlinePart(foundCase.imageSrc);
      if (lostImg) parts.push(lostImg);
      if (foundImg) parts.push(foundImg);

      parts.push({
        text: `Compare these two Indian Lost & Found items strictly on factual physical characteristics. Note: Do NOT calculate numerical distance or time difference here — numerical location/Haversine distance and IST/UTC chronology are computed deterministically by the backend scoring engine.

LOST DOSSIER (${lostCase.caseNumber}):
- Title: ${lostCase.title}
- Indian Location Context: ${lostCase.locationName} (${lostCase.placeType || 'Public Place'}, PIN: ${lostCase.pinCode || 'Unknown'})
- Description: ${lostCase.description}
- Forensic Profile: ${JSON.stringify(lostCase.forensicProfile)}

FOUND DOSSIER (${foundCase.caseNumber}):
- Title: ${foundCase.title}
- Indian Location Context: ${foundCase.locationName} (${foundCase.placeType || 'Public Place'}, PIN: ${foundCase.pinCode || 'Unknown'})
- Description: ${foundCase.description}
- Forensic Profile: ${JSON.stringify(foundCase.forensicProfile)}

Return visualAlignment (0 to 1), matchingMarkNotes (specific scratches/stickers/wear corroborated across both), and conflictingNotes (concrete physical contradictions). Never fabricate evidence.`,
      });

      const boundedDeadline =
        typeof scanDeadlineAtMs === 'number' && Number.isFinite(scanDeadlineAtMs)
          ? Math.min(scanDeadlineAtMs, Date.now() + DEFAULT_AI_TIMEOUT_MS * 2)
          : undefined;

      const result = await runForensicCompareWithFallback({
        lostCase,
        foundCase,
        parts,
        generateContent: getOptionalGenerateContent(),
        timeoutMs: DEFAULT_AI_TIMEOUT_MS,
        deadlineAtMs: boundedDeadline,
      });

      res.json(result);
    } catch (err) {
      const formatted = formatGeminiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // --- AGENT 2: MEMORY RECONSTRUCTION ("RECONSTRUCT THE TRAIL") ---
  app.post('/api/agents/memory-interview', async (req, res) => {
    try {
      const { itemSummary, turns = [], userMessage, currentTimeline = [], confirmedFacts = [], uncertainInfo = [] } = req.body ?? {};
      if (!itemSummary || !userMessage) {
        res.status(400).json({ error: 'itemSummary and userMessage are required.' });
        return;
      }

      const generateContent = requireGenerateContent();
      const prompt = `Conduct a forensic witness memory reconstruction interview for an India-first Lost & Found investigation to trace where an item may have been lost.

ITEM SUMMARY: ${String(itemSummary).slice(0, 300)}
PRIOR INTERVIEW TURNS: ${JSON.stringify(turns.slice(-12))}
EXISTING TIMELINE: ${JSON.stringify(currentTimeline)}
EXISTING CONFIRMED FACTS: ${JSON.stringify(confirmedFacts)}
EXISTING UNCERTAIN INFO: ${JSON.stringify(uncertainInfo)}
NEW WITNESS STATEMENT: ${String(userMessage).slice(0, 1500)}

Guidelines (India Context):
1. Ask ONE focused, calm, non-leading investigative question probing last confirmed possession, stops, Indian transit modes, or IST times.
2. Understand Indian daily environments naturally: college/university campuses, hostels & PG accommodations, messes/canteens, RTC buses (TSRTC, APSRTC, KSRTC, MSRTC, BEST, DTC, TNSTC, etc.), ISBT/bus stands, Metro stations, suburban local trains, Indian Railways (platforms, coaches, RPF/Station Master lost-property desks), auto-rickshaws/shared autos/cabs, shopping malls, temples/ghats, and local markets.
3. Format all timeline timeLabels strictly in Indian Standard Time (IST, Asia/Kolkata) using 12-hour AM/PM format (and DD/MM/YYYY if a date is stated, e.g., "09/12/2026 · 08:30 AM IST" or "Approx. 06:00 PM – 07:30 PM IST").
4. Mark explicitly stated facts as source: "confirmed", and transitional gaps/deductions as source: "inferred". Separate confirmedFacts from uncertainInfo clearly.
5. Suggest 2-4 realistic Indian search locations (e.g., Station Master / RPF Lost Property Room, Metro Customer Care Desk, Hostel Warden Office, RTC Depot Lost & Found, Temple Trust Counter) grounded strictly in the witness's trail.
6. Do NOT request sensitive PII (no Aadhaar, PAN, phone number, home street address, or bank details).
7. Populate draftReport with any recalled Indian location structure (state, city, locality, landmark, pinCode, placeType) and ISO date/time hints if stated, without inventing details the witness did not mention.`;

      const result = await callGeminiWithResilience<Record<string, unknown>>({
        operationName: 'memory-interview',
        generateContent,
        timeoutMs: DEFAULT_AI_TIMEOUT_MS,
        buildRequest: () => ({
          contents: prompt,
          config: {
            systemInstruction:
              'You are Agent 2 (Memory Reconstruction Specialist) at TRACE India Recovery Bureau. You understand Indian cities, campuses, hostels, RTC buses, Metro/Railways, landmarks, and IST 12-hour AM/PM time conventions. Conduct structured cognitive-interview questioning like a calm human investigator, never like a generic chatbot.',
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                nextQuestion: { type: Type.STRING },
                questionFocus: { type: Type.STRING },
                progressPercent: { type: Type.NUMBER },
                updatedTimeline: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      id: { type: Type.STRING },
                      timeLabel: { type: Type.STRING },
                      activity: { type: Type.STRING },
                      location: { type: Type.STRING },
                      source: { type: Type.STRING },
                      notes: { type: Type.STRING },
                    },
                    required: ['id', 'timeLabel', 'activity', 'location', 'source', 'notes'],
                  },
                },
                confirmedFacts: { type: Type.ARRAY, items: { type: Type.STRING } },
                uncertainInfo: { type: Type.ARRAY, items: { type: Type.STRING } },
                suggestedLocations: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      placeName: { type: Type.STRING },
                      reasoning: { type: Type.STRING },
                      priority: { type: Type.STRING },
                    },
                    required: ['placeName', 'reasoning', 'priority'],
                  },
                },
                draftReport: {
                  type: Type.OBJECT,
                  properties: {
                    title: { type: Type.STRING },
                    category: { type: Type.STRING },
                    description: { type: Type.STRING },
                    locationName: { type: Type.STRING },
                    state: { type: Type.STRING },
                    district: { type: Type.STRING },
                    city: { type: Type.STRING },
                    locality: { type: Type.STRING },
                    landmark: { type: Type.STRING },
                    pinCode: { type: Type.STRING },
                    placeType: { type: Type.STRING },
                    eventTimestamp: { type: Type.STRING },
                  },
                  required: ['title', 'category', 'description', 'locationName', 'eventTimestamp'],
                },
              },
              required: [
                'nextQuestion',
                'questionFocus',
                'progressPercent',
                'updatedTimeline',
                'confirmedFacts',
                'uncertainInfo',
                'suggestedLocations',
                'draftReport',
              ],
            },
          },
        }),
      });

      res.json(result.data);
    } catch (err) {
      const formatted = formatGeminiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // --- AGENT 3: DIGITAL ITEM FINGERPRINT ---
  app.post('/api/agents/vault-fingerprint', async (req, res) => {
    try {
      const { images = [], name, category, brandModel, userAnnotations = [] } = req.body ?? {};
      const cleanName = String(name || '').trim().slice(0, 120);
      const cleanCategory = String(category || 'Other Personal Item').trim().slice(0, 60);
      const cleanBrand = String(brandModel || '').trim().slice(0, 120);
      const annotationList = Array.isArray(userAnnotations) ? userAnnotations.slice(0, 12) : [];

      if (!cleanName) {
        res.status(400).json({ error: 'Item name is required for digital fingerprinting.' });
        return;
      }

      const parts: Array<{ text?: string; inlineData?: { mimeType: string; data: string } }> = [];
      for (const img of Array.isArray(images) ? images.slice(0, 4) : []) {
        const part = resolveImageInlinePart(img);
        if (part) parts.push(part);
      }

      const buildVaultHash = (vc: Record<string, unknown>) => {
        const signatureSeed = JSON.stringify({
          cat: vc.category,
          brand: vc.brandModel,
          colors: [vc.primaryColor, vc.secondaryColor],
          material: vc.material,
          marks: vc.distinctiveMarks,
          userAnnotations: annotationList,
        });
        return (
          'FP-' +
          crypto.createHash('sha256').update(signatureSeed).digest('hex').slice(0, 24).toUpperCase()
        );
      };

      const generateContent = getOptionalGenerateContent();
      if (!generateContent) {
        const vc = extractDeterministicProfile({
          title: `${cleanName} ${cleanBrand}`,
          category: cleanCategory,
          description: annotationList
            .map((a: { label?: string; locationOnItem?: string }) => `${a.label || ''} ${a.locationOnItem || ''}`)
            .join('. '),
          hasImage: parts.length > 0,
        });
        if (cleanBrand) vc.brandModel = cleanBrand;
        res.json({
          visualCharacteristics: vc,
          detectedMarks: [],
          fingerprintHash: buildVaultHash(vc as unknown as Record<string, unknown>),
          analysisMode: 'deterministic_limited',
          analysisNotice:
            'Limited Non-AI Analysis: Passport fingerprint sealed from entered traits because Gemini AI is unavailable.',
        });
        return;
      }

      parts.push({
        text: `Generate a structured Digital Visual Fingerprint for this registered personal item.
Item Name: ${cleanName}
Category: ${cleanCategory}
Brand / Model: ${cleanBrand}
Owner-Annotated Marks: ${JSON.stringify(annotationList)}

Analyze all provided angles and summarize supporting visual characteristics, micro-wear, stickers, materials, and distinctive markings. Note clearly that visual fingerprinting provides supporting evidence rather than guaranteed unique identification.`,
      });

      try {
        const result = await callGeminiWithResilience<{
          visualCharacteristics: Record<string, unknown>;
          detectedMarks: Array<Record<string, unknown>>;
        }>({
          operationName: 'vault-fingerprint',
          generateContent,
          timeoutMs: DEFAULT_AI_TIMEOUT_MS,
          buildRequest: () => ({
            contents: { parts },
            config: {
              systemInstruction:
                'You are Agent 3 (Digital Item Fingerprint Analyst). Build structured, factual visual passports for pre-registered belongings.',
              responseMimeType: 'application/json',
              responseSchema: {
                type: Type.OBJECT,
                properties: {
                  visualCharacteristics: {
                    type: Type.OBJECT,
                    properties: {
                      category: { type: Type.STRING },
                      brandModel: { type: Type.STRING },
                      primaryColor: { type: Type.STRING },
                      secondaryColor: { type: Type.STRING },
                      shape: { type: Type.STRING },
                      material: { type: Type.STRING },
                      scratches: { type: Type.ARRAY, items: { type: Type.STRING } },
                      stickers: { type: Type.ARRAY, items: { type: Type.STRING } },
                      damage: { type: Type.ARRAY, items: { type: Type.STRING } },
                      distinctiveMarks: { type: Type.ARRAY, items: { type: Type.STRING } },
                      confidenceNotes: { type: Type.STRING },
                    },
                    required: [
                      'category',
                      'brandModel',
                      'primaryColor',
                      'secondaryColor',
                      'shape',
                      'material',
                      'scratches',
                      'stickers',
                      'damage',
                      'distinctiveMarks',
                      'confidenceNotes',
                    ],
                  },
                  detectedMarks: {
                    type: Type.ARRAY,
                    items: {
                      type: Type.OBJECT,
                      properties: {
                        id: { type: Type.STRING },
                        label: { type: Type.STRING },
                        locationOnItem: { type: Type.STRING },
                        severity: { type: Type.STRING },
                      },
                      required: ['id', 'label', 'locationOnItem', 'severity'],
                    },
                  },
                },
                required: ['visualCharacteristics', 'detectedMarks'],
              },
            },
          }),
        });

        const parsed = result.data;
        const vc = parsed.visualCharacteristics || {};
        res.json({
          visualCharacteristics: vc,
          detectedMarks: parsed.detectedMarks,
          fingerprintHash: buildVaultHash(vc),
          analysisMode: result.usedFallbackModel ? 'ai_fallback_lite' : 'ai_flash',
          analysisNotice: result.usedFallbackModel
            ? `Visual passport analyzed with fallback Gemini model (${result.modelUsed}).`
            : undefined,
        });
      } catch (aiErr) {
        console.warn('[TRACE-AI] vault-fingerprint fallback:', extractErrorStatus(aiErr) ?? 'error');
        const vc = extractDeterministicProfile({
          title: `${cleanName} ${cleanBrand}`,
          category: cleanCategory,
          description: annotationList
            .map((a: { label?: string; locationOnItem?: string }) => `${a.label || ''} ${a.locationOnItem || ''}`)
            .join('. '),
          hasImage: parts.length > 0,
        });
        if (cleanBrand) vc.brandModel = cleanBrand;
        res.json({
          visualCharacteristics: vc,
          detectedMarks: [],
          fingerprintHash: buildVaultHash(vc as unknown as Record<string, unknown>),
          analysisMode: 'deterministic_limited',
          analysisNotice:
            'Limited Non-AI Analysis: Visual passport saved from entered attributes while Gemini AI was temporarily unavailable.',
        });
      }
    } catch (err) {
      const formatted = formatGeminiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // --- AGENT 4: SECURED OWNERSHIP VERIFICATION, APPROVAL & HANDOVER ROUTER ---
  app.use(
    '/api/agents/verify',
    createVerificationRouter({
      sealKey: SEAL_KEY,
      hmacKey: HMAC_KEY,
      store: verificationStore,
      getOptionalGenerateContent,
      timeoutMs: DEFAULT_AI_TIMEOUT_MS,
    })
  );

  // Explicit JSON 404 for unknown API paths so clients never parse HTML
  app.use('/api/*', (_req, res) => {
    res.status(404).json({ error: 'TRACE AI API route not found.' });
  });

  if (process.env.NODE_ENV === 'production') {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`TRACE AI Bureau running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start TRACE AI server:', err);
  process.exit(1);
});
