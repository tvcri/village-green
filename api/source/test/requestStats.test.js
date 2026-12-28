const { test, describe, before, after } = require('node:test')
const assert = require('node:assert')
const express = require('express')
const { requestLogger, requestStats } = require('../utils/logger.js')

describe('request stats by projection', () => {
  let server, base

  before(async () => {
    const app = express()
    app.set('query parser', 'simple')
    app.use(requestLogger)
    app.get('/api/:status', (req, res) => {
      req.openapi = { schema: { operationId: `probe${req.params.status}` } }
      res.status(Number(req.params.status)).json({})
    })
    await new Promise(resolve => { server = app.listen(0, '127.0.0.1', resolve) })
    base = `http://127.0.0.1:${server.address().port}/api`
  })
  after(() => server.close())

  const get = async (path) => { await (await fetch(base + path)).text() }

  test('counts the projections of a successful request', async () => {
    await get('/200?projection=grants&projection=users')
    await get('/200?projection=grants&projection=users')
    const { projections } = requestStats.operationIds.probe200
    assert.deepStrictEqual(Object.keys(projections), ['grants', 'users'])
    assert.strictEqual(projections.grants.totalRequests, 2)
  })

  test('keeps nothing from the projections of a refused request', async () => {
    for (const status of [400, 401, 403, 500]) {
      await get(`/${status}?projection=a&projection=b`)
      assert.strictEqual(requestStats.operationIds[`probe${status}`].totalRequests, 1)
      assert.strictEqual(requestStats.operationIds[`probe${status}`].projections, undefined)
    }
  })

  test('the keyed counters hold nothing but their own keys', async () => {
    await get('/200?projection=grants&projection=users')
    const { projections, clients, users, errors } = requestStats.operationIds.probe200
    for (const counters of [projections, clients, users, errors]) {
      assert.strictEqual(Object.getPrototypeOf(counters), null)
    }
  })
})
