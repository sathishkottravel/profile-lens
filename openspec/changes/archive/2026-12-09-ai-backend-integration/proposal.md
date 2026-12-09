# Proposal

## Why

Every reply today comes from an in-browser mock (`MockAssistant` behind `ASSISTANT_CLIENT`), so ProfileLens can't answer from a real profile. To connect a real AI backend, the app needs one service with a fixed, typed protocol. That service has to work with whichever backend framework runs the AI: Genkit, Google ADK, LangGraph or FastAPI. Mock mode must remain, so frontend work never waits on a backend. LLM credentials must never reach the browser.

## What Changes

- **`ChatApiService`**: a new backend-independent service that replaces `AssistantClient` and `ASSISTANT_CLIENT`. It ingests a profile website, reports ingestion status and streams replies, and every call can be cancelled. It has two implementations:
  - `HttpChatApi`: plain HTTP with JSON requests, and streaming replies as Server-Sent Events.
  - `MockChatApi`: the existing mock, extended to simulate ingestion and tool activity.
- **Typed streaming protocol (version 1)**: the event types are `text-delta`, `citation`, `tool-start`, `tool-end`, `done` and `error`.
  - Errors carry a stable code and a `retryable` flag.
  - Clients ignore unknown event types, so backends can add events without breaking the app.
  - The protocol is documented in `docs/backend-protocol.md`, with notes on how Genkit, ADK, LangGraph and FastAPI map onto it.
- **Configurable backend URL**: `public/config.json` is read at startup.
  - With no URL, or an invalid one, the app runs in mock mode.
  - The config holds only the URL. The app never sends or stores LLM keys, and requests carry no provider credentials.
- **Website ingestion with visible status**: setting a profile URL sends it to the backend for ingestion. The URL chip shows "Reading…", ready or failed, and a failed URL can be retried.
  - A question sent while the URL is still being ingested waits for ingestion to finish.
  - Ingestion state is saved with the conversation. It is redone when the backend URL changes.
- **Documents stay in the browser, by decision**: attached CVs are still never uploaded. In backend mode they are marked as browser-only and are not sent to the assistant. Document ingestion is reserved in the protocol for a later change.
- **Live activity line**: while a reply is generating, a short line under it says what the backend is doing, for example "Reading linkedin.com…". The line comes from tool events and ingestion waits, and it is not saved.
- **Error handling and retry**: backend, network, timeout and protocol failures map to clear user-facing messages.
  - Retry is offered only for retryable failures.
  - A stream that ends without `done` counts as a failure.
- **Cancellation**: stopping a reply, switching conversations or removing a URL aborts the matching HTTP request or ingestion polling.
- **Disclaimer by mode**: the note under the composer describes mock mode or backend mode.
- **BREAKING (internal only)**: `AssistantClient`, `ASSISTANT_CLIENT`, `AssistantEvent` and `mock-assistant.ts` are replaced by the chat-api types. Saved history stays compatible, because the new ingestion field is optional.

## Capabilities

### New Capabilities
- `assistant-backend`: connecting the chat to an AI backend. Covers backend URL configuration, mock mode, credential boundaries, the typed streaming protocol, streaming, cancellation, and backend error classification.

### Modified Capabilities
- `profile-sources`: profile URLs gain ingestion with visible status and retry. Questions wait for ingestion, and ingestion state is remembered per backend. Documents are marked browser-only and are not sent in backend mode. "Asking without a source" now covers backend mode.
- `chat-conversation`: the mock assistant applies only in mock mode and also emits tool activity. Failed replies show error-specific messages and offer Retry only when the failure is retryable. A new live activity line appears during generation.
- `chat-persistence`: history is still stored only in the browser. In backend mode, the open conversation's earlier messages are sent to the configured backend as context for a reply.
- `reply-citations`: citations may come from a backend. A citation for a source the conversation doesn't have is ignored, and a repeated citation is shown once.

## Impact

- **Code**:
  - New `src/app/chat/infrastructure/chat-api/`: protocol types, the service, the HTTP client, an SSE parser, the mock and error mapping.
  - New `src/app/core/app-config.ts` and `public/config.json`.
  - Changes to `ChatStore` (ingestion, activity, error mapping), `chat.models.ts` (ingestion on URL sources), `chat-history-storage.ts` (validates the new optional field), `profile-source-bar`, `chat-thread` and `chat.html`.
  - `mock-assistant.ts` is removed, and its reply logic moves into `mock-chat-api.ts`.
- **APIs**: defines the HTTP contract (`POST /sources`, `GET /sources/{id}`, `POST /chat` with an SSE response). No backend is added to this repo.
- **Dependencies**: none new. `fetch` and `ReadableStream` are used directly, with no SSE library and no `HttpClient`.
- **Tests**: new unit tests for the SSE parser, HTTP client (stubbed `fetch`), config loading, error mapping, mock ingestion and store flows. Existing specs move from `ManualAssistant` to a manual `ChatApiService` double.
- **Bundle**: the config loader adds a few hundred bytes to the initial bundle. Everything else stays in the lazy chat chunk.
