import assert from 'node:assert/strict';
import { Sequelize, QueryTypes } from 'sequelize';
import databaseConfig from '../config/database.cjs';

const neon = new Sequelize(databaseConfig('neon').options);
const local = new Sequelize(databaseConfig('local').options);
const read = (db, transaction) => db.query(
  'SELECT to_jsonb(n) AS item FROM brickhouse.notifications n ORDER BY id COLLATE "C"',
  { transaction, type: QueryTypes.SELECT },
);

try {
  const source = await read(neon);
  if (!source.length) throw Error('Neon inbox is empty');
  await local.transaction(async transaction => {
    await local.query("SELECT pg_advisory_xact_lock(hashtext('brickhouse.notifications'))", { transaction });
    const current = await read(local, transaction);
    if (current.length) {
      assert.deepEqual(current, source, 'Local notifications differ. Review changes before copying.');
      return;
    }
    await local.query(`
      INSERT INTO brickhouse.notifications
      SELECT * FROM jsonb_populate_recordset(NULL::brickhouse.notifications, $1::jsonb)
    `, { transaction, bind: [JSON.stringify(source.map(row => row.item))] });
    assert.deepEqual(await read(local, transaction), source);
    assert.deepEqual(await read(neon), source);
  });
  console.log('Verified', source.length, 'notification rows on both profiles.');
} finally {
  await Promise.all([neon.close(), local.close()]);
}
