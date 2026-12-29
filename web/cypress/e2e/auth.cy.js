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

  it('keeps the login page usable on a mobile viewport', () => {
    cy.viewport(375, 812)
    cy.intercept('POST', '/api/auth/login', {
      statusCode: 401,
      body: { error: 'Email or password is incorrect.' },
    }).as('login')

    loginPage.visit()
    cy.get('.auth-side').should('not.be.visible')
    cy.get('.auth-card').should(($card) => {
      const bounds = $card[0].getBoundingClientRect()
      expect(bounds.left).to.be.at.least(0)
      expect(bounds.right).to.be.at.most(Cypress.config('viewportWidth'))
    })
    cy.get('input[type="email"]').should('be.visible')
    cy.get('input[type="password"]').should('be.visible')
    cy.contains('a', 'Create your organisation').should('be.visible')

    loginPage.fillEmail('mobile-user@ackord.test')
    loginPage.fillPassword('Invalid-Password-2026!')
    loginPage.submit()
    cy.wait('@login')
    loginPage.expectError('Email or password is incorrect.')
    cy.document().its('documentElement.scrollWidth')
      .should('be.at.most', Cypress.config('viewportWidth'))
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

  it('rejects malformed login input and duplicate organisation signup', () => {
    cy.intercept('POST', '/api/auth/login').as('login')
    loginPage.visit()
    cy.get('input[type="email"]').type('not-an-email')
    loginPage.fillPassword('Valid-Password-2026!')
    loginPage.submit()
    cy.get('@login.all').should('have.length', 0)
    cy.get('input[type="email"]').then(($input) => {
      expect($input[0].validity.typeMismatch).to.eq(true)
    })

    cy.intercept('POST', '/api/auth/register-org', {
      statusCode: 400,
      body: { error: 'An account with this email already exists.' },
    }).as('registerDuplicate')
    signupPage.visit()
    signupPage.fill({
      org_name: 'Duplicate Org',
      name: 'Duplicate User',
      email: 'duplicate@ackord.test',
      password: 'Valid-Password-2026!',
    })
    signupPage.submit()
    cy.wait('@registerDuplicate').its('response.statusCode').should('eq', 400)
    cy.contains('.form-error', 'already exists').should('be.visible')
  })

  it('requests a password reset and validates reset password matching', () => {
    cy.clearLocalStorage()
    cy.intercept('POST', '/api/auth/forgot-password', {
      statusCode: 200,
      body: { message: 'If that email is registered, a reset link has been sent.' },
    }).as('forgotPassword')
    cy.visit('/forgot-password')
    cy.contains('button', 'Send reset link').click()
    cy.get('@forgotPassword.all').should('have.length', 0)
    cy.get('input[type="email"]').type('unknown@ackord.test')
    cy.contains('button', 'Send reset link').click()
    cy.wait('@forgotPassword')
    cy.contains('.form-success', 'If that email is registered').should('be.visible')

    cy.intercept('POST', '/api/auth/reset-password', {
      statusCode: 400,
      body: { error: 'This reset link is invalid or has expired.' },
    }).as('resetPassword')
    cy.visit('/reset-password/expired-e2e-token')
    cy.contains('label', 'New password').find('input').type('Valid-Password-2026!', { log: false })
    cy.contains('label', 'Confirm password').find('input').type('Different-Password-2026!', { log: false })
    cy.contains('button', 'Reset password').click()
    cy.contains('.form-error', 'Passwords do not match.').should('be.visible')
    cy.get('@resetPassword.all').should('have.length', 0)

    cy.contains('label', 'Confirm password').find('input').clear().type('Valid-Password-2026!', { log: false })
    cy.contains('button', 'Reset password').click()
    cy.wait('@resetPassword').its('response.statusCode').should('eq', 400)
    cy.contains('.form-error', 'expired').should('be.visible')
  })

  it('redirects protected routes to sign in and rejects invalid invites', () => {
    cy.visit('/app/teams')
    cy.location('pathname').should('eq', '/login')
    cy.contains('h2', 'Sign in').should('be.visible')

    cy.visit('/invite/invalid-e2e-token')
    cy.contains('.form-error', 'This invite link is invalid or has expired.').should('be.visible')
  })
})
