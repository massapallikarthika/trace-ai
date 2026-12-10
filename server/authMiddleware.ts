import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { Request, Response, NextFunction } from 'express';

const firebaseConfig = JSON.parse(
  fs.readFileSync(path.resolve(process.cwd(), 'firebase-applet-config.json'), 'utf8')
) as { projectId: string };

export interface AuthenticatedUser {
  uid: string;
  email: string;
  emailVerified: boolean;
  isDesignatedReviewer: boolean;
}

export type VerifyIdTokenFn = (idToken: string) => Promise<AuthenticatedUser>;

const DEFAULT_REVIEWER_EMAILS = new Set(
  [
    'massapallih@gmail.com',
    ...(process.env.TRACE_REVIEWER_EMAILS || '')
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean),
  ].map((s) => s.toLowerCase())
);

const GOOGLE_CERTS_URL =
  'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';

let cachedCerts: { certs: Record<string, string>; expiresAtMs: number } | null = null;

async function fetchGooglePublicCerts(): Promise<Record<string, string>> {
  if (cachedCerts && Date.now() < cachedCerts.expiresAtMs) {
    return cachedCerts.certs;
  }
  const res = await fetch(GOOGLE_CERTS_URL, { signal: AbortSignal.timeout(8000) });
  if (!res.ok) {
    throw new Error(`Failed to fetch Firebase public keys (${res.status}).`);
  }
  const certs = (await res.json()) as Record<string, string>;
  const cc = res.headers.get('cache-control') || '';
  const maxAgeMatch = cc.match(/max-age=(\d+)/i);
  const maxAgeSec = maxAgeMatch ? Number(maxAgeMatch[1]) : 3600;
  cachedCerts = {
    certs,
    expiresAtMs: Date.now() + Math.max(60, Math.min(86400, maxAgeSec)) * 1000,
  };
  return certs;
}

function base64UrlToBuffer(segment: string): Buffer {
  const padded = segment.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(segment.length / 4) * 4, '=');
  return Buffer.from(padded, 'base64');
}

export function verifyJwtWithCertMap(
  idToken: string,
  certs: Record<string, string>,
  projectId: string,
  nowSec = Math.floor(Date.now() / 1000)
): AuthenticatedUser {
  const parts = idToken.split('.');
  if (parts.length !== 3) {
    throw new Error('Malformed Firebase ID token.');
  }
  const [rawHeader, rawPayload, rawSig] = parts;
  const header = JSON.parse(base64UrlToBuffer(rawHeader).toString('utf8')) as {
    alg?: string;
    kid?: string;
  };
  if (header.alg !== 'RS256' || !header.kid) {
    throw new Error('Unsupported or missing token signature header.');
  }
  const certPem = certs[header.kid];
  if (!certPem) {
    throw new Error('Unknown Firebase signing key.');
  }

  const verifier = crypto.createVerify('RSA-SHA256');
  verifier.update(`${rawHeader}.${rawPayload}`);
  verifier.end();
  const signatureValid = verifier.verify(certPem, base64UrlToBuffer(rawSig));
  if (!signatureValid) {
    throw new Error('Invalid Firebase ID token signature.');
  }

  const payload = JSON.parse(base64UrlToBuffer(rawPayload).toString('utf8')) as {
    aud?: string;
    iss?: string;
    sub?: string;
    user_id?: string;
    email?: string;
    email_verified?: boolean;
    exp?: number;
    iat?: number;
  };

  if (payload.aud !== projectId) {
    throw new Error('Firebase token audience mismatch.');
  }
  if (payload.iss !== `https://securetoken.google.com/${projectId}`) {
    throw new Error('Firebase token issuer mismatch.');
  }
  if (!payload.exp || payload.exp <= nowSec) {
    throw new Error('Firebase ID token has expired.');
  }
  if (payload.iat && payload.iat > nowSec + 300) {
    throw new Error('Firebase ID token issued in the future.');
  }

  const uid = payload.sub || payload.user_id || '';
  if (!uid || uid.length > 128) {
    throw new Error('Firebase ID token missing valid subject UID.');
  }
  if (payload.email_verified !== true) {
    throw new Error('Verified email address required for Bureau actions.');
  }

  const email = (payload.email || '').trim().toLowerCase();
  return {
    uid,
    email,
    emailVerified: true,
    isDesignatedReviewer: Boolean(email && DEFAULT_REVIEWER_EMAILS.has(email)),
  };
}

export async function verifyFirebaseIdToken(idToken: string): Promise<AuthenticatedUser> {
  const certs = await fetchGooglePublicCerts();
  return verifyJwtWithCertMap(idToken, certs, firebaseConfig.projectId);
}

export interface AuthedRequest extends Request {
  authUser?: AuthenticatedUser;
}

export function createRequireFirebaseAuth(verifyFn: VerifyIdTokenFn = verifyFirebaseIdToken) {
  return async (req: AuthedRequest, res: Response, next: NextFunction) => {
    const authHeader = req.headers.authorization || '';
    const match = authHeader.match(/^Bearer\s+(.+)$/i);
    if (!match || !match[1]) {
      res.status(401).json({ error: 'Authentication required. Missing Bearer ID token.' });
      return;
    }
    try {
      req.authUser = await verifyFn(match[1].trim());
      next();
    } catch (err) {
      res.status(401).json({
        error: err instanceof Error ? err.message : 'Invalid or expired authentication token.',
      });
    }
  };
}
