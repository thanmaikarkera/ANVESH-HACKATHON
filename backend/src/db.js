import { DatabaseSync } from 'node:sqlite';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

// Schema v1 (HC-01) tables are created first, then idempotent additive
// migrations bring any database up to the current schema without losing rows.
const BASE_SCHEMA = `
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
CREATE TABLE IF NOT EXISTS schema_migrations (version INTEGER PRIMARY KEY, applied_at TEXT NOT NULL);
`;

const MIGRATIONS = [
  {
    version: 2,
    // Factor snapshots, auth, planned actions and receipts.
    up(db, addColumn) {
      addColumn('activities', 'factor_version', "TEXT NOT NULL DEFAULT 'v1'");
      addColumn('activities', 'gas_basis', 'TEXT');
      addColumn('activities', 'snapshot_json', 'TEXT');
      addColumn('activities', 'origin', "TEXT NOT NULL DEFAULT 'manual'");
      addColumn('activities', 'action_id', 'TEXT');
      addColumn('activities', 'client_request_id', 'TEXT');
      addColumn('profiles', 'user_id', 'TEXT');
      addColumn('profiles', 'kind', "TEXT NOT NULL DEFAULT 'demo'");
      db.exec(`
        CREATE UNIQUE INDEX IF NOT EXISTS ux_activities_action_kind ON activities(action_id, kind) WHERE action_id IS NOT NULL;
        CREATE UNIQUE INDEX IF NOT EXISTS ux_activities_client_req ON activities(profile_id, client_request_id) WHERE client_request_id IS NOT NULL;
        CREATE UNIQUE INDEX IF NOT EXISTS ux_profiles_user ON profiles(user_id) WHERE user_id IS NOT NULL;
        CREATE TABLE IF NOT EXISTS users (
          id TEXT PRIMARY KEY,
          google_sub TEXT UNIQUE,
          email TEXT,
          email_verified INTEGER NOT NULL DEFAULT 0,
          display_name TEXT,
          created_at TEXT NOT NULL,
          last_login_at TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS sessions (
          token_hash TEXT PRIMARY KEY,
          kind TEXT NOT NULL CHECK (kind IN ('user','guest')),
          user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
          profile_id TEXT REFERENCES profiles(id) ON DELETE CASCADE,
          csrf_token TEXT NOT NULL,
          created_at TEXT NOT NULL,
          expires_at TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS actions (
          id TEXT PRIMARY KEY,
          profile_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
          status TEXT NOT NULL CHECK (status IN ('planned','completed','cancelled')),
          baseline_factor_id TEXT NOT NULL,
          alternative_factor_id TEXT NOT NULL,
          quantity REAL NOT NULL CHECK (quantity > 0),
          unit TEXT NOT NULL,
          planned_date TEXT,
          note TEXT,
          plan_json TEXT NOT NULL,
          client_request_id TEXT,
          created_at TEXT NOT NULL,
          completed_at TEXT
        );
        CREATE UNIQUE INDEX IF NOT EXISTS ux_actions_client_req ON actions(profile_id, client_request_id) WHERE client_request_id IS NOT NULL;
        CREATE TABLE IF NOT EXISTS receipts (
          id TEXT PRIMARY KEY,
          profile_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
          action_id TEXT NOT NULL UNIQUE REFERENCES actions(id),
          activity_id TEXT NOT NULL UNIQUE,
          avoided_activity_id TEXT,
          date TEXT NOT NULL,
          evidence_state TEXT NOT NULL CHECK (evidence_state IN ('planned','user_reported','sensor_observed')),
          evidence_ref TEXT,
          note TEXT,
          difference_kg REAL NOT NULL,
          receipt_json TEXT NOT NULL,
          created_at TEXT NOT NULL
        );
      `);
    },
  },
];

function migrate(db) {
  db.exec(BASE_SCHEMA);
  const cols = (t) => db.prepare(`PRAGMA table_info(${t})`).all().map((c) => c.name);
  const addColumn = (t, c, def) => { if (!cols(t).includes(c)) db.exec(`ALTER TABLE ${t} ADD COLUMN ${c} ${def}`); };
  const applied = new Set(db.prepare('SELECT version FROM schema_migrations').all().map((r) => r.version));
  for (const m of MIGRATIONS) {
    if (applied.has(m.version)) continue;
    db.exec('BEGIN IMMEDIATE');
    try {
      m.up(db, addColumn);
      db.prepare('INSERT INTO schema_migrations (version, applied_at) VALUES (?, ?)').run(m.version, new Date().toISOString());
      db.exec('COMMIT');
    } catch (e) {
      db.exec('ROLLBACK');
      throw e;
    }
  }
}

export function openDb(file = process.env.DB_PATH || path.resolve('data/anvesh.db')) {
  if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 3000;');
  migrate(db);
  return makeRepo(db);
}

const parse = (s) => (s ? JSON.parse(s) : null);
const toProfile = (r) => (r ? { id: r.id, name: r.name, city: r.city, kind: r.kind, createdAt: r.created_at } : null);
const toActivity = (r) => (r ? {
  id: r.id,
  profileId: r.profile_id,
  factorId: r.factor_id,
  factorVersion: r.factor_version,
  label: r.label,
  category: r.category,
  kind: r.kind,
  quantity: r.quantity,
  unit: r.unit,
  kgPerUnit: r.kg_per_unit,
  kgCO2e: r.kg_co2e,
  gasBasis: r.gas_basis,
  date: r.date,
  source: r.source,
  assumptions: r.assumptions,
  status: r.status,
  note: r.note,
  origin: r.origin,
  actionId: r.action_id,
  snapshot: parse(r.snapshot_json),
  createdAt: r.created_at,
} : null);
const toAction = (r) => (r ? {
  id: r.id,
  profileId: r.profile_id,
  status: r.status,
  baselineFactorId: r.baseline_factor_id,
  alternativeFactorId: r.alternative_factor_id,
  quantity: r.quantity,
  unit: r.unit,
  plannedDate: r.planned_date,
  note: r.note,
  plan: parse(r.plan_json),
  createdAt: r.created_at,
  completedAt: r.completed_at,
} : null);
const toReceipt = (r) => (r ? { ...parse(r.receipt_json), evidenceState: r.evidence_state } : null);

function makeRepo(db) {
  const now = () => new Date().toISOString();
  const tx = (fn) => {
    db.exec('BEGIN IMMEDIATE');
    try {
      const out = fn();
      db.exec('COMMIT');
      return out;
    } catch (e) {
      db.exec('ROLLBACK');
      throw e;
    }
  };

  const repo = {
    raw: db,
    close: () => db.close(),
    tx,

    // ---- profiles ----
    createProfile({ name, city, kind = 'demo', userId = null }) {
      const id = randomUUID();
      db.prepare('INSERT INTO profiles (id, name, city, created_at, kind, user_id) VALUES (?, ?, ?, ?, ?, ?)').run(id, name, city, now(), kind, userId);
      return repo.getProfile(id);
    },
    getProfile(id) {
      return toProfile(db.prepare('SELECT * FROM profiles WHERE id = ?').get(id));
    },
    getProfileRow(id) {
      return db.prepare('SELECT * FROM profiles WHERE id = ?').get(id) ?? null;
    },
    getProfileByUser(userId) {
      return toProfile(db.prepare('SELECT * FROM profiles WHERE user_id = ?').get(userId));
    },
    updateProfile(id, { name, city }) {
      db.prepare('UPDATE profiles SET name = ?, city = ? WHERE id = ?').run(name, city, id);
      return repo.getProfile(id);
    },

    // ---- users & sessions ----
    upsertGoogleUser({ sub, email, emailVerified, name }) {
      const t = now();
      const existing = db.prepare('SELECT * FROM users WHERE google_sub = ?').get(sub);
      if (existing) {
        db.prepare('UPDATE users SET email = ?, email_verified = ?, display_name = ?, last_login_at = ? WHERE id = ?').run(email ?? null, emailVerified ? 1 : 0, name ?? null, t, existing.id);
        return { user: repo.getUser(existing.id), created: false };
      }
      const id = randomUUID();
      db.prepare('INSERT INTO users (id, google_sub, email, email_verified, display_name, created_at, last_login_at) VALUES (?, ?, ?, ?, ?, ?, ?)').run(id, sub, email ?? null, emailVerified ? 1 : 0, name ?? null, t, t);
      return { user: repo.getUser(id), created: true };
    },
    getUser(id) {
      const r = db.prepare('SELECT * FROM users WHERE id = ?').get(id);
      return r ? { id: r.id, email: r.email, emailVerified: !!r.email_verified, displayName: r.display_name, createdAt: r.created_at } : null;
    },
    createSession({ tokenHash, kind, userId = null, profileId = null, csrfToken, expiresAt }) {
      db.prepare('INSERT INTO sessions (token_hash, kind, user_id, profile_id, csrf_token, created_at, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?)').run(tokenHash, kind, userId, profileId, csrfToken, now(), expiresAt);
    },
    getSession(tokenHash) {
      const r = db.prepare('SELECT * FROM sessions WHERE token_hash = ?').get(tokenHash);
      if (!r) return null;
      if (r.expires_at <= now()) {
        db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(tokenHash);
        return null;
      }
      return { kind: r.kind, userId: r.user_id, profileId: r.profile_id, csrfToken: r.csrf_token, expiresAt: r.expires_at };
    },
    setSessionProfile(tokenHash, profileId) {
      db.prepare('UPDATE sessions SET profile_id = ? WHERE token_hash = ?').run(profileId, tokenHash);
    },
    deleteSession(tokenHash) {
      db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(tokenHash);
    },

    // ---- activities ----
    insertActivity(a) {
      const id = randomUUID();
      db.prepare(`INSERT INTO activities (id, profile_id, factor_id, label, category, kind, quantity, unit, kg_per_unit, kg_co2e, date, source, assumptions, status, note, created_at,
          factor_version, gas_basis, snapshot_json, origin, action_id, client_request_id)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
        .run(id, a.profileId, a.factorId, a.label, a.category, a.kind, a.quantity, a.unit, a.kgPerUnit, a.kgCO2e, a.date, a.source, a.assumptions ?? null, a.status, a.note ?? null, now(),
          a.factorVersion ?? 'v1', a.gasBasis ?? null, a.snapshot ? JSON.stringify(a.snapshot) : null, a.origin ?? 'manual', a.actionId ?? null, a.clientRequestId ?? null);
      return repo.getActivity(id);
    },
    getActivity(id) {
      return toActivity(db.prepare('SELECT * FROM activities WHERE id = ?').get(id));
    },
    findActivityByClientRequest(profileId, clientRequestId) {
      return toActivity(db.prepare('SELECT * FROM activities WHERE profile_id = ? AND client_request_id = ?').get(profileId, clientRequestId));
    },
    listActivities(profileId, { from, to } = {}) {
      return db.prepare(`SELECT * FROM activities WHERE profile_id = ?1 AND (?2 IS NULL OR date >= ?2) AND (?3 IS NULL OR date <= ?3)
        ORDER BY date DESC, created_at DESC`).all(profileId, from ?? null, to ?? null).map(toActivity);
    },
    deleteActivity(id, profileId) {
      const linked = db.prepare('SELECT id FROM receipts WHERE (activity_id = ?1 OR avoided_activity_id = ?1) AND profile_id = ?2').get(id, profileId);
      if (linked) return 'linked';
      return db.prepare('DELETE FROM activities WHERE id = ? AND profile_id = ?').run(id, profileId).changes > 0;
    },

    // ---- actions & receipts ----
    insertAction(a) {
      const id = randomUUID();
      db.prepare(`INSERT INTO actions (id, profile_id, status, baseline_factor_id, alternative_factor_id, quantity, unit, planned_date, note, plan_json, client_request_id, created_at)
        VALUES (?, ?, 'planned', ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
        .run(id, a.profileId, a.baselineFactorId, a.alternativeFactorId, a.quantity, a.unit, a.plannedDate ?? null, a.note ?? null, JSON.stringify(a.plan), a.clientRequestId ?? null, now());
      return repo.getAction(id, a.profileId);
    },
    getAction(id, profileId) {
      return toAction(db.prepare('SELECT * FROM actions WHERE id = ? AND profile_id = ?').get(id, profileId));
    },
    findActionByClientRequest(profileId, clientRequestId) {
      return toAction(db.prepare('SELECT * FROM actions WHERE profile_id = ? AND client_request_id = ?').get(profileId, clientRequestId));
    },
    listActions(profileId, status) {
      return db.prepare('SELECT * FROM actions WHERE profile_id = ?1 AND (?2 IS NULL OR status = ?2) ORDER BY created_at DESC').all(profileId, status ?? null).map(toAction);
    },
    cancelAction(id, profileId) {
      return db.prepare("UPDATE actions SET status = 'cancelled' WHERE id = ? AND profile_id = ? AND status = 'planned'").run(id, profileId).changes > 0;
    },
    markActionCompleted(id, profileId) {
      return db.prepare("UPDATE actions SET status = 'completed', completed_at = ? WHERE id = ? AND profile_id = ? AND status = 'planned'").run(now(), id, profileId).changes > 0;
    },
    isActivityLinked(activityId) {
      return !!db.prepare('SELECT 1 FROM receipts WHERE activity_id = ?1 OR avoided_activity_id = ?1').get(activityId)
        || !!db.prepare('SELECT 1 FROM activities WHERE id = ? AND action_id IS NOT NULL').get(activityId);
    },
    insertReceipt(r) {
      db.prepare(`INSERT INTO receipts (id, profile_id, action_id, activity_id, avoided_activity_id, date, evidence_state, evidence_ref, note, difference_kg, receipt_json, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
        .run(r.id, r.profileId, r.actionId, r.activityId, r.avoidedActivityId ?? null, r.date, r.evidenceState, r.evidenceRef ?? null, r.note ?? null, r.differenceKg, JSON.stringify(r), r.createdAt);
      return repo.getReceipt(r.id, r.profileId);
    },
    getReceipt(id, profileId) {
      return toReceipt(db.prepare('SELECT * FROM receipts WHERE id = ? AND profile_id = ?').get(id, profileId));
    },
    getReceiptByAction(actionId, profileId) {
      return toReceipt(db.prepare('SELECT * FROM receipts WHERE action_id = ? AND profile_id = ?').get(actionId, profileId));
    },
    listReceipts(profileId) {
      return db.prepare('SELECT * FROM receipts WHERE profile_id = ? ORDER BY date DESC, created_at DESC').all(profileId).map(toReceipt);
    },
  };
  return repo;
}
