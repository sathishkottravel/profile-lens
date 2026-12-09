# chat-persistence Specification

## Purpose

Keeps the user's conversation history in their own browser, so conversations, their profile sources and their messages survive a page reload without any server.

## Requirements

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

### Requirement: Sample history only on first visit
The sample conversations SHALL be shown only when the browser has no saved history. Once history has been saved, the saved history SHALL be shown instead, even if the user has deleted every conversation.

#### Scenario: First visit
- **WHEN** the app is opened in a browser with no saved history
- **THEN** the sidebar shows the sample conversations

#### Scenario: All conversations deleted
- **WHEN** the user deletes every conversation and reloads the page
- **THEN** the history stays empty and the sample conversations do not return

### Requirement: Interrupted replies are restored as stopped
A reply that was still pending or streaming when the page was closed SHALL be restored as a stopped reply that keeps the text saved so far.

#### Scenario: Reload during streaming
- **WHEN** the page is reloaded while a reply is streaming
- **THEN** after the reload that reply shows its saved partial text and is marked as stopped, and a new message can be sent

### Requirement: Attached files are not stored
For an attached document, only its name, size and type SHALL be saved; the file contents SHALL NOT be stored. After a reload, restored documents SHALL still be listed as the conversation's sources.

#### Scenario: CV after reload
- **WHEN** the user attaches `jane-cv.pdf` (240 KB) to a conversation and reloads the page
- **THEN** the conversation still lists `jane-cv.pdf` with its size, and no file contents were written to storage

### Requirement: Storage problems never break the chat
If saved history cannot be read (missing storage, unreadable data, or data from an unknown format version), the app SHALL start as on a first visit. If history cannot be saved, the chat SHALL keep working for the current visit and SHALL tell the user once that history is not being saved.

#### Scenario: Corrupted saved history
- **WHEN** the saved history is not valid and the app is opened
- **THEN** the app opens normally with the sample conversations and shows no error

#### Scenario: Storage full or blocked
- **WHEN** saving history fails because storage is full or unavailable
- **THEN** the conversation continues normally and a single notice says history couldn't be saved in this browser
