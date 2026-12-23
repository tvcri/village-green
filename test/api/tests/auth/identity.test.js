import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import { vgCall } from '../../lib/ops.js'
import { tokens } from '../../lib/context.js'
import { withDb } from '../../lib/db.js'
import { users, persons } from '../../setup/fixtures.js'

// A token's username identifies a VG user only when it is the same address,
// ignoring case.

const accented = persons.innsmouthVolunteer.email.replace('e', '\u00e9')
after(() => withDb(db => db.query(
  'DELETE FROM user_data WHERE username = ? COLLATE utf8mb4_0900_bin', [accented])))

test('a username that differs only by case is the same user', async () => {
  const { status, json } = await vgCall('getUser', {}, { token: tokens.special.usernameOtherCase })
  assert.equal(status, 200)
  assert.equal(json.userId, String(users.full_v1.userId))
})

test('a username that differs by an accent is refused', async () => {
  const { status } = await vgCall('getUser', {}, { token: tokens.special.usernameAccented })
  assert.equal(status, 401)
})

test('a username claim that is not a string is refused', async () => {
  const { status } = await vgCall('getUser', {}, { token: tokens.special.usernameNotAString })
  assert.equal(status, 401)
})

test("a username that is nearly a volunteer's email has no volunteers", async () => {
  const { status, json } = await vgCall('getUser', {}, { token: tokens.special.volunteerEmailAccented })
  assert.equal(status, 200)
  assert.equal(json.username, accented)
  assert.deepEqual(json.volunteers, [])
})
