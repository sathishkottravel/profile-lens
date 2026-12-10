# chat-workspace Specification

## Purpose

Provides the Profile Lens application shell: a collapsible sidebar with conversation history and a new chat action, switching between conversations, light and dark themes, and layouts that work on desktop and mobile.

## Requirements

### Requirement: Chat workspace at the root route
The application SHALL render the chat workspace at the root route. The workspace has a sidebar and a main area containing a header, the conversation view and the composer.

#### Scenario: Opening the app
- **WHEN** a user opens the application root URL
- **THEN** the sidebar, a header with the sidebar toggle and theme toggle, and the main conversation area are shown

### Requirement: Collapsible sidebar on desktop
On viewports 768px wide and wider, the sidebar SHALL be visible by default and SHALL collapse and expand from a toggle in the header. When collapsed, the main area SHALL use the freed width.

#### Scenario: Collapse and expand
- **WHEN** the user activates the sidebar toggle on a desktop viewport
- **THEN** the sidebar collapses and the main area widens, and activating it again restores the sidebar

#### Scenario: Toggle is accessible
- **WHEN** the sidebar toggle is focused with the keyboard
- **THEN** it can be activated with Enter or Space and exposes its expanded or collapsed state to assistive technology

### Requirement: Off-canvas sidebar on mobile
On viewports narrower than 768px, the sidebar SHALL be hidden by default and open as an overlay drawer from the header toggle. It SHALL close on selection, on the close control, on backdrop click or on Escape.

#### Scenario: Open and dismiss on mobile
- **WHEN** the user opens the drawer on a mobile viewport and presses Escape
- **THEN** the drawer closes and focus returns to the toggle

#### Scenario: Selecting a conversation closes the drawer
- **WHEN** the user selects a conversation in the open mobile drawer
- **THEN** that conversation opens and the drawer closes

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

### Requirement: New chat
The sidebar SHALL provide a "New chat" button that starts an empty conversation and shows the welcome screen. A conversation SHALL appear in history once its first message is sent, titled from that message.

#### Scenario: Starting a new chat
- **WHEN** the user activates "New chat"
- **THEN** the main area shows the welcome screen with an empty composer and no profile source

#### Scenario: New conversation enters history
- **WHEN** the user sends the first message in a new chat
- **THEN** a conversation titled from that message appears at the top of the Today group and is active

### Requirement: Rename and delete conversations
Users SHALL be able to rename and delete conversations from the history list. Deleting the active conversation SHALL return to a new chat.

#### Scenario: Delete active conversation
- **WHEN** the user deletes the conversation that is currently open
- **THEN** it is removed from history and the welcome screen is shown

### Requirement: Light and dark themes
The workspace SHALL support light and dark themes with a neutral palette. On first visit the theme SHALL follow the system color-scheme preference. A header toggle SHALL switch themes, and the choice SHALL persist across reloads.

#### Scenario: System default
- **WHEN** a first-time user whose system prefers dark opens the app
- **THEN** the dark theme is applied

#### Scenario: Manual toggle persists
- **WHEN** the user switches to light and reloads the page
- **THEN** the light theme is applied without a visible flash of the other theme

### Requirement: Responsive layout
The workspace SHALL be usable from 360px to wide desktop widths without horizontal scrolling. Conversation content SHALL be centered with a readable maximum width on wide screens, and the composer SHALL stay visible at the bottom of the viewport.

#### Scenario: Narrow viewport
- **WHEN** the app is viewed at 360px width
- **THEN** no horizontal scrollbar appears and the composer, messages and header controls are fully visible and operable

#### Scenario: Wide viewport
- **WHEN** the app is viewed at 1440px width
- **THEN** message content is constrained to a centered column rather than spanning the full width

### Requirement: Empty history state
When there are no conversations, the sidebar SHALL show a short "No conversations yet" message in place of the list. The New chat button SHALL stay available.

#### Scenario: Last conversation deleted
- **WHEN** the user deletes the only remaining conversation
- **THEN** the sidebar shows "No conversations yet" and the welcome screen is shown

#### Scenario: Empty state ends on first message
- **WHEN** the history is empty and the user sends a message
- **THEN** the new conversation appears in the list and the empty message is no longer shown

### Requirement: Clear history
The sidebar SHALL offer a "Clear history" action whenever there is at least one conversation. Activating it SHALL ask for confirmation in a dialog that states how many conversations will be deleted and that this can't be undone. Confirming SHALL stop any reply in progress, delete all conversations from history and browser storage, and show the welcome screen. Cancelling SHALL change nothing. Clearing SHALL NOT bring back the sample history.

#### Scenario: Confirm clear
- **WHEN** the history has 5 conversations and the user activates "Clear history", then confirms
- **THEN** the history list shows its empty state, the welcome screen is shown, and the conversations are still gone after a reload

#### Scenario: Cancel clear
- **WHEN** the user activates "Clear history", then cancels
- **THEN** all conversations remain and focus returns to the "Clear history" action

#### Scenario: Nothing to clear
- **WHEN** the history is empty
- **THEN** no "Clear history" action is offered

#### Scenario: Clear during a reply
- **WHEN** a reply is streaming and the user confirms "Clear history"
- **THEN** the reply's request is aborted and all conversations are deleted
