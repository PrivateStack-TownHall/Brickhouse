// Centralized Local Storage service.
// 1. Load seed JSON  2. Check Local Storage  3. Initialize from seed when empty
// 4. Persist  5. Hand the active dataset to the app.
// The API persists registry changes to PostgreSQL. Static builds use browser storage.
import { STORAGE_KEY, SCHEMA_VERSION, ENTITY_KEYS, RELATION_KEYS, DEFAULT_SETTINGS } from './schema';
import { buildSeedDataset } from './seed';
import { validateDataset } from './validation.service';
import { reconcileSequences, formatId, parseIdNumber } from './id-generator.service';
import { integrationConnections } from './git-integrations.service';

const SESSION_SEED_KEY = `${STORAGE_KEY}.initial`;
const RECOVERY_KEY = `${STORAGE_KEY}.recovery`;
const DB_API_ENDPOINT = '/api/db/registry';

function canUseDiskApi() {
  try {
    return typeof window !== 'undefined' && typeof fetch === 'function' && window.location.protocol !== 'file:';
  } catch {
    return false;
  }
}

function storage() {
  try {
    const s = window.localStorage;
    const probe = '__brickhouse_probe__';
    s.setItem(probe, '1');
    s.removeItem(probe);
    return s;
  } catch {
    return null;
  }
}

/** Fill in missing collections / settings keys without touching existing data. */
export function normalizeDataset(ds, seed = buildSeedDataset()) {
  const out = { ...ds };
  for (const k of [...ENTITY_KEYS, ...RELATION_KEYS]) if (!Array.isArray(out[k])) out[k] = [];
  const companies = [...(out.companies || [])];
  const existingCompanyIds = new Set(companies.map((c) => c.id));
  for (const sc of seed.companies || []) {
    if (!existingCompanyIds.has(sc.id)) companies.push(sc);
  }
  out.companies = companies;

  // Keep seed technology catalog additions and Node.js Runtime fix synced into existing browser storage.
  const techs = (out.technologies || []).map((t) => (
    t.id === 'TECH-004' && t.name === 'Node.js' && t.category === 'Programming Language'
      ? { ...t, category: 'Runtime' }
      : t
  ));
  const existingTechIds = new Set(techs.map((t) => t.id));
  const existingTechNames = new Set(techs.map((t) => String(t.name || '').trim().toLowerCase()));
  let maxTechNum = techs.reduce((m, t) => Math.max(m, parseIdNumber(t.id)), 0);
  for (const st of seed.technologies || []) {
    const key = String(st.name || '').trim().toLowerCase();
    if (existingTechNames.has(key)) continue;
    let id = st.id;
    if (existingTechIds.has(id)) {
      maxTechNum += 1;
      id = formatId('TECH', maxTechNum);
    } else {
      maxTechNum = Math.max(maxTechNum, parseIdNumber(id));
    }
    techs.push({ ...st, id });
    existingTechIds.add(id);
    existingTechNames.add(key);
  }
  out.technologies = techs;

  out.categories = { ...seed.categories, ...(out.categories || {}) };
  out.categories.technologyCategories = [...new Set([
    ...(Array.isArray(out.categories.technologyCategories) ? out.categories.technologyCategories : []),
    ...(seed.categories.technologyCategories || []),
  ])];
  out.categories.lifecycleOptions = seed.categories.lifecycleOptions; // canonical, not editable
  const s = out.settings || {};
  out.settings = {
    general: { ...DEFAULT_SETTINGS.general, ...(s.general || {}) },
    preferences: { ...DEFAULT_SETTINGS.preferences, ...(s.preferences || {}) },
    integrations: {
      github: { ...DEFAULT_SETTINGS.integrations.github, ...(s.integrations?.github || {}) },
      gitlab: { ...DEFAULT_SETTINGS.integrations.gitlab, ...(s.integrations?.gitlab || {}) },
      bitbucket: { ...DEFAULT_SETTINGS.integrations.bitbucket, ...(s.integrations?.bitbucket || {}) },
      connections: integrationConnections(s.integrations || DEFAULT_SETTINGS.integrations),
    },
  };
  out.meta = { source: 'seed', initializedAt: null, lastBackupAt: null, lastRestoreAt: null, ...(out.meta || {}) };
  out.schemaVersion = out.schemaVersion || SCHEMA_VERSION;
  return reconcileSequences(out);
}

// Ordered migrations: { from: n, to: n+1, migrate(ds) }. Never drop user data.
const MIGRATIONS = [
  {
    from: 1,
    to: 2,
    // v2: recorded Git commits + repository access status.
    migrate: (ds) => ({
      ...ds,
      commits: Array.isArray(ds.commits) ? ds.commits : [],
      repositories: (ds.repositories || []).map((r) => ({ accessStatus: 'unknown', ...r })),
    }),
  },
];

export function migrateDataset(ds) {
  let current = Number(ds.schemaVersion || 1);
  let out = ds;
  const applied = [];
  while (current < SCHEMA_VERSION) {
    const step = MIGRATIONS.find((m) => m.from === current);
    if (!step) throw new Error(`No migration path from schema v${current} to v${SCHEMA_VERSION}.`);
    out = { ...step.migrate(out), schemaVersion: step.to };
    applied.push(`v${step.from}→v${step.to}`);
    current = step.to;
  }
  return { dataset: out, applied };
}

function appendSystemActivity(ds, action, description) {
  const seq = { ...(ds.idSequences || {}) };
  seq.ACT = (seq.ACT || 0) + 1;
  const entry = {
    id: formatId('ACT', seq.ACT), timestamp: new Date().toISOString(),
    actor: ds.settings?.general?.ownerName || 'Registry Owner', category: 'system',
    action, resourceType: 'System', resourceId: null, applicationId: null, description,
  };
  return { ...ds, idSequences: seq, activities: [...(ds.activities || []), entry] };
}
export { appendSystemActivity };

export function persistDataset(ds) {
  const s = storage();
  if (!s) return { ok: false, error: 'Local Storage is not available in this browser.' };
  try {
    const raw = JSON.stringify({ ...ds, meta: { ...ds.meta, savedAt: new Date().toISOString() } });
    s.setItem(STORAGE_KEY, raw);
    return { ok: true, bytes: raw.length };
  } catch (e) {
    return { ok: false, error: e?.name === 'QuotaExceededError' ? 'Local Storage is full.' : String(e?.message || e) };
  }
}

// Keep reset snapshots separate when the user switches databases.
function sessionSeed(initial, source) {
  const key = SESSION_SEED_KEY + '.' + source;
  try {
    const store = window.sessionStorage;
    const raw = store.getItem(key);
    if (raw) {
      const snapshot = JSON.parse(raw);
      return validateDataset(snapshot).some((i) => i.severity === 'error') ? null : snapshot;
    }
    store.setItem(key, JSON.stringify(initial));
    return initial;
  } catch {
    return null;
  }
}

export async function loadDatasetFromDisk({ refresh = false } = {}) {
  if (!canUseDiskApi()) return { ok: false, available: false };
  let res;
  try {
    res = await fetch(DB_API_ENDPOINT, { cache: 'no-store' });
  } catch {
    return { ok: false, available: true, error: 'The registry API is unreachable. No changes have been saved.' };
  }
  try {
    const ct = res.headers.get('content-type') || '';
    if (!res.ok && res.status !== 404) return { ok: false, available: true, error: `Could not load the registry (HTTP ${res.status}).` };
    if (!ct.includes('application/json') || res.status === 404) return { ok: false, available: false };
    const body = await res.json();
    const rawDataset = body?.dataset;
    if (!body?.ok || !rawDataset || typeof rawDataset !== 'object' || !Array.isArray(rawDataset.applications)) {
      return { ok: false, available: true, error: 'Invalid JSON registry response.' };
    }
    if (Number(rawDataset.schemaVersion) > SCHEMA_VERSION) {
      return { ok: false, available: true, error: 'The JSON registry uses a newer schema version.' };
    }
    const seed = buildSeedDataset();
    if (body.storage) {
      // Keep intentional catalog deletions when the server has an authoritative snapshot.
      seed.companies = [];
      seed.technologies = [];
      seed.categories.technologyCategories = [];
    }
    const { dataset: migrated, applied } = migrateDataset(rawDataset);
    const activities = migrated.activities || [];
    const backup = activities.findLast((a) => a.action === 'Backup exported');
    const restore = activities.findLast((a) => a.action === 'Backup restored');
    const fileName = restore?.description?.match(/backup file "(.+)" after validation/)?.[1];
    const meta = {
      source: fileName ? `backup:${fileName}` : 'database',
      initializedAt: new Date().toISOString(),
      lastBackupAt: backup?.timestamp || null,
      lastRestoreAt: restore?.timestamp || null,
      ...migrated.meta,
    };
    let ds = normalizeDataset({ ...migrated, meta }, seed);
    const invalid = validateDataset(ds).find((issue) => issue.severity === 'error');
    if (invalid) return { ok: false, available: true, error: invalid.message };
    if (applied.length) {
      ds = appendSystemActivity(ds, 'Schema migrated', `Dataset migrated ${applied.join(', ')}; user data preserved.`);
    }
    if (refresh) return { ok: true, dataset: ds, revision: body.revision, storage: body.storage };
    const initial = sessionSeed(ds, body.storage || 'json');
    const saved = persistDataset(ds);
    return { ok: true, available: true, migrated: applied.length > 0, dataset: ds, initial, saved, revision: body.revision, storage: body.storage };
  } catch (error) {
    return { ok: false, available: true, error: error.message };
  }
}

export async function persistDatasetToDisk(ds, revision) {
  if (!canUseDiskApi()) return { ok: false, unavailable: true };
  try {
    // Do not set `keepalive: true`: browsers enforce a 64 KiB body limit on keepalive requests,
    // which rejects payloads like Brickhouse's ~255 KB+ registry JSON with NetworkError.
    const res = await fetch(DB_API_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ dataset: ds, revision }),
    });
    if (!res.ok) {
      let msg = `Failed to save registry (HTTP ${res.status}).`;
      try {
        const errBody = await res.json();
        if (errBody?.error) msg = errBody.error;
      } catch { /* ignore */ }
      return { ok: false, status: res.status, error: msg };
    }
    const body = await res.json();
    if (!body.ok || (revision && !body.revision)) return { ok: false, error: 'Missing save confirmation.' };
    return { ok: true, revision: body.revision, written: body.written || [], unchanged: body.unchanged || [] };
  } catch (e) {
    return { ok: false, unavailable: true, error: String(e?.message || e) };
  }
}

/**
 * Returns { dataset, health } where health = { status, persistence, message }.
 * status: ok | initialized | migrated | unavailable | corrupt | incompatible
 */
export function initializeRegistry() {
  const seed = buildSeedDataset();
  const s = storage();
  if (!s) {
    return {
      dataset: normalizeDataset(seed, seed),
      health: { status: 'unavailable', persistence: false, message: 'Local Storage is unavailable. Changes will be lost when this tab closes.' },
    };
  }
  const raw = s.getItem(STORAGE_KEY);
  if (!raw) {
    let ds = normalizeDataset(seed, seed);
    ds = appendSystemActivity(ds, 'Registry initialized', 'Runtime dataset initialized from seed JSON files.');
    const saved = persistDataset(ds);
    return { dataset: ds, health: { status: 'initialized', persistence: saved.ok, message: saved.ok ? 'Initialized from seed data.' : saved.error } };
  }
  let parsed;
  try {
    parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.applications)) throw new Error('Unexpected structure');
  } catch {
    try { s.setItem(RECOVERY_KEY, raw); } catch { /* keep going: raw stays under the main key */ }
    return {
      dataset: normalizeDataset(seed, seed),
      health: {
        status: 'corrupt', persistence: false,
        message: 'Stored registry data could not be read. It has been left untouched; seed data is shown read-only. Restore a backup or reset in Data Management.',
      },
    };
  }
  if (Number(parsed.schemaVersion) > SCHEMA_VERSION) {
    return {
      dataset: normalizeDataset(seed, seed),
      health: { status: 'incompatible', persistence: false, message: `Stored data uses schema v${parsed.schemaVersion}, newer than this app (v${SCHEMA_VERSION}). Changes are not saved to avoid overwriting it.` },
    };
  }
  try {
    const { dataset, applied } = migrateDataset(parsed);
    let ds = normalizeDataset(dataset, seed);
    const invalid = validateDataset(ds).find((issue) => issue.severity === 'error');
    if (invalid) throw new Error(invalid.message);
    if (applied.length) {
      ds = appendSystemActivity(ds, 'Schema migrated', `Dataset migrated ${applied.join(', ')}; user data preserved.`);
      const saved = persistDataset(ds);
      return { dataset: ds, health: { status: saved.ok ? 'migrated' : 'error', persistence: saved.ok, message: saved.error || `Migrated ${applied.join(', ')}.` } };
    }
    return { dataset: ds, health: { status: 'ok', persistence: true, message: 'Loaded from Local Storage.' } };
  } catch (e) {
    return { dataset: normalizeDataset(seed, seed), health: { status: 'incompatible', persistence: false, message: String(e.message) } };
  }
}

/** Keep counters of locked prefixes (API, ACT) monotonic across reset / restore. */
export function carrySequences(ds, previous) {
  const seq = { ...ds.idSequences };
  for (const [k, v] of Object.entries(previous?.idSequences || {})) seq[k] = Math.max(seq[k] || 0, v);
  return { ...ds, idSequences: seq };
}

/** Reset runtime data to seed. Callers must obtain explicit confirmation first. */
export function resetToSeed(current, seed = buildSeedDataset()) {
  let ds = carrySequences(normalizeDataset(seed, seed), current);
  ds = appendSystemActivity(ds, 'Registry reset', 'Runtime data was reset to the seed JSON dataset after explicit confirmation.');
  return { dataset: ds };
}

export function storageUsage() {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY) || '';
    return { bytes: raw.length * 2, hasRecovery: !!window.localStorage.getItem(RECOVERY_KEY) };
  } catch {
    return { bytes: 0, hasRecovery: false };
  }
}

export function readRecoveryCopy() {
  try { return window.localStorage.getItem(RECOVERY_KEY); } catch { return null; }
}

