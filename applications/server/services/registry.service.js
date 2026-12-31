import { QueryTypes } from 'sequelize';
import { isDeepStrictEqual } from 'node:util';
import { SCHEMA_VERSION } from '../../client/src/services/schema.js';
import { validateDataset, validateBackup } from '../../client/src/services/validation.service.js';
import { initModels } from '../models/index.js';
import { collections, records, table } from '../helpers/registry-schema.js';

const keys = Object.keys(collections);

export function validate(data) {
  const result = validateBackup({ format: 'brickhouse-backup', schemaVersion: SCHEMA_VERSION, data });
  if (!result.ok || data.schemaVersion !== SCHEMA_VERSION) throw Error('Incomplete registry or unsupported schema');
  const issue = validateDataset(data).find(i => i.severity === 'error');
  if (issue) throw Error(issue.message);
}

const fields = keys.map(key => {
  const value = records[key] ? "coalesce(jsonb_agg(data ORDER BY position), '[]'::jsonb)" : 'data';
  return `'${key}', (SELECT ${value} FROM ${table(key)})`;
});

export class RegistryService {
  constructor(db, profile) {
    this.db = db;
    this.profile = profile;
    this.models = initModels(db);
  }

  async health() {
    const row = await this.models.settings.findOne({ attributes: ['revision'] });
    if (!row) throw Error('Registry is not initialized');
  }

  async settings() {
    const row = await this.models.settings.findOne({ attributes: ['data'] });
    return row.data;
  }

  async save(dataset, revision) {
    try {
      validate(dataset);
    } catch {
      throw Object.assign(new Error('Invalid or incomplete registry.'), { status: 422 });
    }
    return this.db.transaction(async transaction => {
      await this.models.settings.findOne({ attributes: ['revision'], transaction, lock: true });
      const current = await this.read(transaction);
      if (current.revision !== revision) return null;
      return this.write(transaction, dataset, current.dataset);
    });
  }

  async read(transaction) {
    const rows = await this.db.query(`SELECT revision, meta, schema_version,
      jsonb_build_object(${fields.join(', ')}) AS dataset FROM brickhouse.settings`, { transaction, type: QueryTypes.SELECT });
    if (!rows.length) throw Error('Registry is not initialized');
    const { dataset, revision, meta, schema_version } = rows[0];
    dataset.schemaVersion = schema_version;
    if (meta) dataset.meta = meta;
    return {
      dataset,
      revision: this.profile + '-' + revision,
      storage: this.profile === 'local' ? 'PostgreSQL localhost:1000' : 'Neon Singapore',
    };
  }

  async write(transaction, data, previous) {
    validate(data);
    // Combine changed collections into one parameterized statement per transaction.
    const values = [];
    const changes = [];
    for (const key of keys) {
      if (key !== 'settings' && previous && isDeepStrictEqual(previous[key], data[key])) continue;
      const param = '$' + values.push(JSON.stringify(data[key]));
      const name = table(key);
      if (records[key]) {
        changes.push(`incoming_${key} AS (
          SELECT item, ord FROM jsonb_array_elements(${param}::jsonb) WITH ORDINALITY AS rows(item,ord)
        ), removed_${key} AS (
          DELETE FROM ${name} WHERE id NOT IN (SELECT item->>'id' FROM incoming_${key})
        ), saved_${key} AS (
          INSERT INTO ${name} AS target (data,position) SELECT item,ord FROM incoming_${key}
          ON CONFLICT (id) DO UPDATE SET data=excluded.data, position=excluded.position
          WHERE (target.data,target.position) IS DISTINCT FROM (excluded.data,excluded.position)
        )`);
      } else if (key === 'settings') {
        const meta = '$' + values.push(JSON.stringify(data.meta ?? null));
        changes.push(`saved_settings AS (INSERT INTO brickhouse.settings AS target (data,meta) VALUES (${param},${meta})
          ON CONFLICT (singleton) DO UPDATE SET data=excluded.data, meta=excluded.meta, revision=target.revision+1 RETURNING revision)`);
      } else {
        changes.push(`saved_${key} AS (INSERT INTO ${name} (data) VALUES (${param})
          ON CONFLICT (singleton) DO UPDATE SET data=excluded.data)`);
      }
    }
    const result = await this.db.query('WITH ' + changes.join(', ') + ' SELECT revision FROM saved_settings', {
      bind: values, transaction, type: QueryTypes.SELECT,
    });
    return this.profile + '-' + result[0].revision;
  }
}
