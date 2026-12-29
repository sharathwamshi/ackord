import adminMeta from '../fixtures/admin.json'

function getAdminCredentials() {
  return cy.env(['ADMIN_EMAIL', 'ADMIN_PASSWORD']).then(({ ADMIN_EMAIL, ADMIN_PASSWORD }) => {
    if (!ADMIN_EMAIL || !ADMIN_PASSWORD) {
      throw new Error('Missing ADMIN_EMAIL or ADMIN_PASSWORD environment configuration for Cypress.')
    }
    return {
      ...adminMeta,
      email: ADMIN_EMAIL,
      password: ADMIN_PASSWORD,
    }
  })
}

function validateSession() {
  cy.window({ log: false }).then((win) => {
    const token = win.localStorage.getItem('ackord.token')
    expect(token, 'cached auth token').to.be.a('string').and.not.be.empty
    return cy.request({
      url: '/api/auth/me',
      headers: { Authorization: `Bearer ${token}` },
      log: false,
    }).its('status').should('eq', 200)
  })
}

Cypress.Commands.add('loginAsAdmin', () => {
  cy.session('e2e-admin', () => {
    getAdminCredentials().then((admin) => {
      cy.request({
        method: 'POST',
        url: '/api/auth/register-org',
        body: admin,
        failOnStatusCode: false,
        log: false,
      }).then((response) => {
        if (response.status !== 200 &&
            (response.status !== 400 || !String(response.body.error).includes('already exists'))) {
          throw new Error(`Could not provision E2E administrator (HTTP ${response.status}).`)
        }
      })
      cy.visit('/login')
      cy.get('input[type="email"]').type(admin.email)
      cy.get('input[type="password"]').type(admin.password, { log: false })
      cy.contains('button', 'Sign in').click()
      cy.location('pathname').should('eq', '/app/activity')
    })
  }, {
    validate: validateSession,
  })
  cy.visit('/app')
  cy.get('.shell').should('be.visible')
})

Cypress.Commands.add('loginAs', (email, password) => {
  cy.session(['e2e-user', email], () => {
    cy.visit('/login')
    cy.get('input[type="email"]').type(email)
    cy.get('input[type="password"]').type(password, { log: false })
    cy.contains('button', 'Sign in').click()
    cy.location('pathname').should('eq', '/app/activity')
  }, {
    validate: validateSession,
  })
  cy.visit('/app')
  cy.get('.shell').should('be.visible')
})

Cypress.Commands.add('createTestMember', (suffix = Date.now(), name = 'E2E Member') => {
  const member = {
    name,
    email: `member-${suffix}@ackord.test`,
    role: 'member',
    title: 'Test member',
  }
  return cy.window({ log: false }).then((window) => cy.request({
    method: 'POST',
    url: '/api/admin/users',
    headers: { Authorization: `Bearer ${window.localStorage.getItem('ackord.token')}` },
    body: member,
    log: false,
  })).its('body')
})

Cypress.Commands.add('clearSmtpConfig', () => {
  return cy.window({ log: false }).then((window) => {
    const token = window.localStorage.getItem('ackord.token')
    if (!token) return
    return cy.request({
      method: 'PATCH',
      url: '/api/admin/smtp',
      headers: { Authorization: `Bearer ${token}` },
      body: { host: '' },
      failOnStatusCode: false,
      log: false,
    })
  })
})
