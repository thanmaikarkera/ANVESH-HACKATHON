import { DatabaseSync } from 'node:sqlite';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const SCHEMA = `
CREATE TABLE IF NOT EXISTS profiles (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  city TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS activities (
  id TEXT PRIMARY KEY,
  profile_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  factor_id TEXT NOT NULL,
  label TEXT NOT NULL,
  category TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('emitted','avoided','removed')),
  quantity REAL NOT NULL CHECK (quantity > 0),
  unit TEXT NOT NULL,
  kg_per_unit REAL NOT NULL,
  kg_co2e REAL NOT NULL,
  date TEXT NOT NULL,
  source TEXT NOT NULL,
  assumptions TEXT,
  status TEXT NOT NULL,
  note TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_activities_profile_date ON activities(profile_id, date);
`;

// Profiles are local demo profiles, NOT authentication.
export function openDb(file = process.env.DB_PATH || path.resolve('data/anvesh.db')) {
  if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
  db.exec(SCHEMA);
  return makeRepo(db);
}

const toProfile = (r) => (r ? { id: r.id, name: r.name, city: r.city, createdAt: r.created_at } : null);
const toActivity = (r) => (r ? {
  id: r.id,
  profileId: r.profile_id,
  factorId: r.factor_id,
  label: r.label,
  category: r.category,
  kind: r.kind,
  quantity: r.quantity,
  unit: r.unit,
  kgPerUnit: r.kg_per_unit,
  kgCO2e: r.kg_co2e,
  date: r.date,
  source: r.source,
  assumptions: r.assumptions,
  status: r.status,
  note: r.note,
  createdAt: r.created_at,
} : null);

function makeRepo(db) {
  const now = () => new Date().toISOString();
  return {
    close: () => db.close(),

    createProfile({ name, city }) {
      const id = randomUUID();
      db.prepare('INSERT INTO profiles (id, name, city, created_at) VALUES (?, ?, ?, ?)').run(id, name, city, now());
      return this.getProfile(id);
    },
    getProfile(id) {
      return toProfile(db.prepare('SELECT * FROM profiles WHERE id = ?').get(id));
    },

    insertActivity(a) {
      const id = randomUUID();
      db.prepare(`INSERT INTO activities (id, profile_id, factor_id, label, category, kind, quantity, unit, kg_per_unit, kg_co2e, date, source, assumptions, status, note, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
        .run(id, a.profileId, a.factorId, a.label, a.category, a.kind, a.quantity, a.unit, a.kgPerUnit, a.kgCO2e, a.date, a.source, a.assumptions ?? null, a.status, a.note ?? null, now());
      return toActivity(db.prepare('SELECT * FROM activities WHERE id = ?').get(id));
    },
    listActivities(profileId, { from, to } = {}) {
      return db.prepare(`SELECT * FROM activities WHERE profile_id = ?1 AND (?2 IS NULL OR date >= ?2) AND (?3 IS NULL OR date <= ?3)
        ORDER BY date DESC, created_at DESC`).all(profileId, from ?? null, to ?? null).map(toActivity);
    },
    deleteActivity(id, profileId) {
      return db.prepare('DELETE FROM activities WHERE id = ? AND profile_id = ?').run(id, profileId).changes > 0;
    },
  };
}
