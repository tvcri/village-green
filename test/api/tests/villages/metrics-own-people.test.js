import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { vgCall } from '../../lib/ops.js'
import { tokens } from '../../lib/context.js'
import { withDb } from '../../lib/db.js'
import { villages, persons } from '../../setup/fixtures.js'

// VG-202612-551: a village's People tables (byMember, byVolunteer) list only
// the village's own people (person.villageId), each with ALL their Completed
// requests in range, whichever village the request belongs to. Scenario rows
// are inserted here (ids 9090-9099, February 2026) and removed in after(), so
// the shared fixtures and the June metrics window stay untouched.
const RANGE = { start: '2026-02-01', end: '2026-02-28' }
const quahog = villages.quahog.id
const innsmouth = villages.innsmouth.id
const Q_MEMBER = String(persons.quahogMember.id)
const Q_VOLUNTEER = String(persons.quahogVolunteer.id)
const I_MEMBER = String(persons.innsmouthMember.id)
const I_VOLUNTEER = String(persons.innsmouthVolunteer.id)

async function cleanup (conn) {
  await conn.query('DELETE FROM service_request WHERE id BETWEEN 9090 AND 9099')
}

before(() => withDb(async conn => {
  await cleanup(conn)
  const sr = (id, villageId, memberPersonId, volunteerPersonId, status, transportationType, serviceDate) =>
    conn.query(`INSERT INTO service_request
        (id, requestNumber, villageId, memberPersonId, volunteerPersonId, status, serviceName,
         transportationType, createdAt, serviceDate)
      VALUES (?, ?, ?, ?, ?, ?, 'Ride: Medical Appnt', ?, NOW(), ?)`,
    [id, 800 + id, villageId, memberPersonId, volunteerPersonId, status, transportationType, serviceDate])
  // Quahog volunteer drives a Quahog member (own village, both sides).
  await sr(9090, quahog, persons.quahogMember.id, persons.quahogVolunteer.id, 'Completed', 'One Way', '2026-02-02')
  // Quahog volunteer drives an INNSMOUTH member, round trip: counts on the
  // volunteer's Quahog row, never in Innsmouth's volunteer table.
  await sr(9091, innsmouth, persons.innsmouthMember.id, persons.quahogVolunteer.id, 'Completed', 'Round Trip', '2026-02-03')
  // Innsmouth volunteer drives a Quahog member: on Quahog's member row only.
  await sr(9092, quahog, persons.quahogMember.id, persons.innsmouthVolunteer.id, 'Completed', 'One Way', '2026-02-04')
  // Not Completed: never on a People row.
  await sr(9093, innsmouth, persons.innsmouthMember.id, persons.quahogVolunteer.id, 'Volunteer cancelled', 'One Way', '2026-02-05')
}))

after(() => withDb(cleanup))

async function metrics (villageId) {
  const { status, json } = await vgCall('getVillageMetrics',
    { villageId, ...RANGE }, { token: tokens.users.multi })
  assert.equal(status, 200)
  return json
}
const byId = rows => new Map(rows.map(r => [r.personId, r]))

test('byVolunteer: an own volunteer counts every Completed request, any village', async () => {
  const vols = byId((await metrics(quahog)).byVolunteer)
  // 9090 (Quahog) + 9091 (Innsmouth); 9093 is not Completed
  assert.equal(vols.get(Q_VOLUNTEER).count, 2)
  assert.equal(vols.get(Q_VOLUNTEER).completedRoundTrips, 1)
})

test('byVolunteer: a volunteer from another village is absent', async () => {
  // innsmouthVolunteer drove 9092 for a Quahog member
  const q = await metrics(quahog)
  assert.deepEqual(q.byVolunteer.map(v => v.personId), [Q_VOLUNTEER])
  // ...and in Innsmouth, which owns 9091, quahogVolunteer is absent too
  const i = await metrics(innsmouth)
  assert.equal(byId(i.byVolunteer).has(Q_VOLUNTEER), false)
  assert.equal(byId(i.byVolunteer).get(I_VOLUNTEER).count, 1) // 9092
})

test('byMember: only own members, with every Completed request', async () => {
  const q = await metrics(quahog)
  assert.deepEqual(q.byMember.map(m => m.personId), [Q_MEMBER])
  assert.equal(q.byMember[0].count, 2) // 9090, 9092
  const i = await metrics(innsmouth)
  assert.deepEqual(i.byMember.map(m => m.personId), [I_MEMBER])
  assert.equal(i.byMember[0].count, 1) // 9091
  assert.equal(i.byMember[0].completedRoundTrips, 1)
})

test('request-level figures still follow the request\'s village', async () => {
  // 9091 is an Innsmouth request: Quahog's totals do not see it
  const q = await metrics(quahog)
  assert.equal(q.totals.byStatus.completed, 2) // 9090, 9092
  const i = await metrics(innsmouth)
  assert.equal(i.totals.byStatus.completed, 1) // 9091
  assert.equal(i.totals.byStatus.volunteerCancelled, 1) // 9093
})
