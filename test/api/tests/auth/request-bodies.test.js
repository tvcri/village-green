import { test } from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'
import { readFileSync } from 'node:fs'
import { config } from '../../setup/env.js'
import { vgFetch } from '../../lib/client.js'

// The API reads a request body only after the token and access checks pass.
// These requests never finish their body, so an answer can only come from an API
// that did not wait for it.
const tokens = JSON.parse(readFileSync(config.paths.tokensFile, 'utf8'))

const JSON_TYPE = 'application/json'
const FORM_TYPE = 'multipart/form-data; boundary=B'
const FORM_START = '--B\r\nContent-Disposition: form-data; name="importFile"; filename="a.pdf"\r\nContent-Type: application/pdf\r\n\r\n%PDF'

function unfinished (path, { token, contentType, start, waitMs = 3000 }) {
  return new Promise((resolve, reject) => {
    const req = http.request(config.api.baseUrl + path, {
      method: 'POST',
      headers: { 'content-type': contentType, ...(token && { authorization: `Bearer ${token}` }) },
    })
    const finish = (value) => { clearTimeout(timer); req.destroy(); resolve(value) }
    const timer = setTimeout(() => finish('waiting for the body'), waitMs)
    req.on('response', res => finish(res.statusCode))
    req.on('error', err => { clearTimeout(timer); reject(err) })
    req.write(start)
  })
}

const jsonStart = { contentType: JSON_TYPE, start: '{"a":"' }
const formStart = { contentType: FORM_TYPE, start: FORM_START }

test('without a token, the answer does not wait for the body', async () => {
  assert.equal(await unfinished('/api/persons', jsonStart), 401)
  assert.equal(await unfinished('/api/persons', formStart), 401)
  assert.equal(await unfinished('/api/applications/extract', formStart), 401)
  assert.equal(await unfinished('/api/persons', { ...jsonStart, token: tokens.special.expired }), 401)
})

test('a signed-in user who fails the access checks is refused before the body is read', async () => {
  assert.equal(await unfinished('/api/persons', { ...jsonStart, token: tokens.users.nogrants }), 403)
  assert.equal(await unfinished('/api/applications/extract', { ...formStart, token: tokens.users.board }), 403)
})

test('a user who passes the checks has the body read', async () => {
  assert.equal(await unfinished('/api/persons', { ...jsonStart, token: tokens.users.staff, waitMs: 700 }), 'waiting for the body')
  assert.equal(await unfinished('/api/applications/extract', { ...formStart, token: tokens.users.staff, waitMs: 700 }), 'waiting for the body')
})

test('a public endpoint takes only a small body', async () => {
  const { status } = await vgFetch('/enrollment/request', { body: { email: 'nobody@example.org', pad: 'x'.repeat(17 * 1024) } })
  assert.equal(status, 413)
})

// Every upload here is refused before extraction, which would call Anthropic.
test('the application import takes one PDF of up to 20 MB and nothing else', async () => {
  const upload = async (...parts) => {
    const form = new FormData()
    for (const [name, value] of parts) form.append(name, value)
    const res = await fetch(`${config.api.baseUrl}/api/applications/extract`, {
      method: 'POST', headers: { authorization: `Bearer ${tokens.users.staff}` }, body: form,
    })
    return { status: res.status, detail: (await res.json()).detail }
  }
  const MB = 1024 * 1024
  const file = (size, type = 'application/pdf') => ['importFile', new File([new Uint8Array(size)], 'a.pdf', { type })]

  assert.deepEqual(await upload(file(20 * MB + 1)), { status: 400, detail: 'PDF exceeds the 20MB limit for extraction.' })
  // Exactly 20 MB is read, and then refused only for its type.
  assert.deepEqual(await upload(file(20 * MB, 'text/plain')), { status: 400, detail: 'File must be a PDF.' })
  assert.equal((await upload(['note', 'x'], file(1))).status, 400)
  assert.equal((await upload(file(1), file(1))).status, 400)
  assert.equal((await upload(['other', new File(['x'], 'a.pdf', { type: 'application/pdf' })])).status, 400)
})
