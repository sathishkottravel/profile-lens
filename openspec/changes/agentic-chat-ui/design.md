# Design

## Context

The current reply pipeline:

- **Store loop:** `ChatStore.requestReply` (`src/app/chat/state/chat-store.ts`) consumes `ChatApiService.streamReply` events.
  - `text-delta` and `citation` update the `Message`.
  - `tool-start` and `tool-end` only drive a transient `_activity` line.
- **Persistence:** `Message` (`models/chat.models.ts`) is plain data, saved by `chat-history-storage.ts`.
- **Protocol:** `protocol.ts` parses events strictly for known types and returns `null` for unknown ones.
- **Mock mode:** `MockChatApi` streams canned replies with one tool event.
- **Rendering:** `chat-thread.ts` renders replies with `pk-chat-turn`, `pk-markdown`, `pk-message-actions-bar` and `app-reply-sources`. The header (`chat-header.ts`) and sidebar (`chat-sidebar.ts`, `pk-conversation-list`) hold global actions.
- **Components:** prompt-kit components are generated into `libs/prompt-kit` (path alias `@prompt-kit/*`), and Spartan helm components into `libs/ui` (`components.json`).

See proposal.md for the motivation.

## Goals / Non-Goals

**Goals:**

- One event model that drives the live UI, persistence and mocks alike.
- Backward compatibility with v1 backends and saved conversations.
- Reuse prompt-kit and Spartan components rather than writing new widgets.

**Non-Goals:**

- Rendering model reasoning: `reasoning` and `chain-of-thought` components are deliberately not used.
- The agent-api implementation (a follow-up change).
- Server-side state.
- Per-conversation model choice.

## Decisions

### 1. Reply data model: optional agent fields on `Message`

Extend `Message` with the following optional fields (all plain data, JSON-safe):

| Field | Shape |
|---|---|
| `steps?` | `ToolStep[]`, where `ToolStep = { id, name, label?, state: 'running'|'done'|'error'|'stopped', input?, output?, errorText?, startedAt, endedAt? }` |
| `retrievals?` | `Retrieval[]`, where `Retrieval = { sourceId, label, snippet, score?, location? }` |
| `blocks?` | `StructuredBlock[]`, a union of `table`, `key-value` and `json` |
| `approval?` | `{ id, title, description?, action?, severity, parameters, decision?: 'approve'|'reject' }` |
| `diagnostics?` | `{ traceId?, model?, inputTokens?, outputTokens?, totalTokens?, firstTokenMs?, totalMs? }` |
| `requestedModel?` | the model that was asked for |

- `MessageStatus` gains `'awaiting-approval'`.
- `Citation` gains `marker?: number`.
- Saved conversations without these fields load unchanged.
- On restore, a `running` step becomes `stopped`. This mirrors how interrupted replies are already restored as stopped.

*Alternative*: a generic `parts[]` array, as in the AI SDK. Rejected, because it would mean rewriting the existing text and citation handling and every consumer.

### 2. Protocol extension stays `protocolVersion: 1`

The design adds optional events and fields; see the delta spec for `assistant-backend`.

- **Why version 1 still works:** unknown event types are already ignored, and unknown fields are already ignored by both sides.
- **Shapes:**
  - `status { status: 'thinking'|'retrieving'|'calling-tool'|'awaiting-approval'|'writing', label? }`
  - `tool-start { …, input? }` and `tool-end { …, output?, errorText? }`
  - `retrieval { toolCallId?, references: [{ sourceId, snippet, title?, score?, location? }] }`
  - `approval-request { approvalId, title, description?, action?, severity?, parameters?: [{label, value}] }`
  - `structured { block: { kind: 'table', title?, columns: string[], rows: string[][] } | { kind: 'key-value', title?, items: [{label, value}] } | { kind: 'json', title?, data: unknown } }`
  - `diagnostics { traceId?, model?, usage?: { inputTokens?, outputTokens?, totalTokens? } }`
  - `citation.marker?: number`
  - `done.awaiting?: 'approval'`
- **Unknown block kinds:** a `structured` event with an unknown `kind` parses to `null` and is ignored, per spec. A known kind with a bad shape is a `protocol` error.
- **Requests:** `ChatRequest` gains optional `model` and `approval`.
- **Documentation:** `docs/backend-protocol.md` gets a new "Agent extension" section, with an example transcript.

*Alternative*: protocol v2. Rejected, because nothing breaks, and v2 would force agent-api to change in lockstep.

### 3. Store: one reducer for events

The `switch` in `requestReply` is replaced by a pure `applyEvent(reply, event, context)` function in `state/reply-reducer.ts`. It returns the next `Message` and the next live status. The reducer is unit-tested on its own.

- **Live status:** `_activity` becomes `_status: { replyId, phase, label } | null`. When no `status` events arrive, it is derived: `thinking` until the first delta, `calling-tool` while a step is running, and `writing` while text streams. This keeps the existing *Live assistant activity* line working.
- **Approval:** on `done` with `awaiting: 'approval'`, the reply is finished with status `awaiting-approval`. Nothing is lost.
- **Deciding:** `decide(replyId, decision)` re-enters `requestReply` with:
  - the same question and history;
  - `approval: { approvalId, decision }`;
  - a flag to **append** to the existing reply rather than create a new one.

  Text, steps and blocks accumulate. The decision is written to `approval.decision` before sending, which disables the buttons and prevents a double send.
- **Retry after a failed decision:** this reuses the same path.
- **Blocking new questions:** while the conversation's last reply is `awaiting-approval`, the composer's send is disabled, with a hint.

### 4. Latency and diagnostics

The store measures latency with `performance.now()`:

- `firstTokenMs`: from the request start to the first `text-delta`;
- `totalMs`: from the request start to the terminal event.

A `diagnostics` event fills in `traceId`, `model` and usage. `requestedModel` is the fallback for the model.

### 5. Components (reusing ngx-prompt-kit)

**Generated** with `ng g ngx-prompt-kit:<name>`. The generators add their Spartan dependencies (`badge`, `card`, `spinner`, `progress`, `input-group`, `avatar` and others) to `libs/ui`.

| Feature | Component | Notes |
|---|---|---|
| Tool cards and expandable details | **`pk-tool`** | Map `ToolStep` to `ToolPart`: running → `input-available`, done → `output-available`, error or stopped → `output-error`. It renders collapsible input and output. Truncation is a thin wrapper. |
| Grouping cards in a reply | **`steps`** (or `tool-steps`) | `app-agent-steps` wraps the cards and the retrieval list in a collapsible "N steps" group. |
| Approval | **`pk-approval`** | Inputs: title, description, action, severity, parameters and `pending`. Its `approved` and `rejected` outputs call `store.decide`. After a decision, a decided badge replaces it. |
| Inline citation chips and retrieval sources | **`source`** | `pk-source` with trigger and content (hover-card). |
| JSON blocks | **`code-block`** | Uses the existing `shiki`. |
| Model picker | **`model-selector`** | Fed from `SelectorModel[]` mapped from `/models` (maker from the provider prefix: google_genai → Google, openai → OpenAI, anthropic → Anthropic). Placed in `chat-header.ts`. |
| Token usage | **`usage-card`** | `display="inline"`, `[limit]="null"`, `unit="tokens"`, `label="Total tokens"`. It shows the total inside the diagnostics panel; input and output tokens are listed next to it. `token-counter` was considered but rejected, because it estimates tokens from text and can't display counts reported by the backend. |
| Diagnostics panel | `@spartan-ng/brain` collapsible (via the helm `collapsible`, added by the Spartan CLI) | A definition list with a copy button, reusing the existing message-actions copy feedback pattern. |
| Clear history confirmation | Spartan **`alert-dialog`** helm, added with `ng g @spartan-ng/cli:ui alert-dialog` | |
| Status line | — | Extends the existing activity line in `chat-thread.ts` with a phase icon and label. It is not a new component. |

**New app components** in `src/app/chat/ui/`: `agent-steps`, `approval-card` (a thin wrapper over `pk-approval` with the decided state), `structured-block`, `reply-diagnostics` and `clear-history-dialog`.

**Explicitly not used:** `reasoning`, `chain-of-thought`, `chain-of-thought-steps` (they render model reasoning).

### 6. Inline citation markers

After `pk-markdown` renders, a small post-processor in `utils/citation-markers.ts` turns text nodes matching `\[(\d+)\]` into `pk-source` chips, when the number matches a citation marker.

- **Where it acts:** it skips `code` and `pre` descendants, so markers inside code are never converted. It works on DOM text nodes, never on the Markdown string, so it can't create HTML injection.
- **How it attaches:** it runs from a directive on the markdown host, after each render while streaming. That is cheap, because it only scans new text nodes.
- **Accessible name:** "Source n: label".

*Alternative*: a custom `marked` extension. Rejected, because `pk-markdown` owns its pipeline.

### 7. Structured blocks rendering

`app-structured-block` uses `@switch` on `kind`:

- `table`: a `<table>` with `<caption>`, `<th scope="col">` and an `overflow-x-auto` wrapper;
- `key-value`: a `<dl>`;
- `json`: `pk-code-block` with `JSON.stringify(data, null, 2)`.

Interpolation only, with no `innerHTML`, so values always render as text. Copy is extended with `blockToMarkdown()` in `utils/structured.ts`.

### 8. Model selection state

A new `ModelStore` in `state/model-store.ts`:

- **Loading:** it loads `ChatApiService.listModels()`. `HttpChatApi` calls `GET {apiBaseUrl}/models`; `MockChatApi` returns three mock models (`mock:fast` as the default, plus `mock:smart` and `mock:echo`).
- **State:** it exposes `models`, `defaultId` and `selectedId`.
- **Persistence:** the choice is saved in `localStorage` under `profile-lens.model`, through `readItem` and `writeItem` from the existing `browser-storage.ts`, using the `BROWSER_STORAGE` token. A stale id is dropped once the list loads.
- **Sending:** `requestReply` reads `selectedId` at send time, sets `model` on the request, and sets `requestedModel` on the reply.

### 9. Clear history

`ChatStore.clearAll()`:

- cancels any reply in progress (through the existing `cancel`);
- empties the conversations and saves an empty list. A saved empty list reads as `ok`, not `missing`, so the sample history is not re-seeded; this keeps the existing `chat-persistence` "Sample history only on first visit" behaviour.
- resets the welcome screen.

The sidebar footer gets a "Clear history" button that opens `clear-history-dialog`. Focus returns to the button on cancel.

### 10. Mock agent events

`MockChatApi.streamReply` composes its event sequence from helpers in `data/mock-agent.ts`:

1. `status thinking`.
2. `tool-start search_profile` with input `{ query }`, then `tool-end` with output `{ matches }`.
3. `retrieval`, with two snippets from the source.
4. `status writing`, then text deltas containing a `[1]` marker.
5. `citation` with marker 1.
6. `diagnostics` with `traceId: mock-tr-<n>`, the requested model and token counts estimated as `chars / 4`.
7. `done`.

The trigger phrases (`simulate-approval`, `simulate-tool-error`, `simulate-table`) branch in the same helpers:

- **`simulate-approval`:** emits an `approval-request` and `done { awaiting: 'approval' }`. A follow-up request with `approval` streams an approve or reject continuation.

Timing uses the existing mock delays.

**Test double:** `ManualChatApi` (`testing/manual-chat-api.ts`) gains `listModels`, and lets tests push any event.

## Risks / Trade-offs

- **[Generated prompt-kit components may pull in many Spartan helm files and increase the bundle]** → The thread renders agent UI only when the data is present. Check the build budgets after generation, and lazy-load diagnostics and `code-block` behind `@defer` if they exceed the budget.
- **[The marker post-processor could fight `pk-markdown` re-renders while streaming]** → Run it after each markdown update on new nodes only. Cover it with a streaming test that checks a marker split across two deltas.
- **[A stateless approval resume relies on the backend reproducing context from question plus history]** → This is documented as the contract. Mocks prove the UI. agent-api implements it in the follow-up.
- **[Saved conversations grow with tool input and output]** → Each saved tool input and output is capped at 4 KB (marked truncated), and retrievals at 10 per reply.
- **[Model ids in the mock differ from the backend's]** → The picker treats ids as opaque, and only the maker label is derived.

## Implementation notes

Where the implementation differs from the decisions above:

- **Citation chips:** the inline `[n]` chip is a small `CitationChip` component built on the hlm hover card, not `pk-source`. In this version, `pk-source`'s hover card did not open when hosted inside rendered Markdown, and it requests third-party favicons, which would leak the cited site to a favicon service.
- **Running tools:** a running step maps to the `pk-tool` state `input-streaming`, the closest state it has. A step stopped by Stop or a reload maps to `output-error` with "Stopped before it finished."
- **Malformed structured blocks** are skipped instead of failing the reply with a protocol error, as the structured-replies spec requires. A malformed known event still fails with a protocol error.
- **Approval keyboard handling:** `pk-approval` approves when Enter is pressed anywhere in the card, including on Reject. `ApprovalCard` stops Enter on buttons, so each button acts only on its own activation.
- **Usage:** `pk-usage-card` is shown in `card` mode with no limit, since the backend reports usage but no quota.
- **Unknown diagnostics:** with a backend that sends no `diagnostics` event (agent-api today), Details shows the measured latency and the requested model, and "—" for trace ID and tokens.
