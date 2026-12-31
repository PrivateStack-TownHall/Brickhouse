import { ENTITIES, RELATIONS, FOREIGN_KEYS, OBJECT_COLLECTIONS, SCHEMA_VERSION } from '../../client/src/services/schema.js';

export const records = { ...ENTITIES, ...RELATIONS };
export const collections = { ...records, ...OBJECT_COLLECTIONS };
const objects = Object.keys(OBJECT_COLLECTIONS);
export const tableName = name => name.replace(/[A-Z]/g, c => '_' + c.toLowerCase());
export const table = key => 'brickhouse.' + tableName(key);

export function schemaSQL() {
  const sql = ['CREATE SCHEMA brickhouse'];
  const constraints = [];
  for (const [key, def] of Object.entries(records)) {
    const columns = [
      'position integer NOT NULL',
      'data jsonb NOT NULL',
      "id text GENERATED ALWAYS AS (data->>'id') STORED PRIMARY KEY",
    ];
    for (const field of new Set([...(def.required || []), ...(def.unique || [])])) {
      if (field.endsWith('Id')) continue;
      columns.push(`"${tableName(field)}" text GENERATED ALWAYS AS (data->>'${field}') STORED`);
    }
    const refs = RELATIONS[key]
      ? [def.from, def.to].map(ref => ({ field: ref.field, target: ref.entity, required: true }))
      : FOREIGN_KEYS.filter(fk => fk.entity === key);
    for (const {field, target, required, cascade} of refs) {
      const column = tableName(field);
      columns.push(`${column} text GENERATED ALWAYS AS (NULLIF(data->>'${field}', '')) STORED ${required ? 'NOT NULL' : ''}`);
      constraints.push(`ALTER TABLE ${table(key)} ADD FOREIGN KEY (${column}) REFERENCES ${table(target)}(id)
        ${cascade ? 'ON DELETE CASCADE' : ''} DEFERRABLE INITIALLY DEFERRED`);
      constraints.push(`CREATE INDEX ON ${table(key)} (${column})`);
    }
    sql.push(`CREATE TABLE ${table(key)} (${columns.join(', ')})`);
    for (const field of def.unique || []) {
      sql.push(`CREATE UNIQUE INDEX ON ${table(key)} (lower("${tableName(field)}"))`);
    }
  }
  for (const key of objects) {
    const extra = key === 'settings' ? ', revision bigint NOT NULL DEFAULT 1, meta jsonb, schema_version int NOT NULL DEFAULT ' + SCHEMA_VERSION : '';
    sql.push(`CREATE TABLE ${table(key)} (singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton), data jsonb NOT NULL${extra})`);
  }
  return [...sql, ...constraints].join(';\n');
}
