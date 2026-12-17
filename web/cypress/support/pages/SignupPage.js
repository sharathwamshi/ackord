class SignupPage {
  visit() {
    cy.visit('/signup')
    cy.contains('h2', 'Create your organisation').should('be.visible')
  }

  fill({ org_name, name, email, password }) {
    cy.contains('label', 'Organisation name').find('input').type(org_name)
    cy.contains('label', 'Your full name').find('input').type(name)
    cy.contains('label', 'Work email').find('input').type(email)
    cy.contains('label', 'Password').find('input').type(password, { log: false })
  }

  submit() {
    cy.contains('button', 'Create organisation').click()
  }
}

export default SignupPage
