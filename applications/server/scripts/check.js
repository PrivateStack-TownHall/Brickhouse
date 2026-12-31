import assert from 'node:assert/strict';
import { sequelize, profile } from '../config/connection.js';
import { RegistryService } from '../services/registry.service.js';

const registry = new RegistryService(sequelize, profile);
try {
  const before = await registry.read();
  const transaction = await sequelize.transaction();
  try {
    await sequelize.query('SELECT revision FROM brickhouse.settings FOR UPDATE', { transaction });
    const { dataset, revision } = await registry.read(transaction);
    assert.equal(revision, before.revision);
    const edited = structuredClone(dataset);
    edited.applications[0].name += ' test';
    edited.activities.push({ ...edited.activities[0], id: 'ACT-TEST' });
    edited.applicationRepositories.pop();
    await registry.write(transaction, edited, dataset);
    await sequelize.query('SET CONSTRAINTS ALL IMMEDIATE', { transaction });
    const after = await registry.read(transaction);
    assert.notEqual(after.revision, revision);
    assert.deepEqual(after.dataset, edited);
  } finally {
    await transaction.rollback();
  }
  assert.deepEqual(await registry.read(), before);
  console.log(before.storage, 'write, read, FK checks and rollback OK');
} finally {
  await sequelize.close();
}
