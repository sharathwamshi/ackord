import ShellPage from '../support/pages/ShellPage'

describe('Optional integrations and network edge cases', () => {
  const shellPage = new ShellPage()

  beforeEach(() => {
    cy.loginAsAdmin()
  })

  it('shows the configured-off response when the AI assistant is unavailable', () => {
    cy.intercept('POST', '/api/ai/ask').as('askAssistant')
    shellPage.open('Assistant')
    cy.get('textarea[placeholder="Ask anything…"]').type('Summarize the project')
    cy.get('form.assistant-input button').click()
    cy.wait('@askAssistant').then(({ response }) => {
      expect(response.statusCode).to.eq(503)
      expect(response.body.error).to.contain("isn't switched on")
    })
    cy.contains('.ai-msg.error', "isn't switched on").should('be.visible')
  })

  it('reports a search server error instead of showing an empty result', () => {
    cy.intercept('GET', '/api/search?q=network-error', {
      delay: 300,
      statusCode: 500,
      body: { error: 'Test server error' },
    }).as('searchFailure')
    shellPage.visit('/app/search?q=network-error')
    cy.get('.spinner').should('be.visible')
    cy.wait('@searchFailure').its('response.statusCode').should('eq', 500)
    cy.get('[role="alert"]').should('contain.text', 'Test server error')
    cy.contains('h3', 'No messages found').should('not.exist')
  })

  it('reports the missing LiveKit service when trying to join a meeting', () => {
    cy.window().then((window) => cy.request({
      method: 'POST',
      url: '/api/meetings/instant',
      headers: { Authorization: `Bearer ${window.localStorage.getItem('ackord.token')}` },
      body: { title: 'E2E LiveKit unavailable' },
    })).then(({ body }) => {
      shellPage.visit(`/app/meet/${body.id}`)
      cy.contains('h3', "Can't join").should('be.visible')
      cy.contains("The meeting server isn't set up yet.").should('be.visible')
    })
  })
})
