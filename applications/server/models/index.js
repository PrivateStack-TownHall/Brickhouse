import { DataTypes } from 'sequelize';
import { collections, tableName } from '../helpers/registry-schema.js';

export function initModels(db) {
  const models = {};
  for (const [key, definition] of Object.entries(collections)) {
    const attributes = {
      data: { type: DataTypes.JSONB, allowNull: false },
      ...(definition.prefix
        ? { id: { type: DataTypes.TEXT, primaryKey: true }, position: DataTypes.INTEGER }
        : { singleton: { type: DataTypes.BOOLEAN, primaryKey: true } }),
    };
    if (key === 'settings') {
      attributes.revision = DataTypes.BIGINT;
      attributes.meta = DataTypes.JSONB;
      attributes.schema_version = DataTypes.INTEGER;
    }
    models[key] = db.define(key, attributes, {
      tableName: tableName(key), schema: 'brickhouse', timestamps: false,
    });
  }
  return models;
}
