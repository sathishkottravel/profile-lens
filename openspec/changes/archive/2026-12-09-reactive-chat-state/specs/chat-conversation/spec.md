# Spec Delta

## MODIFIED Requirements

### Requirement: Mock assistant responses
Until a backend exists, replies SHALL come from a local mock that streams canned Markdown replies chosen by the question's topic. Replies SHALL reference the conversation's profile source, SHALL cite the sources they draw on, and SHALL make no network requests. The mock SHALL wait briefly before the first part of a reply. A question containing the phrase `simulate error` (any letter case) SHALL make the first reply to that message fail after part of it has streamed; retries and all other questions SHALL succeed.

#### Scenario: Profile-aware mock reply
- **WHEN** the user asks about skills in a conversation whose source is `https://example.com/jane`
- **THEN** a skills-themed Markdown reply that mentions that source streams in progressively, and cites that source when it finishes

#### Scenario: No network use
- **WHEN** any message is sent
- **THEN** no HTTP request is made by the chat feature

#### Scenario: Simulated failure
- **WHEN** the user sends "What are their skills? simulate error"
- **THEN** part of a reply streams in and the reply then fails, and retrying it produces a complete reply

## ADDED Requirements

### Requirement: Pending reply indicator
After a message is sent and before any reply text has arrived, the assistant's place in the thread SHALL show a "Thinking…" indicator that is announced to assistive technology. The indicator SHALL be replaced by the reply text as soon as it starts arriving. The stop button SHALL be available while the reply is pending.

#### Scenario: Waiting for the first words
- **WHEN** the user sends a message
- **THEN** a "Thinking…" indicator appears where the reply will be, until the first reply text replaces it

#### Scenario: Stopping before any text
- **WHEN** the user activates stop while the reply is still pending
- **THEN** the indicator disappears, the reply is marked as stopped with no text, and the send button returns

### Requirement: Failed replies offer retry
When a reply fails, it SHALL keep any text that had already arrived and SHALL show an error message with a Retry action. Retry SHALL replace the failed reply with a new reply to the same user message. Sending a new message SHALL also be allowed after a failure.

#### Scenario: Failure keeps the partial reply
- **WHEN** a reply fails after part of it has streamed
- **THEN** the partial text stays visible, followed by an error message and a Retry action, and the send button returns

#### Scenario: Retrying a failed reply
- **WHEN** the user activates Retry on a failed reply
- **THEN** the failed reply is replaced by a new pending reply to the same question, and earlier messages are unchanged

#### Scenario: Only the latest reply can be retried
- **WHEN** a failed reply is followed by a newer exchange
- **THEN** the older failed reply still shows its error message but no Retry action
