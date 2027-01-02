module.exports = {
  async up({ sequelize }) {
    await sequelize.transaction(async transaction => {
      await sequelize.query(`
        CREATE TABLE IF NOT EXISTS brickhouse.notifications (
          id text PRIMARY KEY,
          kind text NOT NULL,
          tone text NOT NULL,
          title text NOT NULL,
          message text NOT NULL,
          target text,
          created_at timestamptz NOT NULL,
          is_read boolean NOT NULL DEFAULT false,
          read_at timestamptz,
          dismissed_at timestamptz
        );
        CREATE INDEX IF NOT EXISTS notifications_date ON brickhouse.notifications (created_at DESC)
          WHERE dismissed_at IS NULL;
        CREATE INDEX IF NOT EXISTS notifications_status ON brickhouse.notifications (is_read, created_at DESC)
          WHERE dismissed_at IS NULL;
      `, { transaction });
    });
  },

  async down() {
    throw Error('Export notifications before removing their table manually.');
  },
};
