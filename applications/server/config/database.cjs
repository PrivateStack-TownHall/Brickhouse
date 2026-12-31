const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { parseEnv } = require('node:util');

function databaseConfig(profile) {
  if (!['local', 'neon'].includes(profile)) throw Error('Unknown database profile');
  const env = parseEnv(readFileSync(join(__dirname, '..', '.env.' + profile), 'utf8'));
  const url = new URL(env.DATABASE_URL);
  const local = profile === 'local';
  const validHost = local
    ? ['localhost', '127.0.0.1'].includes(url.hostname) && url.port === '1000'
    : url.hostname.endsWith('.neon.tech');
  if (!validHost || url.pathname !== '/brickhouse' || !['postgres:', 'postgresql:'].includes(url.protocol)) {
    throw Error('Unexpected database target for ' + profile);
  }
  return {
    apiPort: Number(env.PORT || 5078),
    options: {
      dialect: 'postgres',
      database: 'brickhouse',
      host: url.hostname,
      port: Number(url.port || 5432),
      username: decodeURIComponent(url.username),
      password: decodeURIComponent(url.password),
      dialectOptions: {
        ssl: local ? false : { rejectUnauthorized: true },
        connectionTimeoutMillis: 15000,
      },
      pool: { max: 4, min: 0, acquire: 20000 },
      logging: false,
    },
  };
}

module.exports = databaseConfig;
