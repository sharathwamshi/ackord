import { spawn } from 'node:child_process'
import { request } from 'node:http'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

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
      resolve(res.statusCode >= 200 && res.statusCode < 500)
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

async function stopChildren() {
  const active = children.filter((child) => child.exitCode === null)
  for (const child of children) {
    if (child.exitCode === null) child.kill()
  }
  await Promise.race([
    Promise.all(active.map((child) => new Promise((resolve) => child.once('exit', resolve)))),
    new Promise((resolve) => setTimeout(resolve, 3000)),
  ])
}

async function main() {
  const python = process.env.PYTHON || (process.platform === 'win32' ? 'python' : 'python3')
  const backend = start(python, ['run.py'], {
    cwd: path.join(repoDir, 'backend'),
    env: {
      ...process.env,
      DATABASE_URL: `sqlite:///${dbPath}`,
      UPLOAD_DIR: path.join(tempDir, 'uploads'),
      PUBLIC_WEB_URL: 'http://127.0.0.1:5173',
      SECRET_KEY: 'ackord-cypress-isolated-test-secret',
      PORT: '5000',
    },
  })
  const vite = start(process.execPath, [
    path.join(webDir, 'node_modules', 'vite', 'bin', 'vite.js'),
    '--host',
    '127.0.0.1',
  ], { cwd: webDir, env: process.env })

  await Promise.all([
    waitFor('http://127.0.0.1:5000/api/health', 'Flask API'),
    waitFor('http://127.0.0.1:5173', 'Vite frontend'),
  ])

  const cypressBin = path.join(webDir, 'node_modules', 'cypress', 'bin', 'cypress')
  const cypress = start(process.execPath, [cypressBin, 'run', ...process.argv.slice(2)], {
    cwd: webDir,
    env: { ...process.env, CYPRESS_baseUrl: 'http://127.0.0.1:5173' },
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
  rmSync(tempDir, { recursive: true, force: true })
}
