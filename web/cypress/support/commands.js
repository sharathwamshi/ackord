import admin from '../fixtures/admin.json'

Cypress.Commands.add('loginAsAdmin', () => {
  cy.session('e2e-admin', () => {
    cy.request({
      method: 'POST',
      url: '/api/auth/register-org',
      body: admin,
      failOnStatusCode: false,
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
  })
  cy.visit('/app')
  cy.get('.shell').should('be.visible')
})

Cypress.Commands.add('createTestMember', (suffix = Date.now()) => {
  const member = {
    name: 'E2E Member',
    email: `member-${suffix}@ackord.test`,
    role: 'member',
    title: 'Test member',
  }
  return cy.window().then((window) => cy.request({
    method: 'POST',
    url: '/api/admin/users',
    headers: { Authorization: `Bearer ${window.localStorage.getItem('ackord.token')}` },
    body: member,
  })).its('body')
})
