import crypto from 'node:crypto';
import { getEnvValue } from './env.js';

const STATE_TTL_MS = 10 * 60 * 1000;
const MAX_PENDING_STATES = 1000;
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const MAX_SESSIONS = 5000;

interface PendingStateEntry {
  nonceHash: string;
  expiresAt: number;
}

export interface DiscordSessionUser {
  id: string;
  username: string;
  globalName?: string;
  avatar?: string | null;
}

interface SessionEntry {
  accessToken: string;
  user: DiscordSessionUser;
  expiresAt: number;
}

const globalStore = globalThis as typeof globalThis & {
  __discordOAuthPendingStates?: Map<string, PendingStateEntry>;
  __discordOAuthSessions?: Map<string, SessionEntry>;
};

const pendingStates = (globalStore.__discordOAuthPendingStates ??= new Map());
const sessions = (globalStore.__discordOAuthSessions ??= new Map());

export const STATE_COOKIE_NAME = 'oauth_state_nonce';
export const SESSION_COOKIE_NAME = 'oauth_session';

export function getAppUrl(): string {
  const explicit = getEnvValue('APP_URL');
  if (explicit) return explicit.replace(/\/+$/, '');
  const vercelProd = process.env['VERCEL_PROJECT_PRODUCTION_URL'];
  if (vercelProd) return `https://${vercelProd.replace(/\/+$/, '')}`;
  const vercelPreview = process.env['VERCEL_URL'];
  if (vercelPreview) return `https://${vercelPreview.replace(/\/+$/, '')}`;
  return 'http://localhost:3000';
}

/**
 * Public origin derived from the incoming request (respects x-forwarded-* via
 * Express trust proxy). Keeps the OAuth redirect_uri identical to the origin
 * the browser is actually on, across production, preview and local hosts.
 */
export function getRequestAppUrl(req: {
  protocol: string;
  headers: Record<string, string | string[] | undefined>;
}): string {
  const forwardedHost = req.headers['x-forwarded-host'];
  const hostHeader = Array.isArray(forwardedHost) ? forwardedHost[0] : forwardedHost;
  const host = (hostHeader || (req.headers['host'] as string | undefined) || '')
    .split(',')[0]
    .trim();
  if (!host) return getAppUrl();
  const proto = req.protocol === 'http' ? 'http' : 'https';
  return `${proto}://${host}`;
}

export function getExpectedOrigin(): string {
  return new URL(getAppUrl()).origin;
}

export function isAllowedRequestOrigin(originHeader: string | undefined): boolean {
  if (!originHeader) return false;
  try {
    return originHeader === getExpectedOrigin();
  } catch {
    return false;
  }
}

export function getRedirectUri(callbackPath = '/auth/callback', baseUrl?: string): string {
  return `${(baseUrl || getAppUrl()).replace(/\/+$/, '')}${callbackPath}`;
}

function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value, 'utf8').digest('hex');
}

const EPHEMERAL_FALLBACK_KEY = crypto.randomBytes(32);

function getCryptoKey(): Buffer {
  const secret = getEnvValue('SESSION_SECRET') || getEnvValue('DISCORD_CLIENT_SECRET') || '';
  if (!secret) return EPHEMERAL_FALLBACK_KEY;
  return crypto.createHash('sha256').update(secret, 'utf8').digest();
}

function signHmac(data: string): string {
  return crypto.createHmac('sha256', getCryptoKey()).update(data, 'utf8').digest('base64url');
}

export function createOAuthState(): { state: string; nonce: string } {
  const now = Date.now();
  for (const [key, entry] of pendingStates.entries()) {
    if (entry.expiresAt <= now) pendingStates.delete(key);
  }
  while (pendingStates.size >= MAX_PENDING_STATES) {
    const oldestKey = pendingStates.keys().next().value;
    if (!oldestKey) break;
    pendingStates.delete(oldestKey);
  }
  const expiresAt = now + STATE_TTL_MS;
  const nonce = crypto.randomBytes(24).toString('base64url');
  const payload = `${expiresAt}.${sha256Hex(nonce)}`;
  const state = `${payload}.${signHmac(payload)}`;
  pendingStates.set(state, {
    nonceHash: sha256Hex(nonce),
    expiresAt,
  });
  return { state, nonce };
}

export function consumeOAuthState(
  incomingState: string | undefined,
  cookieNonce: string | undefined,
): boolean {
  if (!incomingState || !cookieNonce) return false;
  const entry = pendingStates.get(incomingState);
  if (entry) {
    pendingStates.delete(incomingState);
    if (entry.expiresAt <= Date.now()) return false;
    const expectedBuf = Buffer.from(entry.nonceHash, 'utf8');
    const actualBuf = Buffer.from(sha256Hex(cookieNonce), 'utf8');
    return (
      expectedBuf.length === actualBuf.length &&
      crypto.timingSafeEqual(expectedBuf, actualBuf)
    );
  }

  // Stateless verification fallback for serverless cold starts (e.g., Vercel)
  const parts = incomingState.split('.');
  if (parts.length !== 3) return false;
  const [expStr, nonceHash, sig] = parts;
  const expiresAt = Number(expStr);
  if (!Number.isFinite(expiresAt) || expiresAt <= Date.now()) return false;
  const payload = `${expStr}.${nonceHash}`;
  const expectedSigBuf = Buffer.from(signHmac(payload), 'utf8');
  const actualSigBuf = Buffer.from(sig, 'utf8');
  if (
    expectedSigBuf.length !== actualSigBuf.length ||
    !crypto.timingSafeEqual(expectedSigBuf, actualSigBuf)
  ) {
    return false;
  }
  const expectedHashBuf = Buffer.from(nonceHash, 'utf8');
  const actualHashBuf = Buffer.from(sha256Hex(cookieNonce), 'utf8');
  return (
    expectedHashBuf.length === actualHashBuf.length &&
    crypto.timingSafeEqual(expectedHashBuf, actualHashBuf)
  );
}

export function encodeSessionCookie(
  accessToken: string,
  user: DiscordSessionUser,
): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', getCryptoKey(), iv);
  const payload = JSON.stringify({
    accessToken,
    user,
    expiresAt: Date.now() + SESSION_TTL_MS,
  });
  const encrypted = Buffer.concat([cipher.update(payload, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString('base64url')}.${tag.toString('base64url')}.${encrypted.toString('base64url')}`;
}

function decodeSessionCookie(value: string): SessionEntry | null {
  const parts = value.split('.');
  if (parts.length !== 3) return null;
  try {
    const [ivB64, tagB64, dataB64] = parts;
    const decipher = crypto.createDecipheriv(
      'aes-256-gcm',
      getCryptoKey(),
      Buffer.from(ivB64, 'base64url'),
    );
    decipher.setAuthTag(Buffer.from(tagB64, 'base64url'));
    const decrypted = Buffer.concat([
      decipher.update(Buffer.from(dataB64, 'base64url')),
      decipher.final(),
    ]).toString('utf8');
    const parsed = JSON.parse(decrypted) as SessionEntry;
    if (!parsed.accessToken || !parsed.user?.id || parsed.expiresAt <= Date.now()) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function saveSession(
  sessionId: string,
  accessToken: string,
  user: DiscordSessionUser,
): void {
  const now = Date.now();
  for (const [key, entry] of sessions.entries()) {
    if (entry.expiresAt <= now) sessions.delete(key);
  }
  while (sessions.size >= MAX_SESSIONS) {
    const oldestKey = sessions.keys().next().value;
    if (!oldestKey) break;
    sessions.delete(oldestKey);
  }
  sessions.set(sessionId, {
    accessToken,
    user,
    expiresAt: now + SESSION_TTL_MS,
  });
}

export function getSession(sessionId: string | undefined): SessionEntry | null {
  if (!sessionId) return null;
  const entry = sessions.get(sessionId);
  if (entry) {
    if (entry.expiresAt <= Date.now()) {
      sessions.delete(sessionId);
      return null;
    }
    return entry;
  }
  return decodeSessionCookie(sessionId);
}

export function deleteSession(sessionId: string | undefined): void {
  if (sessionId) sessions.delete(sessionId);
}

export function renderOAuthCallbackHtml(
  success: boolean,
  errorMessage?: string,
): string {
  const payload = success
    ? { type: 'OAUTH_AUTH_SUCCESS' }
    : { type: 'OAUTH_AUTH_ERROR', error: errorMessage || 'Authentication failed' };
  const safeJson = JSON.stringify(payload).replace(/</g, '\\u003c');
  const statusText = success
    ? 'تم ربط حساب Discord بنجاح. ستغلق هذه النافذة تلقائياً.'
    : 'فشل ربط حساب Discord. يمكنك إغلاق هذه النافذة والمحاولة مجدداً.';

  return `<!doctype html>
<html lang="ar" dir="rtl">
  <head><meta charset="utf-8" /><title>Discord OAuth Callback</title></head>
  <body style="background:#0B0D14;color:#E2E8F0;font-family:sans-serif;display:flex;align-items:center;justify-content:center;height:100vh;margin:0;">
    <script>
      (function () {
        var msg = ${safeJson};
        if (window.opener) {
          window.opener.postMessage(msg, window.location.origin);
          window.close();
        } else {
          window.location.href = '/';
        }
      })();
    </script>
    <p>${statusText}</p>
  </body>
</html>`;
}
