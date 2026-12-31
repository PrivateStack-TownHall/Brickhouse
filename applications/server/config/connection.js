import { Sequelize } from 'sequelize';
import databaseConfig from './database.cjs';

export const profile = process.argv.includes('--local') ? 'local' : 'neon';
const { apiPort, options } = databaseConfig(profile);
export const port = apiPort;
export const sequelize = new Sequelize(options);
