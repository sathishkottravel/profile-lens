# chat-conversation Specification

## Purpose

Lets users ask questions about a person and read the answers: a welcome screen with suggested prompts, a scrollable thread of user and assistant messages rendered as Markdown, a composer with send and stop, copy and regenerate actions, and a mock assistant used until a backend exists.

## Requirements

### Requirement: Welcome screen with suggested prompts
An empty conversation SHALL show a welcome screen with a short heading and at least four suggested prompts about the person (for example, a career summary or key skills). Selecting a suggestion SHALL send it as the user's message.

#### Scenario: Using a suggestion
- **WHEN** the user selects a suggested prompt in an empty conversation
- **THEN** the welcome screen is replaced by the thread, with that prompt as the first user message, followed by an assistant reply

#### Scenario: Welcome hidden once chatting
- **WHEN** a conversation has at least one message
- **THEN** the welcome screen is not shown

### Requirement: Scrollable conversation thread
Messages SHALL be shown in chronological order in a scrollable area that follows new content while the user is at the bottom. When the user has scrolled up, a "scroll to latest" control SHALL appear and new content SHALL NOT force-scroll the view.

#### Scenario: Following a streaming reply
- **WHEN** an assistant reply streams in while the user is at the bottom of the thread
- **THEN** the view stays pinned to the latest content

#### Scenario: Reading history while a reply streams
- **WHEN** the user has scrolled up and a reply keeps streaming
- **THEN** the scroll position is kept and a scroll-to-latest control is shown, which returns to the bottom when activated

### Requirement: User and assistant messages
User messages SHALL appear as right-aligned bubbles that keep line breaks and show text literally. Assistant messages SHALL appear left-aligned and unboxed, with no avatar decoration beyond a minimal label.

#### Scenario: User text is not interpreted
- **WHEN** the user sends `**bold** <b>tag</b>`
- **THEN** the user bubble shows those characters literally

### Requirement: Markdown rendering of assistant replies
Assistant replies SHALL render Markdown: headings, emphasis, lists, links, tables, blockquotes, inline code and fenced code blocks. Rendered HTML SHALL be sanitized, and links SHALL open safely in a new tab.

#### Scenario: Formatted reply
- **WHEN** an assistant reply contains a list, a table and a fenced code block
- **THEN** they render as a list, a table and a code block, not as raw Markdown syntax

#### Scenario: Unsafe HTML is neutralized
- **WHEN** an assistant reply contains `<script>` or an `onerror` attribute
- **THEN** no script runs and the unsafe markup is removed

### Requirement: Prompt composer
The composer SHALL grow with its content up to a maximum height and then scroll. Enter SHALL send and Shift+Enter SHALL insert a new line. Send SHALL be disabled while the trimmed input is empty. After sending, the input SHALL clear.

#### Scenario: Auto-expanding input
- **WHEN** the user types several lines
- **THEN** the input grows to fit them until the maximum height, after which it scrolls

#### Scenario: Empty input cannot be sent
- **WHEN** the input contains only whitespace
- **THEN** the send button is disabled and Enter sends nothing

### Requirement: Stop generating
While an assistant reply is generating, the send button SHALL be replaced by a stop button. Stopping SHALL end the reply immediately, keep the text produced so far and restore the send button.

#### Scenario: Stopping a reply
- **WHEN** the user activates stop while a reply is streaming
- **THEN** streaming ends, the partial reply stays in the thread, and the send button returns

#### Scenario: One reply at a time
- **WHEN** a reply is generating
- **THEN** a new message cannot be sent until the reply finishes or is stopped

### Requirement: Copy response
Each completed assistant reply SHALL offer a copy action that puts the reply's Markdown source on the clipboard and briefly confirms success.

#### Scenario: Copying a reply
- **WHEN** the user activates copy on an assistant reply
- **THEN** the reply text is written to the clipboard and a "Copied" confirmation is shown and announced

### Requirement: Regenerate response
The latest completed assistant reply SHALL offer a regenerate action that replaces it with a newly generated reply to the same user message.

#### Scenario: Regenerating
- **WHEN** the user activates regenerate on the latest reply
- **THEN** that reply is replaced by a new streaming reply, and earlier messages are unchanged

### Requirement: Mock assistant responses
When no backend is configured (mock mode), replies SHALL come from a local mock that streams canned Markdown replies chosen by the question's topic. Replies SHALL reference the conversation's profile source, SHALL cite the sources they draw on, and SHALL make no network requests. The mock SHALL wait briefly before the first part of a reply, and SHALL report a short tool activity while it does.

#### Scenario: Profile-aware mock reply
- **WHEN** the user asks about skills in a conversation whose source is `https://example.com/jane`
- **THEN** a skills-themed Markdown reply that mentions that source streams in progressively, and cites that source when it finishes

#### Scenario: No network use
- **WHEN** any message is sent in mock mode
- **THEN** no HTTP request is made by the chat feature

#### Scenario: Mock activity
- **WHEN** a mock reply to a conversation with a profile source is pending
- **THEN** an activity line names the source being read

### Requirement: Mock agent events
In mock mode, replies SHALL emit agent events:

- execution status;
- a tool call with input and output;
- retrieval references with an inline citation marker, when the conversation has a source;
- diagnostics with a mock trace ID, the chosen model and token counts.

#### Scenario: Mock agent events
- **WHEN** in mock mode the user asks about skills in a conversation with a profile URL
- **THEN** the reply shows a finished tool card, a "Retrieved" list, an inline citation chip, and a Details panel with a mock trace ID and token counts

### Requirement: Mock trigger phrases
In mock mode, these phrases in a question (any letter case) SHALL exercise the failure and agent paths:

- `simulate error`: the first reply to that message fails after part of it has streamed; retries and all other questions succeed;
- `simulate-approval`: an approval request, and a continuation for each decision;
- `simulate-tool-error`: a failed tool call followed by a normal reply;
- `simulate-table`: a structured table, a key-value block and a JSON block.

#### Scenario: Simulated failure
- **WHEN** the user sends "What are their skills? simulate error"
- **THEN** part of a reply streams in and the reply then fails, and retrying it produces a complete reply

#### Scenario: Mock approval
- **WHEN** the user sends "Draft an intro email simulate-approval"
- **THEN** the reply pauses with an approval card; approving continues it with a confirmation, and rejecting continues it with an acknowledgement

#### Scenario: Mock tool error
- **WHEN** the user sends "What are their skills? simulate-tool-error"
- **THEN** the reply shows a failed tool card and still finishes with a reply

#### Scenario: Mock structured output
- **WHEN** the user sends "Compare their roles simulate-table"
- **THEN** the reply shows a table, a key-value list and a JSON block

### Requirement: Pending reply indicator
After a message is sent and before any reply text has arrived, the assistant's place in the thread SHALL show a "Thinking…" indicator that is announced to assistive technology. The indicator SHALL be replaced by the reply text as soon as it starts arriving. The stop button SHALL be available while the reply is pending.

#### Scenario: Waiting for the first words
- **WHEN** the user sends a message
- **THEN** a "Thinking…" indicator appears where the reply will be, until the first reply text replaces it

#### Scenario: Stopping before any text
- **WHEN** the user activates stop while the reply is still pending
- **THEN** the indicator disappears, the reply is marked as stopped with no text, and the send button returns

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

### Requirement: Live assistant activity
While a reply is pending or streaming, the thread SHALL show a short activity line under it that names what the assistant is doing, such as reading the profile or running a tool. The line SHALL update as activities start and end, SHALL be announced politely to assistive technology, and SHALL disappear when the reply ends. Activity SHALL NOT be saved with the reply.

#### Scenario: Tool running during a reply
- **WHEN** the assistant starts a tool labelled "Reading linkedin.com" while a reply is generating
- **THEN** the line "Reading linkedin.com…" is shown under the reply until that tool ends

#### Scenario: Activity gone when the reply ends
- **WHEN** the reply finishes, fails or is stopped
- **THEN** no activity line is shown for it, including after a reload
