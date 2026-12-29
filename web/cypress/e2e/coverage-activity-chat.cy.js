describe('Coverage additions: Activity and Chat', () => {
  beforeEach(() => cy.loginAsAdmin())

  const notification = (id, kind, title, read = false, link = '') => ({
    id, kind, title, body: `${title} body`, read, created_at: '2026-01-15T10:00:00.000Z', actor: null, link,
  })
  const person = { id: 88001, name: 'Coverage Member', email: 'coverage@ackord.test', title: 'QA', presence: 'available' }
  const secondPerson = { id: 88002, name: 'Second Coverage Member', email: 'second@ackord.test', title: 'QA', presence: 'available' }

  it('N12 filters populated Activity by all kinds and handles empty results', () => {
    const rows = [
      notification(1, 'mention', 'Mention alert'),
      notification(2, 'reply', 'Reply alert'),
      notification(3, 'reaction', 'Reaction alert', true),
      notification(4, 'meeting', 'Meeting alert'),
      notification(5, 'team', 'Team alert'),
    ]
    cy.intercept('GET', '/api/notifications', { statusCode: 200, body: rows }).as('feed')
    cy.visit('/app/activity')
    cy.wait('@feed')
    cy.get('.activity-row').should('have.length', 5)
    cy.get('.activity-row.unread').should('have.length', 4)
    ;[['Unread', 4], ['Mentions', 1], ['Replies', 1], ['Reactions', 1], ['Meetings', 1], ['Teams', 1]].forEach(([label, count]) => {
      cy.get('button[aria-label^="Filter activity"]').click()
      cy.get('.menu').contains('button', label).click()
      cy.get('.activity-row').should('have.length', count)
    })
    cy.get('button[aria-label^="Filter activity"]').click()
    cy.get('.menu').contains('button', 'Mentions').click()
    cy.contains('button[aria-label^="Filter activity"]', 'Mentions').should('be.visible')
    cy.get('.activity-row').should('contain.text', 'Mention alert')
    // Empty filter result when no Calls notifications exist
    cy.get('button[aria-label^="Filter activity"]').click()
    cy.get('.menu').contains('button', 'Calls').click()
    cy.get('.activity-row').should('not.exist')
    cy.contains('h3', "You're all caught up").should('be.visible')
  })

  it('N13 marks a selected unread item read and follows its channel deep link', () => {
    const item = notification(881, 'mention', 'Channel mention', false, 'channel:53:0:991')
    cy.intercept('GET', '/api/notifications', { statusCode: 200, body: [item] }).as('feed')
    cy.intercept('POST', '/api/notifications/read', { statusCode: 200, body: { ok: true } }).as('markRead')
    cy.intercept('GET', '/api/channels/53', { statusCode: 200, body: { id: 53, team_id: 53, name: 'Mention channel', team: { id: 53, name: 'Coverage Team', color: '#4F46E5' }, members: [], is_private: false } })
    cy.intercept('GET', '/api/teams/53', { statusCode: 200, body: { id: 53, members: [] } })
    cy.intercept('GET', '/api/channels/53/messages', { statusCode: 200, body: { messages: [], has_more: false } })
    cy.visit('/app/activity')
    cy.wait('@feed')
    cy.contains('.activity-row.unread', 'Channel mention').click()
    cy.wait('@markRead').then(({ request }) => expect(request.body).to.deep.equal({ ids: [881] }))
    cy.location('pathname').should('eq', '/app/teams/c/53')
    cy.location('search').should('eq', '?msg=991')
  })

  it('N14 cancels Clear all, then clears the list and unread badge after confirmation', () => {
    const item = notification(882, 'reply', 'Reply before clearing')
    let cleared = false
    let readAll = false
    cy.intercept('GET', '/api/notifications', (req) => req.reply({
      statusCode: 200,
      body: cleared ? [] : [{ ...item, read: readAll }],
    })).as('feed')
    cy.intercept('GET', '/api/badges', { statusCode: 200, body: { activity: 1, chat: 0, teams: 0 } })
    cy.intercept('POST', '/api/notifications/read', (req) => {
      readAll = true
      req.reply({ statusCode: 200, body: { ok: true } })
    }).as('markAll')
    cy.intercept('DELETE', '/api/notifications', (req) => {
      cleared = true
      req.reply({ statusCode: 200, body: { ok: true } })
    }).as('clearFeed')
    cy.visit('/app/activity')
    cy.wait('@feed')
    cy.contains('button', 'Mark all read').click()
    cy.wait('@markAll').then(({ request, response }) => {
      expect(request.body).to.deep.equal({})
      expect(response.statusCode).to.eq(200)
    })
    cy.contains('.activity-row', 'Reply before clearing')
      .should('be.visible')
      .and('not.have.class', 'unread')
    let confirmCount = 0
    cy.on('window:confirm', () => ++confirmCount > 1)
    cy.get('button[aria-label^="Filter activity"]').click()
    cy.get('.menu').contains('button', 'Clear all').click()
    cy.get('@clearFeed.all').should('have.length', 0)
    cy.contains('.activity-row', 'Reply before clearing').should('be.visible')
    cy.get('button[aria-label^="Filter activity"]').click()
    cy.get('.menu').contains('button', 'Clear all').click()
    cy.wait('@clearFeed')
    cy.contains('h3', "You're all caught up").should('be.visible')
    cy.visit('/app/activity')
    cy.contains('h3', "You're all caught up").should('be.visible')
    cy.get('@feed.all').should((requests) => {
      expect(requests[requests.length - 1].response.body).to.deep.equal([])
    })
    cy.contains('h3', "You're all caught up").should('be.visible')
  })

  it('N15 refreshes Activity when new notification data becomes available', () => {
    const incoming = notification(883, 'mention', 'Incoming mention')
    let responses = 0
    cy.intercept('GET', '/api/notifications', (req) => {
      responses += 1
      req.reply({ statusCode: 200, body: responses === 1 ? [] : [incoming] })
    }).as('feed')
    cy.intercept('GET', '/api/people', { statusCode: 200, body: [person] })
    cy.intercept('GET', '/api/badges', { statusCode: 200, body: { activity: 1, chat: 0, teams: 0 } })
    cy.visit('/app/activity')
    cy.wait('@feed')
    cy.get('button[title="Refresh activity"]').click()
    cy.wait('@feed')
    cy.contains('.activity-row', 'Incoming mention').should('be.visible')
    cy.get('button[title="Refresh activity"]').click()
    cy.wait('@feed')
    cy.get('.activity-row').should('have.length', 1)
  })

  it('N16 filters conversations, unpins one, and restores a hidden chat', () => {
    const rows = [
      { id: 81, kind: 'dm', title: 'Alpha project', members: [person], last_message: null, unread: 2, pinned: true, muted: false },
      { id: 82, kind: 'dm', title: 'Beta notes', members: [person], last_message: null, unread: 0, pinned: false, muted: false },
    ]
    let activeConversation = { ...rows[0] }
    cy.intercept('GET', '/api/conversations?hidden=1', { statusCode: 200, body: [rows[1]] }).as('hidden')
    cy.intercept('GET', '/api/conversations', { statusCode: 200, body: rows }).as('conversations')
    cy.intercept('PATCH', '/api/conversations/82', { statusCode: 200, body: { ...rows[1], hidden: false } }).as('restore')
    cy.intercept('GET', '/api/conversations/81', { statusCode: 200, body: { id: 81, kind: 'dm', title: 'Alpha project', members: [person], pinned: true, muted: true } })
    cy.intercept('GET', '/api/conversations/81/messages', { statusCode: 200, body: { messages: [], has_more: false } })
    cy.intercept('PATCH', '/api/conversations/81', (req) => {
      activeConversation = { ...activeConversation, ...req.body }
      req.reply({ statusCode: 200, body: activeConversation })
    }).as('settings')
    cy.visit('/app/chat')
    cy.wait('@conversations')
    cy.get('input[placeholder="Filter by name"]').type('alpha')
    cy.contains('.list-row', 'Alpha project').should('be.visible')
    cy.contains('.list-row', 'Beta notes').should('not.exist')
    cy.get('input[placeholder="Filter by name"]').clear()
    cy.contains('.list-row', 'Alpha project').click()
    cy.get('.detail-head').find('button[title="More"]').click()
    cy.get('.menu').contains('button', 'Unpin chat').click()
    cy.wait('@settings').its('request.body').should('deep.equal', { pinned: false })
    cy.get('button[title="Show hidden chats"]').click()
    cy.wait('@hidden')
    cy.contains('h2', 'Hidden chats').should('be.visible')
    cy.contains('.list-row-wrap', 'Beta notes').should('be.visible')
      .find('button[title="Unhide chat"]').click()
    cy.wait('@restore').its('request.body').should('deep.equal', { hidden: false })
    cy.get('button[title="Show chats"]').click()
    cy.contains('h2', 'Chat').should('be.visible')
  })

  it('N17 creates a group chat with selected members and optional title, while guarding empty selection', () => {
    cy.intercept('GET', '/api/auth/me', { statusCode: 200, body: { user: { id: 1, name: 'Admin Cypress', email: 'admin@ackord.test', role: 'admin' }, tenant: { name: 'Coverage Org' } } })
    cy.intercept('GET', '/api/people', { statusCode: 200, body: [{ id: 1, name: 'Admin Cypress', email: 'admin@ackord.test' }, person, secondPerson] })
    cy.intercept('GET', '/api/conversations*', { statusCode: 200, body: [] }).as('conversations')
    let created = 0
    cy.intercept('POST', '/api/conversations', (req) => {
      created += 1
      req.reply({ statusCode: 200, body: { id: created === 1 ? 89 : 90 } })
    }).as('createConversation')
    cy.intercept('GET', '/api/conversations/89', { statusCode: 200, body: { id: 89, kind: 'group', title: 'Coverage Group', members: [person] } })
    cy.intercept('GET', '/api/conversations/89/messages', { statusCode: 200, body: { messages: [], has_more: false } })
    cy.intercept('GET', '/api/conversations/90', { statusCode: 200, body: { id: 90, kind: 'dm', title: person.name, members: [person] } })
    cy.intercept('GET', '/api/conversations/90/messages', { statusCode: 200, body: { messages: [], has_more: false } })
    cy.visit('/app/chat')
    cy.wait('@conversations')
    cy.get('button[title="New chat"]').click()
    cy.get('[role="dialog"]').within(() => {
      cy.contains('button', 'Start chat').should('be.disabled')
      cy.get('input[placeholder="Who do you want to chat with?"]').type('Coverage')
      cy.contains('button', 'Coverage Member').click()
      cy.get('input[placeholder="Who do you want to chat with?"]').clear().type('Admin')
      cy.contains('button', 'Admin Cypress').should('not.exist')
      cy.get('input[placeholder="Who do you want to chat with?"]').clear().type('Second')
      cy.contains('button', 'Second Coverage Member').click()
      cy.get('input[placeholder="e.g. Launch team"]').type('Coverage Group')
      cy.contains('button', 'Start chat').click()
    })
    cy.wait('@createConversation').its('request.body').should('deep.equal', { user_ids: [person.id, secondPerson.id], title: 'Coverage Group' })
    cy.location('pathname').should('eq', '/app/chat/89')
    cy.visit('/app/chat')
    cy.get('button[title="New chat"]').click()
    cy.get('[role="dialog"]').within(() => {
      cy.get('input[placeholder="Who do you want to chat with?"]').type('Coverage')
      cy.contains('button', 'Coverage Member').click()
      cy.contains('button', 'Start chat').click()
    })
    cy.wait('@createConversation').its('request.body').should('deep.equal', { user_ids: [person.id] })
    cy.location('pathname').should('eq', '/app/chat/90')
  })

  it('N18 submits a non-empty chat message with exact body and blocks empty submit', () => {
    const conv = { id: 91, kind: 'dm', title: 'Coverage Member', members: [person], created_by: 0 }
    cy.intercept('GET', '/api/conversations/91', { statusCode: 200, body: conv })
    let sent = false
    cy.intercept('GET', '/api/conversations/91/messages', (req) => req.reply({
      statusCode: 200,
      body: { messages: sent ? [{ id: 911, body: 'A focused update', sender: person, created_at: '2026-01-15T10:00:00Z' }] : [], has_more: false },
    }))
    cy.intercept('POST', '/api/conversations/91/messages', (req) => {
      sent = true
      req.reply({ statusCode: 200, body: { id: 911, body: 'A focused update', sender: person, created_at: '2026-01-15T10:00:00Z' } })
    }).as('send')
    cy.visit('/app/chat/91')
    cy.get('textarea[placeholder="Type a message"]').type('A focused update{enter}')
    cy.wait('@send').its('request.body').should((body) => {
      expect(body.body).to.eq('A focused update')
      expect(body.important).to.eq(false)
      expect(body.file_ids).to.deep.equal([])
    })
    cy.reload()
    cy.contains('.msg-text', 'A focused update').should('be.visible')
    cy.get('textarea[placeholder="Type a message"]').type('{enter}')
    cy.get('@send.all').should('have.length', 1)
  })

  it('N19 exposes own-message edit and delete controls and deletes the message', () => {
    const own = { id: 912, body: 'Original owned message', sender: { id: 1, name: 'Admin' }, created_at: '2026-01-15T10:00:00Z' }
    let deleted = false
    cy.intercept('GET', '/api/auth/me', { statusCode: 200, body: { user: { id: 1, name: 'Admin', role: 'admin', status: 'available' }, tenant: { name: 'Test Org', allow_message_delete: true } } })
    cy.intercept('GET', '/api/conversations/92', { statusCode: 200, body: { id: 92, kind: 'dm', title: 'Member', members: [{ id: 1, name: 'Admin' }, person] } })
    cy.intercept('GET', '/api/conversations/92/messages', (req) => req.reply({
      statusCode: 200,
      body: { messages: deleted ? [] : [own], has_more: false },
    }))
    cy.intercept('DELETE', '/api/messages/912', (req) => {
      deleted = true
      req.reply({ statusCode: 200, body: { ok: true } })
    }).as('delete')
    cy.on('window:confirm', () => true)
    cy.visit('/app/chat/92')
    cy.contains('.msg', 'Original owned message').within(() => {
      cy.get('button[title="More"]').click({ force: true })
      cy.get('.menu').contains('button', 'Edit').should('exist')
      cy.get('.menu').contains('button', 'Delete').click({ force: true })
    })
    cy.wait('@delete').its('request.url').should('contain', '/api/messages/912')
    cy.reload()
    cy.contains('.msg', 'Original owned message').should('not.exist')
  })

  it('N20 toggles message save and pin and confirms their API requests', () => {
    const msg = { id: 913, body: 'Save and pin target', sender: person, created_at: '2026-01-15T10:00:00Z', saved: false, pinned: false }
    cy.intercept('GET', '/api/conversations/93', { statusCode: 200, body: { id: 93, kind: 'dm', title: person.name, members: [person] } })
    cy.intercept('GET', '/api/conversations/93/messages', { statusCode: 200, body: { messages: [msg], has_more: false } })
    cy.intercept('POST', '/api/messages/913/save', { statusCode: 200, body: { saved: true } }).as('save')
    cy.intercept('POST', '/api/messages/913/pin', { statusCode: 200, body: { pinned: true } }).as('pin')
    cy.visit('/app/chat/93')
    cy.contains('.msg', 'Save and pin target').within(() => {
      cy.get('button[title="More"]').click({ force: true })
      cy.get('.menu').contains('button', 'Save').click({ force: true })
    })
    cy.wait('@save').its('request.method').should('eq', 'POST')
    cy.contains('.toast', 'Saved.').should('be.visible')
    cy.contains('.msg', 'Save and pin target').find('.saved-indicator').should('be.visible')
    cy.contains('.msg', 'Save and pin target').within(() => {
      cy.get('button[title="More"]').click({ force: true })
      cy.get('.menu').contains('button', 'Unsave').should('exist')
      cy.get('.menu').contains('button', 'Pin').click({ force: true })
    })
    cy.wait('@pin').its('request.method').should('eq', 'POST')
  })

  it('N21 updates group settings and rejects failed membership changes without navigation', () => {
    const group = { id: 94, kind: 'group', title: 'Project Group', created_by: 1, pinned: false, members: [{ id: 1, name: 'Admin' }, person] }
    cy.intercept('GET', '/api/conversations/94', { statusCode: 200, body: group })
    cy.intercept('GET', '/api/conversations/94/messages', { statusCode: 200, body: { messages: [], has_more: false } })
    cy.intercept('GET', '/api/people', { statusCode: 200, body: [{ id: 88005, name: 'New Member', email: 'new@ackord.test' }] })
    cy.intercept('PATCH', '/api/conversations/94', { statusCode: 200, body: { ...group, pinned: true } }).as('updateGroup')
    cy.intercept('POST', '/api/conversations/94/members', { statusCode: 403, body: { error: 'Not allowed to add members.' } }).as('addMember')
    cy.visit('/app/chat/94')
    cy.contains('h3', 'Project Group').should('be.visible')
    cy.get('button[title="More"]').click()
    cy.get('.menu').contains('button', 'Pin chat').click()
    cy.wait('@updateGroup').its('request.body').should('deep.equal', { pinned: true })
    cy.get('button[aria-label="Manage people"]').click()
    cy.get('[role="dialog"]').within(() => {
      cy.get('input[placeholder="Type a name"]').type('New')
      cy.contains('button', 'New Member').click()
      cy.contains('button', 'Add selected').click()
    })
    cy.wait('@addMember').its('response.statusCode').should('eq', 403)
    cy.get('.toast.error').should('contain.text', 'Not allowed to add members.')
    cy.location('pathname').should('eq', '/app/chat/94')
  })

  it('N22 loads conversation-scoped files and preserves the conversation route', () => {
    cy.intercept('GET', '/api/conversations/95', { statusCode: 200, body: { id: 95, kind: 'dm', title: 'Files DM', members: [person] } })
    cy.intercept('GET', '/api/conversations/95/messages', { statusCode: 200, body: { messages: [], has_more: false } })
    cy.intercept('GET', '/api/conversations/95/files', { statusCode: 200, body: [{ id: 1, filename: 'conversation-only.txt', uploader: person.name, uploader_id: person.id, size: 12, created_at: '2026-01-15T10:00:00Z' }] }).as('conversationFiles')
    cy.visit('/app/chat/95')
    cy.contains('button', 'Files').click()
    cy.wait('@conversationFiles')
    cy.contains('td', 'conversation-only.txt').should('be.visible')
    cy.location('pathname').should('eq', '/app/chat/95')
  })

  it('N23 paginates conversation history and reports a failed message submission', () => {
    const conv = { id: 96, kind: 'dm', title: 'History DM', members: [person] }
    cy.intercept('GET', '/api/conversations/96', { statusCode: 200, body: conv })
    cy.intercept('GET', '/api/conversations/96/messages*', (req) => {
      if (req.query.before) req.reply({ statusCode: 200, body: { messages: [{ id: 960, body: 'Earlier page', sender: person, created_at: '2026-01-14T10:00:00Z' }], has_more: false } })
      else req.reply({ statusCode: 200, body: { messages: [{ id: 961, body: 'Latest page', sender: person, created_at: '2026-01-15T10:00:00Z' }], has_more: true } })
    }).as('messages')
    cy.intercept('POST', '/api/conversations/96/messages', { statusCode: 500, body: { error: 'Message send failed.' } }).as('failedSend')
    cy.visit('/app/chat/96')
    cy.wait('@messages').its('response.statusCode').should('eq', 200)
    cy.contains('button', 'Load earlier messages').click()
    cy.contains('.msg', 'Earlier page').should('be.visible')
    cy.contains('.msg', 'Latest page').should('be.visible')
    cy.get('textarea[placeholder="Type a message"]').type('Retry this message{enter}')
    cy.wait('@failedSend').its('response.statusCode').should('eq', 500)
    cy.contains('.toast.error', 'Message send failed.').should('be.visible')
  })
})
