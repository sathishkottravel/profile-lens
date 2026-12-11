# ProfileLens backend protocol (v1)

This is the HTTP contract between the ProfileLens frontend and an AI backend. It is plain JSON over HTTP, and replies stream back as [Server-Sent Events](https://html.spec.whatwg.org/multipage/server-sent-events.html). No SDK is involved, so any stack can implement it, including Genkit, Google ADK, LangGraph and FastAPI.

The frontend side lives in `src/app/chat/infrastructure/chat-api/`. `protocol.ts` is the source of truth for the types below.

## Configuration and credentials

The frontend reads `config.json`, which sits next to `index.html`, at startup:

```json
{ "apiBaseUrl": "https://api.example.com/v1", "apiKey": "site-key-1" }
```

- `apiBaseUrl` can be an absolute `http(s)` URL or a root-relative path such as `/api`. A root-relative path works behind a reverse proxy or with an `ng serve` proxy config.
- If the value is empty, missing or invalid, the app runs in **mock mode**. Mock mode simulates everything in the browser and makes no network requests. Mock replies emit every agent-extension event (below), and these phrases in a question (any letter case) exercise the other paths:
  - `simulate error`: the reply fails part-way, and Retry succeeds;
  - `simulate-approval`: the reply pauses on an approval request, and Approve or Reject continues it;
  - `simulate-tool-error`: a tool call fails, and the reply still finishes;
  - `simulate-table`: the reply adds a table, a key-value list and a JSON block.

  One more trigger goes in the profile URL rather than the question: a URL containing `simulate-ingest-error` (lower case) fails to be read the first time, and reading it again succeeds.
- The frontend reads `apiBaseUrl` and the optional `apiKey`, and ignores every other field.
- `apiKey` is a **backend access key**. When it is a non-empty string, the frontend sends it unchanged in an `X-API-Key` header on every request to the backend. When it is missing, empty or not a string, no `X-API-Key` header is sent. The key never goes in a URL, a request body or any other header.
- **The access key is public**, because `config.json` is a public file: anyone who loads the app can read it. Treat it as a way to limit casual use, not as a secret. Use a dedicated key your backend can revoke on its own, and keep rate limits and spending caps in place. **Never put any other secret in `config.json`.**
- **LLM credentials stay on the backend.** Keep provider keys in server environment variables or a secret manager. The frontend never sends an `Authorization` header or any provider key.

## Endpoints

All paths are relative to `apiBaseUrl`. Request bodies are JSON (`Content-Type: application/json`) and carry `"protocolVersion": 1`.

### `POST /sources`: start reading a profile URL

Request (**IngestRequest**):

```json
{ "protocolVersion": 1, "kind": "url", "url": "https://linkedin.com/in/jane-doe" }
```

Response: `202` (or `200`) with an **IngestionStatus**:

```json
{ "sourceId": "src_7f3a", "status": "ingesting" }
```

| Field | Type | Notes |
|---|---|---|
| `sourceId` | string | The backend's id for the source. The frontend sends it back in chat requests. |
| `status` | `"ingesting"` \| `"ready"` \| `"failed"` | You can return `ready` immediately if ingestion is synchronous. |
| `error` | string, optional | Your explanation of a failure. The frontend only logs it. |

Only `kind: "url"` exists in v1. Documents attached in the app stay in the browser and are never sent. `kind: "document"` is reserved for a later version.

### `GET /sources/{sourceId}`: ingestion status

Returns an **IngestionStatus**. The frontend polls this once a second until the status is `ready` or `failed`, and gives up after 2 minutes.

### `POST /chat`: stream a reply

Request (**ChatRequest**):

```json
{
  "protocolVersion": 1,
  "conversationId": "conv-lx2k9-3",
  "question": "What are their key skills?",
  "sourceIds": ["src_7f3a"],
  "history": [
    { "role": "user", "content": "Summarize this person" },
    { "role": "assistant", "content": "Jane is a front-end engineer…" }
  ],
  "attempt": 1
}
```

| Field | Notes |
|---|---|
| `conversationId` | A stable id for the chat. You can ignore it, because the conversation history is stored in the browser, not on the backend. |
| `sourceIds` | Ids from `/sources` that are `ready`. It is empty when the user has set no profile URL. |
| `history` | Earlier finished messages, oldest first. It does not include the current `question`. Truncate it if it exceeds your context window. |
| `attempt` | `1` for a new question. A higher value means the user asked to regenerate or retry. |

The response is `200` with `Content-Type: text/event-stream`. Each event is a `data:` line holding one JSON object, followed by a blank line.

## Stream events

| `type` | Fields | Meaning |
|---|---|---|
| `text-delta` | `delta: string` | The next piece of Markdown. Pieces are appended in order. |
| `citation` | `citation: { sourceId, title?, snippet?, url? }` | The reply draws on that source. `sourceId` must be one of the request's `sourceIds`; other ids are ignored, and repeats are shown once. `title` and `snippet` appear in the citation preview. |
| `tool-start` | `toolCallId, name, label?` | A tool started. `label` is shown live to the user, for example "Reading linkedin.com". Without a label the app shows "Using {name}". |
| `tool-end` | `toolCallId, status: "ok" \| "error"` | That tool finished. |
| `done` | `finishReason?: "stop" \| "length"` | The reply is complete. **It is required:** a stream that closes without `done` or `error` counts as a failure. |
| `error` | `code, retryable, message?` | The reply failed. This ends the stream. `message` is logged and never shown to the user. |

**Error codes:** `invalid_request`, `source_unavailable`, `rate_limited`, `unavailable`, `timeout`, `internal`, `protocol`. Unknown codes are treated as `internal`.

Return `source_unavailable` when a `sourceId` is unknown, for example after a restart. The app then marks the URL as unread, and the user's Retry sends it to `/sources` again.

**Unknown event types are ignored**, so you can add your own events without breaking the app.

Example transcript:

```text
data: {"type":"tool-start","toolCallId":"t1","name":"search_profile","label":"Reading linkedin.com"}

data: {"type":"tool-end","toolCallId":"t1","status":"ok"}

data: {"type":"text-delta","delta":"Jane's strongest skills are "}

data: {"type":"text-delta","delta":"**Angular** and **TypeScript**."}

data: {"type":"citation","citation":{"sourceId":"src_7f3a","title":"Jane Doe – LinkedIn","snippet":"Senior front-end engineer"}}

data: {"type":"done","finishReason":"stop"}

```

## Agent extension (optional, still `protocolVersion: 1`)

These events and fields let the app show what an agent *observably* does: its phase, tool calls, retrieved passages, approvals, structured output and usage. All of them are optional. A backend that sends none of them keeps working exactly as before. Older apps ignore them, because unknown event types and fields are ignored.

Model reasoning is never shown: an event such as `reasoning` is an unknown type and is dropped.

Every new field is validated. A known event with a malformed field is a `protocol` failure (the user sees the generic failure message and Retry). The one exception is `structured`: a block of an unknown `kind`, or with a malformed shape, is skipped and the reply continues.

### New stream events

| `type` | Fields | Meaning |
|---|---|---|
| `status` | `status: "thinking" \| "retrieving" \| "calling-tool" \| "awaiting-approval" \| "writing"`, `label?` | The agent's current phase, shown live above the reply. Without `status` events the app derives it: Thinking until the first text, Calling a tool while one runs, then Writing. |
| `retrieval` | `toolCallId?`, `references: [{ sourceId, snippet, title?, score?, location? }]` | Passages the agent retrieved, listed under the reply as "Retrieved (n)". `sourceId` must be one of the request's `sourceIds`; other passages are dropped. At most 10 per reply are kept. |
| `approval-request` | `approvalId, title, description?, action?, severity?: "info" \| "warning" \| "destructive", parameters?: [{ label, value }]` | The agent wants to take an action. The app shows an approval card. End the stream with `done` + `awaiting: "approval"` and wait for the decision request (below). |
| `structured` | `block`: `{ kind: "table", title?, columns: string[], rows: string[][] }` \| `{ kind: "key-value", title?, items: [{ label, value }] }` \| `{ kind: "json", title?, data }` | Structured output rendered as a table, a labelled list or highlighted JSON. Values are always shown as text, never as HTML. |
| `diagnostics` | `traceId?, model?, usage?: { inputTokens?, outputTokens?, totalTokens? }` | Shown in the reply's Details panel. The app measures latency itself. |

### New fields on existing events

| Event | Field | Meaning |
|---|---|---|
| `tool-start` | `input?` (any JSON) | The tool's arguments, shown when the tool card is expanded. |
| `tool-end` | `output?` (any JSON), `errorText?: string` | The tool's result, or why it failed (`status: "error"`). Inputs and outputs over 4 KB are saved truncated. |
| `citation` | `marker?: number` (a positive integer) | The reply text refers to this citation as `[marker]`, for example `[1]`. The app turns matching markers into citation chips. Markers inside code are never converted. |
| `done` | `awaiting?: "approval"` | The reply is paused on an approval request, not finished. |

### New request fields on `POST /chat`

| Field | Meaning |
|---|---|
| `model?: string` | The model the user chose, one of the ids from `GET /models`. Left out when the user hasn't chosen one: use your default. |
| `approval?: { approvalId, decision: "approve" \| "reject" }` | The user's decision on a paused reply. |

**Approval resume contract.** The backend keeps no state between requests. A decision request repeats the original `question`, `history` and `sourceIds`, adds `approval`, and has a higher `attempt`. Reproduce the context from them, act on the decision (run the action, or don't), and stream the *continuation*: the app appends it to the same reply. A failed decision request can be retried, and the retry resends the same decision.

### `GET /models`

Response:

```json
{
  "default": "google_genai:gemini-3.5-flash",
  "models": [
    { "id": "google_genai:gemini-3.5-flash", "default": true },
    { "id": "openai:gpt-5-mini", "default": false },
    { "id": "anthropic:claude-sonnet-5-5", "default": false }
  ]
}
```

The app requests it once at startup. Ids are opaque, and the app derives only the maker label from the provider prefix (`google_genai`, `openai`, `anthropic`). If the request fails, or the body is malformed, the picker shows "Default model" and requests carry no `model`. No error is shown.

### Example transcript with an approval request

First request: `{ …, "question": "Draft an intro email to Jane", "model": "anthropic:claude-sonnet-5-5", "attempt": 1 }`

```text
data: {"type":"status","status":"retrieving","label":"Searching the profile"}

data: {"type":"tool-start","toolCallId":"t1","name":"search_profile","label":"Searching the profile","input":{"query":"current role"}}

data: {"type":"tool-end","toolCallId":"t1","status":"ok","output":{"matches":2}}

data: {"type":"retrieval","toolCallId":"t1","references":[{"sourceId":"src_7f3a","snippet":"Senior front-end engineer at Acme","score":0.82}]}

data: {"type":"status","status":"writing"}

data: {"type":"text-delta","delta":"Jane leads Acme's front-end team [1]. Here is a draft."}

data: {"type":"citation","citation":{"sourceId":"src_7f3a","title":"Jane Doe – LinkedIn","marker":1}}

data: {"type":"approval-request","approvalId":"apr_1","title":"Send outreach email","action":"send_email","severity":"warning","parameters":[{"label":"to","value":"jane@example.com"},{"label":"subject","value":"Hello from ProfileLens"}]}

data: {"type":"diagnostics","traceId":"tr_42","model":"anthropic:claude-sonnet-5-5","usage":{"inputTokens":1200,"outputTokens":300,"totalTokens":1500}}

data: {"type":"done","awaiting":"approval"}

```

Decision request: the same body, plus `"approval": { "approvalId": "apr_1", "decision": "approve" }` and `"attempt": 2`.

```text
data: {"type":"tool-start","toolCallId":"t2","name":"send_email","label":"Sending the email","input":{"to":"jane@example.com"}}

data: {"type":"tool-end","toolCallId":"t2","status":"ok","output":{"sent":true}}

data: {"type":"text-delta","delta":" The email was sent."}

data: {"type":"structured","block":{"kind":"key-value","title":"Sent","items":[{"label":"To","value":"jane@example.com"}]}}

data: {"type":"done","finishReason":"stop"}

```

## Errors, timeouts and cancellation

| What happens | What the user sees | Retry offered |
|---|---|---|
| HTTP `429` | The assistant is busy | yes |
| HTTP `5xx`, or the network fails | The assistant couldn't be reached | yes |
| Any other HTTP `4xx` | The request couldn't be handled | no |
| No bytes for **60 s** | The assistant took too long | yes |
| Malformed JSON, or the stream ends without `done` | A generic failure message | yes |
| An `error` event | A message chosen by `code` | when `retryable` |

- **Keep-alive:** while a tool runs or the model is thinking, send an SSE comment line (`: ping`) every 15 s. It resets the 60 s idle timer.
- **Cancellation:** when the user presses stop, the frontend aborts the request and the connection closes. Stop generating when the client disconnects. In Starlette or FastAPI you can check this with `await request.is_disconnected()`, or catch `asyncio.CancelledError`.

## Deployment notes

- **CORS:** the app sends `POST` with `Content-Type: application/json`, which triggers a preflight request.
  - Allow the app's origin, the `POST` and `GET` methods, and the `Content-Type`, `Accept` and `X-API-Key` headers. `X-API-Key` is only sent when the app is configured with an access key, but allowing it does no harm.
  - Credentials are not needed.
  - Restrict the allowed origin to the app's origin.
- **Proxies:** turn off response buffering for `/chat`. Send `Cache-Control: no-cache` and `X-Accel-Buffering: no` (nginx), and on Cloud Run use HTTP/1.1 streaming. Otherwise text arrives all at once at the end.

## Mapping popular frameworks

| Framework | `text-delta` | Tool events | Notes |
|---|---|---|---|
| **Genkit** | Each streamed chunk's text from `ai.generateStream()` / `sendChunk` | `tool-start`/`tool-end` around tool `run`, or from the chunk's `toolRequest`/`toolResponse` parts | Wrap the flow in an Express route that writes SSE lines. Genkit's own `streamFlow` envelope differs, so map it. |
| **Google ADK** | `event.content.parts[].text` from `runner.run_async(...)` with `StreamingMode.SSE` (partial events) | `function_call` parts → `tool-start`, `function_response` parts → `tool-end` | Map each `Event` to protocol events. `event.is_final_response()` → `done`. |
| **LangGraph** | `graph.astream(..., stream_mode="messages")` message chunks' `content` | `astream_events` v2: `on_tool_start` / `on_tool_end` (use `run_id` as `toolCallId`) | Keep provider keys in the server environment of the graph. |
| **FastAPI** (any LLM SDK) | Your SDK's streamed text deltas | Emit around your own tool calls | Return a `StreamingResponse` of `data: …\n\n` lines, as in the example below. |

### Minimal FastAPI example

```python
# pip install fastapi uvicorn   ·   uvicorn main:app --port 8000
import asyncio, json, uuid
from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse

app = FastAPI()
app.add_middleware(CORSMiddleware, allow_origins=["http://localhost:4200"],
                   allow_methods=["GET", "POST"], allow_headers=["Content-Type", "Accept", "X-API-Key"])
sources: dict[str, dict] = {}

@app.post("/sources", status_code=202)
async def ingest(body: dict):
    source_id = f"src_{uuid.uuid4().hex[:8]}"
    sources[source_id] = {"sourceId": source_id, "status": "ready", "url": body["url"]}  # fetch + index here
    return {"sourceId": source_id, "status": "ready"}

@app.get("/sources/{source_id}")
async def status(source_id: str):
    return sources.get(source_id, {"sourceId": source_id, "status": "failed", "error": "unknown source"})

def sse(event: dict) -> str:
    return f"data: {json.dumps(event)}\n\n"

@app.post("/chat")
async def chat(body: dict, request: Request):
    async def events():
        known = [s for s in body["sourceIds"] if s in sources]
        if len(known) != len(body["sourceIds"]):
            yield sse({"type": "error", "code": "source_unavailable", "retryable": True}); return
        yield sse({"type": "tool-start", "toolCallId": "t1", "name": "search_profile", "label": "Reading the profile"})
        yield sse({"type": "tool-end", "toolCallId": "t1", "status": "ok"})
        for word in "Replace this loop with your model's streamed output.".split(" "):  # LLM call goes here
            if await request.is_disconnected():
                return
            yield sse({"type": "text-delta", "delta": word + " "})
            await asyncio.sleep(0.05)
        for source_id in known:
            yield sse({"type": "citation", "citation": {"sourceId": source_id, "title": sources[source_id]["url"]}})
        yield sse({"type": "done", "finishReason": "stop"})

    return StreamingResponse(events(), media_type="text/event-stream",
                             headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"})
```

Point the app at it with `public/config.json` → `{ "apiBaseUrl": "http://localhost:8000" }`.
