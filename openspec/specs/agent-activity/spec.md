# agent-activity Specification

## Purpose
Shows what an AI agent observably does while it answers (its execution phase, the tools it calls, and the passages it retrieves), so users can follow and verify a reply without exposing private model reasoning.

## Requirements

### Requirement: Agent execution status
While a reply is pending or streaming, the reply SHALL show the agent's current execution phase. The phase SHALL be one of thinking, retrieving, calling a tool, awaiting approval or writing, with an optional short label. The status SHALL be announced politely to assistive technology, and SHALL disappear when the reply ends.

#### Scenario: Phases during a reply
- **WHEN** a reply streams a `retrieving` status, then a tool call, then text
- **THEN** the status shows "Retrieving", then "Calling a tool" with the tool's label, then "Writing", and is gone when the reply finishes

#### Scenario: Backend without status events
- **WHEN** a backend sends only protocol v1 events
- **THEN** the reply shows "Thinking" until text arrives and "Writing" while text streams

### Requirement: Only observable events are shown
The status, tool cards and retrieval references SHALL be built only from execution events. These are status, tool calls, retrieval, approvals and diagnostics. Model reasoning or chain-of-thought text SHALL NOT be displayed, even if a backend sends it.

#### Scenario: Reasoning event ignored
- **WHEN** a backend sends an event of type `reasoning` with text
- **THEN** the text is not shown anywhere in the reply, and the reply continues normally

### Requirement: Tool invocation cards
Each tool call in a reply SHALL appear as a card in the order the calls started. A card SHALL show the tool's label (or its name), its state (running, done or failed) and how long it ran. Cards SHALL appear as soon as the call starts and SHALL update when it ends.

#### Scenario: Tool runs and finishes
- **WHEN** a reply starts tool `search_profile` labelled "Searching the profile" and later ends it successfully
- **THEN** a card "Searching the profile" shows as running, then as done with its duration

#### Scenario: Tool fails
- **WHEN** a tool call ends with status `error` and the error text "Page not reachable"
- **THEN** its card shows a failed state, and the reply continues

### Requirement: Expandable tool details
A tool card SHALL be collapsed by default. Expanding it SHALL reveal the call's input and its output or error, formatted as readable JSON. A card SHALL be operable by keyboard and SHALL expose its expanded state to assistive technology. Input or output longer than a set limit SHALL be truncated, with the option to show all of it.

#### Scenario: Inspect a tool result
- **WHEN** the user expands a finished tool card whose input was `{ "query": "skills" }`
- **THEN** the card shows that input and the tool's output, and `aria-expanded` is `true`

### Requirement: Retrieval references
When the agent reports retrieved passages, the reply SHALL list them under a "Retrieved" heading. Each item SHALL show its source label, its snippet, and its score and location when they are given. Only passages from sources the conversation had when the question was sent SHALL be shown. The list SHALL be collapsed to a count by default and expandable.

#### Scenario: Passages retrieved
- **WHEN** a reply reports two passages from the profile URL with snippets
- **THEN** a "Retrieved (2)" control is shown, and expanding it lists both snippets with the source label

#### Scenario: Passage from an unknown source
- **WHEN** a retrieval event names a source the conversation doesn't have
- **THEN** that passage is not shown

### Requirement: Agent details are kept with the reply
A reply's tool cards, retrieval references, diagnostics and approval outcome SHALL be saved with the conversation and SHALL be shown again after a reload. The live execution status SHALL NOT be saved. A tool still running when a reply is stopped or interrupted SHALL be saved as stopped, not as running.

#### Scenario: Reload after a reply with tools
- **WHEN** a reply used two tools and the page is reloaded
- **THEN** the reply shows the same two cards with their states and details

#### Scenario: Stopped during a tool call
- **WHEN** the user stops a reply while a tool card is running
- **THEN** the card shows as stopped, and stays stopped after a reload
