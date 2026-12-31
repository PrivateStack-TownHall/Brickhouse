module.exports = {
  async up({ sequelize }) {
    const { ensureSchema } = await import('../helpers/registry-import.js');
    await sequelize.transaction(transaction => ensureSchema(sequelize, transaction));
  },

  async down() {
    throw Error('The registry may contain existing data. Automatic schema removal is disabled.');
  },
};
