# Tasks

## 1. Generated components

- [x] 1.1 Generate the prompt-kit components with `ng g ngx-prompt-kit:<name>`, for `tool`, `approval`, `source`, `steps`, `code-block`, `model-selector` and `usage-card`. Generate the Spartan helms `collapsible` and `alert-dialog` with the Spartan CLI. Verify that:
  - The new folders exist under `libs/prompt-kit` and `libs/ui`.
  - The `@prompt-kit/*` and `@spartan-ng/helm/*` paths resolve.
  - `npm run build` passes within budgets.
  - `npm test` still passes.
- [x] 1.2 Record the new components in `docs/chat-components.md`. Include a note that `reasoning` and `chain-of-thought` are intentionally not used. Verify that the doc lists each new component with its import path.

## 2. Protocol extension

- [x] 2.1 Extend `protocol.ts` with the events and fields from design §2:
  - The new events: `status`, `retrieval`, `approval-request`, `structured` and `diagnostics`.
  - The new optional fields on existing events: tool `input`, `output` and `errorText`; citation `marker`; `done.awaiting`.
  - The request fields `model` and `approval`.
  - Validating parsers.

  Verify with `protocol.spec.ts` cases:
  - Each new event parses.
  - Malformed shapes throw `protocol`.
  - A `structured` block of an unknown kind and a `reasoning` event return `null`.
  - v1 events parse exactly as before.
- [x] 2.2 Add `listModels()` to `ChatApiService`:
  - In `HttpChatApi`, `GET /models`, with validation, returning `null` on failure.
  - In `HttpChatApi`, include `model` and `approval` in the request body when they are set.

  Verify with `http-chat-api.spec.ts` cases for the request body, the models success response, and a failure or malformed response returning `null`.
- [x] 2.3 Document the "Agent extension" in `docs/backend-protocol.md`: every event and field, the approval resume contract, `GET /models`, and an example transcript with an approval request. Verify that the example transcript's events parse with `parseEvent` in a doc-sync test.

## 3. Reply model, reducer and persistence

- [x] 3.1 Extend `chat.models.ts` with the types from design §1: `ToolStep`, `Retrieval`, `StructuredBlock`, `ApprovalRequest`, `Diagnostics`, the `awaiting-approval` status and `Citation.marker`. Verify that `ng build` type-checks.
- [x] 3.2 Implement `state/reply-reducer.ts` with `applyEvent`. It must handle:
  - steps (start, end, error, and the 4 KB truncation);
  - retrievals, filtered to known sources and capped at 10;
  - blocks, the approval, diagnostics and markers;
  - the derived live status.

  Verify with `reply-reducer.spec.ts` covering each event and the derived phases for a v1-only stream.
- [x] 3.3 Rewire `ChatStore.requestReply` to use the reducer and `_status`, measure `firstTokenMs` and `totalMs`, and on stop or cancel mark running steps as `stopped`. Verify that the existing `chat-store.spec.ts` passes, plus new cases for:
  - steps saved on the reply;
  - stop marking a running step as stopped;
  - the latency fields being set.
- [x] 3.4 Extend `chat-history-storage.ts` to save and restore the new fields with validation, restoring `running` steps as `stopped`. Verify with `chat-history-storage.spec.ts` cases for a round trip, a legacy conversation without the fields, and a malformed field being dropped.

## 4. Agent activity UI

- [x] 4.1 Extend the activity line in `chat-thread.ts` into an execution status (phase icon and label, `aria-live="polite"`), from `store.status()`. Verify with `chat-thread.spec.ts` cases for the phase sequence, and the v1 fallback (Thinking, then Writing).
- [x] 4.2 Create `ui/agent-steps`:
  - Wrap `pk-tool` cards (mapping `ToolStep` to `ToolPart`, with the show-all toggle for truncated JSON) and the collapsed "Retrieved (n)" list, grouped with `steps`.
  - Render it in `chat-thread.ts` under each reply that has steps or retrievals.

  Verify with `agent-steps.spec.ts`:
  - running, done, failed and stopped states;
  - expanding shows input and output, with `aria-expanded`;
  - keyboard toggling;
  - the retrieval count, and expanding it.

## 5. Inline citations

- [x] 5.1 Implement `utils/citation-markers.ts` and a directive on the reply markdown host. It replaces `[n]` text nodes that match a citation marker with `pk-source` chips (accessible name "Source n: label"), skipping `code` and `pre`. Verify with `citation-markers.spec.ts` cases for:
  - a matching marker;
  - an unmatched marker staying text;
  - markers in code being unchanged;
  - a marker split across two streamed deltas;
  - the chip opening a URL in a new tab.

## 6. Structured replies

- [x] 6.1 Create `ui/structured-block` (table with caption and `th`, `dl`, and `pk-code-block` for JSON, with horizontal scroll) and `utils/structured.ts` (`blockToMarkdown`). Extend Copy to append the blocks. Verify with `structured-block.spec.ts`:
  - each kind renders;
  - HTML in a cell renders as text;
  - Copy produces the Markdown table and the fenced JSON.

## 7. Approvals

- [x] 7.1 Implement `ChatStore.decide(replyId, decision)`:
  - record the decision before sending;
  - resume `requestReply` in append mode with `approval`;
  - make Retry resend the decision;
  - block new questions while the latest reply awaits approval.

  Verify with `chat-store.spec.ts` cases for approve and reject appending to the same reply, a double decide sending once, failure then retry resending, and send being blocked while awaiting.
- [x] 7.2 Create `ui/approval-card` around `pk-approval`, with a decided-state badge and a pending spinner. Show the composer hint while awaiting approval. Verify with `approval-card.spec.ts` cases for:
  - parameters rendered;
  - Approve and Reject calling `decide`;
  - the buttons disabled after a decision;
  - the card and buttons restored after a simulated reload from storage.

## 8. Diagnostics

- [x] 8.1 Create `ui/reply-diagnostics`, a collapsible "Details" panel with the trace ID (copy), the model (falling back to `requestedModel`), first-token and total latency, and the tokens (with `pk-usage-card` inline). Show "—" for unknown values. It is hidden while a reply is pending or streaming. Verify with `reply-diagnostics.spec.ts` cases for:
  - the full data;
  - v1 (latency and requested model only);
  - copying the trace ID;
  - hidden while streaming;
  - `aria-expanded`.

## 9. Model selection

- [x] 9.1 Implement `state/model-store.ts`: load `listModels()`, map to `SelectorModel` (the provider maker label), persist the selection with `readItem` and `writeItem`, drop a stale id, and supply `model` to `requestReply`. Verify with `model-store.spec.ts` cases for:
  - the default when nothing is chosen;
  - a remembered choice restored;
  - a stale id dropped;
  - the list failing, giving "Default model" and no `model` sent.
- [x] 9.2 Add `pk-model-selector` to `chat-header.ts`. Verify with `chat-header.spec.ts` cases: the picker shows the current model, and choosing a model updates the store and the next request's `model`.

## 10. Clear history

- [x] 10.1 Implement `ChatStore.clearAll()`, which cancels any reply in progress, empties and saves the list, and shows the welcome screen. Add a "Clear history" sidebar action with `ui/clear-history-dialog` (alert-dialog, stating the count and that it can't be undone, with focus returned on cancel). Hide the action when the history is empty. Verify with spec cases for:
  - confirming clearing everything and surviving a reload with no sample re-seed;
  - cancelling keeping everything;
  - the action hidden when the history is empty;
  - clearing during a stream aborting the request.

## 11. Mock agent events

- [x] 11.1 Add `data/mock-agent.ts`. Make `MockChatApi.streamReply` emit:
  - status, a tool call with input and output, retrieval with a `[1]` marker, a citation with marker 1, diagnostics, and `done`;
  - the `simulate-approval` path (pause, then an approve or reject continuation);
  - the `simulate-tool-error` path;
  - the `simulate-table` path.

  Add `listModels()` returning the three mock models. Extend `ManualChatApi` with `listModels`. Verify with `mock-chat-api.spec.ts` cases for each trigger and the default sequence. Also check that no HTTP request is made.

## 12. Integration check

- [x] 12.1 Verify in the browser in mock mode (empty `apiBaseUrl`):
  - A skills question shows a tool card (expandable), "Retrieved", an inline `[1]` chip, the sources and Details.
  - `simulate-approval`: approving and rejecting both continue the reply, including after a reload while awaiting.
  - `simulate-table` renders a table, a key-value list and JSON with copy.
  - `simulate-tool-error` shows a failed card.
  - The model picker switches the model and Details shows it.
  - Clear history confirms and empties the history.
  - All of it works by keyboard.
- [x] 12.2 Verify against the current agent-api (v1 events only):
  - Replies still stream with citations.
  - The status falls back to Thinking, then Writing.
  - Details shows the latency and the requested model.
  - The model picker lists the three backend models, and choosing Claude changes the model the backend uses (a curl check of the request, or the server log).
  - `npm test` and `npm run build` pass.

## Workflow follow-up

- In agent-api, create a separate OpenSpec change so the backend emits `status`, tool `input` and `output`, `retrieval`, `diagnostics` (trace ID and usage), citation markers, and `approval-request`, and accepts the `approval` request field.
- Archive `agentic-chat-ui` after implementation and review.
