import type { NextFunction, Request, Response } from 'express';

export class HttpError extends Error {
  constructor(
    public readonly status: number,
    message: string,
    public readonly extra: Record<string, unknown> = {},
  ) {
    super(message);
  }
}

export const badRequest = (msg: string) => new HttpError(400, msg);
export const notFound = (msg = 'Nicht gefunden.') => new HttpError(404, msg);
export const conflict = (msg: string) => new HttpError(409, msg);

/** Liest ein String-Feld aus dem Body, trimmt es und prüft die Länge. */
export function readString(
  body: unknown,
  key: string,
  opts: { label: string; max: number; required?: boolean },
): string {
  const raw = body && typeof body === 'object' ? (body as Record<string, unknown>)[key] : undefined;
  if (raw === undefined || raw === null) {
    if (opts.required) throw badRequest(`${opts.label} fehlt.`);
    return '';
  }
  if (typeof raw !== 'string') throw badRequest(`${opts.label} ist ungültig.`);
  // Steuerzeichen (außer Zeilenumbrüchen/Tabs) entfernen
  // eslint-disable-next-line no-control-regex
  const value = raw.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim();
  if (opts.required && !value) throw badRequest(`${opts.label} darf nicht leer sein.`);
  if (value.length > opts.max) throw badRequest(`${opts.label} ist zu lang (max. ${opts.max} Zeichen).`);
  return value;
}

export function readBoolean(body: unknown, key: string, fallback: boolean): boolean {
  const raw = body && typeof body === 'object' ? (body as Record<string, unknown>)[key] : undefined;
  return typeof raw === 'boolean' ? raw : fallback;
}

/** Prüft ein ISO-Datum (YYYY-MM-DD) auf echte Kalendergültigkeit. */
export function isValidIsoDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

export function errorHandler(err: unknown, _req: Request, res: Response, _next: NextFunction): void {
  if (err instanceof HttpError) {
    res.status(err.status).json({ error: err.message, ...err.extra });
    return;
  }
  // JSON-Parse-Fehler von express.json()
  if (err && typeof err === 'object' && 'type' in err) {
    const type = (err as { type?: string }).type;
    if (type === 'entity.parse.failed') {
      res.status(400).json({ error: 'Ungültiges JSON.' });
      return;
    }
    if (type === 'entity.too.large') {
      res.status(413).json({ error: 'Anfrage ist zu groß.' });
      return;
    }
  }
  console.error('[wichtel] Unerwarteter Fehler:', err);
  res.status(500).json({ error: 'Interner Serverfehler.' });
}
