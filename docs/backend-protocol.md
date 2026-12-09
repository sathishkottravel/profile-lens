# ProfileLens backend protocol (v1)

This is the HTTP contract between the ProfileLens frontend and an AI backend. It is plain JSON over HTTP, and replies stream back as [Server-Sent Events](https://html.spec.whatwg.org/multipage/server-sent-events.html). No SDK is involved, so any stack can implement it, including Genkit, Google ADK, LangGraph and FastAPI.

The frontend side lives in `src/app/chat/infrastructure/chat-api/`. `protocol.ts` is the source of truth for the types below.

## Configuration and credentials

The frontend reads `config.json`, which sits next to `index.html`, at startup:

```json
{ "apiBaseUrl": "https://api.example.com/v1" }
```

- `apiBaseUrl` can be an absolute `http(s)` URL or a root-relative path such as `/api`. A root-relative path works behind a reverse proxy or with an `ng serve` proxy config.
- If the value is empty, missing or invalid, the app runs in **mock mode**. Mock mode simulates everything in the browser and makes no network requests.
- The frontend reads `apiBaseUrl` and ignores every other field. **Never put secrets in `config.json`**, because it is a public file.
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
  - Allow the app's origin, the `POST` and `GET` methods, and the `Content-Type` and `Accept` headers.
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
                   allow_methods=["GET", "POST"], allow_headers=["Content-Type", "Accept"])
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
