import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';
import { config } from './config';

export type DB = Database.Database;

const SCHEMA = `
CREATE TABLE IF NOT EXISTS meta (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS rounds (
  id               INTEGER PRIMARY KEY,
  slug             TEXT    NOT NULL UNIQUE,
  admin_token_hash TEXT    NOT NULL,
  title            TEXT    NOT NULL,
  budget           TEXT    NOT NULL DEFAULT '',
  event_date       TEXT    NOT NULL,           -- YYYY-MM-DD
  organizer_name   TEXT    NOT NULL DEFAULT '',
  drawn_at         TEXT,
  created_at       TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE IF NOT EXISTS participants (
  id                   INTEGER PRIMARY KEY,
  round_id             INTEGER NOT NULL REFERENCES rounds(id) ON DELETE CASCADE,
  public_id            TEXT    NOT NULL UNIQUE,
  name                 TEXT    NOT NULL,
  name_key             TEXT    NOT NULL,
  pin_hash             TEXT,
  wishes               TEXT    NOT NULL DEFAULT '',
  nogos                TEXT    NOT NULL DEFAULT '',
  drawn_participant_id INTEGER REFERENCES participants(id) ON DELETE SET NULL,
  pin_failed_attempts  INTEGER NOT NULL DEFAULT 0,
  pin_locked_until     TEXT,
  created_at           TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  UNIQUE (round_id, name_key)
);
CREATE INDEX IF NOT EXISTS idx_participants_round ON participants(round_id);
CREATE INDEX IF NOT EXISTS idx_participants_drawn ON participants(drawn_participant_id);

CREATE TABLE IF NOT EXISTS exclusions (
  id           INTEGER PRIMARY KEY,
  round_id     INTEGER NOT NULL REFERENCES rounds(id) ON DELETE CASCADE,
  giver_id     INTEGER NOT NULL REFERENCES participants(id) ON DELETE CASCADE,
  recipient_id INTEGER NOT NULL REFERENCES participants(id) ON DELETE CASCADE,
  mutual       INTEGER NOT NULL DEFAULT 1,
  UNIQUE (round_id, giver_id, recipient_id),
  CHECK (giver_id <> recipient_id)
);
CREATE INDEX IF NOT EXISTS idx_exclusions_round ON exclusions(round_id);

-- Anonymer Rückkanal: ein Thread pro Paar (giver -> drawn participant), identifiziert über giver_id.
CREATE TABLE IF NOT EXISTS messages (
  id         INTEGER PRIMARY KEY,
  round_id   INTEGER NOT NULL REFERENCES rounds(id) ON DELETE CASCADE,
  giver_id   INTEGER NOT NULL REFERENCES participants(id) ON DELETE CASCADE,
  sender     TEXT    NOT NULL CHECK (sender IN ('giver', 'recipient')),
  body       TEXT    NOT NULL,
  created_at TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX IF NOT EXISTS idx_messages_thread ON messages(giver_id, id);
`;

export function openDatabase(file: string = config.dbPath): DB {
  if (file !== ':memory:') {
    fs.mkdirSync(path.dirname(file), { recursive: true });
  }
  const db = new Database(file);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');
  db.pragma('busy_timeout = 5000');
  db.pragma('synchronous = NORMAL');
  db.exec(SCHEMA);
  return db;
}
