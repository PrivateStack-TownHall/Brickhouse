import { sequelize, profile } from '../config/connection.js';
import { importRegistry } from '../helpers/registry-import.js';

try {
  console.log(await importRegistry(sequelize, profile, { verifyOnly: process.argv.includes('--verify') }));
} finally {
  await sequelize.close();
}
