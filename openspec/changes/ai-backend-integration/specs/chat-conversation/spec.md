# Spec Delta

## ADDED Requirements

### Requirement: Live assistant activity
While a reply is pending or streaming, the thread SHALL show a short activity line under it that names what the assistant is doing, such as reading the profile or running a tool. The line SHALL update as activities start and end, SHALL be announced politely to assistive technology, and SHALL disappear when the reply ends. Activity SHALL NOT be saved with the reply.

#### Scenario: Tool running during a reply
- **WHEN** the assistant starts a tool labelled "Reading linkedin.com" while a reply is generating
- **THEN** the line "Reading linkedin.com…" is shown under the reply until that tool ends

#### Scenario: Activity gone when the reply ends
- **WHEN** the reply finishes, fails or is stopped
- **THEN** no activity line is shown for it, including after a reload

## MODIFIED Requirements

### Requirement: Mock assistant responses
When no backend is configured (mock mode), replies SHALL come from a local mock that streams canned Markdown replies chosen by the question's topic. Replies SHALL reference the conversation's profile source, SHALL cite the sources they draw on, and SHALL make no network requests. The mock SHALL wait briefly before the first part of a reply, and SHALL report a short tool activity while it does. A question containing the phrase `simulate error` (any letter case) SHALL make the first reply to that message fail after part of it has streamed; retries and all other questions SHALL succeed.

#### Scenario: Profile-aware mock reply
- **WHEN** the user asks about skills in a conversation whose source is `https://example.com/jane`
- **THEN** a skills-themed Markdown reply that mentions that source streams in progressively, and cites that source when it finishes

#### Scenario: No network use
- **WHEN** any message is sent in mock mode
- **THEN** no HTTP request is made by the chat feature

#### Scenario: Simulated failure
- **WHEN** the user sends "What are their skills? simulate error"
- **THEN** part of a reply streams in and the reply then fails, and retrying it produces a complete reply

#### Scenario: Mock activity
- **WHEN** a mock reply to a conversation with a profile source is pending
- **THEN** an activity line names the source being read

### Requirement: Failed replies offer retry
When a reply fails, it SHALL keep any text that had already arrived and SHALL show an error message that matches the kind of failure. A Retry action SHALL be offered when retrying can help. Retry SHALL replace the failed reply with a new reply to the same user message. Sending a new message SHALL also be allowed after a failure.

#### Scenario: Failure keeps the partial reply
- **WHEN** a reply fails with a retryable error after part of it has streamed
- **THEN** the partial text stays visible, followed by an error message and a Retry action, and the send button returns

#### Scenario: Retrying a failed reply
- **WHEN** the user activates Retry on a failed reply
- **THEN** the failed reply is replaced by a new pending reply to the same question, and earlier messages are unchanged

#### Scenario: Only the latest reply can be retried
- **WHEN** a failed reply is followed by a newer exchange
- **THEN** the older failed reply still shows its error message but no Retry action

#### Scenario: Non-retryable failure
- **WHEN** a reply fails because the backend rejected the request as invalid
- **THEN** the reply shows a message that the request couldn't be handled and no Retry action, and a new message can be sent

#### Scenario: Backend unreachable
- **WHEN** the backend can't be reached
- **THEN** the reply shows a message that the assistant couldn't be reached and offers Retry
