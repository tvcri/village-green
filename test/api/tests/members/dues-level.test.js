import { test } from 'node:test'
import assert from 'node:assert/strict'
import { vgCall } from '../../lib/ops.js'
import { tokens } from '../../lib/context.js'
import { villages } from '../../setup/fixtures.js'

// The dues level a household picked (VG-202612-555). The API records the level
// and the amount independently: filling in an amount is the client's job.
const staff = tokens.users.staff

async function makeMember (body) {
  const p = await vgCall('createPerson', {}, {
    token: staff, body: { villageId: String(villages.scratch.id), firstName: 'Throwaway', lastName: 'DuesLevel' },
  })
  assert.equal(p.status, 201)
  const personId = p.json.personId
  const put = await vgCall('putPersonMember', { personId }, {
    token: staff, body: { status: 'Active', memberLevel: 'Primary', joinDate: '2026-01-15', ...body },
  })
  assert.equal(put.status, 200)
  return personId
}
const patch = (personId, body) => vgCall('patchPersonMember', { personId }, { token: staff, body })
async function member (personId) {
  const res = await vgCall('getPerson', { personId, projection: ['member'] }, { token: staff })
  assert.equal(res.status, 200)
  return res.json.member
}

test('dues level is set, changed and cleared without touching dues', async () => {
  const personId = await makeMember({ duesLevel: 'Standard', householdDues: 40 })
  assert.equal((await member(personId)).duesLevel, 'Standard')

  assert.equal((await patch(personId, { duesLevel: 'Membership Assistance' })).status, 200)
  const changed = await member(personId)
  assert.equal(changed.duesLevel, 'Membership Assistance')
  assert.equal(changed.householdDues, 40, 'the API never touches dues')

  assert.equal((await patch(personId, { duesLevel: null })).status, 200)
  assert.equal((await member(personId)).duesLevel, null)
})

test('a member starts with no dues level', async () => {
  assert.equal((await member(await makeMember({}))).duesLevel, null)
})

test('an unknown dues level is rejected', async () => {
  const personId = await makeMember({})
  assert.equal((await patch(personId, { duesLevel: 'Gold' })).status, 400)
})
