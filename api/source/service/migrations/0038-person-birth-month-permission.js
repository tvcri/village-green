// api/source/service/migrations/0038-person-birth-month-permission.js
const MigrationHandler = require('./lib/MigrationHandler')

// person:read_birth_month shows a person's birth month without the full birth
// date, which 0026 narrowed to Staff. Customer ask (2026-11): villages send
// birthday cards, so the other person-reading roles see the birth month on
// detail pages and in the village Member/Volunteer downloads. Birth month
// only, no age (Margie, 2026-11-30). Granted to Local Service Coordinator (1),
// Steering Committee (2), Village Lead (3), Board (6) and Service Coordinator
// (7). Admin (4) holds '*'; Staff (5) holds person:read_birth_date, which
// implies this key in PersonService, so it gets no row. The sync roles (8-10)
// get nothing. No schema change.
const upMigration = [
  `INSERT IGNORE INTO role_permission (roleId, permission) VALUES
    (1, 'person:read_birth_month'), (2, 'person:read_birth_month'), (3, 'person:read_birth_month'),
    (6, 'person:read_birth_month'), (7, 'person:read_birth_month')`,
]

const downMigration = [
  `DELETE FROM role_permission WHERE permission = 'person:read_birth_month'`,
]

const migrationHandler = new MigrationHandler(upMigration, downMigration)
module.exports = {
  up: async (pool) => {
    await migrationHandler.up(pool, __filename)
  },
  down: async (pool) => {
    await migrationHandler.down(pool, __filename)
  }
}
