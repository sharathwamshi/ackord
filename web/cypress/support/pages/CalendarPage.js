class CalendarPage {
  openNewMeeting() {
    cy.contains('button', 'New meeting').click()
  }

  enterTitle(title) {
    cy.get('[role="dialog"]').within(() => {
      cy.contains('label', 'Title').find('input').type(title)
    })
  }

  submitMeeting() {
    cy.get('[role="dialog"]').within(() => cy.contains('button', 'Send invite').click())
  }
}

export default CalendarPage
