'use strict'
const dbUtils = require('./utils')
const SmError = require('../utils/error')
const AuditService = require('./audit/AuditService')
const { holdSubjectKey, validateSubmission, validateResolution } = require('./fcvSyncRules')

// Storage for the JotForm sync (repo tvcri/vg-sync): Friendly Calls & Visits
// reports, remembered name matches and holds (migration 0037). Like
// SyncService, the sync's own writes (reports and holds) are not audited: the
// tables are the sync's own records and carry no foreign keys. A staff
// resolution of a hold (resolveHold) is audited, as an fcvHold update with
// the remembered answer or the date decision before and after.
//
// Times leave the database as 'YYYY-MM-DD HH:MM:SS' strings (DATE_FORMAT),
// with no time zone conversion, and go in the same way.

const TS = '%Y-%m-%d %H:%i:%s'
const ts = (col) => `DATE_FORMAT(${col}, '${TS}')`
const idStr = (col) => `CAST(${col} AS CHAR)`

const SUBMISSION_COLUMNS = `${idStr('id')} AS id, ${ts('submittedAt')} AS submittedAt,
  ${ts('jotformUpdatedAt')} AS jotformUpdatedAt, ${idStr('villageId')} AS villageId, villageName,
  volunteerFirst, volunteerLast, rawVolunteerName, volunteerEmail, ${idStr('volunteerPersonId')} AS volunteerPersonId,
  volunteerMatch, memberFirst, memberLast, rawMemberName, memberMatch,
  COALESCE((SELECT JSON_ARRAYAGG(CAST(fsm.memberPersonId AS CHAR)) FROM fcv_submission_member fsm WHERE fsm.submissionId = fcv_submission.id), JSON_ARRAY()) AS memberPersonIds,
  DATE_FORMAT(visitDate, '%Y-%m-%d') AS visitDate, timeSpentMinutes, contactType, activityTypes, activityOther, notes,
  DATE_FORMAT(reportingTag, '%Y-%m-%d') AS reportingTag, held, decision`

// memberPersonIds sorted ascending by numeric id (JSON_ARRAYAGG has no order
// guarantee); memberPersonId is the first, or null.
const withMembers = (row) => {
  const memberPersonIds = [...row.memberPersonIds].sort((a, b) => Number(a) - Number(b))
  return { ...row, memberPersonIds, memberPersonId: memberPersonIds[0] ?? null }
}

// The sync sees only its own (JotForm) reports; sheet-sourced rows are staff's.
module.exports.getState = async function () {
  const [[row]] = await dbUtils.pool.query(
    `SELECT DATE_FORMAT(MAX(GREATEST(submittedAt, COALESCE(jotformUpdatedAt, submittedAt))), '${TS}') AS \`cursor\`,
            COUNT(*) AS count
     FROM fcv_submission WHERE source = 'jotform'`)
  return { cursor: row.cursor, count: Number(row.count) }
}

module.exports.getSubmissions = async function () {
  const [rows] = await dbUtils.pool.query(`SELECT ${SUBMISSION_COLUMNS} FROM fcv_submission WHERE source = 'jotform' ORDER BY id`)
  return rows.map(withMembers)
}

const SUBMISSION_WRITE = [
  'villageId', 'villageName', 'volunteerPersonId', 'rawVolunteerName', 'volunteerFirst', 'volunteerLast',
  'volunteerEmail', 'rawMemberName', 'memberFirst', 'memberLast', 'visitDate', 'timeSpentMinutes',
  'contactType', 'activityTypes', 'activityOther', 'notes', 'reportingTag', 'submittedAt', 'jotformUpdatedAt',
  'volunteerMatch', 'memberMatch', 'held'
]

const FK_COLUMNS = { fk_fcv_volunteer: 'volunteerPersonId', fk_fcv_sm_member: 'memberPersonIds', fk_fcv_village: 'villageId' }

// Upserts the sync's columns only: decision* are never in the statement.
module.exports.putSubmission = async function (submissionId, body) {
  const row = validateSubmission(body, submissionId)
  if (row.submittedAt === null) throw new SmError.UnprocessableError('submittedAt is required')
  const values = SUBMISSION_WRITE.map(c => c === 'activityTypes' && row[c] !== null ? JSON.stringify(row[c]) : row[c])
  const placeholders = SUBMISSION_WRITE.map(c => c === 'activityTypes' ? 'CAST(? AS JSON)' : '?')
  try {
    await dbUtils.retryOnDeadlock2({
      transactionFn: async (connection) => {
        const [[existing]] = await connection.query('SELECT source FROM fcv_submission WHERE id = ? FOR UPDATE', [submissionId])
        if (existing && existing.source !== 'jotform') {
          throw new SmError.UnprocessableError(`report ${submissionId} is not a JotForm report`)
        }
        await connection.query(
          `INSERT INTO fcv_submission (id, ${SUBMISSION_WRITE.join(', ')}) VALUES (?, ${placeholders.join(', ')})
           ON DUPLICATE KEY UPDATE ${SUBMISSION_WRITE.map(c => `${c} = VALUES(${c})`).join(', ')}`,
          [submissionId, ...values])
        await connection.query('DELETE FROM fcv_submission_member WHERE submissionId = ?', [submissionId])
        for (const personId of row.memberPersonIds) {
          await connection.query(
            'INSERT INTO fcv_submission_member (submissionId, memberPersonId) VALUES (?, ?)', [submissionId, personId])
        }
      },
      statusObj: undefined
    })
  }
  catch (err) {
    // A person or village deleted since staff matched it: name the column
    // instead of a raw 500 that would repeat on every sync pass.
    if (err.code === 'ER_NO_REFERENCED_ROW_2') {
      const column = Object.entries(FK_COLUMNS).find(([fk]) => String(err.sqlMessage ?? err.message).includes(fk))?.[1]
      throw new SmError.UnprocessableError(`${column ?? 'a referenced record'} does not exist in Village Green`)
    }
    throw err
  }
  // Read back after commit: a read inside the transaction would use another connection.
  const [[stored]] = await dbUtils.pool.query(`SELECT ${SUBMISSION_COLUMNS} FROM fcv_submission WHERE id = ? AND source = 'jotform'`, [submissionId])
  // Gone already: a DELETE of the same report landed after this PUT committed.
  if (!stored) throw new SmError.NotFoundError(`no report ${submissionId}`)
  return withMembers(stored)
}

// ---- the one-off import of reports kept before JotForm (card 529) ----

// Inserts the whole batch in one transaction as source 'sheet', or nothing.
// Ids are the caller's (at most 12 digits, far below JotForm's 19-digit ids),
// so a second run of the same batch fails on its first id instead of loading
// every visit again. The sync never reads, changes or deletes these rows.
// Like the sync's own writes, the rows are not audited one by one.
module.exports.importSubmissions = async function (reports) {
  const ids = reports.map(r => r.id)
  const repeated = ids.find((id, i) => ids.indexOf(id) !== i)
  if (repeated) throw new SmError.UnprocessableError(`report ${repeated} is in the batch twice`)
  for (const r of reports) {
    if (new Set(r.memberPersonIds).size !== r.memberPersonIds.length) {
      throw new SmError.UnprocessableError(`report ${r.id}: memberPersonIds repeats an id`)
    }
  }
  const volunteerIds = [...new Set(reports.map(r => r.volunteerPersonId))]
  const memberIds = [...new Set(reports.flatMap(r => r.memberPersonIds))]
  // Base tables, not the active_* views: a visit before a person was dropped
  // still happened.
  const [vols] = await dbUtils.pool.query('SELECT CAST(personId AS CHAR) AS id FROM volunteer WHERE personId IN (?)', [volunteerIds])
  const [mems] = await dbUtils.pool.query('SELECT CAST(personId AS CHAR) AS id FROM member WHERE personId IN (?)', [memberIds])
  const isVol = new Set(vols.map(v => v.id))
  const isMem = new Set(mems.map(m => m.id))
  for (const r of reports) {
    if (!isVol.has(r.volunteerPersonId)) {
      throw new SmError.UnprocessableError(`report ${r.id}: person ${r.volunteerPersonId} is not a volunteer`)
    }
    const notMember = r.memberPersonIds.find(id => !isMem.has(id))
    if (notMember) throw new SmError.UnprocessableError(`report ${r.id}: person ${notMember} is not a member`)
  }
  const cols = ['villageId', 'villageName', 'volunteerPersonId', 'rawVolunteerName', 'rawMemberName', 'visitDate',
    'timeSpentMinutes', 'contactType', 'activityTypes', 'activityOther', 'notes', 'submittedAt']
  let current = null
  try {
    await dbUtils.retryOnDeadlock2({
      transactionFn: async (connection) => {
        const [taken] = await connection.query('SELECT CAST(id AS CHAR) AS id FROM fcv_submission WHERE id IN (?) FOR UPDATE', [ids])
        if (taken.length) throw new SmError.UnprocessableError(`report ${taken[0].id} already exists; nothing was imported`)
        for (const r of reports) {
          current = r.id
          await connection.query(
            `INSERT INTO fcv_submission (id, source, ${cols.join(', ')})
             VALUES (?, 'sheet', ${cols.map(c => c === 'activityTypes' ? 'CAST(? AS JSON)' : '?').join(', ')})`,
            [r.id, ...cols.map(c => c === 'activityTypes'
              ? (r.activityTypes ? JSON.stringify(r.activityTypes) : null)
              : (r[c] ?? null))])
          for (const personId of r.memberPersonIds) {
            await connection.query('INSERT INTO fcv_submission_member (submissionId, memberPersonId) VALUES (?, ?)', [r.id, personId])
          }
        }
      },
      statusObj: undefined
    })
  }
  catch (err) {
    if (err.code === 'ER_NO_REFERENCED_ROW_2') {
      const column = Object.entries(FK_COLUMNS).find(([fk]) => String(err.sqlMessage ?? err.message).includes(fk))?.[1]
      throw new SmError.UnprocessableError(`report ${current}: ${column ?? 'a referenced record'} does not exist in Village Green; nothing was imported`)
    }
    throw err
  }
  return { imported: ids.length, ids }
}

module.exports.deleteSubmission = async function (submissionId) {
  const [res] = await dbUtils.pool.query('DELETE FROM fcv_submission WHERE id = ? AND source = \'jotform\'', [submissionId])
  if (!res.affectedRows) throw new SmError.NotFoundError(`no report ${submissionId}`)
}

module.exports.getNameMatches = async function () {
  const [rows] = await dbUtils.pool.query(
    `SELECT role, nameKey, ${idStr('NULLIF(villageId, 0)')} AS villageId, ${idStr('personId')} AS personId,
            personIds, \`ignore\` AS ignored
     FROM fcv_name_match ORDER BY role, nameKey, villageId`)
  // personIds: a split's list; else [personId]; else [] (an ignore).
  return rows.map(({ ignored, personIds, ...m }) => ({
    ...m, personIds: personIds ?? (m.personId ? [m.personId] : []), ignore: Boolean(ignored)
  }))
}

// ---- holds ----

const HOLD_COLUMNS = `${idStr('holdId')} AS holdId, kind, role, nameKey, ${idStr('villageId')} AS villageId, rawName,
  ${idStr('submissionId')} AS submissionId, detail, state, ${ts('firstSeenAt')} AS firstSeenAt,
  ${ts('lastSeenAt')} AS lastSeenAt, ${ts('closedAt')} AS closedAt`

const candidatesOf = (h) => (Array.isArray(h.detail?.candidates) ? h.detail.candidates : [])
  .filter(id => id != null).map(String).filter(id => /^[0-9]{1,10}$/.test(id))

// The persons named in detail.candidates, ids not in VG left out. Base tables,
// not the active_* views: a dropped member is still named.
async function attachPersons (rows) {
  const ids = [...new Set(rows.flatMap(candidatesOf))]
  const byId = new Map()
  if (ids.length) {
    const [people] = await dbUtils.pool.query(
      `SELECT ${idStr('p.id')} AS personId, p.displayName, v.name AS village
       FROM person p LEFT JOIN village v ON v.id = p.villageId WHERE p.id IN (?)`, [ids])
    for (const p of people) byId.set(p.personId, p)
  }
  for (const r of rows) r.persons = [...new Set(candidatesOf(r))].map(id => byId.get(id)).filter(Boolean)
  return rows
}

const holdByIdWith = async (db, holdId) => {
  const [rows] = await db.query(`SELECT ${HOLD_COLUMNS} FROM fcv_hold WHERE holdId = ?`, [holdId])
  return rows.length ? (await attachPersons(rows))[0] : undefined
}

module.exports.getHolds = async function ({ state = 'open' } = {}) {
  const [rows] = await dbUtils.pool.query(
    `SELECT ${HOLD_COLUMNS} FROM fcv_hold WHERE state = ? ORDER BY firstSeenAt DESC, holdId DESC`, [state])
  return attachPersons(rows)
}

// The sync always sends the full set of holds it sees, so the open holds end
// up exactly that set: new subjects open, known ones are refreshed, the rest
// close. An empty list closes every open hold.
module.exports.putHolds = async function (items) {
  const wanted = new Map() // subjectKey -> hold; a later duplicate wins
  for (const h of items) wanted.set(holdSubjectKey(h), h)
  return dbUtils.retryOnDeadlock2({
    transactionFn: async (connection) => {
      const [open] = await connection.query("SELECT holdId, subjectKey FROM fcv_hold WHERE state = 'open' FOR UPDATE")
      const openByKey = new Map(open.map(r => [r.subjectKey, r.holdId]))
      let opened = 0
      let updated = 0
      for (const [key, h] of wanted) {
        const detail = JSON.stringify(h.detail ?? null)
        if (openByKey.has(key)) {
          await connection.query(
            'UPDATE fcv_hold SET detail = CAST(? AS JSON), rawName = ?, lastSeenAt = NOW(3) WHERE holdId = ?',
            [detail, h.rawName ?? null, openByKey.get(key)])
          updated++
        } else {
          await connection.query(
            `INSERT INTO fcv_hold (kind, role, nameKey, villageId, rawName, submissionId, detail, subjectKey)
             VALUES (?, ?, ?, ?, ?, ?, CAST(? AS JSON), ?)`,
            [h.kind, h.role ?? null, h.nameKey ?? null, h.villageId ?? null, h.rawName ?? null,
              h.submissionId ?? null, detail, key])
          opened++
        }
      }
      const stale = open.filter(r => !wanted.has(r.subjectKey)).map(r => r.holdId)
      if (stale.length) {
        await connection.query("UPDATE fcv_hold SET state = 'closed', closedAt = NOW(3) WHERE holdId IN (?)", [stale])
      }
      return { opened, updated, closed: stale.length }
    },
    statusObj: undefined
  })
}

// Records the answer; the sync carries it out on its next pass and closes the
// hold. A name answer is remembered by (role, nameKey, village, 0 when the
// form's village was unknown); a date answer, and an ignore of one of a name
// hold's reports, is the report's decision. Ignoring one report leaves the
// name unanswered: the sync drops that report from the hold, and closes the
// hold once none are left.
module.exports.resolveHold = async function (holdId, body, userId) {
  await dbUtils.retryOnDeadlock2({
    transactionFn: async (connection) => {
      const [[hold]] = await connection.query(`SELECT holdId, kind, role, nameKey, villageId, ${idStr('submissionId')} AS submissionId, detail, state
         FROM fcv_hold WHERE holdId = ? FOR UPDATE`, [holdId])
      if (!hold) throw new SmError.NotFoundError(`no hold ${holdId}`)
      if (hold.state !== 'open') throw new SmError.ConflictError('this hold is closed')
      const answer = validateResolution(hold, body)
      let before
      let after
      if (answer.kind === 'reportIgnore' || answer.kind === 'reportClear') {
        // Only a report the sync listed on this hold (detail.submissionIds).
        const listed = Array.isArray(hold.detail?.submissionIds) ? hold.detail.submissionIds.map(String) : []
        if (!listed.includes(answer.submissionId)) {
          throw new SmError.UnprocessableError(`report ${answer.submissionId} is not one of this hold's reports`)
        }
        const [[prior]] = await connection.query(
          'SELECT decision FROM fcv_submission WHERE id = ? FOR UPDATE', [answer.submissionId])
        if (!prior) throw new SmError.UnprocessableError(`no report ${answer.submissionId}`)
        const decision = answer.kind === 'reportIgnore' ? 'ignore' : null
        // One decision column serves both kinds of hold. An accepted date is
        // never overwritten from a name hold, so an ignore and its undo cannot
        // lose it; staff can ignore the name instead.
        if (answer.kind === 'reportIgnore' && prior.decision === 'accept') {
          throw new SmError.UnprocessableError(`report ${answer.submissionId} has an accepted date; ignore the name instead`)
        }
        // Taking back only undoes an ignore; it never clears an accepted date.
        if (answer.kind === 'reportClear' && prior.decision !== 'ignore') {
          throw new SmError.UnprocessableError(`report ${answer.submissionId} is not ignored`)
        }
        await connection.query(
          'UPDATE fcv_submission SET decision = ?, decidedAt = NOW(3), decidedUserId = ? WHERE id = ?',
          [decision, userId, answer.submissionId])
        before = { reportDecision: { submissionId: answer.submissionId, decision: prior.decision } }
        after = { reportDecision: { submissionId: answer.submissionId, decision } }
      } else if (hold.kind === 'name') {
        if (answer.kind === 'match' || answer.kind === 'split') {
          const ids = answer.kind === 'match' ? [answer.personId] : answer.personIds
          for (const id of ids) {
            const [[p]] = await connection.query('SELECT id FROM person WHERE id = ?', [id])
            if (!p) throw new SmError.UnprocessableError(`no person ${id}`)
            // The person must hold the hold's role; a Dropped record counts.
            const [[held]] = await connection.query(
              `SELECT 1 AS ok FROM ${hold.role === 'member' ? 'member' : 'volunteer'} WHERE personId = ? LIMIT 1`, [id])
            if (!held) throw new SmError.UnprocessableError(`person ${id} is not a ${hold.role}`)
          }
        }
        const villageId = hold.villageId ?? 0
        const [[prior]] = await connection.query(
          `SELECT ${idStr('personId')} AS personId, personIds, \`ignore\` AS ignored FROM fcv_name_match
           WHERE role = ? AND nameKey = ? AND villageId = ? FOR UPDATE`, [hold.role, hold.nameKey, villageId])
        // personId is the first of a split's ids; personIds is set only for a split.
        const matchPersonId = answer.kind === 'match' ? answer.personId : answer.kind === 'split' ? answer.personIds[0] : null
        const matchPersonIds = answer.kind === 'split' ? answer.personIds : null
        await connection.query(
          'REPLACE INTO fcv_name_match (role, nameKey, villageId, personId, personIds, `ignore`, createdUserId) VALUES (?, ?, ?, ?, ?, ?, ?)',
          [hold.role, hold.nameKey, villageId, matchPersonId, matchPersonIds && JSON.stringify(matchPersonIds),
            answer.kind === 'ignore' ? 1 : 0, userId])
        before = {
          matchPersonId: prior ? prior.personId : null,
          matchPersonIds: prior ? prior.personIds ?? null : null,
          matchIgnore: prior ? Boolean(prior.ignored) : null
        }
        after = { matchPersonId, matchPersonIds, matchIgnore: answer.kind === 'ignore' }
      } else {
        const [[prior]] = await connection.query(
          'SELECT decision FROM fcv_submission WHERE id = ? FOR UPDATE', [hold.submissionId])
        if (!prior) throw new SmError.NotFoundError(`no report ${hold.submissionId}`)
        await connection.query(
          'UPDATE fcv_submission SET decision = ?, decidedAt = NOW(3), decidedUserId = ? WHERE id = ?',
          [answer.kind, userId, hold.submissionId])
        before = { decision: prior.decision }
        after = { decision: answer.kind }
      }
      await AuditService.record(connection, { entityType: 'fcvHold', entityId: holdId, action: 'update', userId, before, after })
    },
    statusObj: undefined
  })
  return holdByIdWith(dbUtils.pool, holdId)
}
