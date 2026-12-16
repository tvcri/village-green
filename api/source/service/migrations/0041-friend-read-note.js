// api/source/service/migrations/0041-friend-read-note.js
const MigrationHandler = require('./lib/MigrationHandler')

// friend:read_note gates the notes on Friendly Calls & Visits reports
// (VG-202611-530). Margie, 2026-11-25: in a village only the Village Lead and a
// new FC&V Coordinator see them; Hub staff are unchanged. Granted to Village
// Lead (3), Staff (5), Service Coordinator (7) and the new role 11. Admin (4)
// holds '*'. Local Service Coordinator (1), Steering Committee (2) and Board
// (6) keep friend:read and lose the notes.
//
// Role 11, FC&V Coordinator (village), holds the Local Service Coordinator's
// permissions plus friend:read_note. They are listed out so the result does
// not depend on the install. Its grants are per-install data, made in the
// admin UI. Roles are static catalog rows (20-vg-static.sql).
const upMigration = [
  `INSERT INTO role (roleId, name, scope, description, isSystem) VALUES
    (11, 'FC&V Coordinator', 'village', 'Coordinates Friendly Calls & Visits within a village; reads report notes', 1)`,
  `INSERT INTO role_permission (roleId, permission) VALUES
    (11, 'person:read'), (11, 'person:read_birth_month'), (11, 'member:read'), (11, 'volunteer:read'),
    (11, 'sr:read'), (11, 'friend:read'), (11, 'village:read'), (11, 'friend:read_note'),
    (3, 'friend:read_note'), (5, 'friend:read_note'), (7, 'friend:read_note')`,
]

const downMigration = [
  `DELETE FROM role_grant WHERE roleId = 11`,
  `DELETE FROM role_permission WHERE roleId = 11 OR permission = 'friend:read_note'`,
  `DELETE FROM role WHERE roleId = 11`,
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
