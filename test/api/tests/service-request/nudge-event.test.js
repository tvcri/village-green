import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import mysql from 'mysql2/promise'
import { vgCall } from '../../lib/ops.js'
import { tokens } from '../../lib/context.js'
import { config } from '../../setup/env.js'
import { villages, persons, users, taskUsers } from '../../setup/fixtures.js'

// evt_queue_open_ride_nudges (migration 0042) queues the automatic repeat
// emails for unfilled rides. As in auto-complete-event.test.js, the body runs
// from the stored EVENT_DEFINITION, so this covers what was installed. The clock
// is set with the session's `timestamp`, which UTC_TIMESTAMP() and the
// createdAt default both follow.
//
// Everything here is dated 2031 to early 2032 (plus one 2026 example), in the scratch
// village, and deleted at the end.
const ids = []
let conn

const EVENT = 'evt_queue_open_ride_nudges'
const at = (utc) => conn.query('SET timestamp = UNIX_TIMESTAMP(?)', [utc])
const run = async (utc) => { await at(utc); await conn.query('CALL _test_run_nudges()') }

const pad = (n) => String(n).padStart(2, '0')
const addDays = (civil, n) => {
  const [y, m, d] = civil.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10)
}
const weekday = (civil) => new Date(`${civil}T00:00:00Z`).getUTCDay()
// 5 AM Eastern on a civil date, in UTC. 2031 clocks change Mar 9 and Nov 2.
const fiveAm = (civil) => `${civil} ${civil >= '2031-03-09' && civil < '2031-11-02' ? '09' : '10'}:00:00`

// Typed out by hand rather than computed, so the event's arithmetic is checked
// against something other than itself.
const HOLIDAYS = ['2031-01-01', '2031-01-20', '2031-02-17', '2031-05-26', '2031-06-19', '2031-07-04',
  '2031-08-11', '2031-09-01', '2031-10-13', '2031-11-11', '2031-11-27', '2031-12-25', '2032-01-01']
const isBusiness = (d) => ![0, 6].includes(weekday(d)) && !HOLIDAYS.includes(d)
function businessDaysBefore (civil, n) {
  let d = civil
  while (n > 0) { d = addDays(d, -1); if (isBusiness(d)) n-- }
  return d
}

async function insertRequest ({ serviceDate, status = 'Open', serviceName = 'Ride: Shopping', emailedAt = '2030-11-01 15:00:00', recipients = '[3]', failed = false }) {
  const [res] = await conn.query(
    `INSERT INTO service_request (villageId, memberPersonId, status, serviceName, serviceDate, createdAt)
     VALUES (?, ?, ?, ?, ?, '2026-01-01')`,
    [villages.scratch.id, persons.quahogMember.id, status, serviceName, serviceDate])
  ids.push(res.insertId)
  if (emailedAt) {
    await conn.query(
      `INSERT INTO notification_event (eventType, serviceRequestId, createdAt, sentAt, failedAt, recipients)
       VALUES ('open', ?, ?, ?, ?, ?)`,
      [res.insertId, emailedAt, failed ? null : emailedAt, failed ? emailedAt : null, failed ? null : recipients])
  }
  return res.insertId
}

async function queued (id) {
  const [rows] = await conn.query(
    `SELECT eventType, createdUserId, JSON_UNQUOTE(JSON_EXTRACT(payload, '$.sendBefore')) AS sendBefore,
            DATE_FORMAT(createdAt, '%Y-%m-%d') AS onDate
     FROM notification_event WHERE serviceRequestId = ? AND eventType <> 'open' ORDER BY id`, [id])
  return rows
}
const types = async (id) => (await queued(id)).map(r => r.eventType)

before(async () => {
  // One connection for the whole file: the simulated clock is per session.
  conn = await mysql.createConnection({
    host: config.db.host, port: config.db.port, allowPublicKeyRetrieval: true,
    user: config.db.user, password: config.db.password, database: config.db.schema,
  })
  const [[row]] = await conn.query(
    `SELECT EVENT_DEFINITION d FROM information_schema.EVENTS
     WHERE EVENT_SCHEMA = DATABASE() AND EVENT_NAME = ?`, [EVENT])
  assert.ok(row?.d, `${EVENT} is not installed in this schema`)
  await conn.query('DROP PROCEDURE IF EXISTS _test_run_nudges')
  await conn.query('CREATE PROCEDURE _test_run_nudges() ' + row.d)
})

after(async () => {
  if (!conn) return
  await conn.query('SET timestamp = DEFAULT')
  await conn.query('DROP PROCEDURE IF EXISTS _test_run_nudges')
  await conn.query('DELETE FROM notification_event WHERE createdUserId = ?', [taskUsers.openRequestNudge.userId])
  if (ids.length) await conn.query('DELETE FROM service_request WHERE id IN (?)', [ids])
  await conn.end()
})

test('the event is installed switched off, every 10 minutes, and transactional', async () => {
  const [[e]] = await conn.query(
    `SELECT STATUS s, INTERVAL_VALUE v, INTERVAL_FIELD f, ON_COMPLETION c, EVENT_DEFINITION d
     FROM information_schema.EVENTS WHERE EVENT_SCHEMA = DATABASE() AND EVENT_NAME = ?`, [EVENT])
  assert.equal(e.s, 'DISABLED', 'nothing may go out until go-live')
  assert.deepEqual([e.v, e.f, e.c], ['10', 'MINUTE', 'PRESERVE'])
  for (const re of [/START TRANSACTION/i, /COMMIT/i, /EXIT HANDLER FOR SQLEXCEPTION/i, /ROLLBACK/i, /RESIGNAL/i]) {
    assert.match(e.d, re)
  }
})

test('it acts only in the 5 AM Eastern hour, in winter and in summer', async () => {
  // Service on a Friday: a one-week nudge is due the Friday before.
  for (const [serviceDate, day, hourUtc] of [['2031-01-17', '2031-01-10', 10], ['2031-07-18', '2031-07-11', 9]]) {
    const id = await insertRequest({ serviceDate })
    await run(`${day} ${pad(hourUtc - 1)}:59:59`)
    await run(`${day} ${pad(hourUtc + 1)}:00:00`)
    assert.deepEqual(await types(id), [], `outside the hour on ${day}`)
    await run(`${day} ${pad(hourUtc)}:59:59`)
    assert.deepEqual(await types(id), ['one_week_nudge'], `inside the hour on ${day}`)
  }
})

test('across all of 2031 and into 2032, each ride gets each email on its day and no other', async () => {
  const rides = []
  for (let d = '2031-01-20'; d <= '2032-01-14'; d = addDays(d, 1)) {
    rides.push({ serviceDate: d, id: await insertRequest({ serviceDate: d }) })
  }
  for (let d = '2031-01-05'; d <= '2032-01-14'; d = addDays(d, 1)) await run(fiveAm(d))

  for (const { serviceDate, id } of rides) {
    const lastChance = businessDaysBefore(serviceDate, 3)
    const userId = taskUsers.openRequestNudge.userId
    assert.deepEqual((await queued(id)).map(r => ({ ...r })), [
      { eventType: 'two_week_nudge', createdUserId: userId, onDate: addDays(serviceDate, -14), sendBefore: addDays(serviceDate, -13) },
      { eventType: 'one_week_nudge', createdUserId: userId, onDate: addDays(serviceDate, -7), sendBefore: addDays(serviceDate, -6) },
      // sendBefore is the member-call day, two business days before service.
      { eventType: 'last_chance', createdUserId: userId, onDate: lastChance, sendBefore: businessDaysBefore(serviceDate, 2) },
    ], `service on ${serviceDate}`)
  }
})

test('the example in the proposal: service Mon Dec 28, 2026, over Christmas', async () => {
  const id = await insertRequest({ serviceDate: '2026-12-28', emailedAt: '2026-12-08 15:00:00' })
  for (let d = '2026-12-10'; d <= '2026-12-28'; d = addDays(d, 1)) await run(`${d} 10:00:00`)
  assert.deepEqual((await queued(id)).map(r => [r.eventType, r.onDate, r.sendBefore]), [
    ['one_week_nudge', '2026-12-21', '2026-12-22'],
    ['last_chance', '2026-12-22', '2026-12-23'],
  ])
})

test('recent emails: 14-day needs 7 quiet days, one-week skips if emailed yesterday', async () => {
  // Morning of Mon 2031-03-24, 09:00 UTC. Eastern dates: 03:59 UTC is the day before.
  const ride = (serviceDate, emailedAt) => insertRequest({ serviceDate, emailedAt })
  const cases = [
    ['2031-04-07', '2031-03-17 20:00:00', ['two_week_nudge']], // 7 days ago
    ['2031-04-07', '2031-03-18 15:00:00', []],                 // 6 days ago
    ['2031-04-07', '2031-03-18 03:30:00', ['two_week_nudge']], // still the 17th in Rhode Island
    ['2031-03-31', '2031-03-22 15:00:00', ['one_week_nudge']], // two days ago
    ['2031-03-31', '2031-03-23 15:00:00', []],                 // yesterday
    ['2031-03-27', '2031-03-23 15:00:00', ['last_chance']],    // yesterday, always sent
    ['2031-03-27', '2031-03-24 08:00:00', []],                 // first emailed today
    ['2031-03-27', null, []],                                  // never emailed
  ]
  for (const c of cases) c.push(await ride(c[0], c[1]))
  await run('2031-03-24 09:00:00')
  for (const [serviceDate, emailedAt, expected, id] of cases) {
    assert.deepEqual(await types(id), expected, `service ${serviceDate}, emailed ${emailedAt}`)
  }
})

test('an email that failed or reached nobody does not count as an email', async () => {
  const failed = await insertRequest({ serviceDate: '2031-03-27', emailedAt: '2031-03-20 15:00:00', failed: true })
  const nobody = await insertRequest({ serviceDate: '2031-03-27', emailedAt: '2031-03-20 15:00:00', recipients: '[]' })
  await run('2031-03-24 09:00:00')
  assert.deepEqual(await types(failed), [])
  assert.deepEqual(await types(nobody), [])
})

test('only Open rides', async () => {
  const others = []
  for (const serviceName of ['Errand: Shopping', 'Tech Support', 'Household Chores/Handy Help']) {
    others.push(await insertRequest({ serviceDate: '2031-03-27', serviceName }))
  }
  for (const status of ['Confirmed', 'Completed', 'Unmatched', 'Member cancelled', 'Volunteer cancelled', 'Hub cancelled']) {
    others.push(await insertRequest({ serviceDate: '2031-03-27', status }))
  }
  await run('2031-03-24 09:00:00')
  for (const id of others) assert.deepEqual(await types(id), [])
})

test('repeat runs add nothing, even after the send failed', async () => {
  const id = await insertRequest({ serviceDate: '2031-03-31' })
  await run('2031-03-24 09:00:00')
  await run('2031-03-24 09:10:00')
  assert.deepEqual(await types(id), ['one_week_nudge'])
  await conn.query("UPDATE notification_event SET failedAt = NOW() WHERE serviceRequestId = ? AND eventType <> 'open'", [id])
  await run('2031-03-24 09:20:00')
  assert.deepEqual(await types(id), ['one_week_nudge'])
})

test('a ride whose service date moves is nudged again for the new date', async () => {
  const id = await insertRequest({ serviceDate: '2031-03-31' })
  await run('2031-03-24 09:00:00')
  await conn.query("UPDATE service_request SET serviceDate = '2031-04-04' WHERE id = ?", [id])
  await run('2031-03-28 09:00:00')
  assert.deepEqual(await types(id), ['one_week_nudge', 'one_week_nudge'])
})

test('a missing task user is an error, not silence', async () => {
  const { userId, taskName } = taskUsers.openRequestNudge
  await conn.query('UPDATE user_data SET taskName = NULL WHERE userId = ?', [userId])
  try {
    await assert.rejects(run('2031-03-24 09:00:00'), /task user open_request_nudge is missing/)
  } finally {
    await conn.query('UPDATE user_data SET taskName = ? WHERE userId = ?', [taskName, userId])
  }
})

test('an email saved by a coordinator records that coordinator', async () => {
  const sender = async (id) => {
    const [rows] = await conn.query(
      'SELECT createdUserId FROM notification_event WHERE serviceRequestId = ? ORDER BY id', [id])
    return rows.map(r => r.createdUserId)
  }
  const created = await vgCall('createServiceRequest', {}, {
    token: tokens.users.sc,
    body: { villageId: String(villages.scratch.id), memberPersonId: String(persons.quahogMember.id), serviceDate: '2031-05-05', notify: true },
  })
  assert.equal(created.status, 201)
  const { serviceRequestId } = created.json
  ids.push(Number(serviceRequestId))
  const patched = await vgCall('patchServiceRequest', { serviceRequestId }, { token: tokens.users.staff, body: { notify: true } })
  assert.equal(patched.status, 200)
  assert.deepEqual(await sender(serviceRequestId), [users.sc.userId, users.staff.userId])
})

test('the queued types come back in the history and in the list', async () => {
  const id = await insertRequest({ serviceDate: '2031-03-27' })
  await run('2031-03-24 09:00:00')
  const one = await vgCall('getServiceRequest', { serviceRequestId: String(id), projection: ['notificationHistory'] }, { token: tokens.users.sc })
  assert.equal(one.status, 200)
  assert.deepEqual(one.json.notificationHistory.map(e => e.eventType).sort(), ['last_chance', 'open'])
  const list = await vgCall('getServiceRequests', { serviceDateStart: '2031-03-27', serviceDateEnd: '2031-03-27' }, { token: tokens.users.sc })
  const row = list.json.find(r => r.serviceRequestId === String(id))
  assert.deepEqual([...row.notifications].sort(), ['last_chance', 'open'])
})
