const databaseConfig = require('./database.cjs');

// Load only the requested profile, including when the other profile is absent.
function cliConfig(profile) {
  return {
    ...databaseConfig(profile).options,
    migrationStorageTableName: 'BrickhouseSequelizeMeta',
    seederStorage: 'sequelize',
    seederStorageTableName: 'BrickhouseSequelizeData',
  };
}

module.exports = {
  get development() { return cliConfig('local'); },
  get local() { return cliConfig('local'); },
  get neon() { return cliConfig('neon'); },
};
