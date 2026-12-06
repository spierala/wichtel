import crypto from 'node:crypto';
import type { DB } from './db';

const SLUG_ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789'; // ohne verwechselbare Zeichen

export function randomSlug(length = 8): string {
  let out = '';
  for (let i = 0; i < length; i++) {
    out += SLUG_ALPHABET[crypto.randomInt(SLUG_ALPHABET.length)];
  }
  return out;
}

export function randomToken(bytes = 18): string {
  return crypto.randomBytes(bytes).toString('base64url');
}

export function sha256(value: string): string {
  return crypto.createHash('sha256').update(value).digest('hex');
}

export function safeEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

// ---------------------------------------------------------------------------
// PINs: ausschließlich gesalzen + gehasht (scrypt)
// ---------------------------------------------------------------------------
const SCRYPT_KEYLEN = 32;

export function hashPin(pin: string): string {
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(pin, salt, SCRYPT_KEYLEN);
  return ['scrypt', salt.toString('hex'), hash.toString('hex')].join(':');
}

export function verifyPin(pin: string, stored: string): boolean {
  const [scheme, saltHex, hashHex] = stored.split(':');
  if (scheme !== 'scrypt' || !saltHex || !hashHex) return false;
  const expected = Buffer.from(hashHex, 'hex');
  const actual = crypto.scryptSync(pin, Buffer.from(saltHex, 'hex'), expected.length);
  return crypto.timingSafeEqual(actual, expected);
}

// ---------------------------------------------------------------------------
// Zustandsloses Zugangstoken für ein geöffnetes Los (lebt nur im RAM des Browsers).
// Format: <participantPublicId>.<expiresAtMs>.<hmac>
// ---------------------------------------------------------------------------
let serverSecret: Buffer | null = null;

export function initServerSecret(db: DB): void {
  const fromEnv = process.env.APP_SECRET;
  if (fromEnv && fromEnv.length >= 32) {
    serverSecret = Buffer.from(fromEnv);
    return;
  }
  const row = db.prepare(`SELECT value FROM meta WHERE key = 'server_secret'`).get() as
    | { value: string }
    | undefined;
  if (row) {
    serverSecret = Buffer.from(row.value, 'hex');
    return;
  }
  const secret = crypto.randomBytes(32);
  db.prepare(`INSERT INTO meta (key, value) VALUES ('server_secret', ?)`).run(secret.toString('hex'));
  serverSecret = secret;
}

function sign(payload: string): string {
  if (!serverSecret) throw new Error('Server secret not initialised');
  return crypto.createHmac('sha256', serverSecret).update(payload).digest('base64url');
}

export function createParticipantToken(publicId: string, ttlMs: number): string {
  const payload = `${publicId}.${Date.now() + ttlMs}`;
  return `${payload}.${sign(payload)}`;
}

/** Liefert die publicId, wenn das Token gültig und nicht abgelaufen ist. */
export function verifyParticipantToken(token: string): string | null {
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [publicId, expires, signature] = parts;
  if (!safeEqual(sign(`${publicId}.${expires}`), signature)) return null;
  if (!(Number(expires) > Date.now())) return null;
  return publicId;
}
