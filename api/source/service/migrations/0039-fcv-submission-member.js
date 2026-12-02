const MigrationHandler = require('./lib/MigrationHandler')

// A Friendly Calls & Visits report can name several members served. The
// report stays one row in fcv_submission; fcv_submission_member holds one row
// per member served, so the full minutes belong to the report and each member
// is linked to it (no splitting of minutes between members).
//
// - fcv_submission_member: (submissionId, memberPersonId). Cascades with its
//   report; the member FK has no cascade, so a person with reports cannot be
//   deleted out from under them. Existing reports' single member is copied in.
// - fcv_submission.memberPersonId (with its FK and key) is dropped.
//   memberMatch STAYS on the report: it says how the typed name matched,
//   which is a fact about the report, not about any one linked member.
// - fcv_submission.source: where the report came from ('jotform' for every
//   existing row; the VG form is the other source).
// - fcv_name_match.personIds: a remembered split, one typed name matched to
//   several people. Set only for a split (two or more ids, sorted, as
//   strings); personId stays the first of them. NULL for a single match.
//   The table is short-lived: it holds only the answers staff have given.

const upMigration = [
  `CREATE TABLE fcv_submission_member (
    submissionId bigint unsigned NOT NULL,
    memberPersonId int NOT NULL,
    PRIMARY KEY (submissionId, memberPersonId),
    KEY idx_member (memberPersonId),
    CONSTRAINT fk_fcv_sm_submission FOREIGN KEY (submissionId) REFERENCES fcv_submission (id) ON DELETE CASCADE,
    CONSTRAINT fk_fcv_sm_member FOREIGN KEY (memberPersonId) REFERENCES person (id)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci`,

  `INSERT INTO fcv_submission_member (submissionId, memberPersonId)
     SELECT id, memberPersonId FROM fcv_submission WHERE memberPersonId IS NOT NULL`,

  `ALTER TABLE fcv_submission
     DROP FOREIGN KEY fk_fcv_member,
     DROP KEY idx_member,
     DROP COLUMN memberPersonId`,

  `ALTER TABLE fcv_submission
     ADD COLUMN source varchar(8) NOT NULL DEFAULT 'jotform',
     ADD KEY idx_source (source)`,

  `ALTER TABLE fcv_name_match ADD COLUMN personIds json NULL`
]

// A report with several members keeps its lowest personId.
const downMigration = [
  `ALTER TABLE fcv_name_match DROP COLUMN personIds`,

  `ALTER TABLE fcv_submission
     DROP KEY idx_source,
     DROP COLUMN source`,

  `ALTER TABLE fcv_submission
     ADD COLUMN memberPersonId int DEFAULT NULL,
     ADD KEY idx_member (memberPersonId),
     ADD CONSTRAINT fk_fcv_member FOREIGN KEY (memberPersonId) REFERENCES person (id)`,

  `UPDATE fcv_submission s
     JOIN (SELECT submissionId, MIN(memberPersonId) AS memberPersonId
             FROM fcv_submission_member GROUP BY submissionId) m ON m.submissionId = s.id
     SET s.memberPersonId = m.memberPersonId`,

  `DROP TABLE fcv_submission_member`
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
