# assistant-backend Specification

## Purpose

Connects the chat to an AI backend through a framework-neutral, typed HTTP and streaming protocol, while keeping a mock mode for frontend-only work and keeping all LLM credentials on the backend.

## Requirements

### Requirement: Configurable backend URL
The backend base URL SHALL be read at startup from a runtime configuration file served with the app, so the same build can target different backends. Only an absolute `http` or `https` URL, or a path on the app's own origin starting with `/`, SHALL be accepted. When the file is missing, unreadable, or has no valid URL, the app SHALL start in mock mode and SHALL NOT show an error to the user.

#### Scenario: Backend URL configured
- **WHEN** the configuration file sets the backend URL to `https://api.example.com/v1`
- **THEN** ingestion and chat requests are sent to endpoints under `https://api.example.com/v1`

#### Scenario: Same-origin path
- **WHEN** the configuration file sets the backend URL to `/api`
- **THEN** requests are sent to `/api` on the app's own origin

#### Scenario: No configuration
- **WHEN** the configuration file is missing or its backend URL is empty
- **THEN** the app starts normally in mock mode

#### Scenario: Invalid URL
- **WHEN** the configuration file sets the backend URL to `ftp://example.com` or `not a url`
- **THEN** the app starts in mock mode and logs a warning to the developer console

### Requirement: Mock mode without a backend
In mock mode the chat SHALL behave fully without any server: URL ingestion, streamed replies, citations, tool activity and errors SHALL all be simulated in the browser, and the chat feature SHALL make no network requests.

#### Scenario: Developing without a backend
- **WHEN** the app runs with no backend URL configured and the user sets a profile URL and asks a question
- **THEN** the URL is shown as read, a reply streams in with citations, and no HTTP request is made by the chat feature

### Requirement: LLM credentials stay on the backend
The app SHALL NOT hold, request, store or send LLM provider credentials. The only credential the runtime configuration MAY hold is the backend access key. That key is public: anyone who loads the app can read it. It SHALL only limit casual use of the backend and SHALL NOT be a provider key. Requests to the backend SHALL NOT carry provider API keys, tokens or an `Authorization` header added by the app. The backend access key SHALL be sent only in the `X-API-Key` header.

#### Scenario: No credentials in requests
- **WHEN** a chat request is sent to the backend
- **THEN** the request contains no provider API key, token, or `Authorization` header added by the app, and at most the backend access key in `X-API-Key`

#### Scenario: Secrets in configuration are ignored
- **WHEN** the configuration file also contains fields such as `token`, `openaiApiKey` or `authorization`
- **THEN** the app ignores those fields and never sends them

#### Scenario: Access key only in its header
- **WHEN** the configuration sets the backend access key and a chat request is sent
- **THEN** the key appears only in the `X-API-Key` header, and not in the URL, the request body or any other header

### Requirement: Backend access key
The runtime configuration MAY set a backend access key. In backend mode the app SHALL send that key unchanged in an `X-API-Key` header on every request to the backend. When the key is missing, empty or not a string, the app SHALL send no `X-API-Key` header and SHALL start normally. The key SHALL NOT be shown in the UI or written to logs or browser storage.

#### Scenario: Key sent on every backend request
- **WHEN** the configuration sets a backend URL and the access key `site-key-1`
- **THEN** the ingest, ingestion-status, chat and model-list requests each carry the header `X-API-Key: site-key-1`

#### Scenario: No key configured
- **WHEN** the configuration sets a backend URL and no access key, or an empty one
- **THEN** backend requests carry no `X-API-Key` header and the app works as before

#### Scenario: Invalid key value
- **WHEN** the configuration sets the access key to a number or an object
- **THEN** the app ignores it, sends no `X-API-Key` header and starts normally

#### Scenario: Key without a backend
- **WHEN** the configuration sets an access key but no valid backend URL
- **THEN** the app runs in mock mode and makes no request with the key

#### Scenario: Backend rejects the key
- **WHEN** the backend answers a chat request with HTTP 401 because the key is wrong or revoked
- **THEN** the reply fails with the existing non-retryable "request couldn't be handled" message, and the key is not shown
### Requirement: Versioned backend protocol
Communication with the backend SHALL use plain HTTP with JSON request bodies and Server-Sent Events for streamed replies, so any backend framework can implement it. Requests SHALL state the protocol version. The protocol SHALL be documented with its endpoints, payloads and event types.

#### Scenario: Protocol version sent
- **WHEN** the app sends a chat request
- **THEN** the request body includes protocol version `1`

#### Scenario: Any framework can serve it
- **WHEN** a backend built with Genkit, Google ADK, LangGraph or FastAPI implements the documented endpoints and events
- **THEN** the app works with it without frontend changes

### Requirement: Typed reply stream events
A streamed reply SHALL be a sequence of typed events: text delta, citation, tool start, tool end, done and error. Text deltas SHALL be appended in order. Exactly one done or error event SHALL end the stream. Events of unknown type SHALL be ignored so that backends can add events without breaking the app.

#### Scenario: Normal reply
- **WHEN** the backend streams text deltas, a citation and then done
- **THEN** the reply text grows with each delta and the reply finishes with that citation

#### Scenario: Unknown event
- **WHEN** the backend sends an event of a type the app does not know between two text deltas
- **THEN** the event is ignored and the reply continues normally

#### Scenario: Stream ends without done
- **WHEN** the connection closes after some text deltas but before a done or error event
- **THEN** the reply is treated as failed and can be retried

### Requirement: Cancelling backend requests
Stopping a reply SHALL abort its HTTP request so the backend sees the connection close. Leaving a conversation or starting a new chat during a reply SHALL do the same. Removing or replacing a profile URL SHALL stop waiting for its ingestion.

#### Scenario: Stop aborts the request
- **WHEN** the user activates stop while a backend reply is streaming
- **THEN** the HTTP request for that reply is aborted and no later events are applied to the reply

#### Scenario: Replacing a URL during ingestion
- **WHEN** the user replaces the profile URL while the previous URL is still being read
- **THEN** the app stops checking the previous URL's ingestion and starts ingesting the new one

### Requirement: Backend failures are classified
Every failure SHALL be classified by a stable error code. Failures include an error event, an HTTP error status, a network failure, a malformed stream, or no event for 60 seconds. Each code SHALL say whether retrying can help. HTTP 429, HTTP 5xx, network failures, timeouts and incomplete streams SHALL be retryable. Other HTTP 4xx statuses SHALL NOT be retryable. Messages shown to the user SHALL come from the app, not from backend error text.

#### Scenario: Rate limited
- **WHEN** the backend answers a chat request with HTTP 429
- **THEN** the reply fails with a "busy, try again" message and offers Retry

#### Scenario: Invalid request
- **WHEN** the backend answers a chat request with HTTP 400
- **THEN** the reply fails with a message that the request couldn't be handled and offers no Retry

#### Scenario: Backend error event
- **WHEN** the stream sends an error event with code `internal`, retryable, and a message containing a stack trace
- **THEN** the reply shows the app's generic failure message, not the stack trace, and offers Retry

#### Scenario: Silent backend
- **WHEN** no event arrives for 60 seconds during a reply
- **THEN** the request is aborted and the reply fails with a timeout message and offers Retry

### Requirement: Agent event extension
In protocol version 1, the stream SHALL also accept these optional events: `status`, `retrieval`, `approval-request`, `structured` and `diagnostics`. Existing events SHALL accept these optional fields: tool `input`, tool `output` and `errorText`, citation `marker`, and `awaiting: "approval"` on `done`. Backends that send none of them SHALL keep working unchanged. Every new field SHALL be validated; a known event with a malformed new field SHALL be treated as a protocol error.

#### Scenario: v1 backend unchanged
- **WHEN** a backend sends only the original v1 events
- **THEN** replies stream and finish exactly as before

#### Scenario: Malformed extension event
- **WHEN** a backend sends a `retrieval` event whose `references` is not a list
- **THEN** the reply fails with the generic failure message and offers Retry

#### Scenario: Extension documented
- **WHEN** a developer reads the backend protocol document
- **THEN** it lists every new event and field with its shape, meaning and an example transcript that includes an approval request

### Requirement: Model and approval in chat requests
A chat request SHALL include `model` when the user has chosen a model, and SHALL leave it out otherwise. A request that answers an approval SHALL repeat the original question and history. It SHALL carry `approval: { approvalId, decision }`, where `decision` is `approve` or `reject`, and the stream that follows SHALL continue the paused reply.

#### Scenario: Approval decision request
- **WHEN** the user approves request `apr_1`
- **THEN** the app sends a chat request with the same question and `approval: { "approvalId": "apr_1", "decision": "approve" }`

### Requirement: Model list endpoint
In backend mode the app SHALL request the available models from `GET /models` at startup. The response SHALL be `{ default, models: [{ id, default }] }`. A failed request, or a malformed response, SHALL leave model selection on the backend default without showing an error.

#### Scenario: Models loaded
- **WHEN** `GET /models` returns three models
- **THEN** the model picker lists those three models
