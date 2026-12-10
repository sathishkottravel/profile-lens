# Spec Delta

## MODIFIED Requirements

### Requirement: Mock assistant responses
When no backend is configured (mock mode), replies SHALL come from a local mock that streams canned Markdown replies chosen by the question's topic. Replies SHALL reference the conversation's profile source, SHALL cite the sources they draw on, and SHALL make no network requests. The mock SHALL wait briefly before the first part of a reply, and SHALL report a short tool activity while it does. A question containing the phrase `simulate error` (any letter case) SHALL make the first reply to that message fail after part of it has streamed; retries and all other questions SHALL succeed.

In addition, mock replies SHALL emit agent events:

- execution status;
- a tool call with input and output;
- retrieval references with an inline citation marker, when the conversation has a source;
- diagnostics with a mock trace ID, the chosen model and token counts.

These trigger phrases (any letter case) SHALL exercise the other paths:

- `simulate-approval`: an approval request, and a continuation for each decision;
- `simulate-tool-error`: a failed tool call followed by a normal reply;
- `simulate-table`: a structured table, a key-value block and a JSON block.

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

#### Scenario: Mock agent events
- **WHEN** in mock mode the user asks about skills in a conversation with a profile URL
- **THEN** the reply shows a finished tool card, a "Retrieved" list, an inline citation chip, and a Details panel with a mock trace ID and token counts

#### Scenario: Mock approval
- **WHEN** the user sends "Draft an intro email simulate-approval"
- **THEN** the reply pauses with an approval card; approving continues it with a confirmation, and rejecting continues it with an acknowledgement

#### Scenario: Mock tool error
- **WHEN** the user sends "What are their skills? simulate-tool-error"
- **THEN** the reply shows a failed tool card and still finishes with a reply

#### Scenario: Mock structured output
- **WHEN** the user sends "Compare their roles simulate-table"
- **THEN** the reply shows a table, a key-value list and a JSON block
