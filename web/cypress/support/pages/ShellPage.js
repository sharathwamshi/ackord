class ShellPage {
  visit(path) {
    cy.visit(path)
  }

  open(label) {
    cy.contains('nav a', label).click()
  }

  expectPage(title) {
    cy.contains('h2', title).should('be.visible')
  }

  signOut() {
    cy.get('button[aria-label="Your profile and status"]').click()
    cy.contains('button', 'Sign out').click()
  }
}

export default ShellPage
