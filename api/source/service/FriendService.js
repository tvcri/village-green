'use strict';

const dbUtils = require('./utils')

// A report involves a village when its volunteer or any of its members has
// that village (person.villageId). The village picked on JotForm
// (fcv_submission.villageId) is informational and plays no part. Returns a
// self-contained fragment with TWO `IN (?)` placeholders; bind the same
// village-id array to both.
function villageInvolvementSql (alias = 'fcv') {
  return `(EXISTS (SELECT 1 FROM person inv_v
            WHERE inv_v.id = ${alias}.volunteerPersonId AND inv_v.villageId IN (?))
    OR EXISTS (SELECT 1 FROM fcv_submission_member inv_sm
            JOIN person inv_m ON inv_m.id = inv_sm.memberPersonId
            WHERE inv_sm.submissionId = ${alias}.id AND inv_m.villageId IN (?)))`
}
module.exports.villageInvolvementSql = villageInvolvementSql

module.exports.getFriends = async function ({ villageIdsGranted, noteVillageIds = [], villageId, volunteerPersonId, memberPersonId, dateStart, dateEnd, contactType, activityType, volunteerName, memberName }) {
  const columns = [
    "IF(fsm.memberPersonId IS NOT NULL, CONCAT(fcv.id, ':', fsm.memberPersonId), CAST(fcv.id AS CHAR)) AS friendId",
    'CAST(fcv.id AS CHAR) AS submissionId',
    "DATE_FORMAT(fcv.visitDate, '%Y-%m-%d') AS visitDate",
    'fcv.timeSpentMinutes',
    'fcv.contactType',
    'fcv.activityTypes',
    'fcv.activityOther',
    'fcv.submittedAt',
    `IF(fcv.villageId IS NOT NULL,
      JSON_OBJECT('villageId', CAST(v.id AS CHAR), 'name', v.name),
      NULL
    ) AS village`,
    `IF(fcv.volunteerPersonId IS NOT NULL,
      JSON_OBJECT('personId', CAST(pv.id AS CHAR), 'fullName', pv.fullName,
        'villageId', CAST(pv.villageId AS CHAR), 'villageName', vpv.name),
      JSON_OBJECT('rawName', fcv.rawVolunteerName)
    ) AS volunteer`,
    `IF(fsm.memberPersonId IS NOT NULL,
      JSON_OBJECT('personId', CAST(pm.id AS CHAR), 'fullName', pm.fullName,
        'villageId', CAST(pm.villageId AS CHAR), 'villageName', vpm.name),
      JSON_OBJECT('rawName', fcv.rawMemberName)
    ) AS member`
  ]
  const joins = new Set([
    'fcv_submission fcv',
    'LEFT JOIN village v ON v.id = fcv.villageId',
    'LEFT JOIN person pv ON pv.id = fcv.volunteerPersonId',
    'LEFT JOIN village vpv ON vpv.id = pv.villageId',
    'LEFT JOIN fcv_submission_member fsm ON fsm.submissionId = fcv.id',
    'LEFT JOIN person pm ON pm.id = fsm.memberPersonId',
    'LEFT JOIN village vpm ON vpm.id = pm.villageId'
  ])
  // A report the JotForm sync is holding (fcv_submission.held set) is not a
  // Friends row until staff resolve the hold; this applies to every caller.
  const predicates = { statements: ['fcv.held IS NULL'], binds: [] }

  // notes need friend:read_note in a village the report involves.
  // noteVillageIds lists the villages where the caller holds it; null means
  // everywhere. Elsewhere the row has no `notes` key at all.
  const notesPerReport = noteVillageIds !== null && noteVillageIds.length > 0
  if (noteVillageIds === null) {
    columns.push('fcv.notes')
  }
  else if (notesPerReport) {
    const canReadNote = villageInvolvementSql('fcv')
    columns.push(`IF(${canReadNote}, 1, 0) AS canReadNote`, `IF(${canReadNote}, fcv.notes, NULL) AS notes`)
    // The select list precedes WHERE, so these must be the first binds.
    predicates.binds.push(noteVillageIds, noteVillageIds, noteVillageIds, noteVillageIds)
  }

  if (villageIdsGranted !== null) {
    // Non-federation caller: restrict to reports involving the villages they
    // were granted friend:read in. villageIdsGranted === null means a
    // federation-wide read, which is unrestricted here.
    if (!villageIdsGranted.length) return []
    predicates.statements.push(villageInvolvementSql('fcv'))
    predicates.binds.push(villageIdsGranted, villageIdsGranted)
  }
  if (villageId && villageId.length > 0) {
    predicates.statements.push(villageInvolvementSql('fcv'))
    predicates.binds.push(villageId, villageId)
  }
  if (volunteerPersonId) {
    predicates.statements.push('fcv.volunteerPersonId = ?')
    predicates.binds.push(volunteerPersonId)
  }
  if (memberPersonId) {
    predicates.statements.push('fsm.memberPersonId = ?')
    predicates.binds.push(memberPersonId)
  }
  if (dateStart) {
    predicates.statements.push('fcv.visitDate >= ?')
    predicates.binds.push(dateStart)
  }
  if (dateEnd) {
    predicates.statements.push('fcv.visitDate <= ?')
    predicates.binds.push(dateEnd)
  }
  if (contactType) {
    predicates.statements.push('fcv.contactType = ?')
    predicates.binds.push(contactType)
  }
  if (activityType) {
    predicates.statements.push('JSON_CONTAINS(fcv.activityTypes, JSON_QUOTE(?))')
    predicates.binds.push(activityType)
  }
  if (volunteerName) {
    predicates.statements.push('(pv.fullName LIKE ? OR fcv.rawVolunteerName LIKE ?)')
    predicates.binds.push(`%${volunteerName}%`, `%${volunteerName}%`)
  }
  if (memberName) {
    // The typed name counts for a report with at most one member. A split
    // report's typed text names everyone ("Peter and Edith"), so there it
    // would match every member's row; those rows match on the person only.
    predicates.statements.push(`(pm.fullName LIKE ? OR (fcv.rawMemberName LIKE ?
      AND (SELECT COUNT(*) FROM fcv_submission_member x WHERE x.submissionId = fcv.id) <= 1))`)
    predicates.binds.push(`%${memberName}%`, `%${memberName}%`)
  }

  const orderBy = ['fcv.visitDate DESC', 'fcv.id DESC', 'fsm.memberPersonId']
  const sql = dbUtils.makeQueryString({ columns, joins, predicates, orderBy, format: true })
  const [rows] = await dbUtils.pool.query(sql)
  if (!notesPerReport) return rows
  return rows.map(({ canReadNote, notes, ...row }) => (canReadNote ? { ...row, notes } : row))
}
