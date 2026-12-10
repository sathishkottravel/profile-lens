# Proposal

## Why

The chat currently shows an agent's work as a single transient activity line ("Reading linkedin.com…") that disappears when the reply ends. Users can't see:

- which tools ran, with what input, or what they returned;
- which passages a reply drew on, or which sentence relies on which source;
- which model answered, how long it took, or what it cost.

They also can't approve or reject an action before the agent takes it, or switch models. agent-api can now route to Gemini, OpenAI and Claude and is growing toward tool use, so the UI needs to show agent execution *transparently*. That means showing observable execution events: tool calls, retrieval, approvals and usage. It does not mean showing private model reasoning. The UI must also be fully usable in mock mode for development and tests.

## What Changes

- **Agent execution status.** A live status for the running reply: thinking, retrieving, calling a tool, awaiting approval or writing. It is driven by observable events, never by model reasoning text.
- **Tool invocation cards.** One card per tool call, showing its name, label, state (running, done or failed) and duration. Expanding a card reveals its input and its result or error. Cards are saved with the reply.
- **Retrieval references.** Passages the agent retrieved, each with its source, snippet and (optionally) score and location, listed under the reply and expandable.
- **Inline source citations.** Numbered markers in the reply text, such as `[1]`, render as citation chips. Each chip links to its source, and hovering or focusing it shows a preview.
- **Human-in-the-loop approval.** When the agent asks to run an action, the reply shows an approval card listing the action and its parameters. Approve or Reject sends the decision, and the same reply continues. A reply awaiting a decision can be left and resumed later.
- **Structured response rendering.** Tables, key-value lists and JSON blocks sent as structured events render as proper UI, with copy support. They do not render as raw Markdown.
- **Diagnostics panel.** A collapsible panel per reply showing the trace ID (copyable), model, latency (time to first token and total) and token usage (input, output and total).
- **Select model.** A model picker in the chat header. It lists the models the backend offers (`GET /models`), or mock models in mock mode. The choice is remembered and sent with each question.
- **Clear history.** A sidebar action that deletes all saved conversations after a confirmation.
- **Protocol extension (backward compatible, still `protocolVersion: 1`).** New optional stream events (`status`, `retrieval`, `approval-request`, `structured`, `diagnostics`) and new optional fields on existing events and requests (`model`, `approval`, tool `input` and `output`, citation `marker`). Older apps ignore them, because unknown event types and fields are already ignored. All of this is documented in `docs/backend-protocol.md`.
- **Mock agent events.** Mock mode emits every new event type. Documented trigger keywords (for example `simulate-approval`, `simulate-tool-error` and `simulate-table`) exercise each path in development and tests.
- **ngx-prompt-kit components.** These are reused through its generator: `tool`, `approval`, `source`, `steps`, `code-block`, `model-selector` and `usage-card`, plus the Spartan helm primitives they need. Components already in the project (`chat-turn`, `markdown`, `message-actions-bar`) are extended, not replaced.

## Capabilities

### New Capabilities

- `agent-activity`: execution status, tool invocation cards with expandable results, retrieval references, and saving these with the reply. Observable events only.
- `agent-approvals`: approval requests, approve and reject decisions, resuming the reply, and pending approvals across reloads.
- `structured-replies`: rendering tables, key-value lists and JSON blocks from structured events.
- `reply-diagnostics`: the per-reply diagnostics panel (trace ID, model, latency, token usage).
- `model-selection`: listing available models, choosing one, remembering the choice, and sending it with requests.

### Modified Capabilities

- `reply-citations`: adds inline numbered citation markers in reply text.
- `chat-workspace`: adds Clear history (delete all conversations, with confirmation).
- `assistant-backend`: adds the optional protocol extension (new events, the request `model` and `approval` fields, and `GET /models`).
- `chat-conversation`: the mock mode requirement now also covers agent events and their trigger keywords.

## Impact

- **Code (profile-lens):**
  - `src/app/chat/models/chat.models.ts`: new optional reply fields for steps, retrievals, approval, structured blocks and diagnostics.
  - `infrastructure/chat-api/protocol.ts`: event types and parsers.
  - `http-chat-api.ts` and `mock-chat-api.ts`.
  - `state/chat-store.ts`: event reduction, approvals, model choice and clear all.
  - `chat-history-storage.ts`: saving the new fields.
  - UI: `chat-thread`, `chat-header`, `chat-sidebar`, `reply-sources`, plus new components for agent steps, diagnostics and structured blocks.
- **Generated code:** new folders under `libs/prompt-kit/*`, plus Spartan helm components (`badge`, `card`, `collapsible`, `spinner`, `alert-dialog` and others as the generators require). These are all source the project owns, with no new runtime dependency on the generator.
- **Docs:** `docs/backend-protocol.md` (the extension) and `docs/chat-components.md`.
- **Compatibility:**
  - Old saved conversations load unchanged, because the new fields are optional.
  - Protocol v1 backends keep working; the new UI simply shows less.
  - The current agent-api keeps working, because it already ignores unknown request fields and serves `GET /models`.
- **Follow-up (separate change in agent-api):** emit the new events (tool input and output, retrieval, usage, trace ID and approvals), and accept `approval` in `/chat`.
- **Not in scope:**
  - Showing chain-of-thought or reasoning text (deliberately excluded).
  - Server-side history.
  - Real tools that need approval in agent-api.
