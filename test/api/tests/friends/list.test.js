import { test } from 'node:test'
import assert from 'node:assert/strict'
import { vgCall } from '../../lib/ops.js'
import { withDb } from '../../lib/db.js'
import { tokens } from '../../lib/context.js'
import { villages, persons, fcvSubmissions as fcv } from '../../setup/fixtures.js'

// GET /friends correctness: village scoping and the query filters.
// Post-#56: a village-scope user must pass villageId ⊆ granted (no filter ->
// 403, covered in authz.test.js); federation readers (admin/staff/board/sc)
// see every village on a plain call. Seeded data: one FCV submission per
// village (fcvV1 Quahog, fcvV2 Innsmouth, fcvV3 Miskatonic). full_v1 ->
// Quahog, full_v2 -> Innsmouth, multi -> both.
const idsOf = (rows) => rows.map(r => r.submissionId)
const quahog = String(villages.quahog.id)
const innsmouth = String(villages.innsmouth.id)

// ---- village scoping (GREEN) ----

test('full_v1 sees only its Quahog FCV submission', async () => {
  const { status, json } = await vgCall('getFriends', { villageId: [quahog] }, { token: tokens.users.full_v1 })
  assert.equal(status, 200)
  const ids = idsOf(json)
  assert.ok(ids.includes(String(fcv.fcvV1.id)), 'includes own Quahog submission')
  assert.ok(!ids.includes(String(fcv.fcvV2.id)), 'must not leak Innsmouth')
  assert.ok(!ids.includes(String(fcv.fcvV3.id)), 'must not leak Miskatonic')
})

test('FCV row joins volunteer + member names and echoes contactType', async () => {
  const { json } = await vgCall('getFriends', { villageId: [quahog] }, { token: tokens.users.full_v1 })
  const row = json.find(r => r.submissionId === String(fcv.fcvV1.id))
  assert.ok(row, 'Quahog row present')
  assert.equal(row.volunteer.fullName, persons.quahogVolunteer.fullName)
  assert.equal(row.member.fullName, persons.quahogMember.fullName)
  assert.equal(row.contactType, fcv.fcvV1.contactType)
})

// ---- federation scope (GREEN) ----
// #56 removed elevation from resource reads: a federation grant reaches every
// village on a plain call, and there is no "admin without elevate" mode.

test('admin sees every village\'s submissions on a plain call', async () => {
  const { status, json } = await vgCall('getFriends', {}, { token: tokens.users.admin })
  assert.equal(status, 200)
  const ids = idsOf(json)
  assert.ok([fcv.fcvV1, fcv.fcvV2, fcv.fcvV3].every(f => ids.includes(String(f.id))), 'sees all three villages')
})

test('board (federation read-only) also sees all villages', async () => {
  const { status, json } = await vgCall('getFriends', {}, { token: tokens.users.board })
  assert.equal(status, 200)
  const ids = idsOf(json)
  assert.ok([fcv.fcvV1, fcv.fcvV2, fcv.fcvV3].every(f => ids.includes(String(f.id))), 'sees all three villages')
})

// ---- query filters within grants (GREEN), via multi (Quahog + Innsmouth) ----
// (the multi-value villageId test at the bottom pins that the union itself works)

test('contactType filter narrows to matching submissions', async () => {
  const { json } = await vgCall('getFriends',
    { villageId: [quahog, innsmouth], contactType: 'Phone' }, { token: tokens.users.multi })
  assert.deepEqual(idsOf(json), [String(fcv.fcvV2.id)]) // only the Innsmouth phone visit
})

test('activityType filter matches inside the JSON array', async () => {
  const { json } = await vgCall('getFriends',
    { villageId: [quahog, innsmouth], activityType: 'Ride' }, { token: tokens.users.multi })
  assert.deepEqual(idsOf(json), [String(fcv.fcvV1.id)]) // Quahog visit included a Ride
})

test('volunteerName filter is a substring match', async () => {
  const { json } = await vgCall('getFriends',
    { villageId: [quahog, innsmouth], volunteerName: 'Joe' }, { token: tokens.users.multi })
  assert.deepEqual(idsOf(json), [String(fcv.fcvV1.id)]) // Joe Swanson
})

test('dateStart filter excludes earlier visits', async () => {
  const { json } = await vgCall('getFriends',
    { villageId: [quahog, innsmouth], dateStart: '2026-06-02' }, { token: tokens.users.multi })
  const ids = idsOf(json)
  assert.ok(ids.includes(String(fcv.fcvV2.id)), 'keeps the 06-02 visit')
  assert.ok(!ids.includes(String(fcv.fcvV1.id)), 'drops the 06-01 visit')
})

test('single client villageId narrows within grants', async () => {
  const { json } = await vgCall('getFriends', { villageId: [innsmouth] }, { token: tokens.users.multi })
  assert.deepEqual(idsOf(json), [String(fcv.fcvV2.id)])
})

test('multi-value villageId returns both selected (granted) villages', async () => {
  // Formerly RED (finding #4: `[villageId]` double-wrap -> ER_OPERAND_COLUMNS
  // 500). Fixed by #56 — FriendService now binds the array directly. Assert the
  // row set too, not just the status: an under-returning regression (e.g. only
  // one selected village) must fail here.
  const { status, json } = await vgCall('getFriends',
    { villageId: [quahog, innsmouth] }, { token: tokens.users.multi })
  assert.equal(status, 200)
  const ids = idsOf(json)
  assert.ok(ids.includes(String(fcv.fcvV1.id)), 'includes the Quahog submission')
  assert.ok(ids.includes(String(fcv.fcvV2.id)), 'includes the Innsmouth submission')
  assert.ok(!ids.includes(String(fcv.fcvV3.id)), 'still excludes ungranted Miskatonic')
})

// ---- held reports (the JotForm sync's holds) never reach a Friends read ----

test('a held report is hidden from staff, village scope and every filter', async (t) => {
  const stamp = String(Date.now())
  const mk = (n, held) => ({
    id: `64${stamp.padStart(13, '0')}${n}`, submittedAt: '2026-10-01 09:15:30', jotformUpdatedAt: '2026-10-01 09:15:30',
    villageId: quahog, villageName: 'Quahog',
    volunteerFirst: 'Jane', volunteerLast: 'Doe', rawVolunteerName: 'Jane Doe', volunteerEmail: null,
    volunteerPersonId: String(persons.quahogVolunteer.id), volunteerMatch: 'name-village',
    memberFirst: 'John', memberLast: 'Roe', rawMemberName: 'John Roe',
    memberPersonId: String(persons.quahogMember.id), memberMatch: 'name-village',
    visitDate: '2026-09-30', timeSpentMinutes: 45, contactType: 'Phone',
    activityTypes: ['Phone call'], activityOther: null, notes: 'Held test', reportingTag: '2026-10-01', held,
  })
  const shown = mk('0001', null)
  const held = mk('0002', 'name')
  t.after(() => withDb(c => c.query('DELETE FROM fcv_submission WHERE id IN (?, ?)', [shown.id, held.id])))
  for (const row of [shown, held]) {
    const put = await vgCall('putFcvSyncSubmission', { submissionId: row.id }, { token: tokens.users.jotform, body: row })
    assert.equal(put.status, 200)
  }
  const calls = [
    ['staff', {}, tokens.users.staff],
    ['village scope', { villageId: [quahog] }, tokens.users.full_v1],
    ['volunteer filter', { volunteerPersonId: String(persons.quahogVolunteer.id) }, tokens.users.staff],
    ['member filter', { memberPersonId: String(persons.quahogMember.id) }, tokens.users.staff],
    ['date filter', { dateStart: '2026-09-30', dateEnd: '2026-09-30' }, tokens.users.staff],
  ]
  for (const [label, query, token] of calls) {
    const { status, json } = await vgCall('getFriends', query, { token })
    assert.equal(status, 200, label)
    const ids = idsOf(json)
    assert.ok(ids.includes(shown.id), `${label}: the unheld report is listed`)
    assert.ok(!ids.includes(held.id), `${label}: the held report is not`)
  }
})

// ---- one row per member served ----

test('a report split across two members lists one row per member', async (t) => {
  const stamp = String(Date.now())
  const mk = (n, extra) => ({
    id: `65${stamp.padStart(13, '0')}${n}`, submittedAt: '2026-10-02 09:15:30', jotformUpdatedAt: '2026-10-02 09:15:30',
    villageId: quahog, villageName: 'Quahog',
    volunteerFirst: 'Jane', volunteerLast: 'Doe', rawVolunteerName: 'Jane Doe', volunteerEmail: null,
    volunteerPersonId: String(persons.quahogVolunteer.id), volunteerMatch: 'name-village',
    memberFirst: null, memberLast: null, rawMemberName: 'Peter Griffin and Edith Sargent',
    memberPersonId: null, memberMatch: 'name-village',
    visitDate: '2026-09-29', timeSpentMinutes: 30, contactType: 'Phone',
    activityTypes: ['Phone call'], activityOther: null, notes: 'Split test', reportingTag: '2026-10-02', held: null,
    ...extra,
  })
  const a = String(persons.quahogMember.id); const b = String(persons.innsmouthMember.id)
  const split = mk('0001', { memberPersonIds: [b, a] })
  const heldSplit = mk('0002', { memberPersonIds: [a, b], held: 'name' })
  const legacy = mk('0003', { rawMemberName: 'Old Timer' })
  const nicknamed = mk('0004', { rawMemberName: 'Bobbie Q', memberPersonIds: [a] })
  t.after(() => withDb(c => c.query('DELETE FROM fcv_submission WHERE id IN (?, ?, ?, ?)', [split.id, heldSplit.id, legacy.id, nicknamed.id])))
  for (const row of [split, heldSplit, legacy, nicknamed]) {
    const put = await vgCall('putFcvSyncSubmission', { submissionId: row.id }, { token: tokens.users.jotform, body: row })
    assert.equal(put.status, 200)
  }
  const mine = (json, id) => json.filter(r => r.submissionId === id)

  const all = (await vgCall('getFriends', {}, { token: tokens.users.staff })).json
  const rows = mine(all, split.id)
  assert.equal(rows.length, 2)
  assert.deepEqual(rows.map(r => r.friendId), [`${split.id}:${a}`, `${split.id}:${b}`])
  assert.deepEqual(rows.map(r => r.member.personId), [a, b])
  assert.ok(rows.every(r => r.timeSpentMinutes === 30))

  const byMember = (await vgCall('getFriends', { memberPersonId: a }, { token: tokens.users.staff })).json
  assert.deepEqual(mine(byMember, split.id).map(r => r.member.personId), [a])

  const byName = (await vgCall('getFriends', { memberName: 'Sargent' }, { token: tokens.users.staff })).json
  assert.deepEqual(mine(byName, split.id).map(r => r.member.personId), [b])

  // The typed name still finds a report with one member; on a split report it
  // would name everyone, so it matches no row there.
  const byTyped = (await vgCall('getFriends', { memberName: 'Bobbie' }, { token: tokens.users.staff })).json
  assert.deepEqual(mine(byTyped, nicknamed.id).map(r => r.member.personId), [a])
  const bySplitText = (await vgCall('getFriends', { memberName: 'and Edith' }, { token: tokens.users.staff })).json
  assert.equal(mine(bySplitText, split.id).length, 0)

  assert.equal(mine(all, heldSplit.id).length, 0, 'held split report is not listed')

  const old = mine(all, legacy.id)
  assert.equal(old.length, 1)
  assert.equal(old[0].friendId, legacy.id)
  assert.deepEqual(old[0].member, { rawName: 'Old Timer' })
})

// ---- village scope follows each person's village (VG-202612-550) ----
// A report involves a village when its volunteer or any member has that
// village (person.villageId). The JotForm village (fcv_submission.villageId)
// is informational and plays no part. Rows go straight into the tables
// (ids 67…, visit dates in 2026-04) and are deleted after each test.

let reportSeq = 0
async function insertReport (t, { formVillage, volunteer, members = [] }) {
  const id = `67${String(Date.now()).padStart(13, '0')}${String(++reportSeq).padStart(3, '0')}`
  await withDb(async c => {
    await c.query(
      `INSERT INTO fcv_submission (id, villageId, volunteerPersonId, visitDate, timeSpentMinutes,
         contactType, activityTypes, notes, submittedAt)
       VALUES (?, ?, ?, '2026-04-15', 30, 'Phone', CAST('["companionship"]' AS JSON), 'Village scope test', '2026-04-15 10:00:00')`,
      [id, formVillage, volunteer ?? null])
    for (const m of members) {
      await c.query('INSERT INTO fcv_submission_member (submissionId, memberPersonId) VALUES (?, ?)', [id, m])
    }
  })
  t.after(() => withDb(c => c.query('DELETE FROM fcv_submission WHERE id = ?', [id])))
  return id
}
const miskatonic = String(villages.miskatonic.id)
const listFor = async (token, villageId) =>
  (await vgCall('getFriends', villageId ? { villageId } : {}, { token })).json

test('a report is visible to the volunteer\'s village and the member\'s village, not the form village', async (t) => {
  const id = await insertReport(t, {
    formVillage: villages.miskatonic.id, volunteer: persons.quahogVolunteer.id, members: [persons.innsmouthMember.id],
  })
  assert.ok(idsOf(await listFor(tokens.users.full_v1, [quahog])).includes(id), 'Quahog (volunteer) sees it')
  assert.ok(idsOf(await listFor(tokens.users.full_v2, [innsmouth])).includes(id), 'Innsmouth (member) sees it')
  assert.ok(!idsOf(await listFor(tokens.users.full_v3, [miskatonic])).includes(id), 'Miskatonic (form only) does not')
})

test('resolved people carry their own village', async (t) => {
  const id = await insertReport(t, {
    formVillage: villages.miskatonic.id, volunteer: persons.quahogVolunteer.id, members: [persons.innsmouthMember.id],
  })
  const row = (await listFor(tokens.users.full_v1, [quahog])).find(r => r.submissionId === id)
  assert.equal(row.volunteer.villageId, quahog)
  assert.equal(row.volunteer.villageName, villages.quahog.name)
  assert.equal(row.member.villageId, innsmouth)
  assert.equal(row.member.villageName, villages.innsmouth.name)
})

test('a report involving two granted villages appears once per member row', async (t) => {
  const id = await insertReport(t, {
    formVillage: villages.quahog.id, volunteer: persons.quahogVolunteer.id, members: [persons.innsmouthMember.id],
  })
  const rows = (await listFor(tokens.users.multi, [quahog, innsmouth])).filter(r => r.submissionId === id)
  assert.equal(rows.length, 1)
})

test('every member row of a visible multi-member report is returned', async (t) => {
  const id = await insertReport(t, {
    formVillage: villages.miskatonic.id, volunteer: persons.miskatonicVolunteer.id,
    members: [persons.quahogMember.id, persons.miskatonicMember.id],
  })
  const rows = (await listFor(tokens.users.full_v1, [quahog])).filter(r => r.submissionId === id)
  assert.equal(rows.length, 2)
})

test('a report with no resolved person involves no village', async (t) => {
  const id = await insertReport(t, { formVillage: villages.quahog.id, volunteer: null })
  assert.ok(!idsOf(await listFor(tokens.users.full_v1, [quahog])).includes(id), 'no village list shows it')
  assert.ok(idsOf(await listFor(tokens.users.admin)).includes(id), 'a federation reader still does')
})
