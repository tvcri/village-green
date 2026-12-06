import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { vgCall } from '../../lib/ops.js'
import { tokens } from '../../lib/context.js'
import { withDb } from '../../lib/db.js'
import { villages, persons, users } from '../../setup/fixtures.js'

// VG-202611-531: the `friends` block of GET /villages/{villageId}/metrics.
// A report involves a village when its volunteer or any of its members has
// that village. Totals and pivots count over the reports involving the
// village; the People arrays list only the village's own people, with all
// their reports. Scenario rows are inserted here (ids 66…, visit dates in
// March 2026) and removed in after(), so no other suite's window sees them.
const RANGE = { start: '2026-03-01', end: '2026-03-31' }
const quahog = villages.quahog.id
const innsmouth = villages.innsmouth.id
const Q_MEMBER = String(persons.quahogMember.id)
const Q_VOLUNTEER = String(persons.quahogVolunteer.id)
const I_MEMBER = String(persons.innsmouthMember.id)
const I_VOLUNTEER = String(persons.innsmouthVolunteer.id)
const R = { r1: '6600000000000000001', r2: '6600000000000000002', r3: '6600000000000000003',
  r4: '6600000000000000004', r5: '6600000000000000005' }

async function cleanup (conn) {
  await conn.query('DELETE FROM fcv_submission WHERE id IN (?)', [Object.values(R)])
}

before(() => withDb(async conn => {
  await cleanup(conn)
  const report = async (id, volunteer, members, contactType, minutes, activities, visitDate, held = null) => {
    await conn.query(
      `INSERT INTO fcv_submission (id, volunteerPersonId, visitDate, timeSpentMinutes, contactType,
         activityTypes, notes, submittedAt, held)
       VALUES (?, ?, ?, ?, ?, CAST(? AS JSON), 'Friend metrics test', '2026-03-01 10:00:00', ?)`,
      [id, volunteer, visitDate, minutes, contactType, JSON.stringify(activities), held])
    for (const m of members) {
      await conn.query('INSERT INTO fcv_submission_member (submissionId, memberPersonId) VALUES (?, ?)', [id, m])
    }
  }
  const { quahogVolunteer: qv, quahogMember: qm, innsmouthVolunteer: iv, innsmouthMember: im } = persons
  // r1: Quahog volunteer with a member from each village (range start side)
  await report(R.r1, qv.id, [qm.id, im.id], 'In-Person', 90, ['companionship', 'outing'], '2026-03-05')
  // r2: Innsmouth volunteer calls a Quahog member, on the range end date
  await report(R.r2, iv.id, [qm.id], 'Phone', 30, ['companionship'], '2026-03-31')
  // r3: Innsmouth only; 'Resource Navigation' is not one of the nine codes
  await report(R.r3, iv.id, [im.id], 'Phone', 20, ['wellness', 'Resource Navigation'], '2026-03-10')
  // r4: as r2 but held; r5: as r2 but the day after the range
  await report(R.r4, iv.id, [qm.id], 'Phone', 30, ['companionship'], '2026-03-31', 'name')
  await report(R.r5, iv.id, [qm.id], 'Phone', 30, ['companionship'], '2026-04-01')
}))

after(() => withDb(cleanup))

async function metrics (villageId, token = tokens.users.multi) {
  const { status, json } = await vgCall('getVillageMetrics', { villageId, ...RANGE }, { token })
  assert.equal(status, 200)
  return json
}
const person = (p, village) => ({
  personId: String(p.id), fullName: p.fullName,
  villageId: String(village.id), villageName: village.name,
})

test('Quahog totals count reports involving Quahog people, time once', async () => {
  // r1 + r2 involve Quahog; r3 does not; r4 held; r5 out of range
  const { friends } = await metrics(quahog)
  assert.deepEqual(friends.totals, { reports: 2, timeSpentMinutes: 120, volunteersActive: 1, membersContacted: 1 })
})

test('Innsmouth totals: r1 (member), r2 (volunteer), r3', async () => {
  const { friends } = await metrics(innsmouth)
  assert.deepEqual(friends.totals, { reports: 3, timeSpentMinutes: 140, volunteersActive: 1, membersContacted: 1 })
})

test('byContactType is fixed-order and zero-filled', async () => {
  const { friends } = await metrics(quahog)
  assert.deepEqual(friends.byContactType, [
    { contactType: 'In-Person', reports: 1, timeSpentMinutes: 90 },
    { contactType: 'Phone', reports: 1, timeSpentMinutes: 30 },
    { contactType: 'Virtual', reports: 0, timeSpentMinutes: 0 },
  ])
})

test('byActivity counts a report once per listed activity and drops unknown codes', async () => {
  const { friends } = await metrics(innsmouth)
  const codes = ['companionship', 'activity', 'assistance', 'outdoors', 'outing', 'dining', 'wellness', 'pet', 'other']
  assert.deepEqual(friends.byActivity.map(a => a.activityType), codes)
  const by = Object.fromEntries(friends.byActivity.map(a => [a.activityType, [a.reports, a.timeSpentMinutes]]))
  assert.deepEqual(by, {
    companionship: [2, 120], activity: [0, 0], assistance: [0, 0], outdoors: [0, 0],
    outing: [1, 90], dining: [0, 0], wellness: [1, 20], pet: [0, 0], other: [0, 0],
  })
})

test('cells hold contact type x activity', async () => {
  const { friends } = await metrics(quahog)
  assert.deepEqual(friends.cells, [
    { contactType: 'In-Person', activityType: 'companionship', reports: 1, timeSpentMinutes: 90 },
    { contactType: 'In-Person', activityType: 'outing', reports: 1, timeSpentMinutes: 90 },
    { contactType: 'Phone', activityType: 'companionship', reports: 1, timeSpentMinutes: 30 },
  ])
})

test('byVolunteer lists only the village\'s own volunteers, with all their reports', async () => {
  const q = await metrics(quahog)
  // innsmouthVolunteer is absent from Quahog even though r2 involves Quahog
  assert.deepEqual(q.friends.byVolunteer, [{
    personId: Q_VOLUNTEER, fullName: 'Swanson, Joe', reports: 1, timeSpentMinutes: 90,
    members: [person(persons.quahogMember, villages.quahog), person(persons.innsmouthMember, villages.innsmouth)],
  }])
  // Innsmouth's volunteer row carries r2 (a Quahog member) as well as r3
  const i = await metrics(innsmouth)
  assert.deepEqual(i.friends.byVolunteer.map(v => [v.personId, v.reports, v.timeSpentMinutes]), [[I_VOLUNTEER, 2, 50]])
})

test('byMember lists only the village\'s own members; a contact carries full time', async () => {
  const q = await metrics(quahog)
  assert.deepEqual(q.friends.byMember, [{
    personId: Q_MEMBER, fullName: 'Griffin, Peter', contacts: 2, timeSpentMinutes: 120,
    volunteers: [person(persons.innsmouthVolunteer, villages.innsmouth), person(persons.quahogVolunteer, villages.quahog)],
  }])
  // Innsmouth's member: r1 carries its full 90 minutes, plus r3
  const i = await metrics(innsmouth)
  assert.deepEqual(i.friends.byMember.map(m => [m.personId, m.contacts, m.timeSpentMinutes]), [[I_MEMBER, 2, 110]])
})

const SR_FIELDS = ['totals', 'byCategory', 'byServiceType', 'byMember', 'byVolunteer']

// Seeded roles hold sr:read and friend:read together, so each split case uses
// a throwaway village role granted to the disposable scratch persona at
// Quahog, removed afterwards (pattern: catalogs/completions.test.js).
async function withSinglePermissionRole (permission, fn) {
  const roleId = await withDb(async c => {
    const [r] = await c.query("INSERT INTO role (name, scope, isSystem) VALUES (?, 'village', 0)",
      [`TmpMetrics ${permission} ${Date.now()}`])
    await c.query('INSERT INTO role_permission (roleId, permission) VALUES (?, ?)', [r.insertId, permission])
    await c.query('INSERT INTO role_grant (villageId, userId, roleId) VALUES (?, ?, ?)', [quahog, users.scratch.userId, r.insertId])
    return r.insertId
  })
  try {
    await fn(tokens.users.scratch)
  } finally {
    await withDb(async c => {
      await c.query('DELETE FROM role_grant WHERE roleId = ?', [roleId])
      await c.query('DELETE FROM role_permission WHERE roleId = ?', [roleId])
      await c.query('DELETE FROM role WHERE roleId = ?', [roleId])
    })
  }
}

test('friend:read without sr:read gets friends and no service-request fields', async () => {
  await withSinglePermissionRole('friend:read', async token => {
    const m = await metrics(quahog, token)
    assert.equal(m.villageName, villages.quahog.name)
    assert.deepEqual(m.range, RANGE)
    assert.equal(m.friends.totals.reports, 2)
    for (const f of SR_FIELDS) assert.equal(f in m, false, `${f} absent`)
  })
})

test('sr:read without friend:read gets no friends block', async () => {
  await withSinglePermissionRole('sr:read', async token => {
    const m = await metrics(quahog, token)
    assert.equal('friends' in m, false)
    for (const f of SR_FIELDS) assert.ok(f in m, `${f} present`)
  })
})

test('neither permission -> 403', async () => {
  const { status } = await vgCall('getVillageMetrics', { villageId: quahog, ...RANGE }, { token: tokens.users.nogrants })
  assert.equal(status, 403)
})
