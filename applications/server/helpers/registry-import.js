import { readFile } from 'node:fs/promises';
import { isDeepStrictEqual } from 'node:util';
import { QueryTypes } from 'sequelize';
import { collections, schemaSQL, table } from './registry-schema.js';
import { RegistryService, validate } from '../services/registry.service.js';

async function readSeed() {
  const json = async file => JSON.parse(await readFile(new URL('../database/' + file, import.meta.url), 'utf8'));
  const dataset = { schemaVersion: (await json('system/schema-version.json')).version };
  for (const [key, definition] of Object.entries(collections)) {
    dataset[key] = await json(definition.file);
  }
  validate(dataset);
  return dataset;
}

export async function ensureSchema(db, transaction, verifyOnly = false) {
  await db.query("SELECT pg_advisory_xact_lock(hashtext('brickhouse.migrate'))", { transaction });
  const [schema] = await db.query("SELECT to_regnamespace('brickhouse') IS NOT NULL AS present", {
    transaction, type: QueryTypes.SELECT,
  });
  if (!schema.present) {
    if (verifyOnly) throw Error('Schema brickhouse is missing');
    await db.query(schemaSQL(), { transaction });
  }
  const [counts] = await db.query(`SELECT
    (SELECT count(*) FROM information_schema.tables WHERE table_schema='brickhouse' AND table_name <> 'notifications') AS tables,
    (SELECT count(*) FROM pg_constraint WHERE connamespace='brickhouse'::regnamespace AND contype='f' AND convalidated) AS foreign_keys`,
    { transaction, type: QueryTypes.SELECT });
  if (+counts.tables !== 28 || +counts.foreign_keys !== 35) throw Error('Schema mismatch');
  return counts;
}

export async function importRegistry(db, profile, { verifyOnly = false } = {}) {
  const data = await readSeed();
  const registry = new RegistryService(db, profile);
  return db.transaction(async transaction => {
    const counts = await ensureSchema(db, transaction, verifyOnly);
    if (!verifyOnly) {
      const checks = Object.keys(collections).map(key => `EXISTS (SELECT 1 FROM ${table(key)})`);
      const [state] = await db.query('SELECT ' + checks.join(' OR ') + ' AS populated', {
        transaction, type: QueryTypes.SELECT,
      });
      if (!state.populated) await registry.write(transaction, data);
    }
    const { dataset, storage, revision } = await registry.read(transaction);
    for (const key of Object.keys(data)) {
      if (!isDeepStrictEqual(dataset[key], data[key])) throw Error('Source mismatch in ' + key + '. Existing data preserved.');
    }
    const count = Object.values(data).filter(Array.isArray).reduce((sum, list) => sum + list.length, 0);
    return { storage, revision, ...counts, count, verified: 'all JSON fields and array order' };
  });
}
