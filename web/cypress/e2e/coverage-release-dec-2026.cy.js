describe('December 2026 release-note coverage', () => {
  const member = { id: 88063, name: 'Release Viewer', email: 'release.viewer@ackord.test', title: 'QA', presence: 'available' }

  it('R01 shows message seen and reaction identities and allows removing own reaction', () => {
    let reactions = [{
      emoji: '👍',
      count: 2,
      user_ids: [1, member.id],
      users: [{ id: 1, name: 'Admin Cypress' }, member],
    }]
    const makeMessage = () => ({
      id: 6301,
      conversation_id: 63,
      body: 'Release collaboration message',
      sender: { id: 1, name: 'Admin Cypress' },
      created_at: '2026-01-15T10:00:00Z',
      read_by: [member],
      reactions,
    })
    cy.loginAsAdmin()
    cy.intercept('GET', '/api/auth/me', {
      statusCode: 200,
      body: { user: { id: 1, name: 'Admin Cypress', email: 'admin@ackord.test', role: 'admin' }, tenant: { name: 'Release Org' } },
    })
    cy.intercept('GET', '/api/people', { statusCode: 200, body: [member] })
    cy.intercept('GET', '/api/conversations/63', {
      statusCode: 200,
      body: { id: 63, kind: 'dm', title: member.name, members: [{ id: 1, name: 'Admin Cypress' }, member] },
    })
    cy.intercept('GET', '/api/conversations/63/messages', (req) => req.reply({
      statusCode: 200,
      body: { messages: [makeMessage()], has_more: false },
    }))
    cy.intercept('POST', '/api/messages/6301/react', (req) => {
      reactions = [{
        emoji: '👍',
        count: 1,
        user_ids: [member.id],
        users: [member],
      }]
      req.reply({ statusCode: 200, body: reactions })
    }).as('removeReaction')

    cy.visit('/app/chat/63')
    cy.contains('.msg', 'Release collaboration message').within(() => {
      cy.get('.msg-time').should('be.visible').closest('.msg-head').should('exist')
      cy.get('.msg-status').should('exist').then(($status) => {
        const main = $status.closest('.msg-main')[0]
        const content = main.querySelector('.msg-content')
        const time = main.querySelector('.msg-time')
        expect(time.closest('.msg-head')).to.exist
        expect($status[0].getBoundingClientRect().top).to.be.greaterThan(content.getBoundingClientRect().bottom)
      })
      cy.get('.msg-status .read-receipt')
      .should('have.attr', 'title')
      .and('include', member.name)
    })
    cy.get('.reaction').should('contain.text', '2').trigger('mouseover').trigger('mouseenter')
    cy.get('.reaction-details').should('contain.text', 'Admin Cypress').and('contain.text', member.name)
    cy.get('.reaction-details').contains('button', 'Remove your reaction').click()
    cy.wait('@removeReaction').its('request.body').should('deep.equal', { emoji: '👍' })
    cy.reload()
    cy.get('.reaction').should('contain.text', '1')
  })

  it('R02 hides a chat from the list and restores it from Hidden chats', () => {
    let hidden = false
    const conversation = {
      id: 6401, kind: 'dm', title: member.name,
      members: [{ id: 1, name: 'Admin Cypress' }, member],
      last_message: null, unread: 0, pinned: false, muted: false,
    }
    cy.loginAsAdmin()
    cy.intercept('GET', '/api/auth/me', {
      statusCode: 200,
      body: { user: { id: 1, name: 'Admin Cypress', email: 'admin@ackord.test', role: 'admin' }, tenant: { name: 'Release Org' } },
    })
    cy.intercept('GET', '/api/conversations', (req) => req.reply({ statusCode: 200, body: hidden ? [] : [conversation] }))
    cy.intercept('GET', '/api/conversations?hidden=1', (req) => req.reply({ statusCode: 200, body: hidden ? [conversation] : [] }))
    cy.intercept('GET', '/api/conversations/6401', { statusCode: 200, body: conversation })
    cy.intercept('GET', '/api/conversations/6401/messages', {
      statusCode: 200,
      body: { messages: [], has_more: false },
    })
    cy.intercept('PATCH', '/api/conversations/6401', (req) => {
      if (typeof req.body.hidden === 'boolean') hidden = req.body.hidden
      req.reply({ statusCode: 200, body: { ...conversation, ...req.body } })
    }).as('chatVisibility')

    cy.visit('/app/chat/6401')
    cy.on('window:confirm', () => true)
    cy.get('button[aria-label="Delete chat"]').click()
    cy.wait('@chatVisibility').its('request.body').should('deep.equal', { hidden: true })
    cy.location('pathname').should('eq', '/app/chat')
    cy.get('button[title="Show hidden chats"]').click()
    cy.contains('h2', 'Hidden chats').should('be.visible')
    cy.contains('.list-row-wrap', member.name).find('button[title="Unhide chat"]').click()
    cy.wait('@chatVisibility').its('request.body').should('deep.equal', { hidden: false })
    cy.contains('.list-row-wrap', member.name).should('not.exist')
    cy.get('button[title="Show chats"]').click()
    cy.contains('.list-row', member.name).should('be.visible')
  })

  it('R03 updates team details and records the change in the audit log', () => {
    cy.loginAsAdmin()
    const originalName = `Release team ${Date.now()}`
    const updatedName = `${originalName} Updated`
    cy.window().then((window) => cy.request({
      method: 'POST',
      url: '/api/teams',
      headers: { Authorization: `Bearer ${window.localStorage.getItem('ackord.token')}` },
      body: { name: originalName, description: 'Before release update', visibility: 'public' },
    })).then(({ body: team }) => {
      cy.intercept('PATCH', `/api/teams/${team.id}`).as('updateTeam')
      cy.visit('/app/teams')
      cy.contains('.team-row', originalName).find('button.icon-btn').click()
      cy.get('.menu').contains('button', 'Manage team').click()
      cy.get('[role="dialog"]').contains('button', 'Settings').click()
      cy.get('[role="dialog"]').contains('label', 'Team name').find('input').clear().type(updatedName)
      cy.get('[role="dialog"]').contains('label', 'Description').find('textarea').clear().type('After release update')
      cy.get('[role="dialog"]').contains('button', 'Save changes').click()
      cy.wait('@updateTeam').its('request.body').should('deep.equal', {
        name: updatedName, description: 'After release update', visibility: 'public',
      })
      cy.get('[role="dialog"]').should('contain.text', updatedName)
      cy.window().then((currentWindow) => cy.request({
        url: `/api/teams/${team.id}`,
        headers: { Authorization: `Bearer ${currentWindow.localStorage.getItem('ackord.token')}` },
      })).its('body').should((updated) => {
        expect(updated.name).to.eq(updatedName)
        expect(updated.description).to.eq('After release update')
      })
      cy.window().then((currentWindow) => cy.request({
        url: '/api/admin/audit',
        headers: { Authorization: `Bearer ${currentWindow.localStorage.getItem('ackord.token')}` },
      })).its('body').should((entries) => {
        expect(entries.some((entry) => entry.action === 'team.update' && entry.target === updatedName)).to.eq(true)
      })
    })
  })

  it('R04 confirms team deletion, verifies removal and checks the audit log', () => {
    cy.loginAsAdmin()
    const teamName = `Release delete ${Date.now()}`
    cy.window().then((window) => cy.request({
      method: 'POST',
      url: '/api/teams',
      headers: { Authorization: `Bearer ${window.localStorage.getItem('ackord.token')}` },
      body: { name: teamName, description: 'Team to remove', visibility: 'private' },
    })).then(({ body: team }) => {
      cy.intercept('DELETE', `/api/teams/${team.id}`).as('deleteTeam')
      cy.on('window:confirm', (message) => {
        expect(message).to.include(teamName)
        return true
      })
      cy.visit('/app/teams')
      cy.contains('.team-row', teamName).find('button.icon-btn').click()
      cy.get('.menu').contains('button', 'Delete team').click()
      cy.wait('@deleteTeam').its('response.statusCode').should('eq', 200)
      cy.window().then((currentWindow) => cy.request({
        url: '/api/teams',
        headers: { Authorization: `Bearer ${currentWindow.localStorage.getItem('ackord.token')}` },
      })).its('body').should((teams) => {
        expect(teams.some((item) => item.id === team.id)).to.eq(false)
      })
      cy.window().then((currentWindow) => cy.request({
        url: '/api/admin/audit',
        headers: { Authorization: `Bearer ${currentWindow.localStorage.getItem('ackord.token')}` },
      })).its('body').should((entries) => {
        expect(entries.filter((entry) => entry.action === 'team.delete').map((entry) => entry.target)).to.include(teamName)
      })
    })
  })

  it('R05 returns the same password-reset confirmation for known and unknown addresses', () => {
    cy.loginAsAdmin()
    cy.window().then((window) => {
      const headers = { Authorization: `Bearer ${window.localStorage.getItem('ackord.token')}` }
      return cy.request({
        method: 'POST',
        url: '/api/auth/forgot-password',
        body: { email: 'not-registered@ackord.test' },
      }).then((unknownResponse) => cy.request({
        method: 'POST',
        url: '/api/auth/forgot-password',
        headers,
        body: { email: 'admin@ackord.test' },
      }).then((knownResponse) => {
        expect(unknownResponse.status).to.eq(200)
        expect(knownResponse.status).to.eq(200)
        expect(knownResponse.body).to.deep.equal(unknownResponse.body)
      }))
    })
  })

  it('R06 saves organization SMTP settings without returning the secret and audits the change', () => {
    const testSmtpSecret = `fixture-${Date.now()}`
    cy.loginAsAdmin()
    cy.intercept('GET', '/api/admin/smtp').as('loadSmtp')
    cy.intercept('PATCH', '/api/admin/smtp').as('saveSmtp')
    cy.visit('/app/admin')
    cy.contains('.tabs button', 'Settings').click()
    cy.wait('@loadSmtp')
    cy.get('input[placeholder="smtp.example.com"]').clear().type('smtp.fixture.test')
    cy.contains('label', 'Port').find('input').clear().type('2525')
    cy.contains('label', 'Security').find('select').select('ssl')
    cy.get('input[placeholder="Ackord <no-reply@example.com>"]').clear().type('Ackord <release@ackord.test>')
    cy.contains('label', 'Password').find('input').type(testSmtpSecret, { log: false })
    cy.contains('button', 'Save SMTP settings').click()
    cy.wait('@saveSmtp').then(({ request, response }) => {
      expect(request.body).to.include({
        host: 'smtp.fixture.test',
        security: 'ssl',
        clear_password: false,
      })
      expect(request.body).to.have.property('password').and.be.a('string').and.not.be.empty
      expect(response.body.password_configured).to.eq(true)
      expect(response.body).not.to.have.property('password')
    })
    cy.contains('.toast', 'SMTP settings saved.').should('be.visible')
    cy.window().then((window) => cy.request({
      url: '/api/admin/audit',
      headers: { Authorization: `Bearer ${window.localStorage.getItem('ackord.token')}` },
    })).its('body').should((entries) => {
      expect(entries.some((entry) => entry.action === 'smtp.update' && entry.target === 'SMTP configuration updated')).to.eq(true)
    })
    // Clean up saved SMTP host so subsequent specs do not trigger DNS/SMTP failures
    cy.clearSmtpConfig()
  })

  it('R07 lets a group creator add and remove a member', () => {
    let members = [{ id: 1, name: 'Admin Cypress' }]
    const makeGroup = () => ({
      id: 6501,
      kind: 'group',
      title: 'Release group',
      created_by: 1,
      members,
    })
    cy.loginAsAdmin()
    cy.intercept('GET', '/api/auth/me', {
      statusCode: 200,
      body: { user: { id: 1, name: 'Admin Cypress', email: 'admin@ackord.test', role: 'admin' }, tenant: { name: 'Release Org' } },
    })
    cy.intercept('GET', '/api/people', { statusCode: 200, body: [member] })
    cy.intercept('GET', '/api/conversations/6501', (req) => req.reply({ statusCode: 200, body: makeGroup() }))
    cy.intercept('GET', '/api/conversations/6501/messages', {
      statusCode: 200,
      body: { messages: [], has_more: false },
    })
    cy.intercept('POST', '/api/conversations/6501/members', (req) => {
      members = [...members, member]
      req.reply({ statusCode: 200, body: makeGroup() })
    }).as('addMember')
    cy.intercept('DELETE', `/api/conversations/6501/members/${member.id}`, (req) => {
      members = members.filter((m) => m.id !== member.id)
      req.reply({ statusCode: 200, body: makeGroup() })
    }).as('removeMember')

    cy.on('window:confirm', () => true)
    cy.visit('/app/chat/6501')
    cy.get('button[aria-label="Manage people"]').click()
    cy.get('[role="dialog"]').within(() => {
      cy.get('input[placeholder="Type a name"]').type('Release Viewer')
      cy.contains('button', member.name).click()
      cy.contains('button', 'Add selected').click()
    })
    cy.wait('@addMember').its('request.body').should('deep.equal', { user_ids: [member.id] })
    cy.get('button[aria-label="Manage people"]').click()
    cy.get('[role="dialog"]').contains('.table-row', member.name).should('be.visible')
      .contains('button', 'Remove').click()
    cy.wait('@removeMember').its('request.url').should('include', `/api/conversations/6501/members/${member.id}`)
    cy.get('button[aria-label="Manage people"]').click()
    cy.get('[role="dialog"]').contains('.table-row', member.name).should('not.exist')
  })
})
