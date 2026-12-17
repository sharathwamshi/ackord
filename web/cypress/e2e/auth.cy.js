import LoginPage from '../support/pages/LoginPage'
import SignupPage from '../support/pages/SignupPage'
import ShellPage from '../support/pages/ShellPage'

describe('Authentication and access control', () => {
  const loginPage = new LoginPage()
  const signupPage = new SignupPage()
  const shellPage = new ShellPage()

  it('creates an organisation, persists the session, signs out and signs back in', () => {
    const user = {
      org_name: `E2E Org ${Date.now()}`,
      name: 'E2E Signup User',
      email: `signup-${Date.now()}@ackord.test`,
      password: 'E2E-Signup-Password-2026!',
    }

    cy.intercept('POST', '/api/auth/register-org').as('registerOrg')
    signupPage.visit()
    signupPage.fill(user)
    signupPage.submit()
    cy.wait('@registerOrg').its('response.statusCode').should('eq', 200)
    cy.location('pathname').should('eq', '/app/activity')
    cy.contains('h2', 'Activity').should('be.visible')
    cy.window().its('localStorage').invoke('getItem', 'ackord.token').should('be.a', 'string')

    cy.reload()
    cy.contains('h2', 'Activity').should('be.visible')
    shellPage.signOut()
    cy.location('pathname').should('eq', '/login')

    loginPage.fillEmail(user.email)
    loginPage.fillPassword(user.password)
    loginPage.submit()
    cy.location('pathname').should('eq', '/app/activity')
    cy.contains('h2', 'Activity').should('be.visible')
  })

  it('rejects invalid credentials with a clear error', () => {
    cy.intercept('POST', '/api/auth/login').as('login')
    loginPage.visit()
    loginPage.fillEmail(`missing-${Date.now()}@ackord.test`)
    loginPage.fillPassword('NotThePassword123!')
    loginPage.submit()

    cy.wait('@login').then(({ response }) => {
      expect(response.statusCode).to.eq(401)
      expect(response.body.error).to.eq('Email or password is incorrect.')
    })
    loginPage.expectError('Email or password is incorrect.')
  })

  it('enforces signup email and password constraints in the browser', () => {
    signupPage.visit()
    cy.contains('label', 'Organisation name').find('input').type('Validation Org')
    cy.contains('label', 'Your full name').find('input').type('Validation User')
    cy.contains('label', 'Work email').find('input').type('not-an-email')
    cy.contains('label', 'Password').find('input').type('short', { log: false })

    cy.get('input[type="email"]').then(($input) => {
      expect($input[0].validity.typeMismatch).to.eq(true)
    })
    cy.get('input[type="password"]').then(($input) => {
      expect($input[0].minLength).to.eq(8)
      expect($input[0].value.length).to.be.lessThan($input[0].minLength)
    })
  })

  it('redirects protected routes to sign in and rejects invalid invites', () => {
    cy.visit('/app/teams')
    cy.location('pathname').should('eq', '/login')
    cy.contains('h2', 'Sign in').should('be.visible')

    cy.visit('/invite/invalid-e2e-token')
    cy.contains('.form-error', 'This invite link is invalid or has expired.').should('be.visible')
  })
})
