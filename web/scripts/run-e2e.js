import { spawn } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { request } from 'node:http'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { findAvailablePort } from './e2e-ports.js'

const webDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const repoDir = path.resolve(webDir, '..')
const tempDir = mkdtempSync(path.join(tmpdir(), 'ackord-cypress-'))
const dbPath = path.join(tempDir, 'ackord.db').replace(/\\/g, '/')
const children = []
let shuttingDown = false
const startupErrors = []

function start(command, args, options) {
  const child = spawn(command, args, { stdio: 'inherit', ...options })
  children.push(child)
  child.on('error', (error) => {
    startupErrors.push(error)
    console.error(`Could not start ${command}: ${error.message}`)
  })
  return child
}

function checkUrl(url) {
  return new Promise((resolve) => {
    const req = request(url, { timeout: 1000 }, (res) => {
      res.resume()
      resolve(res.statusCode >= 200 && res.statusCode < 400)
    })
    req.on('error', () => resolve(false))
    req.on('timeout', () => {
      req.destroy()
      resolve(false)
    })
    req.end()
  })
}

async function waitFor(url, label, timeout = 60000) {
  const until = Date.now() + timeout
  while (Date.now() < until) {
    if (shuttingDown) throw new Error('E2E startup interrupted.')
    if (startupErrors.length) throw startupErrors[0]
    if (await checkUrl(url)) {
      console.log(`${label} ready at ${url}`)
      return
    }
    if (children.some((child) => child.exitCode !== null)) {
      throw new Error(`${label} stopped before becoming ready. Check the startup logs above.`)
    }
    await new Promise((resolve) => setTimeout(resolve, 500))
  }
  throw new Error(`${label} did not become ready within ${timeout / 1000} seconds.`)
}

function terminateProcess(child) {
  if (!child || child.exitCode !== null) return
  if (process.platform === 'win32' && child.pid) {
    spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' })
  } else {
    child.kill('SIGTERM')
  }
}

async function stopChildren() {
  const active = children.filter((child) => child.exitCode === null)
  for (const child of children) {
    terminateProcess(child)
  }
  await Promise.race([
    Promise.all(active.map((child) => new Promise((resolve) => child.once('exit', resolve)))),
    new Promise((resolve) => setTimeout(resolve, 4000)),
  ])
}

async function main() {
  const cypressArgs = process.argv.slice(2)
  const serviceOnly = cypressArgs[0] === 'serve'
  if (serviceOnly) cypressArgs.shift()
  const mode = cypressArgs[0] === 'open' ? cypressArgs.shift() : 'run'
  const python = process.env.PYTHON || (process.platform === 'win32' ? 'python' : 'python3')
  const apiPort = Number(process.env.PORT) || await findAvailablePort(5000)
  const webPort = Number(process.env.VITE_PORT) || await findAvailablePort(5173)
  const apiUrl = `http://127.0.0.1:${apiPort}`
  const webUrl = `http://127.0.0.1:${webPort}`
  const ephemeralSecret = process.env.SECRET_KEY || randomBytes(32).toString('hex')
  const adminEmail = process.env.CYPRESS_ADMIN_EMAIL || `cypress-admin-${randomBytes(4).toString('hex')}@example.test`
  const adminPassword = process.env.CYPRESS_ADMIN_PASSWORD || `E2E-${randomBytes(12).toString('base64url')}!1`
  start(python, ['run.py'], {
    cwd: path.join(repoDir, 'backend'),
    env: {
      ...process.env,
      DATABASE_URL: `sqlite:///${dbPath}`,
      UPLOAD_DIR: path.join(tempDir, 'uploads'),
      PUBLIC_WEB_URL: webUrl,
      SECRET_KEY: ephemeralSecret,
      PORT: String(apiPort),
    },
  })
  start(process.execPath, [
    path.join(webDir, 'node_modules', 'vite', 'bin', 'vite.js'),
    '--host',
    '127.0.0.1',
  ], {
    cwd: webDir,
    env: { ...process.env, API_PORT: String(apiPort), VITE_PORT: String(webPort) },
  })

  await Promise.all([
    waitFor(`${apiUrl}/api/health`, 'Flask API'),
    waitFor(webUrl, 'Vite frontend'),
  ])

  if (serviceOnly) {
    console.log('E2E services are running. Stop this process to shut them down.')
    await new Promise((resolve) => {
      process.once('SIGINT', resolve)
      process.once('SIGTERM', resolve)
    })
    return
  }

  const cypressBin = path.join(webDir, 'node_modules', 'cypress', 'bin', 'cypress')
  const cypress = start(process.execPath, [cypressBin, mode, ...cypressArgs], {
    cwd: webDir,
    env: {
      ...process.env,
      ACKORD_E2E_MANAGED: '1',
      ACKORD_API_BASE_URL: apiUrl,
      ACKORD_WEB_BASE_URL: webUrl,
      CYPRESS_baseUrl: webUrl,
      CYPRESS_ADMIN_EMAIL: adminEmail,
      CYPRESS_ADMIN_PASSWORD: adminPassword,
    },
  })
  const exitCode = await new Promise((resolve, reject) => {
    cypress.once('error', reject)
    cypress.once('exit', (code, signal) => {
      if (signal) reject(new Error(`Cypress stopped by ${signal}.`))
      else resolve(code ?? 1)
    })
  })
  process.exitCode = exitCode
}

process.on('SIGINT', () => { shuttingDown = true; void stopChildren() })
process.on('SIGTERM', () => { shuttingDown = true; void stopChildren() })

try {
  await main()
} catch (error) {
  console.error(error.message)
  process.exitCode = 1
} finally {
  shuttingDown = true
  await stopChildren()
  rmSync(tempDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
}
