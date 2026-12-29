describe('Coverage additions: Assistant and Admin', () => {
  beforeEach(() => cy.loginAsAdmin())

  const member = { id: 88004, name: 'Admin Coverage Member', email: 'admin.member@ackord.test', role: 'member', is_active: true, created_at: '2026-01-15T10:00:00Z' }
  const adminUser = { id: 1, name: 'Admin Cypress', email: 'admin@ackord.test', role: 'admin', is_active: true, created_at: '2026-01-15T10:00:00Z' }

  it('N48 completes a multi-turn assistant prompt lifecycle and ignores empty submission', () => {
    let turns = 0
    cy.intercept('POST', '/api/ai/ask', (req) => {
      turns += 1
      req.reply({ statusCode: 200, delay: 150, body: { text: turns === 1 ? 'First answer.' : 'Follow-up answer.' } })
    }).as('ask')
    cy.visit('/app/assistant')
    cy.get('textarea[placeholder="Ask anything…"]').type('Draft a short update')
    cy.get('textarea[placeholder="Ask anything…"]').type('{enter}')
    cy.contains('.ai-msg.user', 'Draft a short update').should('be.visible')
    cy.contains('.ai-msg.assistant', 'First answer.').should('be.visible')
    cy.wait('@ask').its('request.body.messages').should((messages) => {
      expect(messages).to.have.length(1)
      expect(messages[0]).to.deep.equal({ role: 'user', content: 'Draft a short update' })
    })
    cy.get('textarea[placeholder="Ask anything…"]').type('Add a deadline')
    cy.get('textarea[placeholder="Ask anything…"]').type('{shift}{enter}Second line')
    cy.get('textarea[placeholder="Ask anything…"]').should('have.value', 'Add a deadline\nSecond line')
    cy.get('textarea[placeholder="Ask anything…"]').type('{enter}')
    cy.wait('@ask').its('request.body.messages').should((messages) => {
      expect(messages).to.have.length(3)
      expect(messages[1].role).to.eq('assistant')
      expect(messages[2].content).to.eq('Add a deadline\nSecond line')
    })
    cy.contains('.ai-msg.assistant', 'Follow-up answer.').should('be.visible')
    cy.get('textarea[placeholder="Ask anything…"]').type('{enter}')
    cy.get('@ask.all').should('have.length', 2)
  })

  it.skip('N49 receives a live provider response from a provisioned test environment', () => {
    cy.intercept('POST', '/api/ai/ask').as('provider')
    cy.visit('/app/assistant')
    cy.get('textarea[placeholder="Ask anything…"]').type('Reply with a short provider health check{enter}')
    cy.wait('@provider').then(({ response }) => {
      expect(response.statusCode).to.eq(200)
      expect(response.body.text).to.be.a('string').and.not.be.empty
    })
    cy.contains('.ai-msg.assistant').should('be.visible')
    cy.intercept('POST', '/api/ai/ask', { statusCode: 503, body: { error: "The AI assistant isn't switched on." } }).as('providerUnavailable')
    cy.get('textarea[placeholder="Ask anything…"]').type('Check provider outage recovery{enter}')
    cy.wait('@providerUnavailable').its('response.statusCode').should('eq', 503)
    cy.contains('.ai-msg.error', "isn't switched on").should('be.visible')
  })

  it('N50 runs summary, action and reply modes against the selected conversation and exposes output', () => {
    cy.intercept('GET', '/api/conversations/50', { statusCode: 200, body: { id: 50, kind: 'dm', title: 'Assistant target', members: [{ id: 88004, name: member.name }] } })
    cy.intercept('GET', '/api/conversations/50/messages', { statusCode: 200, body: { messages: [], has_more: false } })
    const requests = []
    cy.intercept('POST', '/api/ai/summarize', (req) => {
      requests.push(req.body)
      req.reply({ statusCode: 200, body: { text: `${req.body.mode} output` } })
    })
    cy.visit('/app/chat/50')
    cy.get('button[title="Summarise with Assistant"]').click()
    cy.get('[role="dialog"]').should('contain.text', 'summary output')
    cy.get('[role="dialog"]').contains('button', 'Action items').click()
    cy.get('[role="dialog"]').should('contain.text', 'actions output')
    cy.get('[role="dialog"]').contains('button', 'Draft a reply').click()
    cy.get('[role="dialog"]').should('contain.text', 'reply output')
    cy.then(() => {
      expect(requests.map((request) => request.mode)).to.include.members(['summary', 'actions', 'reply'])
      expect(requests.every((request) => request.conversation_id === 50)).to.eq(true)
    })
    cy.get('[role="dialog"]').should('contain.text', 'reply output')
    cy.get('[role="dialog"]').contains('button', 'Copy').should('be.visible')
  })

  it('N51 renders Admin metrics and service indicators from the overview API', () => {
    const overview = { users: 0, online: 0, teams: 3, messages_30d: 42, meetings_30d: 4, storage_bytes: 0, rtc_configured: false, ai_configured: true, email_configured: true }
    let fail = false
    cy.intercept('GET', '/api/admin/overview', (req) => req.reply(fail
      ? { statusCode: 500, body: { error: 'Overview service unavailable.' } }
      : { statusCode: 200, body: overview })).as('overview')
    cy.visit('/app/admin')
    cy.wait('@overview')
    cy.contains('.stat', 'Active people').should('contain.text', '0')
    cy.contains('.stat', 'Teams').should('contain.text', '3')
    cy.contains('.stat', 'Messages (30 days)').should('contain.text', '42')
    cy.contains('.check-row', 'Meetings and calls').should('contain.text', 'Add LIVEKIT settings')
    cy.contains('.check-row', 'AI assistant').should('contain.text', 'Connected')
    cy.contains('.check-row', 'Email invitations').should('contain.text', 'Connected')
    cy.then(() => { fail = true })
    cy.visit('/app/admin')
    cy.get('[role="alert"]').should('contain.text', 'Overview service unavailable.')
    cy.get('@overview.all').should((requests) => {
      expect(requests.some(({ response }) => response?.statusCode === 500)).to.eq(true)
    })
    cy.get('.spinner').should('not.exist')
    cy.get('.stats').should('not.exist')
  })

  it('N52 searches people case-insensitively and submits a role change while protecting self-role', () => {
    let memberRole = 'member'
    cy.intercept('GET', '/api/auth/me', { statusCode: 200, body: { user: adminUser, tenant: { name: 'Coverage Org' } } })
    cy.intercept('GET', '/api/admin/users', (req) => req.reply({
      statusCode: 200,
      body: { users: [adminUser, { ...member, role: memberRole }], invites: [] },
    })).as('users')
    cy.intercept('PATCH', '/api/admin/users/88004', (req) => {
      memberRole = req.body.role
      req.reply({ statusCode: 200, body: { ...member, role: memberRole } })
    }).as('changeRole')
    cy.visit('/app/admin')
    cy.contains('.tabs button', 'People').click()
    cy.wait('@users')
    cy.get('input[placeholder="Search people"]').type('ADMIN.MEMBER')
    cy.contains('tr', 'Admin Coverage Member').should('be.visible')
    cy.contains('tr', 'Admin Cypress').should('not.exist')
    cy.get('input[placeholder="Search people"]').clear()
    cy.contains('tr', 'Admin Cypress').find('select').should('be.disabled')
    cy.contains('tr', 'Admin Coverage Member').find('select').select('guest')
    cy.wait('@changeRole').its('request.body').should('deep.equal', { role: 'guest' })
    cy.wait('@users')
    cy.contains('tr', 'Admin Coverage Member').find('select').should('have.value', 'guest')
  })

  it('N53 parses multiple invite separators, roles, skipped accounts and revocation', () => {
    let hasInvite = false
    cy.intercept('GET', '/api/admin/users', (req) => req.reply({
      statusCode: 200,
      body: { users: [], invites: hasInvite ? [{ id: 77, email: 'new@ackord.test', role: 'guest', link: '/invite/new' }] : [] },
    })).as('users')
    cy.intercept('POST', '/api/admin/invites', (req) => {
      hasInvite = true
      req.reply({ statusCode: 200, body: { invites: [{ email: 'new@ackord.test', link: '/invite/new', emailed: false }], skipped: ['existing@ackord.test'] } })
    }).as('invite')
    cy.intercept('DELETE', '/api/admin/invites/77', { statusCode: 200, body: { ok: true } }).as('revoke')
    cy.visit('/app/admin')
    cy.contains('.tabs button', 'People').click()
    cy.wait('@users')
    cy.contains('button', 'Invite by link').click()
    cy.get('[role="dialog"]').within(() => {
      cy.get('textarea').type('new@ackord.test, existing@ackord.test; another@ackord.test')
      cy.get('select').select('guest')
      cy.contains('button', 'Create invites').click()
    })
    cy.wait('@invite').its('request.body').should((body) => {
      expect(body.emails).to.deep.equal(['new@ackord.test', 'existing@ackord.test', 'another@ackord.test'])
      expect(body.role).to.eq('guest')
    })
    cy.get('[role="dialog"]').should('contain.text', 'existing@ackord.test')
    cy.get('[role="dialog"]').find('input[aria-label="Invite link"]').should('have.value', '/invite/new')
    cy.get('[role="dialog"]').contains('button', 'Done').click()
    cy.wait('@users')
    cy.contains('button', 'Revoke').click()
    cy.wait('@revoke').its('request.method').should('eq', 'DELETE')
  })

  it('N54 validates new-person fields and surfaces duplicate-email errors without closing the form', () => {
    cy.intercept('GET', '/api/admin/users', { statusCode: 200, body: { users: [], invites: [] } })
    cy.intercept('POST', '/api/admin/users', { statusCode: 400, body: { error: 'An account with this email already exists.' } }).as('addPerson')
    cy.visit('/app/admin')
    cy.contains('.tabs button', 'People').click()
    cy.contains('button', 'Add person').click()
    cy.get('[role="dialog"]').within(() => {
      cy.contains('button', 'Add person').should('be.disabled')
      cy.contains('label', 'Full name').find('input').type('Duplicate Person')
      cy.contains('label', 'Email (used to sign in)').find('input').type('duplicate@ackord.test')
      cy.contains('label', 'Role').find('select').select('guest')
      cy.contains('button', 'Add person').click()
    })
    cy.wait('@addPerson').its('request.body').should('deep.equal', { name: 'Duplicate Person', email: 'duplicate@ackord.test', role: 'guest', title: '' })
    cy.get('.toast.error').should('contain.text', 'already exists')
    cy.get('[role="dialog"]').should('be.visible')
  })

  it('N55 confirms deactivation and reset actions and reflects API errors', () => {
    let isActive = true
    cy.intercept('GET', '/api/admin/users', (req) => req.reply({
      statusCode: 200,
      body: { users: [{ ...member, is_active: isActive }], invites: [] },
    })).as('users')
    cy.intercept('PATCH', '/api/admin/users/88004', (req) => {
      if (req.body.reset_password) {
        req.reply({ statusCode: 403, body: { error: 'Password reset is unavailable.' } })
      } else {
        isActive = req.body.is_active
        req.reply({ statusCode: 200, body: { ...member, is_active: isActive } })
      }
    }).as('userAction')
    cy.on('window:confirm', () => true)
    cy.visit('/app/admin')
    cy.contains('.tabs button', 'People').click()
    cy.wait('@users')
    cy.contains('tr', 'Admin Coverage Member').find('button.icon-btn').click()
    cy.get('.menu').contains('button', 'Deactivate').click()
    cy.wait('@userAction').its('request.body').should('deep.equal', { is_active: false })
    cy.wait('@users')
    cy.contains('tr', 'Admin Coverage Member').find('.tag').should('contain.text', 'Deactivated')
    cy.contains('tr', 'Admin Coverage Member').find('button.icon-btn').click()
    cy.get('.menu').contains('button', 'Reset password').click()
    cy.wait('@userAction').its('request.body').should('deep.equal', { reset_password: true })
    cy.get('.toast.error').should('contain.text', 'Password reset is unavailable.')
  })

  it('N56 archives and restores an Admin team with state reflected after reload', () => {
    let archived = false
    cy.intercept('GET', '/api/admin/teams', (req) => req.reply({
      statusCode: 200,
      body: [{ id: 561, name: 'Archived Team', visibility: 'private', members: 4, channels: 2, owners: ['Owner'], archived }],
    })).as('teams')
    cy.intercept('PATCH', '/api/admin/teams/561', (req) => {
      archived = req.body.archived
      req.reply({ statusCode: 200, body: { id: 561, archived } })
    }).as('archive')
    cy.visit('/app/admin')
    cy.contains('.tabs button', 'Teams').click()
    cy.wait('@teams')
    cy.contains('tr', 'Archived Team').contains('button', 'Archive').click()
    cy.wait('@archive').its('request.body').should('deep.equal', { archived: true })
    cy.wait('@teams')
    cy.reload()
    cy.contains('.tabs button', 'Teams').click()
    cy.wait('@teams')
    cy.contains('tr', 'Archived Team').contains('button', 'Restore').click()
    cy.wait('@archive').its('request.body').should('deep.equal', { archived: false })
    cy.wait('@teams')
    cy.contains('tr', 'Archived Team').contains('button', 'Archive').should('be.visible')
  })

  it('N57 saves tenant branding and policy fields from Admin settings', () => {
    cy.intercept('GET', '/api/auth/me', { statusCode: 200, body: { user: adminUser, tenant: { name: 'Coverage Org', brand_color: '#4F46E5', members_can_create_teams: true, allow_guests: true, allow_message_delete: true } } })
    cy.intercept('GET', '/api/admin/smtp', { statusCode: 200, body: { host: '', port: 587, username: '', from_address: '', security: 'starttls', password_configured: false } })
    cy.intercept('PATCH', '/api/admin/tenant', { statusCode: 200, body: { ok: true } }).as('tenant')
    cy.visit('/app/admin')
    cy.contains('.tabs button', 'Settings').click()
    cy.contains('label', 'Organisation name').find('input').clear().type('Updated Coverage Org')
    cy.contains('label', 'Members can create teams').find('[role="switch"]').click()
    cy.contains('button', 'Save settings').click()
    cy.wait('@tenant').its('request.body').should((body) => {
      expect(body.name).to.eq('Updated Coverage Org')
      expect(body.members_can_create_teams).to.eq(false)
    })
    cy.contains('.toast', 'Settings saved.').should('be.visible')
  })

  it('N58 saves SMTP fields without replacing a saved secret and sends a controlled test email', () => {
    cy.intercept('GET', '/api/admin/smtp', { statusCode: 200, body: { host: 'smtp.test', port: 587, username: 'mailer', from_address: 'Ackord <mail@test>', security: 'starttls', password_configured: true } })
    cy.intercept('PATCH', '/api/admin/smtp', { statusCode: 200, body: { host: 'smtp.fixture.test', port: 2525, username: 'mailer', from_address: 'Ackord <mail@test>', security: 'ssl', password_configured: true } }).as('saveSmtp')
    cy.intercept('POST', '/api/admin/smtp/test', { statusCode: 200, body: { ok: true } }).as('sendTest')
    cy.visit('/app/admin')
    cy.contains('.tabs button', 'Settings').click()
    cy.get('input[placeholder="smtp.example.com"]').clear().type('smtp.fixture.test')
    cy.contains('label', 'Port').find('input').clear().type('2525')
    cy.contains('label', 'Security').find('select').select('ssl')
    cy.get('input[placeholder="Ackord <no-reply@example.com>"]').clear().type('Ackord <mail@test>')
    cy.contains('button', 'Save SMTP settings').click()
    cy.wait('@saveSmtp').its('request.body').should((body) => {
      expect(body.host).to.eq('smtp.fixture.test')
      expect(body.port).to.eq('2525')
      expect(body.password).to.eq('')
      expect(body.clear_password).to.eq(false)
    })
    cy.get('input[placeholder="you@example.com"]').type('qa@ackord.test')
    cy.contains('button', 'Send test').click()
    cy.wait('@sendTest').its('request.body').should('deep.equal', { email: 'qa@ackord.test' })
    cy.contains('.toast', 'Test email sent.').should('be.visible')
  })
})
