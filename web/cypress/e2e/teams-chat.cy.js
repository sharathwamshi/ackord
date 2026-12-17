import ChatPage from '../support/pages/ChatPage'
import ShellPage from '../support/pages/ShellPage'
import TeamsPage from '../support/pages/TeamsPage'

describe('Teams, channels, chat and shared files', () => {
  const shellPage = new ShellPage()
  const teamsPage = new TeamsPage()
  const chatPage = new ChatPage()

  beforeEach(() => {
    cy.loginAsAdmin()
    cy.createTestMember().as('member')
    cy.reload()
  })

  it('creates a team and default channel, then reads them back', () => {
    const teamName = `E2E Team ${Date.now()}`
    cy.intercept('POST', '/api/teams').as('createTeam')
    shellPage.open('Teams')
    teamsPage.openCreateMenu()
    teamsPage.createTeam(teamName, 'Team created by Cypress.')

    cy.wait('@createTeam').then(({ request, response }) => {
      expect(request.body.name).to.eq(teamName)
      expect(response.statusCode).to.eq(200)
      expect(response.body.channels[0].name).to.eq('General')
    })
    teamsPage.expectTeam(teamName)
    cy.contains('h3', 'General').should('be.visible')

    cy.window().then((window) => cy.request({
      url: '/api/teams',
      headers: { Authorization: `Bearer ${window.localStorage.getItem('ackord.token')}` },
    })).its('body').should((teams) => {
      expect(teams.some((team) => team.name === teamName)).to.eq(true)
    })
  })

  it('rejects duplicate channel names and empty team names', () => {
    shellPage.open('Teams')
    teamsPage.openCreateMenu()
    cy.get('[role="dialog"]').within(() => {
      cy.contains('button', 'Next').should('be.disabled')
    })
    cy.get('[role="dialog"]').contains('button', 'Cancel').click()

    const teamName = `Duplicate Check ${Date.now()}`
    teamsPage.openCreateMenu()
    teamsPage.createTeam(teamName)
    cy.window().then((window) => cy.request({
      url: '/api/teams',
      headers: { Authorization: `Bearer ${window.localStorage.getItem('ackord.token')}` },
    })).then(({ body: teams }) => {
      const team = teams.find((item) => item.name === teamName)
      return cy.window().then((window) => cy.request({
        method: 'POST',
        url: `/api/teams/${team.id}/channels`,
        headers: { Authorization: `Bearer ${window.localStorage.getItem('ackord.token')}` },
        body: { name: 'General' },
        failOnStatusCode: false,
      }))
    }).then(({ status, body }) => {
      expect(status).to.eq(400)
      expect(body.error).to.contain('already exists')
    })
  })

  it('starts a direct chat and confirms the sent message is persisted', function () {
    const message = `E2E message ${Date.now()}`
    cy.get('@member').then(({ user: member }) => {
      shellPage.open('Chat')
      chatPage.createChatWith(member.name)
      cy.contains('h3', member.name).should('be.visible')
      cy.intercept('POST', '/api/conversations/*/messages').as('sendMessage')
      chatPage.sendMessage(message)
      cy.wait('@sendMessage').then(({ request, response }) => {
        expect(request.body.body).to.eq(message)
        expect(response.statusCode).to.eq(200)
        expect(response.body.body).to.eq(message)
      })
      chatPage.expectMessage(message)

      cy.location('pathname').then((pathname) => {
        const conversationId = pathname.split('/').pop()
        return cy.window().then((window) => cy.request({
          url: `/api/conversations/${conversationId}/messages`,
          headers: { Authorization: `Bearer ${window.localStorage.getItem('ackord.token')}` },
        }))
      }).its('body.messages').should((messages) => {
        expect(messages.some((item) => item.body === message)).to.eq(true)
      })
    })
  })

  it('uploads a file in chat and finds it in the Files page', function () {
    const filename = `e2e-${Date.now()}.txt`
    cy.get('@member').then(({ user: member }) => {
      shellPage.open('Chat')
      chatPage.createChatWith(member.name)
      cy.intercept('POST', '/api/files').as('uploadFile')
      cy.get('input[type="file"]').selectFile({
        contents: Cypress.Buffer.from('Ackord Cypress upload'),
        fileName: filename,
        mimeType: 'text/plain',
      }, { force: true })
      cy.wait('@uploadFile').its('response.statusCode').should('eq', 200)
      cy.contains('.pending-files', `Uploading ${filename}`).should('not.exist')
      cy.contains('.pending-files .chip', filename).should('be.visible')
      cy.intercept('POST', '/api/conversations/*/messages').as('sendFileMessage')
      cy.get('textarea[placeholder="Type a message"]').type(`File test ${filename}{enter}`)
      cy.wait('@sendFileMessage').then(({ request, response }) => {
        expect(request.body.file_ids).to.have.length(1)
        expect(response.statusCode).to.eq(200)
      })
      cy.contains('.pending-files', filename).should('not.exist')
      cy.intercept('GET', '/api/files').as('loadFiles')
      shellPage.open('Files')
      cy.wait('@loadFiles').its('response.body').should((files) => {
        expect(files.some((file) => file.filename === filename)).to.eq(true)
      })
      cy.get('input[placeholder="Filter files"]').type(filename)
      cy.contains('td', filename).should('be.visible')
    })
  })
})
