import { config } from './config';
import type { DB } from './db';
import { drawAssignments, isSolvable, type DrawExclusion } from './draw';
import { HttpError, badRequest, conflict, isValidIsoDate, notFound, readBoolean, readString, todayIso } from './http';
import {
  createParticipantToken,
  hashPin,
  randomSlug,
  randomToken,
  safeEqual,
  sha256,
  verifyParticipantToken,
  verifyPin,
} from './security';

// ---------------------------------------------------------------------------
// Datenbank-Zeilen
// ---------------------------------------------------------------------------
interface RoundRow {
  id: number;
  slug: string;
  admin_token_hash: string;
  title: string;
  budget: string;
  event_date: string;
  organizer_name: string;
  drawn_at: string | null;
}

interface ParticipantRow {
  id: number;
  round_id: number;
  public_id: string;
  name: string;
  pin_hash: string | null;
  wishes: string;
  nogos: string;
  drawn_participant_id: number | null;
  pin_failed_attempts: number;
  pin_locked_until: string | null;
}

interface ExclusionRow {
  id: number;
  giver_id: number;
  recipient_id: number;
  mutual: number;
}

interface MessageRow {
  id: number;
  sender: 'giver' | 'recipient';
  body: string;
  created_at: string;
}

// ---------------------------------------------------------------------------
// DTOs (API-Antworten)
// ---------------------------------------------------------------------------
export interface RoundInfoDto {
  slug: string;
  title: string;
  budget: string;
  eventDate: string;
  organizerName: string;
  drawn: boolean;
}

export interface PublicRoundDto extends RoundInfoDto {
  participants: { id: string; name: string; hasPin: boolean }[];
}

export interface AdminRoundDto {
  round: RoundInfoDto & { drawnAt: string | null };
  participants: { id: string; name: string; hasPin: boolean; hasWishes: boolean; hasNogos: boolean }[];
  exclusions: { id: number; giverId: string; recipientId: string; mutual: boolean }[];
  solvable: boolean;
  minParticipants: number;
  maxParticipants: number;
}

export interface MessageDto {
  id: number;
  mine: boolean;
  body: string;
  createdAt: string;
}

export interface MyDrawDto {
  round: RoundInfoDto;
  me: { id: string; name: string; hasPin: boolean };
  recipient: { name: string; wishes: string; nogos: string } | null;
  /** Thread: ich (anonym) ↔ mein Wichtelkind */
  toRecipient: MessageDto[];
  /** Thread: mein anonymer Wichtel ↔ ich */
  fromGiver: MessageDto[];
}

const toRoundInfo = (r: RoundRow): RoundInfoDto => ({
  slug: r.slug,
  title: r.title,
  budget: r.budget,
  eventDate: r.event_date,
  organizerName: r.organizer_name,
  drawn: r.drawn_at !== null,
});

export class WichtelService {
  constructor(private readonly db: DB) {}

  // -------------------------------------------------------------------------
  // Hilfsabfragen
  // -------------------------------------------------------------------------
  private getRound(slug: string): RoundRow {
    const round = this.db.prepare(`SELECT * FROM rounds WHERE slug = ?`).get(slug) as RoundRow | undefined;
    if (!round) throw notFound('Diese Wichtelrunde existiert nicht (mehr).');
    return round;
  }

  private getParticipants(roundId: number): ParticipantRow[] {
    return this.db
      .prepare(`SELECT * FROM participants WHERE round_id = ? ORDER BY id`)
      .all(roundId) as ParticipantRow[];
  }

  private getParticipant(roundId: number, publicId: string): ParticipantRow {
    const p = this.db
      .prepare(`SELECT * FROM participants WHERE round_id = ? AND public_id = ?`)
      .get(roundId, publicId) as ParticipantRow | undefined;
    if (!p) throw notFound('Diese Person ist nicht (mehr) in der Runde.');
    return p;
  }

  private getExclusions(roundId: number): ExclusionRow[] {
    return this.db
      .prepare(`SELECT id, giver_id, recipient_id, mutual FROM exclusions WHERE round_id = ? ORDER BY id`)
      .all(roundId) as ExclusionRow[];
  }

  private toDrawExclusions(rows: ExclusionRow[]): DrawExclusion[] {
    return rows.map((e) => ({ giverId: e.giver_id, recipientId: e.recipient_id, mutual: e.mutual === 1 }));
  }

  private assertNotDrawn(round: RoundRow): void {
    if (round.drawn_at) throw conflict('Die Runde wurde bereits ausgelost.');
  }

  // -------------------------------------------------------------------------
  // Runde erstellen & öffentlich anzeigen
  // -------------------------------------------------------------------------
  createRound(body: unknown): { slug: string; adminToken: string } {
    const title = readString(body, 'title', { label: 'Name der Runde', max: config.limits.title, required: true });
    const budget = readString(body, 'budget', { label: 'Budget', max: config.limits.budget });
    const organizerName = readString(body, 'organizerName', { label: 'Organisator', max: config.limits.name });
    const eventDate = readString(body, 'eventDate', { label: 'Datum', max: 10, required: true });

    if (!isValidIsoDate(eventDate)) throw badRequest('Bitte gib ein gültiges Datum an.');
    if (eventDate < todayIso()) throw badRequest('Das Datum der Bescherung darf nicht in der Vergangenheit liegen.');
    const maxDate = new Date();
    maxDate.setUTCFullYear(maxDate.getUTCFullYear() + 2);
    if (eventDate > maxDate.toISOString().slice(0, 10)) {
      throw badRequest('Das Datum darf höchstens zwei Jahre in der Zukunft liegen.');
    }

    const adminToken = randomToken(18);
    const insert = this.db.prepare(
      `INSERT INTO rounds (slug, admin_token_hash, title, budget, event_date, organizer_name)
       VALUES (?, ?, ?, ?, ?, ?)`,
    );
    for (let attempt = 0; attempt < 10; attempt++) {
      const slug = randomSlug(8);
      try {
        insert.run(slug, sha256(adminToken), title, budget, eventDate, organizerName);
        return { slug, adminToken };
      } catch (err) {
        if ((err as { code?: string }).code !== 'SQLITE_CONSTRAINT_UNIQUE') throw err;
      }
    }
    throw new HttpError(500, 'Konnte keinen eindeutigen Runden-Link erzeugen.');
  }

  getPublicRound(slug: string): PublicRoundDto {
    const round = this.getRound(slug);
    return {
      ...toRoundInfo(round),
      participants: this.getParticipants(round.id).map((p) => ({
        id: p.public_id,
        name: p.name,
        hasPin: p.pin_hash !== null,
      })),
    };
  }

  // -------------------------------------------------------------------------
  // Selbst-Beitritt
  // -------------------------------------------------------------------------
  join(slug: string, body: unknown): { id: string; name: string; hasPin: boolean } {
    const round = this.getRound(slug);
    this.assertNotDrawn(round);

    const name = readString(body, 'name', { label: 'Name', max: config.limits.name, required: true });
    const pin = readString(body, 'pin', { label: 'PIN', max: 4 });
    const wishes = readString(body, 'wishes', { label: 'Wunschzettel', max: config.limits.wishes });
    const nogos = readString(body, 'nogos', { label: 'No-Gos', max: config.limits.nogos });

    if (pin && !/^\d{4}$/.test(pin)) throw badRequest('Die optionale PIN muss aus genau 4 Ziffern bestehen.');

    const count = (
      this.db.prepare(`SELECT COUNT(*) AS c FROM participants WHERE round_id = ?`).get(round.id) as { c: number }
    ).c;
    if (count >= config.maxParticipants) {
      throw conflict(`Diese Runde ist voll (max. ${config.maxParticipants} Personen).`);
    }

    const publicId = randomToken(8);
    try {
      this.db
        .prepare(
          `INSERT INTO participants (round_id, public_id, name, name_key, pin_hash, wishes, nogos)
           VALUES (?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(round.id, publicId, name, name.toLocaleLowerCase('de-DE'), pin ? hashPin(pin) : null, wishes, nogos);
    } catch (err) {
      if ((err as { code?: string }).code === 'SQLITE_CONSTRAINT_UNIQUE') {
        throw conflict(`Der Name „${name}“ ist schon in der Runde. Bitte ergänze z. B. einen Buchstaben.`);
      }
      throw err;
    }
    return { id: publicId, name, hasPin: pin !== '' };
  }

  // -------------------------------------------------------------------------
  // Los öffnen (PIN-Gate bzw. Bestätigung) & anonymer Rückkanal
  // -------------------------------------------------------------------------
  unlock(slug: string, participantId: string, body: unknown): { token: string } {
    const round = this.getRound(slug);
    if (!round.drawn_at) throw conflict('Es wurde noch nicht ausgelost.');
    const p = this.getParticipant(round.id, participantId);

    if (p.pin_hash) {
      const now = new Date();
      if (p.pin_locked_until && new Date(p.pin_locked_until) > now) {
        throw new HttpError(423, 'Zu viele Fehlversuche. Bitte versuche es später erneut.', {
          lockedUntil: p.pin_locked_until,
        });
      }
      const pin = readString(body, 'pin', { label: 'PIN', max: 4 });
      if (!pin) throw new HttpError(401, 'Bitte gib deine PIN ein.', { pinRequired: true });

      if (!/^\d{4}$/.test(pin) || !verifyPin(pin, p.pin_hash)) {
        const attempts = p.pin_failed_attempts + 1;
        if (attempts >= config.pin.maxFailedAttempts) {
          const lockedUntil = new Date(now.getTime() + config.pin.lockMinutes * 60_000).toISOString();
          this.db
            .prepare(`UPDATE participants SET pin_failed_attempts = 0, pin_locked_until = ? WHERE id = ?`)
            .run(lockedUntil, p.id);
          throw new HttpError(
            423,
            `Zu viele Fehlversuche. Dein Los ist für ${config.pin.lockMinutes} Minuten gesperrt.`,
            { lockedUntil },
          );
        }
        this.db.prepare(`UPDATE participants SET pin_failed_attempts = ? WHERE id = ?`).run(attempts, p.id);
        throw new HttpError(401, 'Falsche PIN – bitte versuche es erneut.', {
          remainingAttempts: config.pin.maxFailedAttempts - attempts,
        });
      }
      this.db
        .prepare(`UPDATE participants SET pin_failed_attempts = 0, pin_locked_until = NULL WHERE id = ?`)
        .run(p.id);
    }

    return { token: createParticipantToken(p.public_id, config.participantTokenTtlMs) };
  }

  private authenticate(slug: string, token: string | undefined): { round: RoundRow; me: ParticipantRow } {
    const round = this.getRound(slug);
    const publicId = token ? verifyParticipantToken(token) : null;
    if (!publicId) throw new HttpError(401, 'Bitte öffne dein Los erneut.', { reauth: true });
    const me = this.db
      .prepare(`SELECT * FROM participants WHERE round_id = ? AND public_id = ?`)
      .get(round.id, publicId) as ParticipantRow | undefined;
    if (!me) throw new HttpError(401, 'Bitte öffne dein Los erneut.', { reauth: true });
    if (!round.drawn_at) throw conflict('Es wurde noch nicht ausgelost.');
    return { round, me };
  }

  private thread(giverId: number, mySide: 'giver' | 'recipient'): MessageDto[] {
    const rows = this.db
      .prepare(`SELECT id, sender, body, created_at FROM messages WHERE giver_id = ? ORDER BY id`)
      .all(giverId) as MessageRow[];
    return rows.map((m) => ({ id: m.id, mine: m.sender === mySide, body: m.body, createdAt: m.created_at }));
  }

  private findMyGiver(me: ParticipantRow): ParticipantRow | undefined {
    return this.db
      .prepare(`SELECT * FROM participants WHERE round_id = ? AND drawn_participant_id = ?`)
      .get(me.round_id, me.id) as ParticipantRow | undefined;
  }

  getMyDraw(slug: string, token: string | undefined): MyDrawDto {
    const { round, me } = this.authenticate(slug, token);
    const recipient = me.drawn_participant_id
      ? (this.db.prepare(`SELECT * FROM participants WHERE id = ?`).get(me.drawn_participant_id) as
          | ParticipantRow
          | undefined)
      : undefined;
    const giver = this.findMyGiver(me);

    return {
      round: toRoundInfo(round),
      me: { id: me.public_id, name: me.name, hasPin: me.pin_hash !== null },
      recipient: recipient ? { name: recipient.name, wishes: recipient.wishes, nogos: recipient.nogos } : null,
      toRecipient: recipient ? this.thread(me.id, 'giver') : [],
      fromGiver: giver ? this.thread(giver.id, 'recipient') : [],
    };
  }

  sendMessage(slug: string, token: string | undefined, body: unknown): MyDrawDto {
    const { me } = this.authenticate(slug, token);
    const channel = readString(body, 'channel', { label: 'Kanal', max: 20, required: true });
    const text = readString(body, 'body', { label: 'Nachricht', max: config.limits.message, required: true });

    let giverId: number;
    let sender: 'giver' | 'recipient';
    if (channel === 'recipient') {
      if (!me.drawn_participant_id) throw conflict('Du hast kein Wichtelkind.');
      giverId = me.id;
      sender = 'giver';
    } else if (channel === 'giver') {
      const giver = this.findMyGiver(me);
      if (!giver) throw conflict('Dein Wichtel ist nicht (mehr) in der Runde.');
      giverId = giver.id;
      sender = 'recipient';
    } else {
      throw badRequest('Unbekannter Kanal.');
    }

    const count = (
      this.db.prepare(`SELECT COUNT(*) AS c FROM messages WHERE giver_id = ?`).get(giverId) as { c: number }
    ).c;
    if (count >= config.limits.messagesPerThread) throw conflict('Dieser Verlauf hat die maximale Länge erreicht.');

    this.db
      .prepare(`INSERT INTO messages (round_id, giver_id, sender, body) VALUES (?, ?, ?, ?)`)
      .run(me.round_id, giverId, sender, text);
    return this.getMyDraw(slug, token);
  }

  // -------------------------------------------------------------------------
  // Admin-Lobby (strikt ohne Spoiler: drawn_participant_id verlässt nie den Server)
  // -------------------------------------------------------------------------
  authenticateAdmin(slug: string, adminToken: string | undefined): RoundRow {
    const round = this.db.prepare(`SELECT * FROM rounds WHERE slug = ?`).get(slug) as RoundRow | undefined;
    if (!round || !adminToken || !safeEqual(sha256(adminToken), round.admin_token_hash)) {
      throw notFound('Dieser Admin-Link ist ungültig oder die Runde existiert nicht mehr.');
    }
    return round;
  }

  getAdminView(round: RoundRow): AdminRoundDto {
    const participants = this.getParticipants(round.id);
    const exclusions = this.getExclusions(round.id);
    const publicIdOf = new Map(participants.map((p) => [p.id, p.public_id]));

    return {
      round: { ...toRoundInfo(round), drawnAt: round.drawn_at },
      participants: participants.map((p) => ({
        id: p.public_id,
        name: p.name,
        hasPin: p.pin_hash !== null,
        hasWishes: p.wishes !== '',
        hasNogos: p.nogos !== '',
      })),
      exclusions: exclusions.map((e) => ({
        id: e.id,
        giverId: publicIdOf.get(e.giver_id) ?? '',
        recipientId: publicIdOf.get(e.recipient_id) ?? '',
        mutual: e.mutual === 1,
      })),
      solvable:
        participants.length >= config.minParticipantsForDraw &&
        isSolvable(
          participants.map((p) => p.id),
          this.toDrawExclusions(exclusions),
        ),
      minParticipants: config.minParticipantsForDraw,
      maxParticipants: config.maxParticipants,
    };
  }

  removeParticipant(round: RoundRow, participantId: string): void {
    this.assertNotDrawn(round);
    const p = this.getParticipant(round.id, participantId);
    this.db.prepare(`DELETE FROM participants WHERE id = ?`).run(p.id);
  }

  removePin(round: RoundRow, participantId: string): void {
    const p = this.getParticipant(round.id, participantId);
    this.db
      .prepare(`UPDATE participants SET pin_hash = NULL, pin_failed_attempts = 0, pin_locked_until = NULL WHERE id = ?`)
      .run(p.id);
  }

  private parseExclusion(round: RoundRow, body: unknown): DrawExclusion {
    const giverPublic = readString(body, 'giverId', { label: 'Erste Person', max: 40, required: true });
    const recipientPublic = readString(body, 'recipientId', { label: 'Zweite Person', max: 40, required: true });
    const mutual = readBoolean(body, 'mutual', true);
    if (giverPublic === recipientPublic) throw badRequest('Bitte wähle zwei verschiedene Personen.');
    const giver = this.getParticipant(round.id, giverPublic);
    const recipient = this.getParticipant(round.id, recipientPublic);
    return { giverId: giver.id, recipientId: recipient.id, mutual };
  }

  private isCovered(existing: ExclusionRow[], ex: DrawExclusion): boolean {
    const blocks = (a: number, b: number) =>
      existing.some(
        (e) => (e.giver_id === a && e.recipient_id === b) || (e.mutual === 1 && e.giver_id === b && e.recipient_id === a),
      );
    return blocks(ex.giverId, ex.recipientId) && (!ex.mutual || blocks(ex.recipientId, ex.giverId));
  }

  checkExclusion(round: RoundRow, body: unknown): { solvable: boolean; duplicate: boolean } {
    const ex = this.parseExclusion(round, body);
    const existing = this.getExclusions(round.id);
    const ids = this.getParticipants(round.id).map((p) => p.id);
    return {
      solvable: isSolvable(ids, [...this.toDrawExclusions(existing), ex]),
      duplicate: this.isCovered(existing, ex),
    };
  }

  addExclusion(round: RoundRow, body: unknown): void {
    this.assertNotDrawn(round);
    const ex = this.parseExclusion(round, body);
    const existing = this.getExclusions(round.id);
    if (this.isCovered(existing, ex)) throw conflict('Diese Regel gibt es bereits.');

    const reverse = existing.find((e) => e.giver_id === ex.recipientId && e.recipient_id === ex.giverId);
    const same = existing.find((e) => e.giver_id === ex.giverId && e.recipient_id === ex.recipientId);
    const tx = this.db.transaction(() => {
      if (ex.mutual && (reverse || same)) {
        // Bestehende einseitige Regel zu einer beidseitigen erweitern
        const target = (same ?? reverse) as ExclusionRow;
        this.db.prepare(`UPDATE exclusions SET mutual = 1 WHERE id = ?`).run(target.id);
        if (same && reverse) this.db.prepare(`DELETE FROM exclusions WHERE id = ?`).run(reverse.id);
        return;
      }
      this.db
        .prepare(`INSERT INTO exclusions (round_id, giver_id, recipient_id, mutual) VALUES (?, ?, ?, ?)`)
        .run(round.id, ex.giverId, ex.recipientId, ex.mutual ? 1 : 0);
    });
    tx();
  }

  removeExclusion(round: RoundRow, exclusionId: string): void {
    this.assertNotDrawn(round);
    const result = this.db
      .prepare(`DELETE FROM exclusions WHERE id = ? AND round_id = ?`)
      .run(Number(exclusionId), round.id);
    if (result.changes === 0) throw notFound('Regel nicht gefunden.');
  }

  draw(round: RoundRow): void {
    const tx = this.db.transaction(() => {
      const fresh = this.db.prepare(`SELECT * FROM rounds WHERE id = ?`).get(round.id) as RoundRow;
      this.assertNotDrawn(fresh);
      const participants = this.getParticipants(round.id);
      if (participants.length < config.minParticipantsForDraw) {
        throw conflict(`Für die Auslosung braucht ihr mindestens ${config.minParticipantsForDraw} Personen.`);
      }
      const result = drawAssignments(
        participants.map((p) => p.id),
        this.toDrawExclusions(this.getExclusions(round.id)),
      );
      if (!result) {
        throw new HttpError(422, 'Mit diesen Ausschluss-Regeln ist keine gültige Auslosung möglich.');
      }
      const update = this.db.prepare(`UPDATE participants SET drawn_participant_id = ? WHERE id = ?`);
      for (const [giverId, recipientId] of result) update.run(recipientId, giverId);
      this.db
        .prepare(`UPDATE rounds SET drawn_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE id = ?`)
        .run(round.id);
    });
    tx();
  }

  // -------------------------------------------------------------------------
  // Datenschutz: automatische Löschung 14 Tage nach dem Event-Datum
  // -------------------------------------------------------------------------
  purgeExpiredRounds(): number {
    const result = this.db
      .prepare(`DELETE FROM rounds WHERE date(event_date, '+' || ? || ' days') < date('now')`)
      .run(config.retentionDays);
    return result.changes;
  }
}
