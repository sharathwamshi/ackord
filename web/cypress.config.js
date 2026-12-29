import { defineConfig } from 'cypress'
import { spawn } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { request } from 'node:http'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { findAvailablePort } from './scripts/e2e-ports.js'

const webDir = path.dirname(fileURLToPath(import.meta.url))
const e2eRunner = path.join(webDir, 'scripts', 'run-e2e.js')
const multiReporter = path.join(webDir, 'cypress', 'support', 'reporters', 'multi.cjs')
let servicesProcess

function isReady(url) {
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

async function ensureE2EServices(config) {
  if (process.env.ACKORD_E2E_MANAGED === '1') {
    return { ...config, baseUrl: process.env.ACKORD_WEB_BASE_URL || config.baseUrl }
  }

  const apiPort = Number(process.env.PORT || process.env.ACKORD_API_PORT || 5000)
  const webPort = Number(process.env.VITE_PORT || 5173)
  let apiUrl = process.env.ACKORD_API_BASE_URL || `http://127.0.0.1:${apiPort}`
  let webUrl = process.env.CYPRESS_baseUrl || config.baseUrl || `http://127.0.0.1:${webPort}`
  let endpoints = [`${apiUrl}/api/health`, webUrl]
  const ready = await Promise.all(endpoints.map(isReady))
  if (ready.every(Boolean)) return { ...config, baseUrl: webUrl }

  const serviceApiPort = await findAvailablePort(apiPort)
  const serviceWebPort = await findAvailablePort(webPort)
  apiUrl = `http://127.0.0.1:${serviceApiPort}`
  webUrl = `http://127.0.0.1:${serviceWebPort}`
  endpoints = [`${apiUrl}/api/health`, webUrl]
  servicesProcess = spawn(process.execPath, [e2eRunner, 'serve'], {
    cwd: webDir,
    stdio: 'inherit',
    env: {
      ...process.env,
      PORT: String(serviceApiPort),
      API_PORT: String(serviceApiPort),
      VITE_PORT: String(serviceWebPort),
    },
  })
  let startupError
  servicesProcess.once('error', (error) => {
    startupError = error
  })
  process.once('disconnect', stopE2EServices)
  process.once('SIGINT', stopE2EServices)
  process.once('SIGTERM', stopE2EServices)

  const deadline = Date.now() + 60000
  while (Date.now() < deadline) {
    if (startupError) {
      throw new Error(`Could not start E2E services: ${startupError.message}`)
    }
    if (servicesProcess.exitCode !== null || servicesProcess.signalCode !== null) {
      throw new Error('E2E services stopped before becoming ready. Check the startup logs.')
    }
    const endpointsReady = await Promise.all(endpoints.map(isReady))
    if (endpointsReady.every(Boolean)) {
      console.info('E2E services started automatically for Cypress.')
      return { ...config, baseUrl: webUrl }
    }
    await new Promise((resolve) => setTimeout(resolve, 500))
  }

  stopE2EServices()
  throw new Error('E2E services did not become ready within 60 seconds.')
}

function stopE2EServices() {
  if (!servicesProcess || servicesProcess.exitCode !== null) return
  if (process.platform === 'win32' && servicesProcess.pid) {
    spawn('taskkill', ['/pid', String(servicesProcess.pid), '/T', '/F'], { stdio: 'ignore' })
  } else {
    servicesProcess.kill('SIGTERM')
  }
}

export default defineConfig({
  reporter: multiReporter,
  reporterOptions: {
    junit: {
      mochaFile: 'cypress/reports/junit/results-[hash].xml',
      toConsole: false,
    },
    mochawesome: {
      reportDir: 'cypress/reports/html',
      overwrite: false,
      html: true,
      json: true,
      charts: true,
      embeddedScreenshots: true,
      inlineAssets: true,
    },
  },
  env: {
    ADMIN_EMAIL: process.env.CYPRESS_ADMIN_EMAIL || `cypress-admin-${randomBytes(4).toString('hex')}@example.test`,
    ADMIN_PASSWORD: process.env.CYPRESS_ADMIN_PASSWORD || `E2E-${randomBytes(12).toString('base64url')}!1`,
  },
  e2e: {
    baseUrl: 'http://127.0.0.1:5173',
    specPattern: 'cypress/e2e/**/*.cy.js',
    supportFile: 'cypress/support/e2e.js',
    fixturesFolder: 'cypress/fixtures',
    defaultCommandTimeout: 8000,
    requestTimeout: 10000,
    responseTimeout: 20000,
    pageLoadTimeout: 30000,
    viewportWidth: 1440,
    viewportHeight: 1000,
    screenshotOnRunFailure: true,
    video: true,
    retries: {
      runMode: 1,
      openMode: 0,
    },
    async setupNodeEvents(on, config) {
      const resolvedConfig = await ensureE2EServices(config)
      on('after:run', stopE2EServices)
      return resolvedConfig
    },
  },
})
