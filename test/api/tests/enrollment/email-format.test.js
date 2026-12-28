import { test } from 'node:test'
import assert from 'node:assert/strict'
import { vgCall } from '../../lib/ops.js'
import { withDb } from '../../lib/db.js'

// The public enrollment endpoints take a printable-ASCII email. Nobody here is
// registered, so an accepted address takes the not_found branch: no Keycloak
// call and no email.
const operations = [
  ['requestEnrollment', {}, 200],
  ['verifyEnrollment', { pin: '000000' }, 400],
  ['resetEnrollmentPassword', { pin: '000000' }, 400],
]

// An unknown email with a well-formed PIN is a 400 too, with this body from the
// controller. A validation failure never has it.
const reachedController = json => json?.status === 'invalid'

for (const [operationId, extra, acceptedStatus] of operations) {
  test(`${operationId} rejects an email that is not printable ASCII`, async () => {
    for (const email of ['nobody@exámple.org', 'nóbody@example.org', 'nobody@example.org\u200b', 'nobody\u0001@example.org']) {
      const { status, json } = await vgCall(operationId, {}, { body: { email, ...extra } })
      assert.equal(status, 400, JSON.stringify(email))
      assert.ok(!reachedController(json), JSON.stringify(email))
    }
  })

  test(`${operationId} accepts ordinary emails`, async () => {
    for (const email of ['nobody@example.org', "No.Body+vg_o'neil@Sub-Domain.example.org", ' nobody@example.org ']) {
      const { status, json } = await vgCall(operationId, {}, { body: { email, ...extra } })
      assert.equal(status, acceptedStatus, email)
      if (acceptedStatus === 400) assert.ok(reachedController(json), email)
    }
  })
}

test('a rejected email leaves no enrollment_request row', async () => {
  const rows = await withDb(async (db) => {
    const [r] = await db.query("SELECT email FROM enrollment_request WHERE NOT REGEXP_LIKE(email, '^[ -~]+$')")
    return r
  })
  assert.deepEqual(rows, [])
})
