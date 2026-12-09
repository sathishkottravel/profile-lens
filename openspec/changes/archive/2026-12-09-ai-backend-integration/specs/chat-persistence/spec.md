# Spec Delta

## MODIFIED Requirements

### Requirement: History is saved in the browser
Every conversation's title, profile sources and messages SHALL be saved to the browser's local storage whenever they change, and SHALL NOT be stored anywhere else. Saved history SHALL be restored when the app is next opened in the same browser. When a backend is configured, a chat request SHALL send only the open conversation's question, its earlier messages and its profile URL to that backend, as context for the reply.

#### Scenario: Conversation survives a reload
- **WHEN** the user asks a question, the reply finishes, and the page is reloaded
- **THEN** the conversation appears in history with the same title, source and both messages

#### Scenario: Rename and delete are remembered
- **WHEN** the user renames one conversation, deletes another, and reloads the page
- **THEN** the renamed title is shown and the deleted conversation is not

#### Scenario: Only the open conversation is sent
- **WHEN** a backend is configured and the user asks a question in one of several saved conversations
- **THEN** the chat request contains that conversation's messages and no other conversation's
