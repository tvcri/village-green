import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { vgCall } from '../../lib/ops.js'
import { tokens } from '../../lib/context.js'
import { withDb } from '../../lib/db.js'
import { villages, persons, users } from '../../setup/fixtures.js'

// VG-202611-532: the `friends` block of GET /metrics. Hub figures count each
// report involving a village in scope once; byVillage follows the village
// page, so a report involving two villages counts in both. Scenario rows are
// inserted here (ids 68…, visit dates in February 2026) and removed in after().
const RANGE = { start: '2026-02-01', end: '2026-02-28' }
const quahog = String(villages.quahog.id)
const innsmouth = String(villages.innsmouth.id)
const miskatonic = String(villages.miskatonic.id)
const R = { r1: '6800000000000000001', r2: '6800000000000000002', r3: '6800000000000000003',
  r4: '6800000000000000004', r5: '6800000000000000005', r6: '6800000000000000006' }

async function cleanup (conn) {
  await conn.query('DELETE FROM fcv_submission WHERE id IN (?)', [Object.values(R)])
}

before(() => withDb(async conn => {
  await cleanup(conn)
  const report = async (id, volunteer, members, contactType, minutes, activities, visitDate, held = null) => {
    await conn.query(
      `INSERT INTO fcv_submission (id, volunteerPersonId, visitDate, timeSpentMinutes, contactType,
         activityTypes, notes, submittedAt, held)
       VALUES (?, ?, ?, ?, ?, CAST(? AS JSON), 'Hub friend metrics test', '2026-02-01 10:00:00', ?)`,
      [id, volunteer, visitDate, minutes, contactType, JSON.stringify(activities), held])
    for (const m of members) {
      await conn.query('INSERT INTO fcv_submission_member (submissionId, memberPersonId) VALUES (?, ?)', [id, m])
    }
  }
  const { quahogVolunteer: qv, quahogMember: qm, innsmouthVolunteer: iv, innsmouthMember: im,
    miskatonicVolunteer: mv, miskatonicMember: mm } = persons
  // r1: Quahog volunteer, a member from each of Quahog and Innsmouth (range start)
  await report(R.r1, qv.id, [qm.id, im.id], 'In-Person', 90, ['companionship', 'outing'], '2026-02-01')
  // r2: Innsmouth volunteer calls a Quahog member, on the range end date
  await report(R.r2, iv.id, [qm.id], 'Phone', 30, ['companionship'], '2026-02-28')
  // r3: Innsmouth only; 'Resource Navigation' is not one of the nine codes
  await report(R.r3, iv.id, [im.id], 'Phone', 20, ['wellness', 'Resource Navigation'], '2026-02-10')
  // r4 held; r5 the day after the range
  await report(R.r4, iv.id, [qm.id], 'Phone', 30, ['companionship'], '2026-02-28', 'name')
  await report(R.r5, iv.id, [qm.id], 'Phone', 30, ['companionship'], '2026-03-01')
  // r6: Miskatonic only, invisible to the multi persona
  await report(R.r6, mv.id, [mm.id], 'Virtual', 15, ['other'], '2026-02-12')
}))

after(() => withDb(cleanup))

async function metrics (token = tokens.users.multi) {
  const { status, json } = await vgCall('getMetaMetrics', RANGE, { token })
  assert.equal(status, 200)
  return json
}
const villageOf = (friends, id) => friends.byVillage.find(v => v.villageId === id)

test('hub friends: Hub totals count a report involving two villages once', async () => {
  // multi sees Quahog + Innsmouth: r1, r2, r3 (r1 involves both)
  const { friends } = await metrics()
  assert.deepEqual(friends.villages.map(v => v.villageId).sort(), [quahog, innsmouth].sort())
  assert.deepEqual(friends.totals, { reports: 3, timeSpentMinutes: 140, volunteersActive: 2, membersContacted: 2 })
})

test('hub friends: each village counts what its own people took part in', async () => {
  const { friends } = await metrics()
  assert.deepEqual(villageOf(friends, quahog).totals,
    { reports: 2, timeSpentMinutes: 120, volunteersActive: 1, membersContacted: 1 })
  assert.deepEqual(villageOf(friends, innsmouth).totals,
    { reports: 3, timeSpentMinutes: 140, volunteersActive: 1, membersContacted: 1 })
})

test('hub friends: village rows add up past the Hub total, people add up exactly', async () => {
  const { friends } = await metrics()
  const sum = key => friends.byVillage.reduce((n, v) => n + v.totals[key], 0)
  assert.equal(sum('reports'), 5)
  assert.ok(sum('reports') > friends.totals.reports)
  assert.equal(sum('volunteersActive'), friends.totals.volunteersActive)
  assert.equal(sum('membersContacted'), friends.totals.membersContacted)
})

test('hub friends: Hub byContactType is fixed-order, zero-filled, distinct reports', async () => {
  const { friends } = await metrics()
  assert.deepEqual(friends.byContactType, [
    { contactType: 'In-Person', reports: 1, timeSpentMinutes: 90 },
    { contactType: 'Phone', reports: 2, timeSpentMinutes: 50 },
    { contactType: 'Virtual', reports: 0, timeSpentMinutes: 0 },
  ])
})

test('hub friends: Hub byActivity counts once per activity and drops unknown codes', async () => {
  const { friends } = await metrics()
  const by = Object.fromEntries(friends.byActivity.map(a => [a.activityType, [a.reports, a.timeSpentMinutes]]))
  assert.deepEqual(by, {
    companionship: [2, 120], activity: [0, 0], assistance: [0, 0], outdoors: [0, 0],
    outing: [1, 90], dining: [0, 0], wellness: [1, 20], pet: [0, 0], other: [0, 0],
  })
})

test('hub friends: Hub and village cells are contact type x activity', async () => {
  const { friends } = await metrics()
  assert.deepEqual(friends.cells, [
    { contactType: 'In-Person', activityType: 'companionship', reports: 1, timeSpentMinutes: 90 },
    { contactType: 'In-Person', activityType: 'outing', reports: 1, timeSpentMinutes: 90 },
    { contactType: 'Phone', activityType: 'companionship', reports: 1, timeSpentMinutes: 30 },
    { contactType: 'Phone', activityType: 'wellness', reports: 1, timeSpentMinutes: 20 },
  ])
  assert.deepEqual(villageOf(friends, quahog).cells, [
    { contactType: 'In-Person', activityType: 'companionship', reports: 1, timeSpentMinutes: 90 },
    { contactType: 'In-Person', activityType: 'outing', reports: 1, timeSpentMinutes: 90 },
    { contactType: 'Phone', activityType: 'companionship', reports: 1, timeSpentMinutes: 30 },
  ])
})

test('hub friends: each village matches its own village metrics', async () => {
  const { friends } = await metrics()
  for (const id of [quahog, innsmouth]) {
    const { json } = await vgCall('getVillageMetrics', { villageId: id, ...RANGE }, { token: tokens.users.multi })
    const v = villageOf(friends, id)
    for (const key of ['totals', 'byContactType', 'byActivity', 'cells']) {
      assert.deepEqual(v[key], json.friends[key], `${key} for village ${id}`)
    }
  }
})

test('hub friends: a federation reader sees every village, Miskatonic included', async () => {
  const { friends } = await metrics(tokens.users.board)
  assert.ok(friends.villages.some(v => v.villageId === miskatonic))
  assert.equal(villageOf(friends, miskatonic).totals.reports, 1)
  // The multi persona never sees r6.
  const multi = await metrics()
  assert.equal(multi.friends.byVillage.some(v => v.villageId === miskatonic), false)
})

test('hub friends: a range with no reports is all zeros', async () => {
  const { json } = await vgCall('getMetaMetrics', { start: '2019-01-01', end: '2019-01-31' }, { token: tokens.users.multi })
  assert.deepEqual(json.friends.totals, { reports: 0, timeSpentMinutes: 0, volunteersActive: 0, membersContacted: 0 })
  assert.deepEqual(json.friends.cells, [])
  assert.equal(json.friends.byVillage.length, 2)
})

// Seeded roles hold sr:read and friend:read together, so each split case uses
// a throwaway village role (pattern: villages/friend-metrics.test.js).
async function withSinglePermissionRole (permission, fn) {
  const roleId = await withDb(async c => {
    const [r] = await c.query("INSERT INTO role (name, scope, isSystem) VALUES (?, 'village', 0)",
      [`TmpHubMetrics ${permission} ${Date.now()}`])
    await c.query('INSERT INTO role_permission (roleId, permission) VALUES (?, ?)', [r.insertId, permission])
    await c.query('INSERT INTO role_grant (villageId, userId, roleId) VALUES (?, ?, ?)', [villages.quahog.id, users.scratch.userId, r.insertId])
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

test('hub friends: friend:read without sr:read gets friends and no service-request fields', async () => {
  await withSinglePermissionRole('friend:read', async token => {
    const m = await metrics(token)
    assert.deepEqual(m.range, RANGE)
    assert.deepEqual(m.friends.villages.map(v => v.villageId), [quahog])
    assert.equal(m.friends.totals.reports, 2)
    assert.equal('villages' in m, false)
    assert.equal('cells' in m, false)
  })
})

test('hub friends: sr:read without friend:read gets no friends block', async () => {
  await withSinglePermissionRole('sr:read', async token => {
    const m = await metrics(token)
    assert.equal('friends' in m, false)
    assert.ok(Array.isArray(m.cells))
  })
})

test('hub friends: neither permission is a 403', async () => {
  const { status } = await vgCall('getMetaMetrics', RANGE, { token: tokens.users.nogrants })
  assert.equal(status, 403)
})
