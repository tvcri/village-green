import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { vgCall } from '../../lib/ops.js'
import { withDb } from '../../lib/db.js'
import { tokens } from '../../lib/context.js'
import { villages, persons, users } from '../../setup/fixtures.js'

// Report notes (VG-202611-530) need friend:read_note, held by the Village Lead,
// the FC&V Coordinator (role 11, migration 0041), Staff, the Service
// Coordinator and Admin. Without it the `notes` key is left out of the row. It
// is decided per report: the permission in any village the report involves.
const quahog = String(villages.quahog.id)
const innsmouth = String(villages.innsmouth.id)
const own = `680${String(Date.now()).padStart(13, '0')}1`    // Quahog only
const shared = `680${String(Date.now()).padStart(13, '0')}2` // Quahog volunteer, Innsmouth member
const blank = `680${String(Date.now()).padStart(13, '0')}3`  // Quahog only, no note written
const NOTE = 'Private visit note'

before(() => withDb(async c => {
  for (const [id, member, notes] of [
    [own, persons.quahogMember.id, NOTE], [shared, persons.innsmouthMember.id, NOTE], [blank, persons.quahogMember.id, null],
  ]) {
    await c.query(
      `INSERT INTO fcv_submission (id, villageId, volunteerPersonId, visitDate, timeSpentMinutes,
         contactType, activityTypes, notes, submittedAt)
       VALUES (?, ?, ?, '2026-03-15', 30, 'Phone', CAST('["companionship"]' AS JSON), ?, '2026-03-15 10:00:00')`,
      [id, villages.quahog.id, persons.quahogVolunteer.id, notes])
    await c.query('INSERT INTO fcv_submission_member (submissionId, memberPersonId) VALUES (?, ?)', [id, member])
  }
}))
after(() => withDb(c => c.query('DELETE FROM fcv_submission WHERE id IN (?)', [[own, shared, blank]])))

async function reports (token, query) {
  const { status, json } = await vgCall('getFriends', { dateStart: '2026-03-15', dateEnd: '2026-03-15', ...query }, { token })
  assert.equal(status, 200)
  const find = id => json.find(r => r.submissionId === id)
  return { own: find(own), shared: find(shared), blank: find(blank), all: json }
}

// Runs fn as the scratch user holding the given [roleId, villageId] grants.
async function withGrants (grants, fn) {
  const clear = () => withDb(c => c.query('DELETE FROM role_grant WHERE userId = ?', [users.scratch.userId]))
  await clear()
  await withDb(c => c.query('INSERT INTO role_grant (userId, roleId, villageId) VALUES ?',
    [grants.map(([roleId, villageId]) => [users.scratch.userId, roleId, villageId])]))
  try { await fn(tokens.users.scratch) } finally { await clear() }
}

test('Local Service Coordinator and Steering Committee get reports without the notes key', async () => {
  for (const key of ['restricted_v1', 'full_v1']) {
    const { all, ...mine } = await reports(tokens.users[key], { villageId: [quahog] })
    for (const [name, r] of Object.entries(mine)) assert.ok(r, `${key} still sees the ${name} report`)
    assert.ok(all.every(r => !('notes' in r)), `${key}: no row carries notes`)
    assert.ok(!JSON.stringify(all).includes(NOTE), `${key}: the text is nowhere in the response`)
  }
})

test('Board reads every report without notes', async () => {
  const { own: r, all } = await reports(tokens.users.board, {})
  assert.ok(r)
  assert.ok(all.every(x => !('notes' in x)))
})

test('Village Lead gets notes, null when none was written', async () => {
  const r = await reports(tokens.users.owner_v1, { villageId: [quahog] })
  assert.equal(r.own.notes, NOTE)
  assert.equal(r.shared.notes, NOTE)
  assert.equal(r.blank.notes, null)
})

test('Admin, Staff and Service Coordinator get notes everywhere', async () => {
  for (const key of ['admin', 'staff', 'sc']) {
    const r = await reports(tokens.users[key], {})
    assert.equal(r.own.notes, NOTE, key)
    assert.equal(r.shared.notes, NOTE, key)
  }
})

test('role 11, FC&V Coordinator: the LSC bundle plus friend:read_note, village scope', async () => {
  const [[role]] = await withDb(c => c.query('SELECT * FROM role WHERE roleId = 11'))
  assert.equal(role?.name, 'FC&V Coordinator')
  assert.equal(role.scope, 'village')
  assert.equal(role.isSystem, 1)
  const permsOf = async id => (await withDb(c => c.query('SELECT permission FROM role_permission WHERE roleId = ?', [id])))[0].map(p => p.permission)
  assert.deepEqual((await permsOf(11)).sort(), [...await permsOf(1), 'friend:read_note'].sort())
  await withGrants([[11, villages.quahog.id]], async token => {
    assert.equal((await reports(token, { villageId: [quahog] })).own.notes, NOTE)
  })
})

test('exactly roles 3, 5, 7 and 11 are granted friend:read_note', async () => {
  const [rows] = await withDb(c => c.query("SELECT roleId FROM role_permission WHERE permission = 'friend:read_note' ORDER BY roleId"))
  assert.deepEqual(rows.map(r => r.roleId), [3, 5, 7, 11])
})

test('mixed roles: a shared report shows its note, a report in the LSC village alone does not', async () => {
  await withGrants([[1, villages.quahog.id], [3, villages.innsmouth.id]], async token => {
    const inQuahog = await reports(token, { villageId: [quahog] })
    assert.equal('notes' in inQuahog.own, false)
    assert.equal(inQuahog.shared.notes, NOTE, 'Innsmouth is involved, and the caller leads it')
    const both = await reports(token, { villageId: [quahog, innsmouth] })
    assert.equal('notes' in both.own, false)
    assert.equal(both.shared.notes, NOTE)
  })
})
