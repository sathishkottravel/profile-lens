# Proposal

## Why

The hosted agent-api backend now requires an `X-API-Key` header on `/sources`, `/chat` and `/models`, so the published site gets `401` on every chat request. ProfileLens is a static GitHub Pages site with no server of its own. The simplest way to reach the backend is to send a dedicated client access key from the browser. That key is publicly readable and revocable, and it is not an LLM provider credential.

## What Changes

- **Runtime configuration** gains an optional `apiKey` field: a backend access key, sent as the `X-API-Key` header. Every other unknown field is still dropped. An empty or missing `apiKey` means no header is sent, as today.
- **The backend HTTP client** sends `X-API-Key` on every backend request when a key is configured: ingest, ingestion status, chat stream and model list. Mock mode makes no requests, so it is unaffected.
- **The credentials rule is narrowed, not dropped.** The app still never holds or sends LLM provider credentials and never adds an `Authorization` header. The only credential it may send is the backend access key, and only in `X-API-Key`. The spec states plainly that this key is public: it limits casual use and is not a secret.
- **Deployment** writes `apiKey` into the published `config.json` from a GitHub Actions secret, `PROFILE_LENS_API_KEY`. It is a secret so it stays out of logs and the repository, even though the deployed file is public. When the secret is unset or empty, no key is published. The committed `public/config.json` stays unchanged, with no key.
- **Docs** (`docs/backend-protocol.md`, `docs/backend-integration.md`, `docs/setup.md`) explain the access key, that it is public, that it should be a dedicated key the backend can revoke alone, and that the backend's CORS must allow `X-API-Key`.

Out of scope:
- A same-origin proxy that would keep the key truly secret.
- Per-user authentication.
- A specific UI message for `401`. It stays a non-retryable `invalid_request`, as now.
- Uncommitted local edits in this repo hard-code the Cloud Run URL. They are a fallback in `deploy-pages.yml` and a URL in `public/config.json`, and both conflict with the existing build-and-release requirement that the committed `config.json` stays unchanged and the URL comes from a repository variable. This change does not adopt them. They should be reverted in favour of the `PROFILE_LENS_API_BASE_URL` variable.

## Capabilities

### New Capabilities
None.

### Modified Capabilities
- `assistant-backend`: the "Configurable backend URL" requirement now also reads an optional access key. "LLM credentials stay on the backend" is narrowed to allow that backend access key in config and in the `X-API-Key` header, while still forbidding provider keys and `Authorization`.
- `build-and-release`: the "Deployment backend setting" requirement now also publishes the access key from a repository secret. Mock mode and the committed `config.json` are unchanged.

## Impact

- **Code:**
  - `src/app/core/app-config.ts`: the `AppConfig.apiKey` field and its parsing.
  - `src/app/chat/infrastructure/chat-api/chat-api.service.ts`: passes the key to `HttpChatApi`.
  - `src/app/chat/infrastructure/chat-api/http-chat-api.ts`: sends the header.
  - The specs for all three.
- **CI:** `.github/workflows/deploy-pages.yml`, step "Write config.json".
- **Docs:** `docs/backend-protocol.md`, `docs/backend-integration.md` and `docs/setup.md`.
- **Backend contract:** none new. agent-api already accepts `X-API-Key` and allows it in CORS for configured origins. Its `CORS_ORIGINS` must include `https://sathishkottravel.github.io`, and it already does.
- **Operations:**
  - A new dedicated key is added to agent-api's `agent-api-keys` secret.
  - The same key is stored as the `PROFILE_LENS_API_KEY` repository secret.
  - Rotating it means updating both and redeploying both.
