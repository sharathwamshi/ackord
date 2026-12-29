describe('Group chat toolbar actions', () => {
  let conversationId
  let conversationTitle

  beforeEach(() => {
    const suffix = Date.now()
    cy.loginAsAdmin()
    cy.createTestMember(`${suffix}-first`, 'E2E Toolbar First').as('firstMember')
    cy.createTestMember(`${suffix}-second`, 'E2E Toolbar Second').as('secondMember')
    cy.reload()

    cy.get('@firstMember').then(({ user: first }) => {
      cy.get('@secondMember').then(({ user: second }) => {
        conversationTitle = `E2E toolbar group ${suffix}`
        return cy.window({ log: false }).then((window) => cy.request({
          method: 'POST',
          url: '/api/conversations',
          headers: { Authorization: `Bearer ${window.localStorage.getItem('ackord.token')}` },
          body: { user_ids: [first.id, second.id], title: conversationTitle },
          log: false,
        })).then(({ body }) => {
          conversationId = body.id
          cy.visit(`/app/chat/${conversationId}`)
          cy.contains('h3', conversationTitle).should('be.visible')
        })
      })
    })
  })

  function stubMeetingJoin() {
    cy.intercept('POST', '/api/meetings/*/join', (request) => {
      const meetingId = Number(request.url.match(/\/api\/meetings\/(\d+)\/join$/)?.[1])
      expect(meetingId).to.be.greaterThan(0)
      request.reply({
        statusCode: 200,
        body: {
          url: 'ws://127.0.0.1:7880',
          token: 'cypress-test-token',
          is_host: true,
          meeting: {
            id: meetingId,
            title: 'Cypress test call',
            join_url: `${Cypress.config('baseUrl')}/join/cypress-test-call`,
            channel_id: null,
            conversation_id: conversationId,
          },
        },
      })
    }).as('joinMeeting')
  }

  function startCall(video) {
    cy.intercept('POST', '/api/calls').as('startCall')
    cy.get(`button[title="${video ? 'Video' : 'Audio'} call"]`).click()
    cy.wait('@startCall').then(({ request, response }) => {
      expect(request.body).to.deep.equal({ conversation_id: conversationId, video })
      expect(response.statusCode).to.eq(200)
      expect(response.body.video).to.eq(video)
    })
    cy.location('pathname').should('match', /^\/app\/meet\/\d+$/)
    cy.location('search').should('eq', `?video=${video ? 1 : 0}`)
    cy.wait('@joinMeeting').its('response.statusCode').should('eq', 200)
    cy.get('.prejoin-card').should('contain.text', 'Cypress test call')
    cy.contains('.prejoin-card button', 'Join now').should('be.visible')
    cy.contains('.prejoin-card button', 'End call').should('be.visible')
  }

  it('starts a video call from the group chat', () => {
    stubMeetingJoin()
    startCall(true)
  })

  it('starts an audio call from the group chat', () => {
    stubMeetingJoin()
    startCall(false)
  })

  it('runs Assistant summary, action-item, and reply modes for this conversation', () => {
    const requests = []
    cy.intercept('POST', '/api/ai/summarize', (request) => {
      requests.push(request.body)
      request.reply({ statusCode: 200, body: { text: `Cypress ${request.body.mode} result` } })
    }).as('summarize')

    cy.get('button[title="Summarise with Assistant"]').click()
    cy.get('[role="dialog"]').should('contain.text', 'Cypress summary result')

    cy.get('[role="dialog"]').contains('button', 'Action items').click()
    cy.get('[role="dialog"]').should('contain.text', 'Cypress actions result')

    cy.get('[role="dialog"]').contains('button', 'Draft a reply').click()
    cy.get('[role="dialog"]').should('contain.text', 'Cypress reply result')
    cy.get('[role="dialog"]').contains('button', 'Copy').should('be.visible')
    cy.then(() => {
      expect(requests.map((request) => request.mode)).to.include.members(['summary', 'actions', 'reply'])
      expect(requests.every((request) => request.conversation_id === conversationId)).to.eq(true)
    })
  })

  it('adds and removes a test member through Manage people', () => {
    const suffix = Date.now()
    cy.createTestMember(`${suffix}-managed`, 'E2E Toolbar Managed').then(({ user: member }) => {
      cy.intercept('GET', '/api/people').as('people')
      cy.reload()
      cy.wait('@people').then(({ response }) => {
        expect(response.body.some((person) => person.id === member.id && person.name === member.name)).to.eq(true)
      })
      cy.intercept('POST', `/api/conversations/${conversationId}/members`).as('addMember')
      cy.intercept('DELETE', `/api/conversations/${conversationId}/members/${member.id}`).as('removeMember')

      cy.get('button[aria-label="Manage people"]').click()
      cy.get('[role="dialog"]').within(() => {
        cy.get('input[placeholder="Type a name"]').type(member.name)
        cy.get('.picker-list button').should('have.length', 1).and('contain.text', member.name).click()
        cy.get('.chips').should('contain.text', member.name)
        cy.contains('button', 'Add selected').click()
      })

      cy.wait('@addMember').then(({ request, response }) => {
        expect(request.body).to.deep.equal({ user_ids: [member.id] })
        expect(response.statusCode).to.eq(200)
        expect(response.body.members.map((person) => person.id)).to.include(member.id)
      })

      cy.get('button[aria-label="Manage people"]').click()
      cy.on('window:confirm', (message) => {
        expect(message).to.eq(`Remove ${member.name} from this chat?`)
        return true
      })
      cy.get('[role="dialog"]').contains('.table-row', member.name)
        .contains('button', 'Remove')
        .click()
      cy.wait('@removeMember').then(({ response }) => {
        expect(response.statusCode).to.eq(200)
        expect(response.body.members.map((person) => person.id)).not.to.include(member.id)
      })
      cy.get('button[aria-label="Manage people"]').click()
      cy.get('[role="dialog"]').contains('.table-row', member.name).should('not.exist')
    })
  })

  it('hides and restores only the test-created chat when Delete chat is confirmed', () => {
    cy.intercept('PATCH', `/api/conversations/${conversationId}`).as('changeVisibility')
    cy.intercept({ method: 'GET', pathname: '/api/conversations', query: { hidden: '1' } }).as('hiddenChats')
    cy.on('window:confirm', (message) => {
      expect(message).to.eq('Delete this chat from your chat list? It will only be hidden for you.')
      return true
    })

    cy.get('button[aria-label="Delete chat"]').click()
    cy.wait('@changeVisibility').then(({ request, response }) => {
      expect(request.body).to.deep.equal({ hidden: true })
      expect(response.statusCode).to.eq(200)
    })
    cy.location('pathname').should('eq', '/app/chat')
    cy.contains('.list-row', conversationTitle).should('not.exist')

    cy.get('button[title="Show hidden chats"]').click()
    cy.wait('@hiddenChats')
    cy.contains('.list-row', conversationTitle).should('be.visible')
      .closest('.list-row-wrap')
      .find('button[title="Unhide chat"]')
      .click()
    cy.wait('@changeVisibility').its('request.body').should('deep.equal', { hidden: false })

    cy.get('button[title="Show chats"]').click()
    cy.contains('.list-row', conversationTitle).should('be.visible')
  })
})
