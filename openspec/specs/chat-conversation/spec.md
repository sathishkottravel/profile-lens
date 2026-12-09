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
Until a backend exists, replies SHALL come from a local mock that streams canned Markdown replies chosen by the question's topic. Replies SHALL reference the conversation's profile source and SHALL make no network requests.

#### Scenario: Profile-aware mock reply
- **WHEN** the user asks about skills in a conversation whose source is `https://example.com/jane`
- **THEN** a skills-themed Markdown reply that mentions that source streams in progressively

#### Scenario: No network use
- **WHEN** any message is sent
- **THEN** no HTTP request is made by the chat feature
