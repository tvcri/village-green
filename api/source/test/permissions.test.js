'use strict'
const { test } = require('node:test')
const assert = require('node:assert/strict')
const { catalog, WILDCARD, elevatable, keys } = require('../utils/permissions')

test('catalog keys are domain:action format', () => {
  for (const key of keys) {
    assert.match(key, /^[a-z_]+:[a-z_]+$/, `bad key format: ${key}`)
  }
})

test('wildcard is not a catalog entry', () => {
  assert.equal(catalog[WILDCARD], undefined)
})

test('elevation-flagged permissions are exactly the admin tier', () => {
  assert.deepEqual(
    [...elevatable].sort(),
    ['app:admin', 'grant:admin', 'user:admin', 'village:create']
  )
})

test('expected non-elevated permissions exist', () => {
  for (const key of [
    'person:read', 'person:write',
    'member:read', 'member:write', 'member:read_financial',
    'member:read_application', 'volunteer:read_application',
    'volunteer:read', 'volunteer:write',
    'sr:read', 'sr:write', 'friend:read', 'friend:read_note', 'friend:write',
    'village:read', 'village:write',
    'fcv_hold:read', 'fcv_hold:write', 'fcv_hold:resolve', 'fcv_submission:import',
  ]) {
    assert.ok(catalog[key], `missing ${key}`)
    assert.equal(catalog[key].requiresElevation, false)
  }
})

test('trainings/positions catalog permissions exist and are not elevated', () => {
  for (const key of ['training:admin', 'position:admin']) {
    assert.ok(catalog[key], `missing ${key}`)
    assert.equal(catalog[key].requiresElevation, false)
  }
})

test('sync permissions exist and are not elevated', () => {
  for (const key of ['sync:read', 'sync:write']) {
    assert.ok(catalog[key], `missing ${key}`)
    assert.equal(catalog[key].requiresElevation, false)
  }
})
