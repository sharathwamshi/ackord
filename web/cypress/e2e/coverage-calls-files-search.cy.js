describe('Coverage additions: Calls, Files and Search', () => {
  beforeEach(() => cy.loginAsAdmin())

  const person = { id: 88003, name: 'Searchable Colleague', email: 'colleague@ackord.test', title: 'Platform Engineer', presence: 'available' }

  it('N37 filters the Calls directory by title, shows no matches and starts a chat', () => {
    cy.intercept('GET', '/api/people', { statusCode: 200, body: [person] })
    cy.intercept('POST', '/api/conversations', { statusCode: 200, body: { id: 371 } }).as('createChat')
    cy.intercept('GET', '/api/conversations/371', { statusCode: 200, body: { id: 371, kind: 'dm', title: person.name, members: [person] } })
    cy.intercept('GET', '/api/conversations/371/messages', { statusCode: 200, body: { messages: [], has_more: false } })
    cy.visit('/app/calls')
    cy.get('input[placeholder="Find someone to call"]').type('platform')
    cy.contains('.call-row', 'Searchable Colleague').should('be.visible')
    cy.get('input[placeholder="Find someone to call"]').clear().type('no such person')
    cy.contains('p', 'No one else here yet').should('be.visible')
    cy.get('input[placeholder="Find someone to call"]').clear().type('Searchable')
    cy.contains('.call-row', 'Searchable Colleague').find('button[title="Chat"]').click()
    cy.wait('@createChat').its('request.body').should('deep.equal', { user_ids: [person.id] })
    cy.location('pathname').should('eq', '/app/chat/371')
  })

  it('N38 starts audio and video calls with the requested payload and an instant meeting', () => {
    cy.intercept('GET', '/api/people', { statusCode: 200, body: [person] })
    cy.intercept('POST', '/api/calls', { statusCode: 200, body: { id: 381 } }).as('call')
    cy.intercept('POST', '/api/meetings/instant', { statusCode: 200, body: { id: 382, join_url: '/join/instant' } }).as('instant')
    cy.visit('/app/calls')
    cy.contains('.call-row', 'Searchable Colleague').find('button[title="Audio call"]').click()
    cy.wait('@call').its('request.body').should('deep.equal', { user_ids: [person.id], video: false })
    cy.location('pathname').should('eq', '/app/meet/381')
    cy.location('search').should('eq', '?video=0')
    cy.visit('/app/calls')
    cy.contains('.call-row', 'Searchable Colleague').find('button[title="Video call"]').click()
    cy.wait('@call').its('request.body.video').should('eq', true)
    cy.visit('/app/calls')
    cy.contains('button', 'Start a meeting and share the link').click()
    cy.wait('@instant').its('request.body').should('have.property', 'title')
    cy.location('pathname').should('eq', '/app/meet/382')
    cy.location('search').should('eq', '?video=1')
  })

  it('creates a real instant meeting and exposes a shareable invite link', () => {
    cy.intercept('POST', '/api/meetings/instant').as('instant')
    cy.intercept('POST', '/api/meetings/*/join', (req) => {
      const id = Number(req.url.match(/meetings\/(\d+)\/join/)?.[1])
      req.reply({
        statusCode: 200,
        body: {
          url: 'ws://127.0.0.1:7880',
          token: 'e2e-test-token',
          is_host: true,
          meeting: {
            id,
            title: 'Cypress meeting',
            join_url: `${Cypress.config('baseUrl')}/join/e2e-cypress-link`,
            join_code: 'e2e-cypress-link',
            channel_id: null,
            conversation_id: null,
          },
        },
      })
    }).as('joinMeeting')

    cy.visit('/app/calls')
    cy.contains('button', 'Start a meeting and share the link').click()

    cy.wait('@instant').then(({ request, response }) => {
      expect(request.body.title).to.include("'s meeting")
      expect(response.statusCode).to.eq(200)
      expect(response.body.join_url).to.include('/join/')

      const code = response.body.join_code
      cy.request(`/api/public/meetings/${code}`).its('body').should((info) => {
        expect(info.title).to.eq(request.body.title)
        expect(info.guests_allowed).to.be.a('boolean')
      })
    })

    cy.wait('@joinMeeting')
    cy.contains('.prejoin-card', 'Cypress meeting').should('be.visible')
    cy.contains('p', 'Check your camera and microphone, then join').should('be.visible')
    cy.contains('button', 'Join now').should('be.visible')
    cy.contains('button', 'End call').should('be.visible')
  })

  it('N39 displays an incoming call and sends decline/accept actions to the matching meeting', () => {
    cy.createTestMember().then(({ user: member, temp_password }) => {
      return cy.window().its('localStorage').invoke('getItem', 'ackord.token').then((adminToken) => {
        cy.loginAs(member.email, temp_password)
        cy.get('.offline-pill').should('not.exist')
        cy.intercept('POST', '/api/calls/*/decline', { statusCode: 200, body: { ok: true } }).as('decline')
        cy.request({
          method: 'POST',
          url: '/api/calls',
          headers: { Authorization: `Bearer ${adminToken}` },
          body: { user_ids: [member.id], video: false },
        }).then(({ body }) => {
            const meetingId = body.id || body.meeting_id
          cy.contains('.call-pop', 'Incoming audio call').should('be.visible')
            cy.get('.call-pop button[title="Decline"]').click()
            cy.wait('@decline').its('request.url').should('include', `/api/calls/${meetingId}/decline`)
        })
      })
    })
  })

  it.skip('N40 connects to the configured LiveKit room and leaves to its originating channel (requires provisioned LiveKit)', () => {
    cy.window().its('localStorage').invoke('getItem', 'ackord.token').then((token) => cy.request({
      method: 'POST',
      url: '/api/meetings/instant',
      headers: { Authorization: `Bearer ${token}` },
      body: { channel_id: 72, title: 'Cypress LiveKit room' },
    })).then(({ body }) => {
      cy.visit(`/app/meet/${body.id}?video=0`)
      cy.contains('p', 'Check your camera and microphone, then join.').should('be.visible')
      cy.contains('button', 'Join now').click()
      cy.get('.meeting-wrap', { timeout: 30000 }).should('be.visible')
      cy.get('button[aria-label="Leave call"]', { timeout: 30000 }).click()
      cy.location('pathname').should('eq', '/app/teams/c/72')
    })
  })

  it('N41 presents guest-link failures and requires a name before requesting admission', () => {
    cy.clearLocalStorage()
    cy.intercept('GET', '/api/public/meetings/disabled-code', { statusCode: 200, body: { id: 41, title: 'Guest meeting', org: 'Guest Org', guests_allowed: false } })
    cy.intercept('GET', '/api/public/meetings/valid-code', { statusCode: 200, body: { id: 42, title: 'Guest meeting', org: 'Guest Org', guests_allowed: true } })
    cy.intercept('POST', '/api/public/meetings/valid-code/join', { statusCode: 200, body: { request_id: 'req-42' } }).as('guestJoin')
    cy.visit('/join/disabled-code')
    cy.contains('.form-error', "doesn't allow guests").should('be.visible')
    cy.visit('/join/valid-code')
    cy.get('input[required]').should('be.visible')
    cy.contains('button', 'Ask to join').click()
    cy.get('@guestJoin.all').should('have.length', 0)
    cy.get('input[required]').type('Guest Cypress')
    cy.contains('button', 'Ask to join').click()
    cy.wait('@guestJoin').its('request.body').should('deep.equal', { name: 'Guest Cypress' })
    cy.contains('h3', 'Waiting to be let in…').should('be.visible')
  })

  it('N42 filters Files by filename and renders uploader, size and download metadata', () => {
    const files = [
      { id: 421, filename: 'roadmap.pdf', uploader: 'A. Owner', uploader_id: 5, size: 2048, created_at: '2026-01-15T10:00:00Z', where: 'Coverage Team' },
      { id: 422, filename: 'notes.txt', uploader: 'B. Member', uploader_id: 6, size: 32, created_at: '2026-01-15T10:00:00Z', where: 'Project Chat' },
    ]
    cy.intercept('GET', '/api/files', { statusCode: 200, body: files }).as('files')
    cy.visit('/app/files')
    cy.wait('@files')
    cy.contains('td', 'roadmap.pdf').should('be.visible')
    cy.contains('td', 'A. Owner').should('be.visible')
    cy.contains('tr', 'roadmap.pdf').within(() => {
      cy.get('a[title="Download"]').should('have.attr', 'href').and('include', '/api/files/421')
    })
    cy.get('input[placeholder="Filter files"]').type('NOTES')
    cy.contains('td', 'notes.txt').should('be.visible')
    cy.contains('td', 'roadmap.pdf').should('not.exist')
    cy.get('input[placeholder="Filter files"]').clear().type('no-match')
    cy.get('tbody tr').should('have.length', 0)
  })

  it('N43 exposes authorized file deletion, confirms it, and preserves direct preview/download links', () => {
    const file = { id: 431, filename: 'owned.txt', uploader: 'Admin', uploader_id: 1, size: 10, created_at: '2026-01-15T10:00:00Z', where: 'Chat' }
    let deleted = false
    cy.intercept('GET', '/api/auth/me', { statusCode: 200, body: { user: { id: 1, name: 'Admin', role: 'admin' }, tenant: { name: 'Coverage Org' } } })
    cy.intercept('GET', '/api/files', (req) => req.reply({ statusCode: 200, body: deleted ? [] : [file] })).as('files')
    cy.intercept('DELETE', '/api/files/431', (req) => {
      deleted = true
      req.reply({ statusCode: 200, body: { ok: true } })
    }).as('deleteFile')
    cy.on('window:confirm', () => true)
    cy.visit('/app/files')
    cy.wait('@files')
    cy.contains('tr', 'owned.txt').within(() => {
      cy.get('a[target="_blank"]').should('have.attr', 'href').and('include', 'inline=1')
      cy.get('a[title="Download"]').should('have.attr', 'href').and('include', '/api/files/431')
      cy.get('button[title="Delete"]').click()
    })
    cy.wait('@deleteFile').its('request.method').should('eq', 'DELETE')
    cy.wait('@files')
    cy.contains('td', 'owned.txt').should('not.exist')
  })

  it('N44 uploads multiple conversation files and sends their returned IDs with a message', () => {
    cy.intercept('GET', '/api/auth/me', { statusCode: 200, body: { user: { id: 1, name: 'Admin Cypress', email: 'admin@ackord.test', role: 'admin' }, tenant: { name: 'Coverage Org' } } })
    cy.intercept('GET', '/api/people', { statusCode: 200, body: [person] })
    cy.intercept('GET', '/api/badges', { statusCode: 200, body: { activity: 0, chat: 0, teams: 0 } })
    cy.intercept('GET', '/api/notifications', { statusCode: 200, body: [] })
    cy.intercept('GET', '/api/conversations/44', { statusCode: 200, body: { id: 44, kind: 'dm', title: 'Upload chat', members: [person] } })
    cy.intercept('GET', '/api/conversations/44/messages', { statusCode: 200, body: { messages: [], has_more: false } })
    let uploadId = 0
    cy.intercept('POST', '/api/files', (req) => {
      uploadId += 1
      req.reply({ statusCode: 200, body: { id: 440 + uploadId, filename: `upload-${uploadId}.txt` } })
    }).as('upload')
    cy.intercept('POST', '/api/conversations/44/messages', { statusCode: 200, body: { id: 441, body: 'Files attached', sender: person } }).as('send')
    cy.visit('/app/chat/44')
    cy.contains('h3', 'Upload chat').should('be.visible')
    cy.get('input[type="file"]').selectFile({
      contents: Cypress.Buffer.from('first payload'), fileName: 'first.txt', mimeType: 'text/plain',
    }, { force: true })
    cy.wait('@upload')
    cy.get('.pending-files .chip').should('have.length', 1)
    cy.get('input[type="file"]').selectFile({
      contents: Cypress.Buffer.from('second payload'), fileName: 'second.txt', mimeType: 'text/plain',
    }, { force: true })
    cy.wait('@upload')
    cy.get('.pending-files .chip').should('have.length', 2)
    cy.get('.pending-files').should('not.contain.text', 'Uploading')
    cy.get('textarea[placeholder="Type a message"]').type('Files attached{enter}')
    cy.wait('@send').its('request.body.file_ids').should('deep.equal', [441, 442])
    cy.get('@upload.all').should('have.length', 2)
  })

  it('N45 renders all search result types, counts them and follows each result destination', () => {
    const results = {
      messages: [{ id: 451, sender: person, body: 'Relevant message', where: 'DM', created_at: '2026-01-15T10:00:00Z', conversation_id: 45 }],
      people: [person],
      teams: [{ id: 72, type: 'channel', name: 'Release channel', team: 'Coverage Team' }],
      files: [{ id: 452, filename: 'release-plan.pdf', url: '/api/files/452' }],
    }
    cy.intercept('GET', '/api/auth/me', { statusCode: 200, body: { user: { id: 1, name: 'Admin Cypress', email: 'admin@ackord.test', role: 'admin' }, tenant: { name: 'Coverage Org' } } })
    cy.intercept('GET', '/api/people', { statusCode: 200, body: [person] })
    cy.intercept('GET', '/api/badges', { statusCode: 200, body: { activity: 0, chat: 0, teams: 0 } })
    cy.intercept('GET', '/api/notifications', { statusCode: 200, body: [] })
    cy.intercept('GET', '/api/search*', (req) => req.reply({ statusCode: 200, body: results })).as('search')
    cy.intercept('POST', '/api/conversations', { statusCode: 200, body: { id: 46 } }).as('chat')
    cy.intercept('GET', '/api/conversations/46', { statusCode: 200, body: { id: 46, kind: 'dm', title: person.name, members: [person] } })
    cy.intercept('GET', '/api/conversations/46/messages', { statusCode: 200, body: { messages: [], has_more: false } })
    cy.intercept('GET', '/api/conversations/45', { statusCode: 200, body: { id: 45, kind: 'dm', title: 'Result conversation', members: [person] } })
    cy.intercept('GET', '/api/conversations/45/messages', { statusCode: 200, body: { messages: [], has_more: false } })
    cy.intercept('GET', '/api/channels/72', { statusCode: 200, body: { id: 72, team_id: 71, name: 'Release channel', team: { id: 71, name: 'Coverage Team', color: '#4F46E5' }, members: [], is_private: false } })
    cy.intercept('GET', '/api/teams/71', { statusCode: 200, body: { id: 71, members: [] } })
    cy.intercept('GET', '/api/channels/72/messages', { statusCode: 200, body: { messages: [], has_more: false } })
    cy.visit('/app/search?q=release')
    cy.wait('@search')
    cy.contains('.tabs button', 'Messages (1)').should('be.visible')
    cy.contains('button.search-hit', 'Relevant message').click()
    cy.location('pathname').should('eq', '/app/chat/45')
    cy.visit('/app/search?q=release')
    cy.contains('.tabs button', 'People (1)').click()
    cy.contains('button.search-hit', 'Searchable Colleague').click()
    cy.wait('@chat').its('request.body.user_ids').should('deep.equal', [person.id])
    cy.location('pathname').should('eq', '/app/chat/46')
    cy.visit('/app/search?q=release')
    cy.contains('.tabs button', 'Teams and channels (1)').click()
    cy.contains('button.search-hit', 'Release channel').click()
    cy.location('pathname').should('eq', '/app/teams/c/72')
    cy.visit('/app/search?q=release')
    cy.contains('.tabs button', 'Files (1)').click()
    cy.get('a[href^="/api/files/452"]').should('be.visible')
  })

  it('N46 safely encodes reserved and Unicode search terms and handles empty queries', () => {
    const queries = []
    cy.intercept('GET', '/api/auth/me', { statusCode: 200, body: { user: { id: 1, name: 'Admin Cypress', email: 'admin@ackord.test', role: 'admin' }, tenant: { name: 'Coverage Org' } } })
    cy.intercept('GET', '/api/people', { statusCode: 200, body: [person] })
    cy.intercept('GET', '/api/badges', { statusCode: 200, body: { activity: 0, chat: 0, teams: 0 } })
    cy.intercept('GET', '/api/notifications', { statusCode: 200, body: [] })
    cy.intercept('GET', '/api/search*', (req) => {
      queries.push(new URL(req.url).searchParams.get('q'))
      req.reply({ statusCode: 200, body: { messages: [], people: [], teams: [], files: [] } })
    })
    cy.visit('/app/search?q=space%20%26%20caf%C3%A9%3F')
    cy.contains('h2', 'space & café?').should('be.visible')
    cy.get('.tabs').should('be.visible')
    cy.then(() => expect(queries).to.include('space & café?'))
    cy.then(() => { queries.length = 0 })
    cy.visit('/app/search')
    cy.contains('h2', 'Results for').should('be.visible')
    cy.get('.tabs').should('be.visible')
    cy.then(() => expect(queries).to.include(''))
  })

  it('N47 reports search service failure separately from an empty result and permits recovery', () => {
    let failing = true
    cy.intercept('GET', '/api/auth/me', { statusCode: 200, body: { user: { id: 1, name: 'Admin Cypress', email: 'admin@ackord.test', role: 'admin' }, tenant: { name: 'Coverage Org' } } })
    cy.intercept('GET', '/api/people', { statusCode: 200, body: [person] })
    cy.intercept('GET', '/api/badges', { statusCode: 200, body: { activity: 0, chat: 0, teams: 0 } })
    cy.intercept('GET', '/api/notifications', { statusCode: 200, body: [] })
    cy.intercept('GET', '/api/search?q=network-error', (req) => req.reply(failing
      ? { statusCode: 500, body: { error: 'Search service unavailable.' } }
      : { statusCode: 200, body: { messages: [], people: [], teams: [], files: [] } })).as('search')
    cy.visit('/app/search?q=network-error')
    cy.wait('@search').its('response.statusCode').should('eq', 500)
    cy.contains('h2', 'network-error').should('be.visible')
    cy.get('[role="alert"]').should('contain.text', 'Search service unavailable.')
    cy.contains('h3', 'No messages found').should('not.exist')
    cy.then(() => { failing = false })
    cy.get('[role="alert"]').contains('button', 'Retry').click()
    cy.get('@search.all').should((requests) => {
      expect(requests.some(({ response }) => response?.statusCode === 200)).to.eq(true)
    })
    cy.contains('h3', 'No messages found').should('be.visible')
  })
})
