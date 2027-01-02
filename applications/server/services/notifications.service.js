import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { QueryTypes } from 'sequelize';

const clearId = 'system:notifications-cleared';
const invalid = () => Object.assign(new Error('Invalid notification data'), { status: 422 });
const validId = id => typeof id === 'string' && id.trim() && id.length <= 1024 && id !== clearId;
const validDate = value => typeof value === 'string' && Number.isFinite(Date.parse(value));

function validateItems(items) {
  if (!Array.isArray(items) || items.length > 5000) throw invalid();
  for (const item of items) {
    if (!validId(item?.id) || !validDate(item.createdAt) || typeof item.read !== 'boolean'
      || ![item.kind, item.tone, item.title, item.message].every(v => typeof v === 'string')
      || (item.to != null && (typeof item.to !== 'string' || !/^\/(?![\/\\])/.test(item.to)))) throw invalid();
  }
}

async function backup(snapshot) {
  const raw = JSON.stringify(snapshot);
  const hash = createHash('sha256').update(raw).digest('hex');
  const directory = new URL('../backups/browser-notifications/', import.meta.url);
  await mkdir(directory, { recursive: true });
  try {
    await writeFile(new URL(hash + '.json', directory), raw, { flag: 'wx' });
  } catch (err) {
    if (err.code !== 'EEXIST') throw err;
  }
  return hash;
}

export class NotificationsService {
  constructor(db, profile) {
    this.db = db;
    this.profile = profile;
  }

  async list(transaction) {
    const rows = await this.db.query(`
      SELECT id, kind, tone, title, message, target AS "to", created_at AS "createdAt",
             is_read AS read, dismissed_at AS "dismissedAt"
      FROM brickhouse.notifications ORDER BY created_at DESC, id
    `, { transaction, type: QueryTypes.SELECT });
    const items = [];
    const dismissedIds = [];
    let clearedAt = null;
    for (const { dismissedAt, ...item } of rows) {
      if (item.id === clearId) clearedAt = item.createdAt;
      else if (dismissedAt) dismissedIds.push(item.id);
      else items.push(item);
    }
    return { profile: this.profile, items, dismissedIds, clearedAt, unreadCount: items.filter(n => !n.read).length };
  }

  async insert(items, transaction, generated = false) {
    validateItems(items);
    if (!items.length) return;
    await this.db.query(`
      INSERT INTO brickhouse.notifications (id, kind, tone, title, message, target, created_at, is_read)
      SELECT id, kind, tone, title, message, "to", "createdAt", read
      FROM jsonb_to_recordset($1::jsonb) AS row(id text, kind text, tone text, title text,
        message text, "to" text, "createdAt" timestamptz, read boolean)
      WHERE NOT $2::boolean OR "createdAt" > COALESCE(
        (SELECT created_at FROM brickhouse.notifications WHERE id = $3), '-infinity')
      ON CONFLICT (id) DO NOTHING
    `, { bind: [JSON.stringify(items), generated, clearId], transaction });
  }

  async clearBefore(date, transaction) {
    await this.db.query(`
      INSERT INTO brickhouse.notifications (id, kind, tone, title, message, created_at, dismissed_at)
      VALUES ($1, 'system', 'info', '', '', $2, now())
      ON CONFLICT (id) DO UPDATE SET created_at = greatest(notifications.created_at, EXCLUDED.created_at)
    `, { bind: [clearId, date], transaction });
  }

  async importBrowser(snapshot, transaction) {
    if (this.profile !== 'neon' || !snapshot || !Array.isArray(snapshot.dismissedIds)
      || !Array.isArray(snapshot.dismissedFailedKeys) || (snapshot.clearedAt && !validDate(snapshot.clearedAt))) throw invalid();
    validateItems(snapshot.items);
    const ids = [...new Set([...snapshot.dismissedIds, ...snapshot.dismissedFailedKeys.map(key => 'dep-fail:' + key)])];
    if (!ids.every(validId)) throw invalid();
    const hash = await backup(snapshot);
    await this.insert(snapshot.items, transaction);
    if (snapshot.clearedAt) await this.clearBefore(snapshot.clearedAt, transaction);
    if (ids.length) {
      await this.db.query(`
        INSERT INTO brickhouse.notifications (id, kind, tone, title, message, created_at, dismissed_at)
        SELECT id, 'system', 'info', '', '', now(), now() FROM unnest($1::text[]) AS id
        ON CONFLICT (id) DO UPDATE SET dismissed_at = coalesce(notifications.dismissed_at, now())
      `, { bind: [ids], transaction });
    }
    return hash;
  }

  async update(body) {
    const { action, ids, items, snapshot, profile, expiredIds = [] } = body || {};
    if (profile !== this.profile) throw Object.assign(new Error('Database profile changed'), { status: 409 });
    return this.db.transaction(async transaction => {
      await this.db.query("SELECT pg_advisory_xact_lock(hashtext('brickhouse.notifications'))", { transaction });
      let imported;
      if (action === 'import') {
        imported = await this.importBrowser(snapshot, transaction);
      } else if (action === 'create' || action === 'generate') {
        if (action === 'generate') {
          if (!Array.isArray(expiredIds) || !expiredIds.every(id => validId(id) && /^(act:|dep-fail:|repo-inacc:)/.test(id))) {
            throw invalid();
          }
          if (expiredIds.length) {
            await this.db.query(`DELETE FROM brickhouse.notifications
              WHERE id = ANY($1::text[]) AND dismissed_at IS NULL`, { bind: [expiredIds], transaction });
          }
        }
        await this.insert(items, transaction, action === 'generate');
      } else if (['read', 'unread', 'delete'].includes(action)) {
        if (!Array.isArray(ids) || !ids.every(validId)) throw invalid();
        const set = action === 'delete' ? 'dismissed_at = now()'
          : action === 'read' ? 'is_read = true, read_at = coalesce(read_at, now())'
            : 'is_read = false, read_at = NULL';
        await this.db.query(`UPDATE brickhouse.notifications SET ${set}
          WHERE id = ANY($1::text[]) AND dismissed_at IS NULL`, { bind: [ids], transaction });
      } else if (action === 'clear') {
        await this.clearBefore(new Date(), transaction);
        await this.db.query('UPDATE brickhouse.notifications SET dismissed_at = now() WHERE dismissed_at IS NULL', { transaction });
      } else throw invalid();
      return { ...await this.list(transaction), imported };
    });
  }
}
