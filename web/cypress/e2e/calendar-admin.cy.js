import CalendarPage from '../support/pages/CalendarPage'
import ShellPage from '../support/pages/ShellPage'

describe('Calendar and administration workflows', () => {
  const calendarPage = new CalendarPage()
  const shellPage = new ShellPage()

  beforeEach(() => {
    cy.loginAsAdmin()
  })

  it('schedules a meeting and reads it back from the calendar API', () => {
    const title = `E2E meeting ${Date.now()}`
    cy.intercept('POST', '/api/meetings').as('scheduleMeeting')
    shellPage.open('Calendar')
    calendarPage.openNewMeeting()
    calendarPage.enterTitle(title)
    calendarPage.submitMeeting()

    cy.wait('@scheduleMeeting').then(({ request, response }) => {
      expect(request.body.title).to.eq(title)
      expect(response.statusCode).to.eq(200)
      expect(response.body.title).to.eq(title)
    })
    cy.contains('.toast', 'Meeting scheduled.').should('be.visible')

    cy.window().then((window) => cy.request({
      url: '/api/meetings',
      headers: { Authorization: `Bearer ${window.localStorage.getItem('ackord.token')}` },
    })).its('body').should((meetings) => {
      expect(meetings.some((meeting) => meeting.title === title)).to.eq(true)
    })
  })

  it('creates and revokes an invite through the People admin page', () => {
    const email = `invite-${Date.now()}@ackord.test`
    shellPage.open('Admin')
    cy.contains('button', 'People').click()
    cy.contains('button', 'Invite by link').click()
    cy.get('[role="dialog"]').within(() => {
      cy.contains('label', 'Email addresses').find('textarea').type(email)
      cy.contains('button', 'Create invites').click()
    })
    cy.contains('[role="dialog"]', email).should('be.visible')
    cy.get('[role="dialog"]').contains('button', 'Done').click()
    cy.contains('button', 'People').click()
    cy.contains('Pending invites (1)').should('be.visible')
    cy.contains('.table-row', email).within(() => cy.contains('button', 'Revoke').click())
    cy.contains('Pending invites (1)').should('not.exist')
    cy.contains(email).should('not.exist')
  })

  it('adds a person and displays temporary credentials only in the confirmation modal', () => {
    const email = `person-${Date.now()}@ackord.test`
    shellPage.open('Admin')
    cy.contains('button', 'People').click()
    cy.contains('button', 'Add person').click()
    cy.get('[role="dialog"]').within(() => {
      cy.contains('label', 'Full name').find('input').type('Cypress Added Person')
      cy.contains('label', 'Email (used to sign in)').find('input').type(email)
      cy.contains('button', 'Add person').click()
    })
    cy.contains('[role="dialog"]', 'Person added').should('be.visible')
    cy.contains('[role="dialog"]', email).should('be.visible')
    cy.get('[role="dialog"]').contains('button', 'Done').click()
    cy.contains('td', email).should('be.visible')
  })

  it('saves profile changes and displays them after reload', () => {
    const title = `E2E title ${Date.now()}`
    cy.get('button[aria-label="Your profile and status"]').click()
    cy.contains('button', 'Settings and profile').click()
    cy.get('[role="dialog"]').within(() => {
      cy.contains('label', 'Job title').find('input').clear().type(title)
      cy.contains('button', 'Save profile').click()
    })
    cy.contains('.toast', 'Profile saved.').should('be.visible')
    cy.reload()
    cy.get('button[aria-label="Your profile and status"]').click()
    cy.contains('button', 'Settings and profile').click()
    cy.get('[role="dialog"]').within(() => {
      cy.contains('label', 'Job title').find('input').should('have.value', title)
    })
  })
})
