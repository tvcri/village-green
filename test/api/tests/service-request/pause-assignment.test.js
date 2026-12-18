import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import { vgCall } from '../../lib/ops.js'
import { tokens } from '../../lib/context.js'
import { villages, persons } from '../../setup/fixtures.js'

// A pause only stops the open-request emails (the email sidecar filters
// them); it never blocks a coordinator from assigning the volunteer. Dates sit
// in 2030 so the requests stay open (the nightly auto-complete EVENT rewrites
// past-dated rows).
const sc = tokens.users.sc
const staff = tokens.users.staff
const quahog = String(villages.quahog.id)
const member = String(persons.quahogMember.id)
const text = (res) => res.json?.message ?? JSON.stringify(res.json)

const createdIds = []
after(async () => {
  for (const serviceRequestId of createdIds) {
    await vgCall('deleteServiceRequest', { serviceRequestId }, { token: sc })
  }
})

async function makeVolunteer (lastName) {
  const created = await vgCall('createPerson', {}, {
    token: staff, body: { villageId: quahog, firstName: 'Pat', lastName },
  })
  assert.equal(created.status, 201, 'precondition: person created')
  const personId = String(created.json.personId)
  const put = await vgCall('putPersonVolunteer', { personId }, { token: staff, body: { status: 'Active' } })
  assert.equal(put.status, 200, 'precondition: volunteer created')
  return personId
}

async function setPause (personId, body) {
  const res = await vgCall('putPersonVolunteerPause', { personId }, { token: staff, body })
  assert.equal(res.status, 200, 'precondition: pause set')
}

const window = { startDate: '2030-03-01', endDate: '2030-03-15', scope: 'window' }

async function create (volunteerPersonId, serviceDate) {
  const res = await vgCall('createServiceRequest', {}, {
    token: sc,
    body: { villageId: quahog, memberPersonId: member, serviceName: 'Errand: Pause test', serviceDate, ...(volunteerPersonId && { volunteerPersonId }) },
  })
  if (res.json?.serviceRequestId) createdIds.push(res.json.serviceRequestId)
  return res
}
const patch = (serviceRequestId, body) => vgCall('patchServiceRequest', { serviceRequestId }, { token: sc, body })

test('create with a paused volunteer on a covered date is Confirmed', async () => {
  for (const scope of ['window', 'all']) {
    const v = await makeVolunteer(`PA${scope}`)
    await setPause(v, { ...window, scope })
    for (const date of ['2030-03-01', '2030-03-10', '2030-03-15']) {
      const res = await create(v, date)
      assert.equal(res.status, 201, `${scope} ${date}: ${text(res)}`)
      assert.equal(res.json.status, 'Confirmed', `${scope} ${date}`)
      assert.equal(String(res.json.volunteerPersonId), v, `${scope} ${date}`)
    }
  }
})

test('create with a no-date pause is Confirmed', async () => {
  const v = await makeVolunteer('PANoDate')
  await setPause(v, { startDate: null, endDate: null, scope: 'all' })
  const res = await create(v, '2030-07-04')
  assert.equal(res.status, 201, text(res))
  assert.equal(res.json.status, 'Confirmed')
})

test('patch assigning a paused volunteer is Confirmed', async () => {
  const v = await makeVolunteer('PAPatchAssign')
  await setPause(v, window)
  const { json } = await create(null, '2030-03-10')
  assert.equal(json.status, 'Open', 'precondition: open request')
  const res = await patch(json.serviceRequestId, { volunteerPersonId: v })
  assert.equal(res.status, 200, text(res))
  assert.equal(res.json.status, 'Confirmed')
  assert.equal(String(res.json.volunteerPersonId), v)
})

test('patch moving the date into the pause saves', async () => {
  const v = await makeVolunteer('PAPatchDate')
  await setPause(v, window)
  const { json } = await create(v, '2030-04-10')
  const res = await patch(json.serviceRequestId, { serviceDate: '2030-03-05' })
  assert.equal(res.status, 200, text(res))
  assert.equal(res.json.serviceDate, '2030-03-05')
  assert.equal(res.json.status, 'Confirmed')
})

test('recording a paused volunteer on a Completed request is allowed', async () => {
  const v = await makeVolunteer('PACompletedPatch')
  await setPause(v, { startDate: null, endDate: null, scope: 'all' })
  const { json } = await create(null, '2030-03-10')
  const res = await patch(json.serviceRequestId, { status: 'Completed', volunteerPersonId: v })
  assert.equal(res.status, 200)
  assert.equal(res.json.status, 'Completed')
})
