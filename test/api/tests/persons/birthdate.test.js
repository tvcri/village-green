import { test, after, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { vgCall } from '../../lib/ops.js'
import { tokens } from '../../lib/context.js'
import { persons, villages } from '../../setup/fixtures.js'
import { withDb } from '../../lib/db.js'

// person:read_birth_date. Harness roles: only Staff holds it (plus Admin's
// '*'). The column is OMITTED (absent, never null) without it.
const quahog = String(villages.quahog.id)
const pid = persons.quahogMember.id
const bd = persons.quahogMember.birthDate

const NOGRANTS = 8

// A throwaway federation role with person:read + person:write and NO birth
// date key, granted to the nogrants persona. There is no role-editing API and
// the OAS RoleId schema tops out at the seeded 7, so role, permissions, and
// grant are written directly; effective permissions are read per request, so
// they take effect at once.
const WRITER_ROLE = 90
async function createWriterRole () {
  await withDb(async conn => {
    await conn.query(`INSERT INTO role (roleId, name, scope, description, isSystem) VALUES (?, 'Birthdate Writer', 'federation', 'harness', 0)`, [WRITER_ROLE])
    // member:read/volunteer:read: person:read reaches only persons whose
    // associations the caller can read (or who have none).
    await conn.query(`INSERT INTO role_permission (roleId, permission) VALUES (?, 'person:read'), (?, 'person:write'), (?, 'member:read'), (?, 'volunteer:read')`, [WRITER_ROLE, WRITER_ROLE, WRITER_ROLE, WRITER_ROLE])
    await conn.query('INSERT INTO role_grant (userId, roleId, villageId) VALUES (?, ?, NULL)', [NOGRANTS, WRITER_ROLE])
  })
}
async function grantBirthDateToWriter () {
  await withDb(conn => conn.query(`INSERT INTO role_permission (roleId, permission) VALUES (?, 'person:read_birth_date')`, [WRITER_ROLE]))
}
async function dropWriterRole () {
  await withDb(async conn => {
    await conn.query('DELETE FROM role_grant WHERE roleId = ?', [WRITER_ROLE])
    await conn.query('DELETE FROM role_permission WHERE roleId = ?', [WRITER_ROLE])
    await conn.query('DELETE FROM role WHERE roleId = ?', [WRITER_ROLE])
  })
}

// The patchPerson test clears Peter's birthDate; every test starts from the fixture.
beforeEach(() => withDb(conn => conn.query('UPDATE person SET birthDate = ? WHERE id = ?', [bd, pid])))

after(async () => {
  await withDb(conn => conn.query('UPDATE person SET birthDate = ? WHERE id = ?', [bd, pid]))
  await dropWriterRole()
})

test('getPerson: staff sees birthDate; board and Village Lead do not', async () => {
  const s = await vgCall('getPerson', { personId: pid }, { token: tokens.users.staff })
  assert.equal(s.status, 200)
  assert.equal(s.json.birthDate, bd)
  for (const who of ['board', 'owner_v1', 'sc']) {
    const r = await vgCall('getPerson', { personId: pid }, { token: tokens.users[who] })
    assert.equal(r.status, 200, who)
    assert.ok(!('birthDate' in r.json), `${who} must not see birthDate`)
  }
})

test('getPersons projection=detail: birthDate only with the key', async () => {
  const s = await vgCall('getPersons', { villageId: [quahog], projection: ['detail'] }, { token: tokens.users.staff })
  assert.equal(s.status, 200)
  const row = s.json.find(p => p.personId === String(pid))
  assert.equal(row.detail.birthDate, bd)
  const b = await vgCall('getPersons', { villageId: [quahog], projection: ['detail'] }, { token: tokens.users.board })
  assert.equal(b.status, 200)
  const brow = b.json.find(p => p.personId === String(pid))
  assert.ok(!('birthDate' in brow.detail), 'board detail omits birthDate')
  const v = await vgCall('getPersons', { villageId: [quahog], projection: ['detail'] }, { token: tokens.users.owner_v1 })
  assert.equal(v.status, 200)
  assert.ok(!('birthDate' in v.json.find(p => p.personId === String(pid)).detail), 'village lead detail omits birthDate')
})

test('getVillagePersons: staff sees birthDate; village lead does not', async () => {
  const s = await vgCall('getVillagePersons', { villageId: quahog }, { token: tokens.users.staff })
  assert.equal(s.status, 200)
  assert.equal(s.json.find(p => p.personId === String(pid)).birthDate, bd)
  const v = await vgCall('getVillagePersons', { villageId: quahog }, { token: tokens.users.owner_v1 })
  assert.equal(v.status, 200)
  assert.ok(!('birthDate' in v.json.find(p => p.personId === String(pid))))
})

test('patchPerson without the key silently ignores birthDate; with the key it clears', async () => {
  // A federation writer WITHOUT person:read_birth_date.
  await createWriterRole()
  try {
    const blind = await vgCall('patchPerson', { personId: pid }, { token: tokens.users.nogrants, body: { birthDate: null, nickname: 'Pete' } })
    assert.equal(blind.status, 200)
    assert.ok(!('birthDate' in blind.json), 'writer still cannot read it')
    const check = await vgCall('getPerson', { personId: pid }, { token: tokens.users.staff })
    assert.equal(check.json.birthDate, bd, 'stored value untouched')
    assert.equal(check.json.nickname, 'Pete', 'other fields saved')

    await grantBirthDateToWriter()
    const clear = await vgCall('patchPerson', { personId: pid }, { token: tokens.users.nogrants, body: { birthDate: null } })
    assert.equal(clear.status, 200)
    assert.equal(clear.json.birthDate, null, 'now readable and cleared')
  } finally {
    await dropWriterRole()
    await vgCall('patchPerson', { personId: pid }, { token: tokens.users.staff, body: { nickname: null } })
  }
})

test('createPerson without the key drops birthDate from the body', async () => {
  // Service Coordinator holds person:read but no person:write, so use the writer role again.
  await createWriterRole()
  let newId
  try {
    const res = await vgCall('createPerson', {}, { token: tokens.users.nogrants, body: { villageId: String(villages.scratch.id), firstName: 'No', lastName: 'Birthday', birthDate: '1990-01-01' } })
    assert.equal(res.status, 201)
    newId = res.json.personId
    const check = await vgCall('getPerson', { personId: newId }, { token: tokens.users.staff })
    assert.equal(check.json.birthDate, null, 'birthDate was stripped before insert')
  } finally {
    if (newId) await vgCall('deletePerson', { personId: newId }, { token: tokens.users.staff })
    await dropWriterRole()
  }
})

test('mailing labels birthday-month audience requires the key', async () => {
  const sc = await vgCall('getMailingLabels', { audience: 'birthday-month', role: 'member', month: 3 }, { token: tokens.users.sc })
  assert.equal(sc.status, 403)
  const staff = await vgCall('getMailingLabels', { audience: 'birthday-month', role: 'member', month: 3 }, { token: tokens.users.staff })
  assert.equal(staff.status, 200)
  const roster = await vgCall('getMailingLabels', { audience: 'roster', role: 'member' }, { token: tokens.users.sc })
  assert.equal(roster.status, 200, 'other audiences unchanged')
})

// person:read_birth_month: the birth month without the full date, no age
// (Margie, 2026-11-30). Granted to the five person-reading roles (0038);
// implied by person:read_birth_date.
const month = Number(bd.slice(5, 7))
// owner_v1 Village Lead, full_v1 Steering Committee, restricted_v1 Local
// Service Coordinator (all village-scoped); board and sc federation.
const FIVE = ['owner_v1', 'full_v1', 'restricted_v1', 'board', 'sc']

test('getPerson: the five person-reading roles see birthMonth, not birthDate, and no age', async () => {
  for (const who of FIVE) {
    const r = await vgCall('getPerson', { personId: pid }, { token: tokens.users[who] })
    assert.equal(r.status, 200, who)
    assert.equal(r.json.birthMonth, month, `${who} birthMonth`)
    assert.ok(!('birthDate' in r.json), `${who} must not see birthDate`)
    assert.ok(!('age' in r.json), `${who} gets no age`)
  }
})

test('getPerson: person:read_birth_date implies birthMonth', async () => {
  const s = await vgCall('getPerson', { personId: pid }, { token: tokens.users.staff })
  assert.equal(s.json.birthDate, bd)
  assert.equal(s.json.birthMonth, month)
  assert.ok(!('age' in s.json))
})

test('getPerson: a role with neither key sees no birth month', async () => {
  // Sync Service holds person:read and member:read, nothing birth-related.
  const r = await vgCall('getPerson', { personId: pid }, { token: tokens.users.sync })
  assert.equal(r.status, 200)
  for (const k of ['birthDate', 'birthMonth']) assert.ok(!(k in r.json), `sync must not see ${k}`)
})

test('getPerson member projection carries birthMonth (member detail page)', async () => {
  const r = await vgCall('getPerson', { personId: pid, projection: ['member'] }, { token: tokens.users.owner_v1 })
  assert.equal(r.status, 200)
  assert.equal(r.json.birthMonth, month)
})

test('getVillagePersons (village Member/Volunteer downloads): birthMonth for the key holders', async () => {
  for (const who of ['owner_v1', 'full_v1', 'restricted_v1', 'staff']) {
    const r = await vgCall('getVillagePersons', { villageId: quahog }, { token: tokens.users[who] })
    assert.equal(r.status, 200, who)
    const row = r.json.find(p => p.personId === String(pid))
    assert.equal(row.birthMonth, month, `${who} birthMonth`)
    assert.equal('birthDate' in row, who === 'staff', `${who} birthDate only for staff`)
  }
})

test('birthMonth is null when birthDate is unknown', async () => {
  await withDb(conn => conn.query('UPDATE person SET birthDate = NULL WHERE id = ?', [pid]))
  const r = await vgCall('getPerson', { personId: pid }, { token: tokens.users.sc })
  assert.equal(r.status, 200)
  assert.equal(r.json.birthMonth, null)
  // beforeEach/after restore birthDate.
})
