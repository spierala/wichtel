import path from 'node:path';

const rootDir = path.resolve(__dirname, '..');

function trustProxySetting(): boolean | number | string {
  const raw = process.env.TRUST_PROXY;
  if (raw === undefined || raw === '') return 'loopback';
  if (raw === 'true') return true;
  if (raw === 'false') return false;
  const asNumber = Number(raw);
  return Number.isInteger(asNumber) ? asNumber : raw;
}

export const config = {
  port: Number(process.env.PORT) || 3010,
  host: process.env.HOST || '127.0.0.1',
  dbPath: process.env.DB_PATH || path.join(rootDir, 'data', 'wichtel.sqlite'),
  /** Statisches Angular-Bundle (wird per `ng build` hierhin gebaut). */
  staticDir: process.env.STATIC_DIR || path.join(rootDir, 'public'),
  trustProxy: trustProxySetting(),
  /** Runden werden so viele Tage nach dem Event-Datum gelöscht. */
  retentionDays: 14,
  cleanupIntervalMs: 60 * 60 * 1000,
  /** Gültigkeit eines Los-Zugangstokens (nur im Arbeitsspeicher des Browsers). */
  participantTokenTtlMs: 12 * 60 * 60 * 1000,
  maxParticipants: 60,
  minParticipantsForDraw: 3,
  pin: {
    maxFailedAttempts: 5,
    lockMinutes: 15,
  },
  limits: {
    title: 80,
    budget: 40,
    name: 40,
    wishes: 1000,
    nogos: 500,
    message: 1000,
    messagesPerThread: 200,
  },
} as const;
