// Orchestrator for the Village Green black-box API test suite.
//
//   node run.js                  full run: MySQL up -> mockOidc -> API -> seed -> tests -> teardown
//   node run.js --keep           same, but leave the MySQL container up for fast re-runs
//   node run.js --appdata [out]  NO tests: boot + seed, export /op/appdata to a JSONL
//                                file (default test-fixtures.appdata.jsonl), tear down. The file can
//                                be imported into a dev instance to click around the
//                                canonical fixtures, and re-imported to reset them.
//
// Nothing in production code is modified; the real `node index.js` server is run
// against a throwaway MySQL schema and the existing test/utils/mockOidc.js.
//
// NOTE: modules that depend on installed packages (mysql2, seed.js) are imported
// DYNAMICALLY, after ensureDeps() installs them — static imports would resolve
// before any code runs and fail on a fresh checkout.
import { spawn, execFileSync } from 'node:child_process'
import { existsSync, createWriteStream, readFileSync } from 'node:fs'
import fs from 'node:fs/promises'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { config } from './setup/env.js'
import { buildTokens } from './setup/tokens.js'

const KEEP = process.argv.includes('--keep')
// Black-box coverage: instrument the API child via NODE_V8_COVERAGE, then turn its
// V8 profiles into a report with c8. (The tests themselves don't load API code.)
const COVERAGE = process.argv.includes('--coverage')
// Seed-and-export mode: skip the tests, write the canonical fixtures as an
// appdata JSONL file. Optional non-flag arg after --appdata overrides the path.
const APPDATA = process.argv.includes('--appdata')
const appdataOut = (() => {
  const next = process.argv[process.argv.indexOf('--appdata') + 1]
  return APPDATA && next && !next.startsWith('-')
    ? path.resolve(next)
    : path.join(config.paths.apiTestDir, 'test-fixtures.appdata.jsonl')
})()
const coverageDir = path.join(config.paths.apiTestDir, '.coverage')     // report output
const coverageTmp = path.join(config.paths.apiTestDir, '.coverage-tmp') // raw V8 profiles
const sleep = (ms) => new Promise(r => setTimeout(r, ms))

function log (msg) { process.stdout.write(`\x1b[36m[run]\x1b[0m ${msg}\n`) }
function compose (...args) {
  execFileSync('docker', ['compose', '-f', config.paths.composeFile, ...args], { stdio: 'inherit' })
}

function ensureDeps () {
  // Install when node_modules is missing OR a declared dep isn't present in it
  // (catches a dep added to package.json after an earlier run already installed).
  const depsMissing = (dir) => {
    const nm = path.join(dir, 'node_modules')
    if (!existsSync(nm)) return true
    const pkgPath = path.join(dir, 'package.json')
    if (!existsSync(pkgPath)) return false
    const pkg = JSON.parse(readFileSync(pkgPath, 'utf8'))
    return Object.keys({ ...pkg.dependencies, ...pkg.devDependencies })
      .some(name => !existsSync(path.join(nm, ...name.split('/'))))
  }
  for (const dir of [config.apiSourceDir, path.dirname(config.mockOidcPath), config.paths.apiTestDir]) {
    if (depsMissing(dir)) {
      log(`installing deps in ${path.relative(config.repoRoot, dir) || '.'} ...`)
      execFileSync('npm', ['install', '--no-audit', '--no-fund'], { cwd: dir, stdio: 'inherit' })
    }
  }
}

async function assertPortsFree () {
  // Fail with a message that names the override, rather than letting the OIDC
  // server or the API child die on a bare EADDRINUSE mid-startup.
  const { createServer } = await import('node:net')
  const free = (port) => new Promise((resolve) => {
    const srv = createServer()
    srv.once('error', () => resolve(false))
    srv.once('listening', () => srv.close(() => resolve(true)))
    srv.listen(port, config.api.host)
  })
  for (const [port, evar] of [[config.api.port, 'VG_TEST_API_PORT'], [config.oidc.port, 'VG_TEST_OIDC_PORT']]) {
    if (!await free(port)) {
      throw new Error(
        `port ${port} is already in use — set ${evar} to a free port below 32768 ` +
        '(the ephemeral range starts there; see setup/env.js).',
      )
    }
  }
}

async function waitForMysql (mysql) {
  for (let i = 0; i < 60; i++) {
    try {
      const c = await mysql.createConnection({
        host: config.db.host, port: config.db.port,
        allowPublicKeyRetrieval: true, // local DB without TLS
        user: config.db.user, password: config.db.password, database: config.db.schema,
      })
      await c.end()
      return
    } catch {
      await sleep(1000)
    }
  }
  throw new Error('MySQL did not become ready in time')
}

function startApi () {
  const env = {
    ...process.env,
    VG_DB_HOST: config.db.host,
    VG_DB_PORT: String(config.db.port),
    VG_DB_SCHEMA: config.db.schema,
    VG_DB_USER: config.db.user,
    VG_DB_PASSWORD: config.db.password,
    VG_OIDC_PROVIDER: config.oidc.issuer,
    // Enforce the aud claim (jwt.verify {audience}); tokens.js mints matching
    // tokens plus wrong/missing-aud specials that assert the rejection path.
    VG_JWT_AUD_VALUE: config.oidc.audience,
    VG_API_PORT: String(config.api.port),
    VG_API_ADDRESS: config.api.host,
    VG_DEV_RESPONSE_VALIDATION: 'logOnly',
    VG_CLIENT_DISABLED: 'true',
    // Exercise the appdata endpoints even though seeding is direct SQL. The
    // "experimental" label deters ops reliance; it's mature enough for testing.
    VG_EXPERIMENTAL_APPDATA: 'true',
    // MySQL and mockOidc are already up before the API starts, so boot-time
    // dependency waits never need the 24x5s default. Keeping this small also
    // caps the stall when a handler hits the (absent) Keycloak admin API —
    // e.g. deleteUser — at ~10s instead of 2 minutes per request.
    VG_DEPENDENCY_RETRIES: '2',
    // The change feed's settle floor would make every feed test wait 5s;
    // tests stand in for "too young" with a future createdAt instead.
    ...(COVERAGE ? { NODE_V8_COVERAGE: coverageTmp } : {}),
  }
  const child = spawn('node', ['index.js'], { cwd: config.apiSourceDir, env })
  // Route the (very chatty) API logs to a file so the test reporter output stays
  // readable. Surfaced only if the API fails to come up. See config.paths.apiLog.
  const out = createWriteStream(config.paths.apiLog)
  child.stdout.pipe(out)
  child.stderr.pipe(out)
  child.logDone = new Promise((resolve) => out.on('close', resolve))
  child.exited = false
  child.on('exit', (code) => { child.exited = true; child.exitCode_ = code })
  return child
}

async function waitForApiReady (apiChild) {
  // /api/op/definition is public AND gated by the 503 state check, so it returns
  // 503 until the app is `available`, then 200 — a perfect unauthenticated probe.
  const url = `${config.api.baseUrl}/api/op/definition`
  const fail = async (why) => {
    let tail = ''
    try { tail = (await fs.readFile(config.paths.apiLog, 'utf8')).split('\n').slice(-25).join('\n') } catch { /* ignore */ }
    throw new Error(`${why}\n--- last API log lines (${config.paths.apiLog}) ---\n${tail}`)
  }
  for (let i = 0; i < 90; i++) {
    if (apiChild.exited) return fail(`API exited during startup (code ${apiChild.exitCode_})`)
    try {
      const res = await fetch(url)
      if (res.status === 200) return
    } catch { /* not listening yet */ }
    await sleep(1000)
  }
  return fail('API did not reach `available` state in time')
}

async function stopApi (apiChild) {
  if (!apiChild || apiChild.exited) return
  apiChild.kill('SIGTERM')
  // Wait for a clean exit (the API's signal handler calls process.exit, which
  // flushes NODE_V8_COVERAGE). Only SIGKILL as a last resort.
  for (let i = 0; i < 25 && !apiChild.exited; i++) await sleep(200)
  if (!apiChild.exited) apiChild.kill('SIGKILL')
}

async function prepCoverage () {
  await fs.rm(coverageTmp, { recursive: true, force: true })
  await fs.mkdir(coverageTmp, { recursive: true })
}

function generateCoverage () {
  // The API child wrote V8 profiles to coverageTmp on exit; report on api/source.
  const c8 = path.join(config.paths.apiTestDir, 'node_modules', '.bin', 'c8')
  try {
    execFileSync(c8, [
      'report',
      '--temp-directory', coverageTmp,
      '--reporter', 'text',
      '--reporter', 'html',
      '--report-dir', coverageDir,
      '--include', 'api/source/**',
      '--exclude', 'api/source/node_modules/**',
    ], { cwd: config.repoRoot, stdio: 'inherit' })
    log(`coverage (api/source) — HTML: ${path.relative(config.repoRoot, path.join(coverageDir, 'index.html'))}`)
  } catch (e) {
    log(`coverage report failed: ${e.message}`)
  }
}

async function checkResponseValidation () {
  // Local mirror of the CI response-validation job (.github/workflows/
  // api-tests.yml): the API runs with VG_DEV_RESPONSE_VALIDATION=logOnly,
  // which logs OAS-violating responses but still serves them — so schema
  // drift never fails a test directly. Any responseValidation entry in the
  // API log fails the run, the same way CI fails it after the fact.
  let raw
  try { raw = await fs.readFile(config.paths.apiLog, 'utf8') } catch { return 0 }
  const violations = raw.split('\n').filter(l => l.startsWith('{')).flatMap(l => {
    try {
      const entry = JSON.parse(l)
      return entry.type === 'responseValidation' ? [entry] : []
    } catch { return [] }
  })
  for (const v of violations) {
    log(`\x1b[31mresponseValidation:\x1b[0m ${v.data?.request?.method} ${v.data?.request?.url} ` +
      JSON.stringify(v.data?.error?.errors))
  }
  if (violations.length) {
    log(`\x1b[31m${violations.length} response(s) violated the served OAS\x1b[0m — failing the run (details: ${path.relative(config.repoRoot, config.paths.apiLog)})`)
  }
  return violations.length
}

function runTests () {
  return new Promise((resolve) => {
    // spec -> console (live, human-readable); tap -> file (readable + parseable,
    // easy to share/inspect after the run). Reporters pair with destinations in order.
    const child = spawn('node', [
      '--test', '--test-concurrency=1',
      '--test-reporter=spec', '--test-reporter-destination=stdout',
      '--test-reporter=tap', `--test-reporter-destination=${config.paths.testReport}`,
      'tests/**/*.test.js', // endpoint tests live under tests/<topic>/; harness dirs are siblings
    ], {
      cwd: config.paths.apiTestDir,
      env: { ...process.env },
      stdio: 'inherit',
    })
    child.on('exit', (code) => {
      log(`test report (TAP): ${path.relative(config.repoRoot, config.paths.testReport)}`)
      resolve(code ?? 1)
    })
  })
}

async function main () {
  let apiChild, oidc, exitCode = 1
  try {
    ensureDeps()
    await assertPortsFree()

    // Safe to load now that deps are installed.
    const { default: mysql } = await import('mysql2/promise')
    const { seed } = await import('./setup/seed.js')

    log('starting MySQL (docker compose up -d) ...')
    compose('up', '-d')
    await waitForMysql(mysql)
    log('MySQL ready.')

    const { default: MockOidc } = await import(pathToFileURL(config.mockOidcPath).href)
    oidc = new MockOidc()
    await oidc.start({ port: config.oidc.port })
    log(`mockOidc listening on ${config.oidc.issuer}`)

    if (COVERAGE) await prepCoverage()

    log('starting API (node index.js) ...')
    apiChild = startApi()
    await waitForApiReady(apiChild)
    log('API is available.')

    log('seeding fixtures ...')
    await seed()

    if (APPDATA) {
      // Export the just-seeded canonical state and stop — no tests touch it.
      // NOTE: the file contains user_data rows for the canonical test users;
      // importing it into a dev instance truncates + replaces every table in
      // the file (your own user row included — it's re-created on next login,
      // and admin access rides on token privileges, not DB rows).
      log('exporting appdata ...')
      const { exportAppData, parseAppData } = await import('./lib/appdata.js')
      const jsonl = await exportAppData(buildTokens(oidc).users.admin)
      await fs.writeFile(appdataOut, jsonl)
      const { summary } = parseAppData(jsonl)
      log(`appdata written: ${path.relative(process.cwd(), appdataOut)} ` +
        `(${summary.tables.length} tables, ${summary.totalRows} rows)`)
      exitCode = 0
    } else {
      log('minting tokens ...')
      await fs.writeFile(config.paths.tokensFile, JSON.stringify(buildTokens(oidc), null, 2))

      // Capture the OAS definition the API actually serves (public endpoint,
      // already used as the readiness probe) for the operationId-driven request
      // helper (lib/ops.js) — same source the Vue client builds its API layer from.
      log('capturing OAS definition ...')
      const definition = await (await fetch(`${config.api.baseUrl}/api/op/definition`)).json()
      await fs.writeFile(config.paths.definitionFile, JSON.stringify(definition))

      log('running tests ...\n')
      exitCode = await runTests()

      // Stop the API and wait for its log to flush before scanning it for
      // response-validation violations (stopApi in the finally is a no-op then).
      await stopApi(apiChild)
      await Promise.race([apiChild.logDone, sleep(2000)])
      if (await checkResponseValidation() > 0) exitCode = exitCode || 1
    }
  } catch (e) {
    log(`\x1b[31mERROR:\x1b[0m ${e.message}`)
    exitCode = 1
  } finally {
    log('\ntearing down ...')
    await stopApi(apiChild)
    if (COVERAGE) generateCoverage()
    if (oidc) { try { await oidc.stop() } catch { /* ignore */ } }
    try {
      if (KEEP) log('--keep: leaving MySQL container running.')
      else compose('down', '-v')
    } catch (e) { log(`teardown warning: ${e.message}`) }
  }
  process.exit(exitCode)
}

main()
