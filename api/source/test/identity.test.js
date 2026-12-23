'use strict'
const { test } = require('node:test')
const assert = require('node:assert/strict')
const { sameIdentifier } = require('../utils/identity')

test('the same address matches whatever its case', () => {
  assert.ok(sameIdentifier('Jane.Doe@Example.org', 'jane.doe@example.ORG'))
})

test('characters the database collation treats as equal do not match', () => {
  for (const other of ['j\u00e1ne@example.org', '\uff4aane@example.org', 'jane@example.org\u200b', 'jane@example.org ']) {
    assert.equal(sameIdentifier('jane@example.org', other), false, JSON.stringify(other))
  }
  assert.equal(sameIdentifier('kay@example.org', '\u212aay@example.org'), false, 'Kelvin sign')
  assert.equal(sameIdentifier('ross@example.org', 'ro\u00df@example.org'), false, 'sharp s')
})

test('a value that is not a string never matches', () => {
  assert.equal(sameIdentifier(undefined, undefined), false)
  assert.equal(sameIdentifier(null, null), false)
  assert.equal(sameIdentifier(['a'], 'a'), false)
})
