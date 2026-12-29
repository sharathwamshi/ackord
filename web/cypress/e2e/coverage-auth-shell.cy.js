describe('Coverage additions: authentication and shell', () => {
  const member = { id: 740001, name: 'Invited Member', email: 'invitee@ackord.test', role: 'member', status: 'available' }
  const tenant = { id: 740001, name: 'Invite Org', brand_color: '#4F46E5', members_can_create_teams: true }

  it('N01 accepts a valid invite and creates a member session', () => {
    cy.clearLocalStorage()
    cy.intercept('GET', '/api/auth/invite/valid-token', { statusCode: 200, body: { org: tenant.name, email: member.email } })
    cy.intercept('POST', '/api/auth/accept-invite', { statusCode: 200, body: { token: 'invite-token', user: member, tenant } }).as('acceptInvite')
    cy.intercept('GET', '/api/people', { statusCode: 200, body: [] })
    cy.intercept('GET', '/api/badges', { statusCode: 200, body: { activity: 0, chat: 0, teams: 0 } })
    cy.intercept('GET', '/api/notifications', { statusCode: 200, body: [] })
    cy.visit('/invite/valid-token')
    cy.contains('h2', 'Join Invite Org').should('be.visible')
    cy.contains('label', 'Your full name').find('input').type(member.name)
    cy.contains('label', 'Choose a password').find('input').type('Valid-Password-2026!', { log: false })
    cy.contains('button', 'Join').click()
    cy.wait('@acceptInvite').its('response.statusCode').should('eq', 200)
    cy.location('pathname').should('eq', '/app/activity')
    cy.window().its('localStorage').invoke('getItem', 'ackord.token').should('eq', 'invite-token')
  })

  it('N02 validates forgot-password input and reports the generic success state', () => {
    cy.clearLocalStorage()
    cy.intercept('POST', '/api/auth/forgot-password', { statusCode: 200, body: { message: 'If that email is registered, a reset link has been sent.' } }).as('forgot')
    cy.visit('/forgot-password')
    cy.contains('button', 'Send reset link').click()
    cy.get('@forgot.all').should('have.length', 0)
    cy.get('input[type="email"]').type('unknown@ackord.test')
    cy.contains('button', 'Send reset link').click()
    cy.wait('@forgot').its('response.body.message').should('contain', 'If that email is registered')
    cy.contains('.form-success', 'If that email is registered').should('be.visible')
  })

  it('N03 validates reset-password mismatch, token error, and successful reset', () => {
    cy.clearLocalStorage()
    cy.intercept('POST', '/api/auth/reset-password', (req) => {
      if (req.body.token === 'expired') req.reply({ statusCode: 400, body: { error: 'This reset link is invalid or has expired.' } })
      else req.reply({ statusCode: 200, body: { message: 'Password reset.' } })
    }).as('resetPassword')
    cy.visit('/reset-password/expired')
    cy.contains('label', 'New password').find('input').type('Valid-Password-2026!', { log: false })
    cy.contains('label', 'Confirm password').find('input').type('Different-Password-2026!', { log: false })
    cy.contains('button', 'Reset password').click()
    cy.contains('.form-error', 'Passwords do not match.').should('be.visible')
    cy.get('@resetPassword.all').should('have.length', 0)
    cy.contains('label', 'Confirm password').find('input').clear().type('Valid-Password-2026!', { log: false })
    cy.contains('button', 'Reset password').click()
    cy.wait('@resetPassword').its('response.statusCode').should('eq', 400)
    cy.contains('.form-error', 'expired').should('be.visible')
    cy.visit('/reset-password/valid')
    cy.contains('label', 'New password').find('input').type('Valid-Password-2026!', { log: false })
    cy.contains('label', 'Confirm password').find('input').type('Valid-Password-2026!', { log: false })
    cy.contains('button', 'Reset password').click()
    cy.wait('@resetPassword').its('response.statusCode').should('eq', 200)
    cy.location('pathname').should('eq', '/login')
  })

  it('N04 blocks required and malformed signup fields and reports duplicate registration', () => {
    cy.clearLocalStorage()
    cy.intercept('POST', '/api/auth/register-org', { statusCode: 400, body: { error: 'An account with this email already exists.' } }).as('register')
    cy.visit('/signup')
    cy.contains('button', 'Create organisation').click()
    cy.get('@register.all').should('have.length', 0)
    cy.contains('label', 'Organisation name').find('input').type('Duplicate Org')
    cy.contains('label', 'Your full name').find('input').type('Test User')
    cy.contains('label', 'Work email').find('input').type('not-an-email')
    cy.contains('label', 'Password').find('input').type('short', { log: false })
    cy.get('input[type="email"]').then(($input) => expect($input[0].validity.typeMismatch).to.eq(true))
    cy.get('input[type="password"]').then(($input) => {
      expect($input[0].value.length).to.be.lessThan($input[0].minLength)
    })
    cy.contains('label', 'Work email').find('input').clear().type('duplicate@ackord.test')
    cy.contains('label', 'Password').find('input').clear().type('Valid-Password-2026!', { log: false })
    cy.contains('button', 'Create organisation').click()
    cy.wait('@register').its('response.statusCode').should('eq', 400)
    cy.contains('.form-error', 'already exists').should('be.visible')
  })

  it('N05 clears an expired session after an authenticated request returns 401', () => {
    cy.loginAsAdmin()
    cy.intercept('GET', '/api/notifications', { statusCode: 401, body: { error: 'Session expired.' } }).as('expiredSession')
    cy.intercept('GET', '/api/people*', { statusCode: 200, body: [] })
    cy.intercept('GET', '/api/badges*', { statusCode: 200, body: { activity: 0, chat: 0, teams: 0 } })
    cy.visit('/app/activity')
    cy.wait('@expiredSession')
    cy.location('pathname').should('eq', '/login')
    cy.window().its('localStorage').invoke('getItem', 'ackord.token').should('be.null')
    cy.visit('/app/teams')
    cy.location('pathname').should('eq', '/login')
  })

  it('N06 switches navigation and split layouts at mobile and desktop widths', () => {
    cy.loginAsAdmin()
    cy.viewport(375, 812)
    cy.get('.bottom-nav').should('be.visible')
    cy.get('.rail').should('not.be.visible')
    cy.get('.bottom-nav').contains('More').click()
    cy.contains('.menu button', 'Calls').should('be.visible')
    cy.viewport(800, 900)
    cy.get('.rail').should('be.visible')
    cy.get('.bottom-nav').should('not.be.visible')
    cy.viewport(1200, 900)
    cy.visit('/app/chat')
    cy.get('.panel').should('be.visible')
  })

  it('N07 supports keyboard global search, encoded query, clear and Escape', () => {
    cy.loginAsAdmin()
    cy.get('#global-search').should('be.visible')
    cy.window().then((window) => {
      window.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'e', ctrlKey: true, bubbles: true }))
    })
    cy.get('#global-search').should('have.focus').type('budget & plan{enter}')
    cy.location('pathname').should('eq', '/app/search')
    cy.location('search').should('eq', '?q=budget%20%26%20plan')
    cy.get('body').type('{esc}')
    cy.location('search').should('eq', '')
    cy.visit('/app/activity')
    cy.get('#global-search').should('be.visible')
    cy.window().then((window) => {
      window.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'e', ctrlKey: true, bubbles: true }))
    })
    cy.get('#global-search').type('query')
    cy.get('body').type('{esc}')
    cy.get('#global-search').should('have.value', '')
    cy.location('pathname').should('eq', '/app/activity')
  })

  it('N08 persists profile presence changes and reports update errors', () => {
    cy.loginAsAdmin()
    cy.intercept('PATCH', '/api/auth/me', (req) => req.reply({ statusCode: 200, body: { status: req.body.status } })).as('presence')
    cy.get('button[aria-label="Your profile and status"]').click()
    cy.contains('button', 'Busy').click()
    cy.wait('@presence').its('request.body').should('deep.equal', { status: 'busy' })
    cy.intercept('PATCH', '/api/auth/me', { statusCode: 500, body: { error: 'Could not update status.' } }).as('presenceError')
    cy.get('button[aria-label="Your profile and status"]').click()
    cy.get('.menu').contains('button', 'Busy').find('svg').should('exist')
    cy.contains('button', 'Do not disturb').click()
    cy.wait('@presenceError')
    cy.get('.toast.error').should('contain.text', 'Could not update status.')
  })

  it('N09 saves profile fields and exercises password settings', () => {
    cy.loginAsAdmin()
    cy.intercept('PATCH', '/api/auth/me', (req) => req.reply({ statusCode: 200, body: req.body })).as('saveProfile')
    cy.intercept('POST', '/api/auth/change-password', { statusCode: 200, body: { message: 'Password changed.' } }).as('changePassword')
    cy.get('button[aria-label="Your profile and status"]').click()
    cy.contains('button', 'Settings and profile').click()
    cy.get('[role="dialog"]').within(() => {
      cy.contains('label', 'Full name').find('input').clear().type('Updated Cypress User')
      cy.contains('label', 'Job title').find('input').clear().type('QA Architect')
      cy.contains('button', 'Save profile').click()
    })
    cy.wait('@saveProfile').its('request.body.title').should('eq', 'QA Architect')
    cy.contains('.toast', 'Profile saved.').should('be.visible')
    cy.get('[role="dialog"]').contains('button', 'Password').click()
    cy.get('[role="dialog"]').contains('button', 'Change password').should('be.disabled')
    cy.get('[role="dialog"]').contains('label', 'Current password').find('input').type(`old-${Date.now()}`, { log: false })
    cy.get('[role="dialog"]').contains('label', 'New password').find('input').type(`new-${Date.now()}`, { log: false })
    cy.get('[role="dialog"]').contains('button', 'Change password').click()
    cy.wait('@changePassword').its('request.body').should((body) => {
      expect(body).to.have.property('current').and.be.a('string').and.not.be.empty
      expect(body).to.have.property('new').and.be.a('string').and.have.length.at.least(8)
    })
    cy.contains('.toast', 'Password changed.').should('be.visible')
    cy.get('[role="dialog"]').contains('label', 'Current password').find('input').should('have.value', '')
    cy.get('[role="dialog"]').contains('label', 'New password').find('input').should('have.value', '')
  })

  it('N10 displays the browser notification permission state', () => {
    cy.loginAsAdmin()
    cy.get('button[aria-label="Your profile and status"]').click()
    cy.contains('button', 'Settings and profile').click()
    cy.get('[role="dialog"]').contains('button', 'Notifications').click()
    cy.get('[role="dialog"]').contains('Desktop notifications:').should('be.visible')
    cy.window().then((win) => {
      if ('Notification' in win) expect(['default', 'granted', 'denied']).to.include(win.Notification.permission)
    })
  })

  it('N11 refreshes shared data and reports a failed refresh', () => {
    cy.loginAsAdmin()
    let failPeople = false
    let peopleRequests = 0
    let badgeRequests = 0
    cy.intercept('GET', '/api/people', (req) => {
      peopleRequests += 1
      req.reply(failPeople
        ? { statusCode: 500, body: { error: 'People unavailable.' } }
        : { statusCode: 200, body: [] })
    }).as('refreshPeople')
    cy.intercept('GET', '/api/badges', (req) => {
      badgeRequests += 1
      req.reply({ statusCode: 200, body: { activity: 0, chat: 0, teams: 0 } })
    }).as('refreshBadges')
    cy.visit('/app/activity')
    cy.wait('@refreshPeople')
    cy.wait('@refreshBadges')
    cy.then(() => {
      const peopleBeforeRefresh = peopleRequests
      const badgesBeforeRefresh = badgeRequests
      cy.get('button[aria-label="Refresh"]').click()
      cy.contains('.toast', 'Refreshed').should('be.visible')
      cy.then(() => {
        expect(peopleRequests).to.be.greaterThan(peopleBeforeRefresh)
        expect(badgeRequests).to.be.greaterThan(badgesBeforeRefresh)
      })
    })
    cy.then(() => {
      const requestsBeforeFailure = peopleRequests
      failPeople = true
      cy.get('button[aria-label="Refresh"]').click()
      cy.contains('.toast.error', 'Could not refresh').should('be.visible')
      cy.then(() => expect(peopleRequests).to.be.greaterThan(requestsBeforeFailure))
    })
  })
})
