import { test, before } from 'node:test'
import assert from 'node:assert/strict'
import { vgCall } from '../../lib/ops.js'
import { tokens } from '../../lib/context.js'
import { villages } from '../../setup/fixtures.js'

// The join-month label run is the monthly renewal mailing (VG-202612-549):
// each label carries `renewal` {villageName, joinDate, monthlyDues}. Dues sit
// on the Primary's row, so a Secondary without any takes its Primary's while
// that Primary is an active member. monthlyDues needs member:read_financial:
// staff holds it, board (person:read only) does not. Labels are found by
// sortLastName; every name is invented.
const scratch = String(villages.scratch.id)
const { staff, admin, board } = tokens.users
const uniq = (s) => `${s}${Date.now()}${Math.round(Math.random() * 1e6)}`
const names = {}

// A birth date exactly 100 years before today's civil date, moved by
// `plusDays`. The zone is the API's default civil zone.
function bornCenturyAgo (plusDays = 0) {
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'America/New_York' })
  const [y, m, d] = today.split('-').map(Number)
  const day = new Date(Date.UTC(y, m - 1, d + plusDays)).toISOString().slice(0, 10)
  return `${Number(day.slice(0, 4)) - 100}${day.slice(4)}`
}

async function makeMember (key, street, memberBody, personBody = {}) {
  names[key] = uniq(`Renew${key}`)
  const person = await vgCall('createPerson', {}, {
    token: staff,
    body: { villageId: scratch, firstName: key, lastName: names[key], street, city: 'Testville', state: 'RI', zip: '02901', ...personBody },
  })
  assert.equal(person.status, 201)
  const member = await vgCall('putPersonMember', { personId: person.json.personId }, {
    token: staff, body: { status: 'Active', ...memberBody },
  })
  assert.equal(member.status, 200)
  return person.json.personId
}

const labelsFor = async (month, token = staff) => {
  const res = await vgCall('getMailingLabels', { audience: 'join-month', role: 'member', month, villageId: scratch }, { token })
  assert.equal(res.status, 200)
  return res.json.labels
}
const find = (labels, key) => labels.find(l => l.sortLastName === names[key])

before(async () => {
  // A couple who joined days apart in May: one envelope.
  const p = await makeMember('Couple', '1 Renew St', { memberLevel: 'Primary', joinDate: '2020-05-08', householdDues: 40 })
  await makeMember('CoupleB', '1 Renew St', { memberLevel: 'Secondary', primaryPersonId: p, joinDate: '2020-05-01' })

  // A Secondary who joined in February, Primary in July: alone in February.
  const p2 = await makeMember('Partner', '2 Renew St', { memberLevel: 'Primary', joinDate: '2019-07-01', householdDues: 60 })
  await makeMember('Alone', '2 Renew St', { memberLevel: 'Secondary', primaryPersonId: p2, joinDate: '2019-02-01' })

  // A Secondary whose Primary has been dropped: no current dues to show.
  const p3 = await makeMember('Gone', '3 Renew St', { memberLevel: 'Primary', joinDate: '2021-08-01', householdDues: 35 })
  await makeMember('Left', '4 Renew St', { memberLevel: 'Secondary', primaryPersonId: p3, joinDate: '2021-02-01' })
  const reason = await vgCall('createMemberDropReason', {}, { token: admin, body: { name: uniq('Reason') } })
  assert.equal(reason.status, 201)
  assert.equal((await vgCall('patchPersonMember', { personId: p3 }, {
    token: staff, body: { status: 'Dropped', dropReasonId: reason.json.memberDropReasonId },
  })).status, 200)

  // Members around their 100th birthday, all joined in October.
  const joined = { memberLevel: 'Primary', joinDate: '2018-10-01' }
  await makeMember('Today', '5 Renew St', joined, { birthDate: bornCenturyAgo() })
  await makeMember('Tomorrow', '6 Renew St', joined, { birthDate: bornCenturyAgo(1) })
  await makeMember('NoBirthDate', '7 Renew St', joined)
  const p4 = await makeMember('Elder', '8 Renew St', { ...joined, householdDues: 45 }, { birthDate: '1920-01-15' })
  await makeMember('Younger', '8 Renew St', { memberLevel: 'Secondary', primaryPersonId: p4, joinDate: '2018-10-01' }, { birthDate: '1940-01-15' })
})

test('a couple who joined days apart get one letter with the earliest date and the household dues', async () => {
  const couple = (await labelsFor(5)).filter(l => l.street === '1 Renew St')
  assert.equal(couple.length, 1, 'one envelope')
  assert.equal(couple[0].renewal.joinDate, '2020-05-01')
  assert.equal(couple[0].renewal.monthlyDues, 40)
  assert.equal(couple[0].renewal.villageName, villages.scratch.name)
})

test("a Secondary mailed alone takes the active Primary's dues", async () => {
  const label = find(await labelsFor(2), 'Alone')
  assert.ok(label, 'Secondary has a February label')
  assert.equal(label.renewal.monthlyDues, 60)
  assert.equal(label.renewal.joinDate, '2019-02-01')
})

test("a dropped Primary's dues do not reach the Secondary's letter", async () => {
  const label = find(await labelsFor(2), 'Left')
  assert.ok(label)
  assert.equal(label.renewal.monthlyDues, null)
})

test('without member:read_financial the dues are absent, the other fields remain', async () => {
  const label = find(await labelsFor(2, board), 'Alone')
  assert.ok(label)
  assert.ok(!('monthlyDues' in label.renewal))
  assert.equal(label.renewal.joinDate, '2019-02-01')
})

test('a member turning 100 today gets no renewal label', async () => {
  assert.equal(find(await labelsFor(10), 'Today'), undefined)
})

test('a member turning 100 tomorrow still gets a renewal label', async () => {
  assert.ok(find(await labelsFor(10), 'Tomorrow'))
})

test('a member with no birth date still gets a renewal label', async () => {
  assert.ok(find(await labelsFor(10), 'NoBirthDate'))
})

test("a younger member keeps the letter, alone, with the 100+ Primary's dues", async () => {
  const household = (await labelsFor(10)).filter(l => l.street === '8 Renew St')
  assert.equal(household.length, 1)
  assert.equal(household[0].name, `Younger ${names.Younger}`)
  assert.equal(household[0].renewal.monthlyDues, 45)
})

test('the roster still includes a member aged 100 or over', async () => {
  const res = await vgCall('getMailingLabels', { audience: 'roster', role: 'member', villageId: scratch }, { token: staff })
  assert.equal(res.status, 200)
  assert.ok(find(res.json.labels, 'Today'))
})

test('other audiences carry no renewal fields', async () => {
  const res = await vgCall('getMailingLabels', { audience: 'roster', role: 'member', villageId: scratch }, { token: staff })
  assert.equal(res.status, 200)
  assert.ok(res.json.labels.length > 0)
  assert.ok(res.json.labels.every(l => !('renewal' in l)))
})
