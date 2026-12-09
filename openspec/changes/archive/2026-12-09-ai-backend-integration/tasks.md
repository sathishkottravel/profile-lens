# Tasks

## 1. Protocol types and stream parsing

- [x] 1.1 Add `src/app/chat/infrastructure/chat-api/protocol.ts` with protocol v1 types (`IngestRequest`, `IngestionStatus`, `ChatRequest`, `ChatStreamEvent`, `ChatErrorCode`) and `parseEvent(json)`, which returns `null` for an unknown type and throws on malformed input. Verify with `protocol.spec.ts`, which covers each event type, unknown types and bad shapes.
- [x] 1.2 Add `chat-api/errors.ts` with `ChatApiError(code, retryable)` and `fromHttpStatus(status)` implementing the design's classification table. Verify with a spec covering 400, 404, 422, 429, 500 and 503.
- [x] 1.3 Add `chat-api/sse.ts`, which reads a `ReadableStream<Uint8Array>` into an async iterable of SSE `data` payloads, handling split chunks, CRLF, multi-line data and comment/ping lines. Verify with `sse.spec.ts`.

## 2. Runtime configuration

- [x] 2.1 Add `src/app/core/app-config.ts` (`APP_CONFIG`, `loadAppConfig(fetchFn)`), which keeps only `apiBaseUrl` and accepts `http(s)` URLs or root-relative paths with the trailing slash trimmed. Anything else falls back to mock mode, and a bad URL logs a warning. Verify with `app-config.spec.ts` covering 404, bad JSON, `ftp:`, `/api`, extra `apiKey` dropped, and a trailing slash.
- [x] 2.2 Register `provideAppInitializer(() => loadAppConfig())` in `app.config.ts` and add `public/config.json` with `{ "apiBaseUrl": "" }`. Verify that `ng build` still meets the initial budget and that `app.spec.ts` passes.

## 3. ChatApiService, mock and HTTP implementations

- [x] 3.1 Add `chat-api/chat-api.service.ts`: the abstract `ChatApiService` (`mode`, `backendId`, `ingest`, `ingestionStatus`, `streamReply`), the root `useFactory` choosing mock or HTTP from `APP_CONFIG`, and `waitForIngestion()` (1 s polling, 2 min timeout, abortable). Verify with a spec that the factory selection works and the wait helper handles ready, failed, timeout and abort.
- [x] 3.2 Add `chat-api/mock-chat-api.ts`, moving the reply logic from `mock-assistant.ts`. It emits `tool-start`/`tool-end`, `text-delta`, `citation` and `done`. `simulate error` throws a retryable `ChatApiError('internal')` on attempt 1. Ingestion is simulated, and `simulate-ingest-error` fails on the first try. Delete `mock-assistant.ts`, and move its spec to `mock-chat-api.spec.ts` with cases for ingestion and tool events.
- [x] 3.3 Add `chat-api/http-chat-api.ts` with a `FETCH` injection token. It covers `POST /sources`, `GET /sources/{id}` and `POST /chat` with SSE, plus terminal-event enforcement, the 60 s idle timeout, abort, error events thrown as `ChatApiError` (backend message only logged), and no auth headers. Verify with `http-chat-api.spec.ts` using a stubbed `fetch` that returns streamed `Response`s. It covers the URLs and bodies sent, `protocolVersion: 1`, unknown events, a missing `done`, HTTP classes, network failure, abort and the idle timeout (fake timers).
- [x] 3.4 Write `docs/backend-protocol.md`, covering:
  - endpoints, payloads, the event reference and the error codes;
  - SSE framing and pings, plus CORS and proxy-buffering notes;
  - the credential policy;
  - mapping notes for Genkit, Google ADK, LangGraph and FastAPI, including a minimal FastAPI example.

  Verify that every type in `protocol.ts` appears in the doc, and that the example's event shapes pass `parseEvent` in a spec.

## 4. Models and persistence

- [x] 4.1 Extend `UrlSource` with the optional `ingestion` field (`backend`, `status`, `sourceId?`) and the reply `Message` with an optional `retryable` field. Verify with `chat.models.spec.ts`.
- [x] 4.2 Update `chat-history-storage.ts` guards to accept and validate `ingestion` and `retryable`, keeping version 1. Verify that a spec loads old saved data without the fields, round-trips the new fields, and rejects a malformed `ingestion`.
- [x] 4.3 Seed `mock-conversations.ts` URL sources as `ready` for backend `mock`. Verify that `mock-conversations.spec.ts` asserts it.

## 5. ChatStore integration

- [x] 5.1 Replace `ASSISTANT_CLIENT` with `ChatApiService` in `ChatStore`. Replace `testing/manual-assistant.ts` with `testing/manual-chat-api.ts` (stream controls plus controllable ingestion), and migrate existing store and `chat.spec.ts` tests. Verify that the full suite is green before adding new behavior.
- [x] 5.2 Add the ingestion lifecycle:
  - `setProfileUrl` starts ingestion.
  - Opening or restoring a conversation resumes or redoes ingestion when it is not ready for the current `backendId`.
  - Clearing or replacing the URL, and deleting the conversation, abort it.
  - `retryIngestion()` restarts a failed URL.
  - Updates use `updateSourceById` across the draft and saved conversations.

  Verify with store specs covering each case, including a backend change after reload.
- [x] 5.3 Update `generate()`:
  - wait for ingestion with an activity message;
  - build `ChatRequest` with only the ready URL `sourceId` and `history` of done/stopped messages, never documents;
  - handle `text-delta`, `citation` (map, filter unknown, dedupe), tool events (`activity` signal) and `done`.

  Verify with store specs for waiting, ingestion failure then Retry, citation filtering and dedupe, and the activity start, end and clear.
- [x] 5.4 Map `ChatApiError` codes to `REPLY_ERROR_MESSAGES`, store `retryable` on failed replies, make `retryableId` require `retryable !== false`, log backend messages without rendering them, and mark the URL `failed` on `source_unavailable`. Verify with specs for each code, a non-retryable failure (no Retry), and an unknown error defaulting to retryable.

## 6. UI

- [x] 6.1 `profile-source-bar`: show the URL chip states (reading spinner, ready, failed with Retry) with `aria-live`, and show "Stays in your browser" on document chips in backend mode. Verify with component specs for each state and both modes.
- [x] 6.2 `chat-thread`: render the activity line (`role="status"`, `data-testid="activity"`) under the pending or streaming reply, and show Retry only when the reply is retryable. Verify with component specs.
- [x] 6.3 `chat.html` / `chat.ts`: show the mode-specific disclaimer. Verify with a `chat.spec.ts` case for each mode.

## 7. Integration checks

- [x] 7.1 Run `ng test` (all green) and `ng build` (no budget warnings, with chat-api code only in the lazy chat chunk). Confirm no `ASSISTANT_CLIENT`, `AssistantEvent` or `mock-assistant` references remain.
- [x] 7.2 Browser check in mock mode. Verify:
  - setting a URL shows "Reading…" then ready, and `simulate-ingest-error` fails then retries;
  - the activity line shows, then streaming and citations;
  - `simulate error` fails and Retry works, and stop works;
  - no network requests are made other than app assets and `config.json`.
- [x] 7.3 Browser check against a local stub backend (a throwaway script in the scratchpad that implements the protocol, not committed), with `apiBaseUrl` pointed at it. Verify:
  - ingestion, streaming, tool activity and citations work;
  - stop aborts the request on the server side;
  - HTTP 429 and 400 show the right messages and Retry visibility;
  - the CV chip says "Stays in your browser" and the request body has no document;
  - there are no console errors.

## Workflow follow-up

- Commit on a feature branch and open a PR when asked; after merge, archive the change with a spec sync.
