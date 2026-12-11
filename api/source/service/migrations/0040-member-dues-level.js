// api/source/service/migrations/0040-member-dues-level.js
const MigrationHandler = require('./lib/MigrationHandler')

// The dues level a household picks on the January 2027 application and in the
// month-by-month renewals (VG-202612-555). householdDues stays the undiscounted
// monthly amount; existing members start with no level, because an amount does
// not say which level it came from ($40 is both individual Standard and dual
// Partially Sponsored).
//
// Dues live on the Primary's row. The import wizard used to write them to the
// Secondary as well, and the renewal label reads the Secondary's copy first, so
// the copy would go stale once the Primary's dues change. Clear it where it
// equals an active Primary's. A Secondary whose Primary is no longer current
// keeps the amount: the label would otherwise have nothing to show.
const activeMemberView = `CREATE OR REPLACE VIEW active_member AS
     SELECT m.* FROM member m JOIN person p ON p.id = m.personId
     WHERE m.status = 'Active' AND p.deceased = 0`

const upMigration = [
  `ALTER TABLE member ADD COLUMN duesLevel varchar(50) DEFAULT NULL AFTER householdSize`,

  `UPDATE member s
     JOIN member p ON p.personId = s.primaryPersonId
     JOIN person pp ON pp.id = p.personId
     SET s.householdDues = NULL
     WHERE s.memberLevel = 'Secondary' AND p.status = 'Active' AND pp.deceased = 0
       AND s.householdDues = p.householdDues`,

  activeMemberView,
]

// The cleared duplicate amounts are not restored. The view is recreated last:
// SELECT * is expanded at creation.
const downMigration = [
  `ALTER TABLE member DROP COLUMN duesLevel`,
  activeMemberView,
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
