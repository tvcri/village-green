import { test } from 'node:test'
import assert from 'node:assert/strict'
import { vgCall } from '../../lib/ops.js'
import { tokens } from '../../lib/context.js'
import { villages, serviceRequests as sr, persons } from '../../setup/fixtures.js'

// memberPersonId / volunteerPersonId (VG-202612-562, the person page's
// History). They narrow the list; they never widen who may read it.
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

test('a village user with a person filter but no villageId is still a federation query: 403', async () => {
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
