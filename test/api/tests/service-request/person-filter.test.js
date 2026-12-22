import { test } from 'node:test'
import assert from 'node:assert/strict'
import { vgCall } from '../../lib/ops.js'
import { tokens } from '../../lib/context.js'
import { villages, serviceRequests as sr, persons } from '../../setup/fixtures.js'

// memberPersonId / volunteerPersonId (VG-202612-562, the person page's
// History). They narrow the list, with one widening (VG-202612-566): a
// volunteer's whole history is readable from the volunteer's home village.
const idsOf = (rows) => rows.map(r => r.serviceRequestId)
const ALL_DATES = { serviceDateStart: '2000-01-01' }
const quahogMember = String(persons.quahogMember.id)
const quahogVolunteer = String(persons.quahogVolunteer.id)

test('memberPersonId returns only that member\'s requests', async () => {
  const { status, json } = await vgCall('getServiceRequests',
    { memberPersonId: quahogMember, ...ALL_DATES }, { token: tokens.users.staff })
  assert.equal(status, 200)
  assert.ok(json.length > 0)
  assert.ok(json.every(r => r.memberPersonId === quahogMember))
  assert.ok(idsOf(json).includes(String(sr.srV1.id)))
  assert.ok(idsOf(json).includes(String(sr.srM3.id)), 'cancelled requests are history too')
  assert.ok(!idsOf(json).includes(String(sr.srV2.id)))
})

test('volunteerPersonId returns only that volunteer\'s requests', async () => {
  const { status, json } = await vgCall('getServiceRequests',
    { volunteerPersonId: quahogVolunteer, ...ALL_DATES }, { token: tokens.users.staff })
  assert.equal(status, 200)
  assert.ok(json.length > 0)
  assert.ok(json.every(r => r.volunteerPersonId === quahogVolunteer))
  assert.ok(!idsOf(json).includes(String(sr.srM3.id)), 'srM3 has no volunteer')
})

test('both filters combine with AND', async () => {
  const { status, json } = await vgCall('getServiceRequests',
    { memberPersonId: quahogMember, volunteerPersonId: String(persons.innsmouthVolunteer.id), ...ALL_DATES },
    { token: tokens.users.staff })
  assert.equal(status, 200)
  assert.deepEqual(json, [])
})

test('a village user with a member filter but no villageId is still a federation query: 403', async () => {
  const { status } = await vgCall('getServiceRequests',
    { memberPersonId: quahogMember, ...ALL_DATES }, { token: tokens.users.owner_v1 })
  assert.equal(status, 403)
})

test('a village user sees the person\'s requests in their own village', async () => {
  const { status, json } = await vgCall('getServiceRequests',
    { villageId: [String(villages.quahog.id)], memberPersonId: quahogMember, ...ALL_DATES },
    { token: tokens.users.owner_v1 })
  assert.equal(status, 200)
  assert.ok(idsOf(json).includes(String(sr.srV1.id)))
})

test('a person filter does not reach past the village scope', async () => {
  const { status, json } = await vgCall('getServiceRequests',
    { villageId: [String(villages.innsmouth.id)], memberPersonId: quahogMember, ...ALL_DATES },
    { token: tokens.users.full_v2 })
  assert.equal(status, 200)
  assert.deepEqual(json, [], 'Quahog requests stay out of an Innsmouth-scoped read')
})

// VG-202612-566: a village lead sees all of their volunteer's requests,
// including those for members in other villages, cut down to what the
// volunteer page's table shows.
const crossVillage = {
  villageId: String(villages.innsmouth.id),
  memberPersonId: String(persons.innsmouthMember.id),
  volunteerPersonId: quahogVolunteer,
  serviceName: 'Ride: Medical Appnt',
  serviceDate: '2026-08-03',
  startTime: '09:15:00',
  instructions: 'Side door code 1234',
  description: 'Private description',
  startAddress: '7 Water St',
  startCity: 'Innsmouth',
  startPhone: '401-555-0100',
  destinations: [{ destination: 'Eye Clinic', address: '1 Main St', city: 'Kingsport', state: 'RI', zip: '02881', phone: '401-555-0111' }],
}

test('volunteer history from the volunteer\'s home village', async (t) => {
  const created = await vgCall('createServiceRequest', {}, { token: tokens.users.staff, body: crossVillage })
  assert.equal(created.status, 201, created.text)
  const id = created.json.serviceRequestId
  t.after(() => vgCall('deleteServiceRequest', { serviceRequestId: id }, { token: tokens.users.staff }))
  const history = (token, volunteerPersonId = quahogVolunteer) =>
    vgCall('getServiceRequests', { volunteerPersonId, ...ALL_DATES }, { token })

  await t.test('a village lead sees every village\'s requests', async () => {
    const { status, json } = await history(tokens.users.owner_v1)
    assert.equal(status, 200)
    assert.ok(json.every(r => r.volunteerPersonId === quahogVolunteer || r.serviceRequestId === id))
    assert.ok(idsOf(json).includes(String(sr.srV1.id)), 'own village')
    assert.ok(idsOf(json).includes(id), 'other village')
    const { json: all } = await history(tokens.users.staff)
    assert.deepEqual(idsOf(json), idsOf(all))
  })

  await t.test('another village\'s request carries only what the table shows', async () => {
    const { json } = await history(tokens.users.owner_v1)
    const row = json.find(r => r.serviceRequestId === id)
    assert.deepEqual(row, {
      serviceRequestId: id,
      requestNumber: null,
      villageId: String(villages.innsmouth.id),
      villageName: villages.innsmouth.name,
      memberFullName: 'Sargent, Edith',
      volunteerFullName: 'Swanson, Joe',
      volunteerVillageId: String(villages.quahog.id),
      volunteerVillageName: villages.quahog.name,
      status: 'Confirmed',
      serviceName: 'Ride: Medical Appnt',
      serviceDate: '2026-08-03',
      destinations: [{ destination: null, address: null, city: 'Kingsport', state: null, zip: null, phone: null }],
    })
  })

  await t.test('own-village rows and federation reads stay whole', async () => {
    const { json: own } = await history(tokens.users.owner_v1)
    assert.ok('instructions' in own.find(r => r.serviceRequestId === String(sr.srV1.id)))
    const { json: all } = await history(tokens.users.staff)
    assert.equal(all.find(r => r.serviceRequestId === id).instructions, 'Side door code 1234')
  })

  await t.test('a caller granted both villages gets both whole', async () => {
    const { status, json } = await history(tokens.users.multi)
    assert.equal(status, 200)
    assert.equal(json.find(r => r.serviceRequestId === id).instructions, 'Side door code 1234')
  })

  await t.test('opening the other village\'s request is still a 403', async () => {
    const { status } = await vgCall('getServiceRequest', { serviceRequestId: id }, { token: tokens.users.owner_v1 })
    assert.equal(status, 403)
  })

  await t.test('a lead of another village, a grantless user and an unknown person get 403', async () => {
    assert.equal((await history(tokens.users.full_v2)).status, 403)
    assert.equal((await history(tokens.users.nogrants)).status, 403)
    assert.equal((await history(tokens.users.owner_v1, '999999')).status, 403)
  })

  await t.test('naming a village keeps the strict village rule', async () => {
    const { status, json } = await vgCall('getServiceRequests',
      { villageId: [String(villages.quahog.id)], volunteerPersonId: quahogVolunteer, ...ALL_DATES }, { token: tokens.users.owner_v1 })
    assert.equal(status, 200)
    assert.ok(!idsOf(json).includes(id))
  })

  await t.test('a member\'s list names the volunteer\'s village', async () => {
    const { json } = await vgCall('getServiceRequests',
      { memberPersonId: crossVillage.memberPersonId, villageId: [crossVillage.villageId], ...ALL_DATES }, { token: tokens.users.full_v2 })
    const row = json.find(r => r.serviceRequestId === id)
    assert.equal(row.volunteerVillageId, String(villages.quahog.id))
    assert.equal(row.volunteerVillageName, villages.quahog.name)
  })
})
