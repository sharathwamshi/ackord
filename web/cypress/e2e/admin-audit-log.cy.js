import ShellPage from '../support/pages/ShellPage'

describe('Admin audit log UI', () => {
  const shellPage = new ShellPage()

  beforeEach(() => {
    cy.loginAsAdmin()
  })

  it('renders audit log columns, formatted action labels, and target details', () => {
    const entries = [
      { id: 101, created_at: '2026-12-20T10:00:00Z', actor: 'Cypress Admin', action: 'team.create', target: 'QA Guild', ip: '127.0.0.1' },
      { id: 102, created_at: '2026-12-20T10:05:00Z', actor: 'Cypress Admin', action: 'tenant.update', target: 'Acme Org', ip: '127.0.0.1' },
    ]
    cy.intercept('GET', '/api/admin/audit', { statusCode: 200, body: entries }).as('audit')
    shellPage.open('Admin')
    cy.contains('.tabs button', 'Audit log').click()
    cy.wait('@audit')

    cy.get('table.admin-table thead th').then(($headers) => {
      expect([...$headers].map((el) => el.textContent.trim())).to.deep.equal(['When', 'Who', 'Action', 'Details', 'IP'])
    })
    cy.contains('tbody tr', 'QA Guild').within(() => {
      cy.contains('td', 'Created team').should('be.visible')
      cy.contains('td', 'Cypress Admin').should('be.visible')
      cy.contains('td', '127.0.0.1').should('be.visible')
    })
    cy.contains('tbody tr', 'Acme Org').should('contain.text', 'Changed settings')
  })

  it('records a real team creation inside the Admin audit log tab', () => {
    const teamName = `Audit Team ${Date.now()}`
    cy.window({ log: false }).then((win) => cy.request({
      method: 'POST',
      url: '/api/teams',
      headers: { Authorization: `Bearer ${win.localStorage.getItem('ackord.token')}` },
      body: { name: teamName, visibility: 'private' },
    })).its('status').should('eq', 200)

    cy.intercept('GET', '/api/admin/audit').as('audit')
    shellPage.open('Admin')
    cy.contains('.tabs button', 'Audit log').click()
    cy.wait('@audit').its('response.statusCode').should('eq', 200)
    cy.contains('tbody tr', teamName).should('be.visible').and('contain.text', 'Created team')
  })

  it('renders an empty audit log table cleanly when no events exist', () => {
    cy.intercept('GET', '/api/admin/audit', { statusCode: 200, body: [] }).as('audit')
    shellPage.open('Admin')
    cy.contains('.tabs button', 'Audit log').click()
    cy.wait('@audit')
    cy.get('table.admin-table thead').should('be.visible')
    cy.get('table.admin-table tbody tr').should('have.length', 0)
  })
})
