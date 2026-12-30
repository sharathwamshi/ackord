describe('Activity feed error handling', () => {
  beforeEach(() => {
    cy.loginAsAdmin()
  })

  it('shows a retryable error instead of the empty state when the feed fails', () => {
    cy.visit('/app/teams')
    cy.get('.shell').should('be.visible')

    let failFeed = true
    let feedRequests = 0
    cy.intercept('GET', '/api/notifications', (request) => {
      feedRequests += 1
      if (failFeed) {
        request.alias = feedRequests === 1 ? 'activityFeedInitial' : 'activityFeedStale'
        request.reply({
          statusCode: 500,
          body: { error: 'Activity feed is unavailable.' },
          delay: feedRequests > 1 ? 1000 : 0,
        })
      } else {
        request.alias = 'activityFeedRetry'
        request.reply({ statusCode: 200, body: [] })
      }
    }).as('activityFeed')

    cy.visit('/app/activity')
    cy.wait('@activityFeedInitial').its('response.statusCode').should('eq', 500)
    cy.get('[role="alert"]').should('contain.text', 'Activity feed is unavailable.')
    cy.contains('h3', "You're all caught up").should('not.exist')
    cy.get('@activityFeed.all').should('have.length', 2)

    cy.then(() => { failFeed = false })
    cy.contains('button', 'Try again').click()
    cy.wait('@activityFeedRetry').its('response.statusCode').should('eq', 200)
    cy.wait('@activityFeedStale').its('response.statusCode').should('eq', 500)
    cy.contains('h3', "You're all caught up").should('be.visible')
    cy.get('[role="alert"]').should('not.exist')
  })

  it('reports a failed mark-all-read request without changing the unread item', () => {
    const notification = {
      id: 920001,
      kind: 'mention',
      read: false,
      title: 'A test mention',
      body: 'Unread notification for the Activity error test.',
      created_at: '2026-01-15T10:00:00.000Z',
      actor: null,
      link: '',
    }

    cy.intercept('GET', '/api/notifications', { statusCode: 200, body: [notification] }).as('activityFeed')
    cy.intercept('POST', '/api/notifications/read', {
      statusCode: 500,
      body: { error: 'Could not mark notifications as read.' },
    }).as('markAllRead')

    cy.reload()
    cy.wait('@activityFeed')
    cy.contains('.activity-row', 'A test mention').should('have.class', 'unread')
    cy.contains('button', 'Mark all read').click()

    cy.wait('@markAllRead').its('response.statusCode').should('eq', 500)
    cy.get('.toast.error').should('contain.text', 'Could not mark notifications as read.')
    cy.contains('.activity-row', 'A test mention').should('have.class', 'unread')
  })

  it('reports a failed single-notification read and keeps its unread state', () => {
    const notification = {
      id: 920002,
      kind: 'reply',
      read: false,
      title: 'A test reply',
      body: 'Unread reply for the Activity error test.',
      created_at: '2026-01-15T10:00:00.000Z',
      actor: null,
      link: '',
    }

    cy.intercept('GET', '/api/notifications', { statusCode: 200, body: [notification] }).as('activityFeed')
    cy.intercept('POST', '/api/notifications/read', {
      statusCode: 500,
      body: { error: 'Could not mark notification as read.' },
    }).as('markNotificationRead')

    cy.reload()
    cy.wait('@activityFeed')
    cy.contains('.activity-row', 'A test reply').click()

    cy.wait('@markNotificationRead').then(({ request, response }) => {
      expect(request.body).to.deep.equal({ ids: [notification.id] })
      expect(response.statusCode).to.eq(500)
    })
    cy.get('.toast.error').should('contain.text', 'Could not mark notification as read.')
    cy.contains('.activity-row', 'A test reply').should('have.class', 'unread')
  })
})
