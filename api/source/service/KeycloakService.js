'use strict'

const config = require('../utils/config')
const retry = require('async-retry')
const { fetch } = require('undici')
const { safeReadBody } = require('../utils/safeReadBody')
const { sameIdentifier } = require('../utils/identity')

function parseAuthority(authority) {
  const marker = '/realms/'
  const index = authority.indexOf(marker)
  if (index === -1) {
    throw new Error(`Cannot parse Keycloak base URL/realm from authority: ${authority}`)
  }
  return {
    baseUrl: authority.slice(0, index),
    realm: authority.slice(index + marker.length)
  }
}

// Keycloak 26.6.3's default user profile validates firstName/lastName with
// person-name-prohibited-characters (a fixed denylist) and length max 255
// (UTF-16 units, after trim). One bad character rejects the whole account, and
// these names are display-only, so clean them instead of passing them through.
const NAME_MAX_LENGTH = 255
const LINE_BREAKS_AND_TABS = /[\t\n\v\f\r\u0085\u2028\u2029]/g
const PARENTHESIZED = /\([^)]*\)/g
// Keycloak's set: < > & " $ % ! # ? § ; * ~ / \ | ^ = [ ] { } ( ), plus ASCII controls.
const KEYCLOAK_PROHIBITED = /[<>&"$%!#?§;*~/\\|^=[\]{}()\u0000-\u001F\u007F]/g

function cleanPersonName(name) {
  if (typeof name !== 'string') return ''
  let cleaned = name
    .replace(LINE_BREAKS_AND_TABS, ' ')
    .replace(PARENTHESIZED, ' ')
    .replace(KEYCLOAK_PROHIBITED, '')
    .replace(/\s+/g, ' ')
    .trim()
  if (cleaned.length > NAME_MAX_LENGTH) {
    cleaned = cleaned.slice(0, NAME_MAX_LENGTH)
    // Don't leave half of a surrogate pair at the cut.
    if (/[\uD800-\uDBFF]$/.test(cleaned)) cleaned = cleaned.slice(0, -1)
    cleaned = cleaned.trim()
  }
  return cleaned
}

function buildCreateUserPayload({ username, email, firstName, lastName }) {
  const payload = {
    username,
    email,
    enabled: true,
    emailVerified: true
  }
  const first = cleanPersonName(firstName)
  const last = cleanPersonName(lastName)
  if (first) payload.firstName = first
  if (last) payload.lastName = last
  return payload
}

const tokenState = {
  accessToken: null,
  expiresAt: 0
}
const TOKEN_REFRESH_BUFFER_MS = 30 * 1000

async function fetchToken() {
  const { baseUrl, realm } = parseAuthority(config.oauth.authority)
  const url = `${baseUrl}/realms/${encodeURIComponent(realm)}/protocol/openid-connect/token`
  const body = new URLSearchParams({
    grant_type: 'client_credentials',
    client_id: config.keycloak.adminClientId,
    client_secret: config.keycloak.adminClientSecret
  })

  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body
  })

  if (!res.ok) {
    const text = await safeReadBody(res)
    const error = new Error(`Failed to obtain Keycloak admin token (${res.status}): ${text}`)
    error.status = res.status
    error.body = text
    throw error
  }

  const json = await res.json()
  tokenState.accessToken = json.access_token
  tokenState.expiresAt = Date.now() + json.expires_in * 1000
  return tokenState.accessToken
}

async function ensureFreshToken() {
  if (!tokenState.accessToken || Date.now() >= tokenState.expiresAt - TOKEN_REFRESH_BUFFER_MS) {
    await retry(fetchToken, {
      retries: config.settings.dependencyRetries,
      factor: 1,
      minTimeout: 5 * 1000,
      maxTimeout: 5 * 1000
    })
  }
  return tokenState.accessToken
}

async function createUser({ username, email, firstName, lastName }) {
  const token = await ensureFreshToken()
  const { baseUrl, realm } = parseAuthority(config.oauth.authority)
  const url = `${baseUrl}/admin/realms/${encodeURIComponent(realm)}/users`
  const payload = buildCreateUserPayload({ username, email, firstName, lastName })

  const res = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`
    },
    body: JSON.stringify(payload)
  })

  if (!res.ok) {
    const text = await safeReadBody(res)
    const error = new Error(`Keycloak create-user failed (${res.status}): ${text}`)
    error.status = res.status
    error.body = text
    throw error
  }

  const location = res.headers.get('Location') || ''
  const keycloakUserId = location.split('/').pop()
  if (!keycloakUserId) {
    throw new Error('Keycloak create-user succeeded but no user id could be determined from the Location header')
  }
  return keycloakUserId
}

async function findUserByUsername(username) {
  const token = await ensureFreshToken()
  const { baseUrl, realm } = parseAuthority(config.oauth.authority)
  const url = `${baseUrl}/admin/realms/${encodeURIComponent(realm)}/users?username=${encodeURIComponent(username)}&exact=true`

  const res = await fetch(url, {
    method: 'GET',
    headers: { Authorization: `Bearer ${token}` }
  })

  if (!res.ok) {
    const text = await safeReadBody(res)
    const error = new Error(`Keycloak user lookup failed (${res.status}): ${text}`)
    error.status = res.status
    error.body = text
    throw error
  }

  const users = await res.json()
  // exact=true compares in Keycloak's own database, whose collation can be as
  // loose as ours. The result gets its password reset or its account deleted.
  return users.find(u => sameIdentifier(u.username, username)) ?? null
}

async function updateUsername({ oldUsername, newUsername }) {
  const existing = await findUserByUsername(oldUsername)
  if (!existing) {
    const error = new Error(`No Keycloak user found with username: ${oldUsername}`)
    error.status = 404
    throw error
  }

  const token = await ensureFreshToken()
  const { baseUrl, realm } = parseAuthority(config.oauth.authority)
  const url = `${baseUrl}/admin/realms/${encodeURIComponent(realm)}/users/${encodeURIComponent(existing.id)}`

  const res = await fetch(url, {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`
    },
    body: JSON.stringify({ username: newUsername, email: newUsername })
  })

  if (!res.ok) {
    const text = await safeReadBody(res)
    const error = new Error(`Keycloak update-username failed (${res.status}): ${text}`)
    error.status = res.status
    error.body = text
    throw error
  }
}

async function deleteUser({ username }) {
  const existing = await findUserByUsername(username)
  if (!existing) {
    // Nothing to delete — treat as already-deleted, not an error.
    return
  }

  const token = await ensureFreshToken()
  const { baseUrl, realm } = parseAuthority(config.oauth.authority)
  const url = `${baseUrl}/admin/realms/${encodeURIComponent(realm)}/users/${encodeURIComponent(existing.id)}`

  const res = await fetch(url, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${token}` }
  })

  if (!res.ok) {
    const text = await safeReadBody(res)
    const error = new Error(`Keycloak delete-user failed (${res.status}): ${text}`)
    error.status = res.status
    error.body = text
    throw error
  }
}

function buildResetPasswordPayload(password) {
  // temporary: true triggers Keycloak's UPDATE_PASSWORD required action on
  // the user's next login.
  return { type: 'password', value: password, temporary: true }
}

async function setTemporaryPassword({ id, username, password }) {
  let userId = id
  if (!userId) {
    const existing = await findUserByUsername(username)
    if (!existing) {
      const error = new Error(`No Keycloak user found with username: ${username}`)
      error.status = 404
      throw error
    }
    userId = existing.id
  }

  const token = await ensureFreshToken()
  const { baseUrl, realm } = parseAuthority(config.oauth.authority)
  const url = `${baseUrl}/admin/realms/${encodeURIComponent(realm)}/users/${encodeURIComponent(userId)}/reset-password`

  const res = await fetch(url, {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`
    },
    body: JSON.stringify(buildResetPasswordPayload(password))
  })

  if (!res.ok) {
    const text = await safeReadBody(res)
    const error = new Error(`Keycloak reset-password failed (${res.status}): ${text}`)
    error.status = res.status
    error.body = text
    throw error
  }
}

module.exports = {
  parseAuthority,
  buildCreateUserPayload,
  buildResetPasswordPayload,
  ensureFreshToken,
  createUser,
  findUserByUsername,
  updateUsername,
  deleteUser,
  setTemporaryPassword
}
