import { test } from 'node:test'
import assert from 'node:assert/strict'
import { vgCall } from '../../lib/ops.js'
import { tokens } from '../../lib/context.js'
import { persons, villages } from '../../setup/fixtures.js'
import { withDb } from '../../lib/db.js'

// POST /friends/imports: the one-off load of reports kept before JotForm.
// All or nothing, stored as source 'sheet', and only for fcv_submission:import
// (Admin's wildcard today).
const admin = tokens.users.admin
let seq = 0
// Up to 12 digits, unique per run.
const newId = () => String((Date.now() % 1e9) * 100 + (++seq % 100))

const report = (id, extra = {}) => ({
  id, villageId: String(villages.quahog.id), villageName: 'Quahog',
  volunteerPersonId: String(persons.quahogVolunteer.id), rawVolunteerName: 'Jane Doe',
  memberPersonIds: [String(persons.quahogMember.id)], rawMemberName: 'John Roe',
  visitDate: '2026-01-05', timeSpentMinutes: 30, contactType: 'Phone',
  activityTypes: ['companionship'], activityOther: null, notes: null,
  submittedAt: '2026-01-05 00:00:00', ...extra,
})
const importReports = (reports, token = admin) => vgCall('importFriends', {}, { token, body: { reports } })

const stored = (ids) => withDb(async c => (await c.query(
  `SELECT CAST(id AS CHAR) AS id, source, DATE_FORMAT(visitDate, '%Y-%m-%d') AS visitDate, timeSpentMinutes,
          contactType, activityTypes, DATE_FORMAT(submittedAt, '%Y-%m-%d %H:%i:%s') AS submittedAt, held,
          (SELECT JSON_ARRAYAGG(CAST(memberPersonId AS CHAR)) FROM fcv_submission_member m WHERE m.submissionId = s.id) AS members
   FROM fcv_submission s WHERE id IN (?) ORDER BY id`, [ids]))[0])
const remove = (ids) => withDb(c => c.query('DELETE FROM fcv_submission WHERE id IN (?)', [ids]))

test('imports every report as source sheet, with each member', async (t) => {
  const a = newId(), b = newId()
  t.after(() => remove([a, b]))
  const both = [String(persons.quahogMember.id), String(persons.quahogDroppedMember.id)]
  const res = await importReports([report(a), report(b, { memberPersonIds: both, contactType: 'In-Person' })])
  assert.equal(res.status, 200)
  assert.deepEqual(res.json, { imported: 2, ids: [a, b] })
  const rows = await stored([a, b])
  assert.equal(rows.length, 2)
  assert.deepEqual(rows.map(r => r.source), ['sheet', 'sheet'])
  assert.equal(rows[0].visitDate, '2026-01-05')
  assert.equal(rows[0].submittedAt, '2026-01-05 00:00:00')
  assert.deepEqual(rows[0].activityTypes, ['companionship'])
  assert.equal(rows[0].held, null)
  assert.deepEqual(rows[1].members.map(Number).sort((x, y) => x - y), both.map(Number).sort((x, y) => x - y))
})

test('imported reports are Friends rows, one per member, and invisible to the sync', async (t) => {
  const a = newId()
  t.after(() => remove([a]))
  const both = [String(persons.quahogMember.id), String(persons.quahogDroppedMember.id)]
  assert.equal((await importReports([report(a, { memberPersonIds: both })])).status, 200)
  const friends = (await vgCall('getFriends', {}, { token: admin })).json.filter(f => f.submissionId === a)
  assert.equal(friends.length, 2)
  assert.deepEqual(friends.map(f => f.member.personId).sort(), [...both].sort())
  assert.ok(friends.every(f => f.timeSpentMinutes === 30))
  const subs = (await vgCall('getFcvSyncSubmissions', {}, { token: tokens.users.jotform })).json
  assert.equal(subs.find(s => s.id === a), undefined)
})

test('a batch sent twice fails the second time and changes nothing', async (t) => {
  const a = newId()
  t.after(() => remove([a]))
  assert.equal((await importReports([report(a)])).status, 200)
  const again = await importReports([report(a, { timeSpentMinutes: 99 })])
  assert.equal(again.status, 422)
  assert.match(again.json.detail ?? again.json.message ?? JSON.stringify(again.json), new RegExp(`${a} already exists`))
  assert.equal((await stored([a]))[0].timeSpentMinutes, 30)
})

test('one bad report imports nothing, and the error names it', async (t) => {
  const a = newId(), b = newId()
  t.after(() => remove([a, b]))
  // The volunteer fixture is not a member.
  const res = await importReports([report(a), report(b, { memberPersonIds: [String(persons.quahogVolunteer.id)] })])
  assert.equal(res.status, 422)
  assert.match(JSON.stringify(res.json), new RegExp(`report ${b}: person ${persons.quahogVolunteer.id} is not a member`))
  assert.deepEqual(await stored([a, b]), [])
})

test('a volunteerPersonId that is not a volunteer is refused', async (t) => {
  const a = newId()
  t.after(() => remove([a]))
  const res = await importReports([report(a, { volunteerPersonId: String(persons.innsmouthMember.id) })])
  assert.equal(res.status, 422)
  assert.match(JSON.stringify(res.json), /is not a volunteer/)
  assert.deepEqual(await stored([a]), [])
})

test('an id repeated in the batch, or in a 19-digit JotForm range, is refused', async (t) => {
  const a = newId()
  t.after(() => remove([a]))
  assert.equal((await importReports([report(a), report(a)])).status, 422)
  assert.equal((await importReports([report('6563181794669343686')])).status, 400)
  assert.deepEqual(await stored([a]), [])
})

test('an unknown village imports nothing', async (t) => {
  const a = newId()
  t.after(() => remove([a]))
  const res = await importReports([report(a, { villageId: '99999' })])
  assert.equal(res.status, 422)
  assert.match(JSON.stringify(res.json), /villageId does not exist/)
  assert.deepEqual(await stored([a]), [])
})

test('staff without fcv_submission:import, and the JotForm sync, cannot import', async (t) => {
  const a = newId()
  t.after(() => remove([a]))
  assert.equal((await importReports([report(a)], tokens.users.staff)).status, 403)
  assert.equal((await importReports([report(a)], tokens.users.jotform)).status, 403)
  assert.deepEqual(await stored([a]), [])
})
