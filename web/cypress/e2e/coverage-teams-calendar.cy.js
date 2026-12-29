describe('Coverage additions: Teams and Calendar', () => {
  beforeEach(() => cy.loginAsAdmin())

  const member = { id: 88002, name: 'Team Member', email: 'team.member@ackord.test', title: 'Engineer', presence: 'available', team_role: 'member' }
  const team = { id: 71, name: 'Coverage Team', description: 'Coverage group', visibility: 'public', color: '#4F46E5', my_role: 'owner', channels: [{ id: 72, name: 'General', is_private: false, unread: 0 }] }
  const channel = {
    id: 72, team_id: 71, team: { id: 71, name: 'Coverage Team', color: '#4F46E5' },
    name: 'General', description: '', is_private: false, is_general: false, can_manage: true, members: [member],
  }

  it('returns success for concurrent and repeated channel read markers', () => {
    cy.window().then((window) => cy.request({
      method: 'POST',
      url: '/api/teams',
      headers: { Authorization: `Bearer ${window.localStorage.getItem('ackord.token')}` },
      body: { name: `Concurrent reads ${Date.now()}`, visibility: 'private' },
    })).then(({ body: createdTeam }) => {
      const channelId = createdTeam.channels[0].id
      cy.window().then(async (window) => {
        const headers = {
          Authorization: `Bearer ${window.localStorage.getItem('ackord.token')}`,
          'Content-Type': 'application/json',
        }
        const requests = Array.from({ length: 6 }, () => window.fetch('/api/read', {
          method: 'POST',
          headers,
          body: JSON.stringify({ channel_id: channelId }),
        }))
        const responses = await Promise.all(requests)
        expect(responses.map((response) => response.status)).to.deep.equal([200, 200, 200, 200, 200, 200])
      })
    })
  })

  it('N24 creates a private team and checks request visibility/default-channel data', () => {
    cy.intercept('GET', '/api/teams', { statusCode: 200, body: [] }).as('teams')
    cy.intercept('GET', '/api/channels/73', { statusCode: 200, body: { ...channel, id: 73, team_id: 71 } })
    cy.intercept('GET', '/api/teams/71', { statusCode: 200, body: { ...team, channels: [{ id: 73, name: 'General' }], members: [] } })
    cy.intercept('GET', '/api/channels/73/messages', { statusCode: 200, body: { messages: [], has_more: false } })
    cy.intercept('POST', '/api/teams', { statusCode: 200, body: { ...team, visibility: 'private', channels: [{ id: 73, name: 'General' }] } }).as('createTeam')
    cy.visit('/app/teams')
    cy.wait('@teams')
    cy.contains('button', 'Create a team').click()
    cy.get('[role="dialog"]').within(() => {
      cy.contains('label', 'Team name').find('input').type('Private Coverage')
      cy.contains('button.choice', 'Private').click()
      cy.contains('button', 'Next').click()
      cy.contains('button', 'Skip and create').click()
    })
    cy.wait('@createTeam').its('request.body').should((body) => {
      expect(body.name).to.eq('Private Coverage')
      expect(body.visibility).to.eq('private')
      expect(body.member_ids).to.deep.equal([])
    })
    cy.location('pathname').should('eq', '/app/teams/c/73')
  })

  it('N25 discovers a public team and joins it through the team API', () => {
    cy.intercept('GET', '/api/teams', { statusCode: 200, body: [] }).as('teams')
    cy.intercept('GET', '/api/teams/discover', { statusCode: 200, body: [{ ...team, member_count: 4 }] }).as('discover')
    cy.intercept('POST', '/api/teams/71/join', { statusCode: 200, body: team }).as('join')
    cy.intercept('GET', '/api/channels/72', { statusCode: 200, body: channel })
    cy.intercept('GET', '/api/teams/71', { statusCode: 200, body: { ...team, members: [] } })
    cy.intercept('GET', '/api/channels/72/messages', { statusCode: 200, body: { messages: [], has_more: false } })
    cy.visit('/app/teams')
    cy.wait('@teams')
    cy.contains('button', 'Join a team').click()
    cy.wait('@discover')
    cy.contains('.team-card', 'Coverage Team').within(() => cy.contains('button', 'Join').click())
    cy.wait('@join').its('request.method').should('eq', 'POST')
    cy.location('pathname').should('eq', '/app/teams/c/72')
  })

  it('N26 creates a private channel with selected members and reports duplicate names', () => {
    cy.intercept('GET', '/api/teams', { statusCode: 200, body: [team] }).as('teams')
    cy.intercept('GET', '/api/people', { statusCode: 200, body: [member] })
    cy.intercept('POST', '/api/teams/71/channels', { statusCode: 400, body: { error: 'A channel with this name already exists.' } }).as('createChannel')
    cy.visit('/app/teams')
    cy.wait('@teams')
    cy.contains('.team-row', 'Coverage Team').find('button.icon-btn').click()
    cy.get('.menu').contains('button', 'Add channel').click()
    cy.get('[role="dialog"]').within(() => {
      cy.contains('label', 'Channel name').find('input').type('Private Launch')
      cy.contains('label', 'Private — only specific team members can see it').click()
      cy.get('input[placeholder="Add team members"]').type('Team')
      cy.contains('button', 'Team Member').click()
      cy.contains('button', 'Create').click()
    })
    cy.wait('@createChannel').its('request.body').should((body) => {
      expect(body.name).to.eq('Private Launch')
      expect(body.is_private).to.eq(true)
      expect(body.member_ids).to.deep.equal([member.id])
    })
    cy.get('.toast.error').should('contain.text', 'already exists')
  })

  it('N27 posts a subject and important channel message with exact thread payload', () => {
    cy.intercept('GET', '/api/teams/71', { statusCode: 200, body: { ...team, members: [member] } })
    cy.intercept('GET', '/api/channels/72', { statusCode: 200, body: channel })
    cy.intercept('GET', '/api/channels/72/messages', { statusCode: 200, body: { messages: [], has_more: false } })
    cy.intercept('POST', '/api/channels/72/messages', { statusCode: 200, body: { id: 721, body: 'Review the rollout', subject: 'Release notes', sender: member } }).as('post')
    cy.visit('/app/teams/c/72')
    cy.contains('button', 'New conversation').click()
    cy.get('.composer').contains('button', 'Subject').click()
    cy.get('input[placeholder="Add a subject"]').type('Release notes')
    cy.get('button[title="Mark as important"]').click()
    cy.get('textarea[placeholder^="Start a new conversation"]').type('Review the rollout')
    cy.get('textarea[placeholder^="Start a new conversation"]').type('{enter}')
    cy.wait('@post').its('request.body').should((body) => {
      expect(body.body).to.eq('Review the rollout')
      expect(body.subject).to.eq('Release notes')
      expect(body.important).to.eq(true)
      expect(body.parent_id).to.be.undefined
    })
  })

  it('N28 opens a channel member profile and asserts the contact record', () => {
    cy.intercept('GET', '/api/teams/71', { statusCode: 200, body: { ...team, members: [member] } })
    cy.intercept('GET', '/api/channels/72', { statusCode: 200, body: channel })
    cy.intercept('GET', '/api/channels/72/messages', { statusCode: 200, body: { messages: [], has_more: false } })
    cy.intercept('GET', '/api/teams/71/members/88002', { statusCode: 200, body: { ...member, phone: '+15551234567' } }).as('profile')
    cy.visit('/app/teams/c/72')
    cy.contains('button', 'Members').click()
    cy.get('button[aria-label="View Team Member\'s profile"]').click()
    cy.wait('@profile')
    cy.get('[role="dialog"]').should('contain.text', 'team.member@ackord.test')
    cy.get('[role="dialog"] a[href="tel:+15551234567"]').should('be.visible')
  })

  it('N29 changes a team member role and verifies the owner-only API request', () => {
    cy.intercept('GET', '/api/teams', { statusCode: 200, body: [team] })
    cy.intercept('GET', '/api/teams/71', { statusCode: 200, body: { ...team, members: [{ ...member, team_role: 'member' }], my_role: 'owner' } }).as('teamDetail')
    cy.intercept('PATCH', '/api/teams/71/members/88002', { statusCode: 200, body: { ...member, team_role: 'owner' } }).as('role')
    cy.visit('/app/teams')
    cy.contains('.team-row', 'Coverage Team').find('button.icon-btn').click()
    cy.get('.menu').contains('button', 'Manage team').click()
    cy.wait('@teamDetail')
    cy.get('[role="dialog"]').within(() => {
      cy.get('.table-row button.icon-btn').click()
      cy.get('.menu').contains('button', 'Make owner').click()
    })
    cy.wait('@role').its('request.body').should('deep.equal', { role: 'owner' })
  })

  it('N30 cancels an archive confirmation and persists channel mute state', () => {
    cy.intercept('GET', '/api/teams/71', { statusCode: 200, body: { ...team, members: [member] } })
    cy.intercept('GET', '/api/channels/72', { statusCode: 200, body: channel })
    cy.intercept('GET', '/api/channels/72/messages', { statusCode: 200, body: { messages: [], has_more: false } })
    cy.intercept('PATCH', '/api/channels/72', { statusCode: 200, body: { ...channel, muted: true } }).as('channelUpdate')
    cy.on('window:confirm', () => false)
    cy.visit('/app/teams/c/72')
    cy.get('.detail-head .menu-wrap').last().find('button').click()
    cy.get('.menu').contains('button', 'Mute channel').click()
    cy.wait('@channelUpdate').its('request.body').should('deep.equal', { muted: true })
    cy.get('.detail-head .menu-wrap').last().find('button').click()
    cy.get('.menu').contains('button', 'Archive channel').click()
    cy.get('@channelUpdate.all').should('have.length', 1)
    cy.contains('h3', 'General').should('be.visible')
  })

  it('N31 limits the channel Files tab to channel-scoped records', () => {
    cy.intercept('GET', '/api/teams/71', { statusCode: 200, body: { ...team, members: [member] } })
    cy.intercept('GET', '/api/channels/72', { statusCode: 200, body: channel })
    cy.intercept('GET', '/api/channels/72/messages', { statusCode: 200, body: { messages: [], has_more: false } })
    cy.intercept('GET', '/api/channels/72/files', { statusCode: 200, body: [{ id: 7, filename: 'channel-plan.pdf', uploader: member.name, uploader_id: member.id, size: 1024, created_at: '2026-01-15T10:00:00Z' }] }).as('channelFiles')
    cy.visit('/app/teams/c/72')
    cy.contains('button', 'Files').click()
    cy.wait('@channelFiles')
    cy.contains('td', 'channel-plan.pdf').should('be.visible')
    cy.get('input[placeholder="Filter files"]').type('not-present')
    cy.contains('td', 'channel-plan.pdf').should('not.exist')
    cy.location('pathname').should('eq', '/app/teams/c/72')
  })

  it('N32 requests distinct day, week and month ranges and navigates to Today', () => {
    const ranges = []
    cy.intercept('GET', '/api/meetings*', (req) => {
      const url = new URL(req.url)
      const from = url.searchParams.get('from')
      const to = url.searchParams.get('to')
      if (from && to) {
        const days = Math.round((new Date(`${to}Z`) - new Date(`${from}Z`)) / 86400000)
        ranges.push({ from, to, days })
      }
      req.reply({ statusCode: 200, body: [] })
    }).as('calendar')
    cy.visit('/app/calendar')
    cy.wait('@calendar')
    cy.get('.calendar-view-switch').contains('button', 'Day').click()
    cy.wait('@calendar')
    cy.get('.calendar-view-switch').contains('button', 'Week').click()
    cy.wait('@calendar')
    cy.get('.calendar-view-switch').contains('button', 'Month').click()
    cy.wait('@calendar')
    cy.get('button[aria-label="Next month"]').click()
    cy.wait('@calendar')
    cy.get('.page-head').contains('button', 'Today').click()
    cy.wait('@calendar')
    cy.then(() => {
      const spans = ranges.map((r) => r.days)
      expect(spans).to.include(1)
      expect(spans).to.include(7)
      expect(spans.some((d) => d >= 28 && d <= 31)).to.eq(true)
    })
  })

  it('N33 validates required meeting title and submits attendee/email data', () => {
    cy.intercept('GET', '/api/meetings*', { statusCode: 200, body: [] })
    cy.intercept('POST', '/api/meetings', { statusCode: 400, body: { error: 'End time must be after start time.' } }).as('schedule')
    cy.visit('/app/calendar')
    cy.contains('button', 'New meeting').click()
    cy.get('[role="dialog"]').within(() => {
      cy.contains('button', 'Send invite').should('be.disabled')
      cy.contains('label', 'Title').find('input').type('Boundary meeting')
      cy.contains('label', 'Invite guests by email').find('input').type('guest@outside.test')
      cy.contains('label', 'Starts').find('input').clear().type('09:00')
      cy.contains('label', 'Ends').find('input').clear().type('08:00')
      cy.contains('button', 'Send invite').click()
    })
    cy.wait('@schedule').its('request.body').should((body) => {
      expect(body.title).to.eq('Boundary meeting')
      expect(body.emails).to.deep.equal(['guest@outside.test'])
      expect(new Date(body.end_at).getTime()).to.be.lessThan(new Date(body.start_at).getTime())
    })
    cy.contains('.toast.error', 'End time must be after start time.').should('be.visible')
    cy.get('[role="dialog"]').should('be.visible')
  })

  it('N34 persists an invitee RSVP and exposes response state', () => {
    let response = 'none'
    const meeting = {
      id: 74, title: 'RSVP review', start_at: '2026-01-15T10:00:00Z', end_at: '2026-01-15T10:30:00Z',
      organizer: { id: 77, name: 'Organizer' }, attendees: [{ id: 1, name: 'Admin', response: 'none' }], my_response: 'none',
    }
    cy.intercept('GET', '/api/meetings*', { statusCode: 200, body: [{ ...meeting, my_response: 'none' }] })
    cy.intercept('GET', '/api/meetings/74', (req) => req.reply({ statusCode: 200, body: { ...meeting, my_response: response } }))
    cy.intercept('POST', '/api/meetings/74/respond', (req) => {
      response = req.body.response
      req.reply({ statusCode: 200, body: { ...meeting, my_response: response } })
    }).as('respond')
    cy.visit('/app/calendar?m=74')
    cy.get('[role="dialog"]').contains('button', 'Tentative').click()
    cy.wait('@respond').its('request.body').should('deep.equal', { response: 'tentative' })
    cy.visit('/app/calendar?m=74')
    cy.get('[role="dialog"] .rsvp button.primary').should('contain.text', 'Tentative')
    cy.get('[role="dialog"]').contains('button', 'Cancel meeting').should('not.exist')
  })

  it('N35 opens the meeting deep link, downloads ICS and confirms cancellation', () => {
    const meeting = {
      id: 75, title: 'Deep linked meeting', start_at: '2026-01-15T10:00:00Z', end_at: '2026-01-15T10:30:00Z',
      organizer: { id: 1, name: 'Admin' }, attendees: [{ id: 1, name: 'Admin', response: 'accepted' }], my_response: null,
      join_url: '/join/test-code',
    }
    cy.intercept('GET', '/api/meetings*', { statusCode: 200, body: [{ ...meeting, my_response: null }] })
    cy.intercept('GET', '/api/auth/me', { statusCode: 200, body: { user: { id: 1, name: 'Admin', role: 'admin' }, tenant: { name: 'Coverage Org' } } })
    cy.intercept('GET', '/api/meetings/75', { statusCode: 200, body: meeting })
    cy.intercept('PATCH', '/api/meetings/75', { statusCode: 200, body: { ...meeting, cancelled: true } }).as('cancelMeeting')
    cy.visit('/app/calendar?m=75')
    cy.get('[role="dialog"]').contains('a', 'Add to Outlook / Google').should('have.attr', 'href').and('include', '/api/meetings/75/ics')
    cy.on('window:confirm', () => true)
    cy.get('[role="dialog"]').contains('button', 'Cancel meeting').click()
    cy.wait('@cancelMeeting').its('request.body').should('deep.equal', { cancelled: true })
  })

  it('N36 distinguishes an empty calendar response from a failed API request', () => {
    let failing = false
    cy.intercept('GET', '/api/meetings*', (req) => {
      if (failing) req.reply({ statusCode: 500, body: { error: 'Calendar temporarily unavailable.' } })
      else req.reply({ statusCode: 200, body: [] })
    }).as('calendar')
    cy.visit('/app/calendar')
    cy.wait('@calendar').its('response.body').should('deep.equal', [])
    cy.contains('h2', 'Calendar').should('be.visible')
    cy.get('.agenda-item, .event, .month-event').should('not.exist')
    cy.then(() => { failing = true })
    cy.intercept('GET', '/api/meetings*', { statusCode: 500, body: { error: 'Calendar temporarily unavailable.' } }).as('calendarFailure')
    cy.get('button[aria-label="Next week"]').click()
    cy.wait('@calendarFailure').its('response.statusCode').should('eq', 500)
    cy.get('[role="alert"]').should('contain.text', 'Calendar temporarily unavailable.')
    cy.get('.agenda-item, .event, .month-event').should('not.exist')
  })
})
