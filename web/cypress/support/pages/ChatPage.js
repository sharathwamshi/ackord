class ChatPage {
  createChatWith(name) {
    cy.get('button[title="New chat"]').click()
    cy.get('[role="dialog"]').within(() => {
      cy.get('input[placeholder="Who do you want to chat with?"]').type(name)
      cy.contains('button', name).click()
      cy.contains('button', 'Start chat').click()
    })
  }

  sendMessage(text) {
    cy.get('textarea[placeholder="Type a message"]').type(`${text}{enter}`)
  }

  expectMessage(text) {
    cy.contains('.msg-text', text).should('be.visible')
  }
}

export default ChatPage
