'use strict'
const { test } = require('node:test')
const assert = require('node:assert/strict')
const { pauseJsonSql } = require('../service/volunteerPause')

test('pauseJsonSql builds a scalar subquery on the given alias', () => {
  const sql = pauseJsonSql('vol3')
  assert.match(sql, /volunteer_pause/)
  assert.match(sql, /vol3\.id/)
})
