import ShellPage from '../support/pages/ShellPage'

describe('Authenticated route rendering', () => {
  const shellPage = new ShellPage()
  const routes = [
    { path: '/app/activity', title: 'Activity' },
    { path: '/app/chat', title: 'Chat' },
    { path: '/app/teams', title: 'Teams' },
    { path: '/app/calendar', title: 'Calendar' },
    { path: '/app/calls', title: 'Calls' },
    { path: '/app/files', title: 'Files' },
    { path: '/app/assistant', title: 'Assistant' },
    { path: '/app/search?q=ackord', title: 'Results for' },
    { path: '/app/admin', title: 'Admin' },
  ]

  beforeEach(() => {
    cy.loginAsAdmin()
  })

  routes.forEach(({ path, title }) => {
    it(`renders ${path}`, () => {
      shellPage.visit(path)
      cy.contains('h2', title).should('be.visible')
    })
  })

  it('keeps admin pages unavailable to a regular member', () => {
    cy.createTestMember().then(({ user, temp_password }) => {
      cy.clearLocalStorage()
      cy.loginAs(user.email, temp_password)
      shellPage.visit('/app/admin')
      cy.location('pathname').should('eq', '/app/activity')
      cy.contains('h2', 'Activity').should('be.visible')
    })
  })
})
