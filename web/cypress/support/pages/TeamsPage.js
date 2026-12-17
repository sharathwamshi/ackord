class TeamsPage {
  openCreateMenu() {
    cy.get('button[title="Join or create a team"]').click()
    cy.contains('button', 'Create a team').click()
  }

  createTeam(name, description = '') {
    cy.get('[role="dialog"]').within(() => {
      cy.contains('label', 'Team name').find('input').type(name)
      if (description) cy.contains('label', 'Description (optional)').find('textarea').type(description)
      cy.contains('button', 'Next').click()
      cy.contains('button', 'Skip and create').click()
    })
  }

  expectTeam(name) {
    cy.contains('b', name).should('be.visible')
  }
}

export default TeamsPage
