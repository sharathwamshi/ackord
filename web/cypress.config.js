import { defineConfig } from 'cypress'

export default defineConfig({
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
      runMode: 0,
      openMode: 0,
    },
    setupNodeEvents() {},
  },
})
