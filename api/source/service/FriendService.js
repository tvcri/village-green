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

// Fixed orders for the village metrics' Friends pivots (byContactType,
// byActivity). Codes outside these lists are dropped from those pivots.
const FCV_CONTACT_TYPES = ['In-Person', 'Phone', 'Virtual']
const FCV_ACTIVITY_TYPES = ['companionship', 'activity', 'assistance', 'outdoors', 'outing', 'dining', 'wellness', 'pet', 'other']
module.exports.FCV_CONTACT_TYPES = FCV_CONTACT_TYPES
module.exports.FCV_ACTIVITY_TYPES = FCV_ACTIVITY_TYPES

// Maps a stored spelling onto the canonical one. MySQL groups case variants
// together ('In-person' with 'In-Person'); a JS lookup must do the same or
// the group is silently dropped.
const canonical = (list) => {
  const byLower = new Map(list.map(v => [v.toLowerCase(), v]))
  return (value) => byLower.get(String(value ?? '').toLowerCase())
}
const canonicalContactType = canonical(FCV_CONTACT_TYPES)
const canonicalActivityType = canonical(FCV_ACTIVITY_TYPES)

// The `friends` block of GET /villages/{villageId}/metrics (VG-202611-531).
// Totals and pivots count Reports (one fcv_submission row, its time once)
// over the reports involving the village. byVolunteer/byMember list only the
// village's OWN people (person.villageId), each with all their reports in
// range, and the people from any village on the other side. A member row
// counts Contacts: each carries its report's full time. Held reports are
// excluded throughout; the range is on visitDate, inclusive.
module.exports.getVillageFriendMetrics = async function (villageId, start, end) {
  const counted = (alias) => `${alias}.held IS NULL AND ${alias}.visitDate BETWEEN ? AND ?`
  const involved = `${counted('fcv')} AND ${villageInvolvementSql('fcv')}`
  const involvedBinds = [start, end, [villageId], [villageId]]
  const personJson = (p, v) => `JSON_OBJECT('personId', CAST(${p}.id AS CHAR), 'fullName', ${p}.fullName,
    'villageId', CAST(${p}.villageId AS CHAR), 'villageName', ${v}.name)`

  const byContactTypeSql = `
    SELECT fcv.contactType, COUNT(*) AS reports, COALESCE(SUM(fcv.timeSpentMinutes), 0) AS timeSpentMinutes
    FROM fcv_submission fcv
    WHERE ${involved}
    GROUP BY fcv.contactType`
  // One row per report and listed activity (DISTINCT: a code listed twice on
  // one report counts once), grouped by contact type and activity. LOWER():
  // JSON_TABLE columns compare case-sensitively; the nine codes are lowercase.
  const cellsSql = `
    SELECT t.contactType, t.activityType, COUNT(*) AS reports, COALESCE(SUM(t.minutes), 0) AS timeSpentMinutes
    FROM (SELECT DISTINCT fcv.id, fcv.contactType, fcv.timeSpentMinutes AS minutes, LOWER(a.code) AS activityType
          FROM fcv_submission fcv,
            JSON_TABLE(fcv.activityTypes, '$[*]' COLUMNS (code VARCHAR(50) PATH '$')) a
          WHERE ${involved} AND LOWER(a.code) IN (?)) t
    GROUP BY t.contactType, t.activityType`
  const byVolunteerSql = `
    SELECT CAST(pv.id AS CHAR) AS personId, pv.fullName, t.reports, t.minutes AS timeSpentMinutes,
      COALESCE((SELECT ${dbUtils.jsonArrayAgg({ value: personJson('pm', 'vm'), orderBy: 'pm.fullName, pm.id' })}
        FROM person pm LEFT JOIN village vm ON vm.id = pm.villageId
        WHERE pm.id IN (SELECT sm.memberPersonId
          FROM fcv_submission f JOIN fcv_submission_member sm ON sm.submissionId = f.id
          WHERE f.volunteerPersonId = pv.id AND ${counted('f')})), JSON_ARRAY()) AS members
    FROM (SELECT fcv.volunteerPersonId AS pid, COUNT(*) AS reports, COALESCE(SUM(fcv.timeSpentMinutes), 0) AS minutes
          FROM fcv_submission fcv JOIN person p ON p.id = fcv.volunteerPersonId
          WHERE ${counted('fcv')} AND p.villageId = ?
          GROUP BY fcv.volunteerPersonId) t
    JOIN person pv ON pv.id = t.pid
    ORDER BY pv.fullName, pv.id`
  const byMemberSql = `
    SELECT CAST(pm.id AS CHAR) AS personId, pm.fullName, t.contacts, t.minutes AS timeSpentMinutes,
      COALESCE((SELECT ${dbUtils.jsonArrayAgg({ value: personJson('pv', 'vv'), orderBy: 'pv.fullName, pv.id' })}
        FROM person pv LEFT JOIN village vv ON vv.id = pv.villageId
        WHERE pv.id IN (SELECT f.volunteerPersonId
          FROM fcv_submission f JOIN fcv_submission_member sm ON sm.submissionId = f.id
          WHERE sm.memberPersonId = pm.id AND ${counted('f')})), JSON_ARRAY()) AS volunteers
    FROM (SELECT sm.memberPersonId AS pid, COUNT(*) AS contacts, COALESCE(SUM(fcv.timeSpentMinutes), 0) AS minutes
          FROM fcv_submission fcv
          JOIN fcv_submission_member sm ON sm.submissionId = fcv.id
          JOIN person p ON p.id = sm.memberPersonId
          WHERE ${counted('fcv')} AND p.villageId = ?
          GROUP BY sm.memberPersonId) t
    JOIN person pm ON pm.id = t.pid
    ORDER BY pm.fullName, pm.id`

  const [[contactRows], [cellRows], [byVolunteer], [byMember]] = await Promise.all([
    dbUtils.pool.query(byContactTypeSql, involvedBinds),
    dbUtils.pool.query(cellsSql, [...involvedBinds, FCV_ACTIVITY_TYPES]),
    dbUtils.pool.query(byVolunteerSql, [start, end, start, end, villageId]),
    dbUtils.pool.query(byMemberSql, [start, end, start, end, villageId])
  ])

  // Totals count every involved report, whatever its contact type.
  const totals = {
    reports: contactRows.reduce((n, r) => n + r.reports, 0),
    timeSpentMinutes: contactRows.reduce((n, r) => n + r.timeSpentMinutes, 0),
    volunteersActive: byVolunteer.length,
    membersContacted: byMember.length
  }
  // Zero-filled, fixed order, like byCategory: chart colors stay stable.
  const zeroFill = (list, key, rows) => list.map(value => {
    const hit = rows.filter(r => r[key] === value)
    return {
      [key]: value,
      reports: hit.reduce((n, r) => n + r.reports, 0),
      timeSpentMinutes: hit.reduce((n, r) => n + r.timeSpentMinutes, 0)
    }
  })
  const contacts = contactRows.map(r => ({ ...r, contactType: canonicalContactType(r.contactType) }))
  const activities = cellRows.map(r => ({
    ...r, contactType: canonicalContactType(r.contactType), activityType: canonicalActivityType(r.activityType)
  }))
  // A report has one contact type, so an activity's count is exactly the sum
  // of its cells, including any with an unknown contact type.
  const byActivity = zeroFill(FCV_ACTIVITY_TYPES, 'activityType', activities)
  const cells = activities
    .filter(r => r.contactType && r.activityType)
    .sort((a, b) =>
      FCV_CONTACT_TYPES.indexOf(a.contactType) - FCV_CONTACT_TYPES.indexOf(b.contactType) ||
      FCV_ACTIVITY_TYPES.indexOf(a.activityType) - FCV_ACTIVITY_TYPES.indexOf(b.activityType))
    .map(({ contactType, activityType, reports, timeSpentMinutes }) => ({ contactType, activityType, reports, timeSpentMinutes }))

  return {
    totals,
    byContactType: zeroFill(FCV_CONTACT_TYPES, 'contactType', contacts),
    byActivity,
    cells,
    byVolunteer,
    byMember
  }
}

module.exports.getFriends = async function ({ villageIdsGranted, villageId, volunteerPersonId, memberPersonId, dateStart, dateEnd, contactType, activityType, volunteerName, memberName }) {
  const columns = [
    "IF(fsm.memberPersonId IS NOT NULL, CONCAT(fcv.id, ':', fsm.memberPersonId), CAST(fcv.id AS CHAR)) AS friendId",
    'CAST(fcv.id AS CHAR) AS submissionId',
    "DATE_FORMAT(fcv.visitDate, '%Y-%m-%d') AS visitDate",
    'fcv.timeSpentMinutes',
    'fcv.contactType',
    'fcv.activityTypes',
    'fcv.activityOther',
    'fcv.notes',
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
  return rows
}
