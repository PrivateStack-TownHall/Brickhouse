module.exports = {
  async up({ sequelize }) {
    const { importRegistry } = await import('../helpers/registry-import.js');
    const profile = sequelize.config.host.endsWith('.neon.tech') ? 'neon' : 'local';
    await importRegistry(sequelize, profile);
  },

  async down() {
    throw Error('The registry may contain user edits. Automatic seed removal is disabled.');
  },
};
