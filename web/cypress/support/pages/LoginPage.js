class LoginPage {
  visit() {
    cy.visit('/login')
    cy.contains('h2', 'Sign in').should('be.visible')
  }

  fillEmail(email) {
    cy.get('input[type="email"]').clear().type(email)
  }

  fillPassword(password) {
    cy.get('input[type="password"]').clear().type(password, { log: false })
  }

  submit() {
    cy.contains('button', 'Sign in').click()
  }

  expectError(message) {
    cy.contains('.form-error', message).should('be.visible')
  }
}

export default LoginPage
