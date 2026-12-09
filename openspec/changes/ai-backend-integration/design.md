# Design

## Context

The chat is layered as `ui/` → `state/` → `infrastructure/` (see the `reactive-chat-state` archive).

- `ChatStore` depends on one seam: `ASSISTANT_CLIENT`, an `AssistantClient` with `stream(request, signal): AsyncIterable<AssistantEvent>`. Today's events are `text` and `citations`, and the store treats any thrown error as a generic failure.
- Profile sources are plain data saved in `localStorage` (`pl-chat-history`, version 1) through `ChatHistoryStorage`, which checks every field with type guards.
- No `HttpClient` is provided. The app has no runtime configuration or environment files.
- The initial bundle is about 362 kB, against a 500 kB warning budget. The chat feature is lazy-loaded.

These decisions came from the user while proposing:

- Documents are **not** uploaded: only URLs are ingested.
- No backend code goes in this repo. Instead there is a protocol document.
- Tool events appear as a live activity line that is not saved.
- Configuration lives in a runtime `config.json`.

## Goals / Non-Goals

**Goals:**
- One `ChatApiService` seam that the store uses in both modes, so mock and HTTP stay interchangeable in tests and at runtime.
- A wire protocol simple enough to implement in about 50 lines of FastAPI, Genkit, ADK or LangGraph glue code.
- Typed events from the network up to the store, with no `any`, and runtime checks at the network boundary.
- Every network wait can be aborted with an `AbortSignal`.

**Non-Goals:**
- User authentication or sessions with the backend. Requests send no credentials beyond the browser's same-origin defaults.
- Uploading or ingesting documents. The protocol reserves `kind: "document"` without defining it.
- Retrying automatically. Every retry is started by the user.
- Server-side conversation storage. The browser stays the only place history is saved.
- WebSockets, or resuming a stream after a dropped connection.

## Decisions

### 1. `ChatApiService`: an abstract class used as the DI token
```ts
export abstract class ChatApiService {
  abstract readonly mode: 'mock' | 'backend';
  /** Identifies the backend that issued source ids, used to detect a changed backend. */
  abstract readonly backendId: string;               // 'mock' or the base URL
  abstract ingest(req: IngestRequest, signal: AbortSignal): Promise<IngestionStatus>;
  abstract ingestionStatus(sourceId: string, signal: AbortSignal): Promise<IngestionStatus>;
  abstract streamReply(req: ChatRequest, signal: AbortSignal): AsyncIterable<ChatStreamEvent>;
}
```
- It is declared `@Injectable({ providedIn: 'root', useFactory: chatApiFactory })`. The factory reads `APP_CONFIG` and returns `HttpChatApi` when `apiBaseUrl` is set, and `MockChatApi` otherwise. Only chat-feature code references the class, so both implementations stay in the lazy chat chunk. A root provider is required because `ChatStore` is itself `providedIn: 'root'` and can't see component-level providers.
- A shared helper, `waitForIngestion(api, status, signal)`, polls until the status is `ready` or `failed`. It waits 1 s between checks and gives up after 2 minutes, which counts as a timeout.
- Alternatives considered:
  - An `InjectionToken` plus an interface. Rejected, because an abstract class gives the token and the type in one symbol, as Angular style recommends.
  - An RxJS `Observable` API. Rejected: the store already consumes `AsyncIterable` with `for await`, and `AbortSignal` maps directly to `fetch`.

### 2. Wire protocol v1: JSON over HTTP, with SSE for replies
The endpoints are relative to `apiBaseUrl`.

| Method | Path | Body | Response |
|---|---|---|---|
| POST | `/sources` | `{ "protocolVersion": 1, "kind": "url", "url": "https://…" }` | `202 { "sourceId", "status": "ingesting"\|"ready"\|"failed", "error"? }` |
| GET | `/sources/{sourceId}` | none | `200 { "sourceId", "status", "error"? }` |
| POST | `/chat` | `ChatRequest` | `200 text/event-stream` |

```ts
interface ChatRequest {
  protocolVersion: 1;
  conversationId: string;
  question: string;
  sourceIds: string[];                                     // backend ids of ready URL sources
  history: { role: 'user' | 'assistant'; content: string }[]; // done/stopped messages with text
  attempt: number;
}
type ChatStreamEvent =
  | { type: 'text-delta'; delta: string }
  | { type: 'citation'; citation: { sourceId: string; title?: string; snippet?: string; url?: string } }
  | { type: 'tool-start'; toolCallId: string; name: string; label?: string }
  | { type: 'tool-end'; toolCallId: string; status: 'ok' | 'error' }
  | { type: 'done'; finishReason?: 'stop' | 'length' }
  | { type: 'error'; code: ChatErrorCode; message?: string; retryable: boolean };
type ChatErrorCode = 'invalid_request' | 'source_unavailable' | 'rate_limited'
  | 'unavailable' | 'timeout' | 'internal' | 'protocol';
```
- Each SSE message is one `data:` line, or several joined by `\n`, holding one JSON event. The `event:` and `id:` fields are ignored, and so are comment lines starting with `:`. Backends use comments as keep-alive pings, and pings reset the idle timer.
- **Why SSE over `fetch` rather than `EventSource`:** `EventSource` only supports GET with no body. POSTing the request and reading `response.body` keeps one request per reply, and cancelling is just aborting the `fetch`.
- **Why SSE rather than NDJSON:** FastAPI's `EventSourceResponse`/`StreamingResponse`, Genkit's `streamFlow` HTTP handler, ADK's `/run_sse`, and LangGraph or LangServe stream endpoints all already speak SSE. So for most backends the adapter is only a mapping of event shapes.
- **Mapping notes for `docs/backend-protocol.md`:**
  - Genkit: `sendChunk` text becomes `text-delta`.
  - ADK: the `Event.content.parts[].text` field becomes `text-delta`, and `function_call`/`function_response` become `tool-start`/`tool-end`.
  - LangGraph: `stream_mode="messages"` chunks become `text-delta`, and `on_tool_start`/`on_tool_end` events become tool events.
  - FastAPI: an async generator that yields `data: {json}\n\n`.
- **Rejected alternative:** adopting a specific vendor format such as the Vercel AI SDK data stream or AG-UI. It ties the app to one ecosystem. The six-event union above can be mapped from either.

### 3. Parsing and validating at the boundary
- `sse.ts` turns a `ReadableStream<Uint8Array>` into an async iterable of `data` strings. It uses `TextDecoderStream` and handles CRLF and messages split across chunks.
- `parseEvent(json)` returns a `ChatStreamEvent`, `null` for an unknown `type` (ignored), or throws a `ChatApiError('protocol')` when the JSON is malformed or a known event has a bad shape.
- The HTTP client also enforces these rules:
  - **Stream end:** exactly one terminal event. After `done` or `error` it stops reading, and if the stream ends without either it throws `ChatApiError('unavailable', retryable)`.
  - **Idle timeout:** if no bytes arrive for 60 s (`IDLE_TIMEOUT_MS`), it aborts and throws `timeout`.
- An `error` event is surfaced as a thrown `ChatApiError(code, retryable)` rather than yielded, so the store has one failure path. The other five event types are yielded.

### 4. Error classification
`ChatApiError extends Error { code; retryable }`.

| Source | Code | Retryable |
|---|---|---|
| `fetch` rejects (not aborted) | `unavailable` | yes |
| HTTP 429 | `rate_limited` | yes |
| HTTP 5xx | `unavailable` | yes |
| HTTP 400/404/409/413/422 and other 4xx | `invalid_request` | no |
| Ingestion `failed` / `source_unavailable` | `source_unavailable` | yes |
| Idle or ingestion timeout | `timeout` | yes |
| Malformed stream | `protocol` | yes |
| `error` event | the event's `code` (unknown → `internal`) | the event's `retryable` |

- `ChatStore` maps the code to fixed user-facing text in `REPLY_ERROR_MESSAGES`. `internal` and `protocol` fall back to `REPLY_FAILED_MESSAGE`.
- A backend `message` is logged with `console.warn` and never rendered, so internals and stack traces stay off screen.
- The reply `Message` gains `retryable?: boolean`, and `retryableId` now also requires `retryable !== false`. Saved replies without the field stay retryable, matching today's behavior.

### 5. Runtime configuration
- `src/app/core/app-config.ts` exports `APP_CONFIG` (a signal-free plain object) and `loadAppConfig(fetchFn)`.
- `app.config.ts` registers `provideAppInitializer(() => loadAppConfig())`. It fetches `/config.json` with `cache: 'no-cache'`, keeps only `apiBaseUrl`, and checks that it is an `http(s)` URL or a root-relative path such as `/api`, with the trailing slash removed.
- Any failure (404, bad JSON or a bad URL) resolves to `{ apiBaseUrl: null }`. A bad URL also logs a `console.warn`.
- `public/config.json` ships as `{ "apiBaseUrl": "" }`, so `ng serve` runs in mock mode without a 404. A deployment overwrites the file.
- Rejected alternative: Angular `environment.ts` with file replacements. It needs a rebuild per backend, and the user chose the runtime file.
- **Credentials:** the loader copies only `apiBaseUrl`, so any other field, a key included, is dropped. `HttpChatApi` sets only `Content-Type` and `Accept` headers. The protocol doc tells backends to keep provider keys in server environment variables and to restrict CORS to the app's origin.

### 6. Ingestion in the model and the store
- `UrlSource` gains an optional field:
  ```ts
  ingestion?: { backend: string; status: 'ingesting' | 'ready' | 'failed'; sourceId?: string }
  ```
  - `backend` is `api.backendId`.
  - A missing field, or a `backend` other than the current one, means not yet ingested.
  - `ChatHistoryStorage` checks the field when present, so the format stays version 1.
- `ChatStore` keeps a private `Map<localSourceId, { controller, promise }>` of running ingestions:
  - **Start:** `setProfileUrl` starts an ingestion. So do selecting a conversation and `restore` (for the active conversation) when the URL is not `ready` for the current backend. This resumes polling if a `sourceId` exists and the status is `ingesting`, and starts over otherwise.
  - **Abort:** `clearProfileUrl`, replacing the URL, and deleting the conversation abort its ingestion. Switching conversations does not: ingestion keeps going in the background and its result is saved.
  - **Retry:** `retryIngestion()` restarts a `failed` URL.
  - **Updates:** status changes are written with `updateSourceById`, which looks in both the draft and the saved conversations, since a draft becomes a conversation on its first send.
- **The URL chip (`profile-source-bar`):**
  - `ingesting`: a spinner and "Reading…".
  - `ready`: the usual globe icon, with "ready" for screen readers.
  - `failed`: destructive text "Couldn't read" and a Retry button.
  - The chip has `aria-live="polite"`.
  - In backend mode, document chips get the subtitle "Stays in your browser".
- **Mock data:** seeded conversations get `ingestion: { backend: 'mock', status: 'ready', sourceId: <local id> }`, so the sample chats don't flash "Reading…" on first open.

### 7. Reply generation flow (store)
`generate()` becomes:
1. Set `activity` to `Reading <domain>…` and await the URL's ingestion promise, if there is one and it is not ready.
   - If it fails, the reply fails with `source_unavailable`.
   - Retry calls `rerun`, which restarts ingestion for a failed URL before waiting again.
2. Build the `ChatRequest`:
   - `sourceIds`: only the ready URL's `sourceId`. Documents are never included.
   - `history`: user, done and stopped messages with text, without errors.
3. Consume `streamReply`, by event type:
   - `text-delta`: append the text, set status to `streaming` and clear activity unless a tool is running.
   - `citation`: map it to the app `Citation` with `toCitation(wire, sources)`, matching `sourceId` against the URL source's `ingestion.sourceId`. In mock mode the ids match the local source ids directly. Unknown ids are dropped and duplicates are removed by `sourceId`. Citations are collected and written only when the reply finishes, as today.
   - `tool-start`/`tool-end`: keep a small map of running tools, and set `activity` to the label of the most recent tool still running (`label ?? \`Using ${name}\``) + "…".
   - `done`: finish the reply.

- `activity` is a signal holding the current reply's activity (`{ replyId, text } | null`). The UI reads it, and it is never saved. `chat-thread` renders it under the pending or streaming reply as `<p role="status" aria-live="polite" data-testid="activity">`.
- Cancelling is unchanged: abort the controller. The `fetch` and the ingestion wait both receive the same signal, and only that reply's wait is aborted, not the ingestion itself.

### 8. Mock mode (`MockChatApi`)
- It moves the reply logic from `mock-assistant.ts` (topics, chunking and `simulate error` on attempt 1) and now emits protocol events: `tool-start`/`tool-end` "Reading <source>" before the first delta, then `text-delta`, `citation` per source, and `done`.
- `simulate error` now throws `ChatApiError('internal', retryable: true)` mid-stream.
- Ingestion is simulated: `ingest` returns `ingesting`, and `ingestionStatus` reports `ready` after about 600 ms.
- A URL containing `simulate-ingest-error` fails on its first ingestion. A module-level `Set` remembers it, so the retry succeeds.
- The delays are constructor parameters, so tests can use `0`.
- `backendId` is `'mock'`, and the mock never calls `fetch`.

### 9. Disclaimer by mode
`chat.html` reads `api.mode`:
- **mock:** "Sample data. Answers are mocked and no files leave your browser." (unchanged).
- **backend:** "Answers are AI-generated and may be inaccurate. Attached files stay in your browser."

### 10. Testing approach
- **`sse.ts`:** chunk boundaries, CRLF, multi-line `data`, comments and empty events.
- **`HttpChatApi`:** an injected `fetch` stub (`FETCH` token, defaulting to `globalThis.fetch`) returning `Response` objects built from `ReadableStream`s. Covers event order, unknown events, a missing `done`, each HTTP status class, a network error, abort, the idle timeout (fake timers) and ingestion polling.
- **`loadAppConfig`:** 404, bad JSON, a bad scheme, extra secret fields and a trailing slash.
- **`ChatStore`:** a `ManualChatApi` test double replaces `ManualAssistant` (`push`, `cite`, `toolStart`, `toolEnd`, `end`, `fail(code, retryable)`, plus controllable ingestion). Covers waiting for ingestion, failure and retry, activity, error mapping, non-retryable errors, citation filtering, and the backend change on reload.
- **UI specs:** chip states, the activity line and the disclaimer by mode.

## Risks / Trade-offs

- **[Risk] CORS or mixed content when the app and backend are on different origins.** → The protocol doc states the CORS requirements: `POST` with `Content-Type: application/json`, which needs a preflight. For local development, `ng serve` can proxy `/api` to the backend, with `apiBaseUrl: "/api"` accepted as a same-origin path.
  - Decision: a root-relative path such as `/api` is accepted as well as absolute `http(s)` URLs. This is reflected in the `assistant-backend` spec.
- **[Risk] Buffering proxies (nginx, Cloud Run) hold SSE chunks, so streaming looks frozen.** → The protocol doc recommends `Cache-Control: no-cache`, `X-Accel-Buffering: no` and `: ping` comments every 15 s. The 60 s idle timeout limits how long the app hangs.
- **[Risk] An ingested source id becomes stale (backend restarted, store cleared).** → A chat request with an unknown `sourceIds` entry should get `error{code:'source_unavailable'}`. The store then marks the URL `failed`, so Retry re-ingests.
- **[Trade-off] Polling for ingestion status instead of pushing it.** It is the most portable across frameworks, costs at most one request per second per URL, and stops at `ready`, `failed` or abort.
- **[Trade-off] Documents are not used in backend mode.** The answers then rely only on the URL. The chip and the disclaimer make this visible, and document ingestion is a later change.
- **[Risk] Breaking internal API (`ASSISTANT_CLIENT` removed).** → It is used only inside `src/app/chat`. Specs and test helpers are migrated in the same change.

## Migration Plan

- No data migration: `ingestion` is optional, so existing saved URLs are ingested the next time their conversation is opened, in both modes.
- Deploying with a backend means overwriting `config.json` in the deployed static files.
- Rolling back means setting `apiBaseUrl` to `""`, which needs no rebuild.

## Open Questions

- The exact limit on history size sent to the backend (currently every message in the conversation) can be tuned later, once a real backend reports context limits. It does not change the protocol: backends may truncate.

## Decisions made during implementation

- **App-facing request type.** `ChatApiService.streamReply` takes a `ReplyRequest` (conversation id, question, the app's `ProfileSource`s, `Message` history, attempt), not the wire `ChatRequest`. `HttpChatApi` builds the wire body from it:
  - `sourceIds` contains only URLs this backend has finished reading, and never documents.
  - `history` contains only done or stopped messages that have text.
  - Citation ids are mapped from the backend's ids back to the app's source ids, and citations of sources the request didn't include are dropped.

  As a result, the "documents never leave the browser" rule lives, and is tested, in one place. The mock gets the full sources, so it can still reference and cite CVs in mock mode.
- **One citation builder.** `utils/citations.ts` (`toCitation`) builds every app `Citation` (store, seeds, mock) from the source itself: label, link and default description. An assistant can only supply `title` and `snippet`.
- **Mock ingestion settles inside `ingest()`.** `ingest()` waits about 600 ms and then returns `ready` or `failed`, so there is no polling in mock mode. The sample conversations are seeded as already read by `MOCK_BACKEND` (`'mock'`).
- **Abort helpers** (`abortableDelay`, `abortError`) live in `chat-api/abort.ts`, so the service module and the implementations don't import each other at runtime. The implementations use `implements ChatApiService` with type-only imports.
- **The browser-only note for documents** is one line under the document chips (`data-testid="documents-local-note"`). The prompt-kit attachment chip has no slot for a per-chip subtitle, and the library is not modified.
- **A question sent while a URL is failed** reads the URL again before answering, the same as Retry, rather than failing immediately.
- **The stub backend** used for task 7.3 was a throwaway Node script in the session scratchpad, as planned. It is not in the repo.

