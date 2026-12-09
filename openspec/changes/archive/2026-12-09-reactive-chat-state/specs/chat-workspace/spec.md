# Spec Delta

## MODIFIED Requirements

### Requirement: Conversation history list
The sidebar SHALL list existing conversations, newest first, grouped by recency (Today, Yesterday, Previous 7 days, Older). The active conversation SHALL be visually marked. The list SHALL show the user's saved history, and SHALL be seeded with mock conversations only when the browser has no saved history.

#### Scenario: Seeded history
- **WHEN** the app is opened for the first time in a browser
- **THEN** the sidebar shows the seeded mock conversations under their recency groups

#### Scenario: Restored history
- **WHEN** the app is reopened in a browser that has saved history
- **THEN** the sidebar shows the saved conversations under their recency groups instead of the seeded ones

#### Scenario: Switching conversations
- **WHEN** the user selects a conversation in the list
- **THEN** the main area shows that conversation's profile source and messages, and the item is marked active

## ADDED Requirements

### Requirement: Empty history state
When there are no conversations, the sidebar SHALL show a short "No conversations yet" message in place of the list. The New chat button SHALL stay available.

#### Scenario: Last conversation deleted
- **WHEN** the user deletes the only remaining conversation
- **THEN** the sidebar shows "No conversations yet" and the welcome screen is shown

#### Scenario: Empty state ends on first message
- **WHEN** the history is empty and the user sends a message
- **THEN** the new conversation appears in the list and the empty message is no longer shown
