# Design

## Context

- `loadAppConfig()` in `src/app/core/app-config.ts` reads `config.json` and keeps only `apiBaseUrl`. A test asserts that an `apiKey` field is dropped (`app-config.spec.ts`, "keeps only known fields, dropping secrets").
- `ChatApiService`'s factory builds `new HttpChatApi(apiBaseUrl, fetch)` when a URL is set, or `MockChatApi` otherwise.
- `HttpChatApi.send()` is the single place every backend request goes through: `/sources`, `/sources/{id}`, `/chat` and `/models`. It already builds the headers there (`Accept`, plus `Content-Type` for requests with a body).
- `.github/workflows/deploy-pages.yml` writes `dist/.../config.json` with `node -e`, then runs `cat` on it into the log.
- agent-api checks `X-API-Key` with a constant-time comparison against a comma-separated key list, and allows the `X-API-Key` header in CORS for its configured origins. `401` maps to `invalid_request` (non-retryable) in `fromHttpStatus`.

See proposal.md for why.

## Goals / Non-Goals

**Goals:**
- One optional config field, parsed with the same "never throw, ignore bad values" rules as `apiBaseUrl`.
- The header is added in exactly one place, so no endpoint can be missed and future endpoints get it automatically.
- The key never reaches the repository, the deploy log, the UI, the console or `localStorage`.

**Non-Goals:**
- Keeping the key secret from site visitors. That isn't possible on a static host, and the specs say so.
- Key rotation tooling, or a UI to enter a key.
- Changing how `401` is classified.

## Decisions

1. **The config field is named `apiKey`, a non-empty string kept exactly as given.** Rejected alternatives:
   - `accessKey` or `xApiKey`. `apiKey` matches agent-api's naming (`API_KEYS`) and the header.
   - Trimming. Keys are opaque, so a deliberate value is never altered. An all-whitespace value counts as empty.

   Invalid types (a number, an object) are ignored silently, with no console warning. Unlike a bad URL, a stray key field is not a misconfiguration worth surfacing, and a warning would risk echoing the value.

2. **`AppConfig.apiKey` is `string | null`, with `null` for none.** This mirrors `apiBaseUrl: string | null`. `MOCK_CONFIG` gains `apiKey: null`. The "drop unknown fields" test is updated: `token` and other fields are still dropped, while `apiKey` is now kept.

3. **`HttpChatApi` takes the key as an optional constructor argument and adds it in `send()`.** Rejected alternatives:
   - A fetch wrapper or interceptor injected through `FETCH`. It is less explicit and harder to test per endpoint.
   - Adding the header per method. That is easy to miss on new endpoints.

   The header is set after the caller's headers are merged, so a caller can't drop it by accident. `backendId` stays the URL only. Source ids are tied to the backend, not to the key, so rotating the key doesn't invalidate saved sources.

4. **Deployment reads the key from the `PROFILE_LENS_API_KEY` secret, not a variable.** It is a secret even though the result is public. Secrets are masked in Actions logs, can't be read back from the repository settings, and aren't exposed to workflows run from forks. The step passes the secret through `env:` and writes it with `node`, so it is never interpolated into the shell script. The `cat` of `config.json` is replaced by a print that shows `apiKey` as `"***"` when present, or `null` when absent.

5. **Docs move from "never put secrets in config.json" to "only the backend access key, and it is public".** `docs/backend-protocol.md` adds `X-API-Key` to the CORS guidance, so other backends know to allow it.

## Risks / Trade-offs

- [The key is visible to anyone, who can call the backend directly] → Use a dedicated key that is revocable on its own (agent-api accepts several keys). agent-api's own limits stay in place: max 1 instance, question size and output-token caps. If abused, remove the key from `agent-api-keys`, redeploy agent-api, and rotate the repository secret.
- [Key mismatch after rotation (the site has the old key)] → Chats fail with the non-retryable `invalid_request` message. The fix is to update both sides, and the order is documented: add the new key to agent-api first, then update the site secret and redeploy, then remove the old key.
- [A developer commits a key in `public/config.json` while testing locally] → The spec forbids it. The docs recommend `AUTH_DISABLED=true` on a local agent-api instead. A unit test or CI check asserts that the committed `public/config.json` has no `apiKey`.
- [CORS rejects `X-API-Key` on some other backend] → The browser fails the preflight. That shows up as the existing retryable network error, and the CORS docs now cover it.

## Migration Plan

1. Generate a dedicated key and add it to agent-api's `agent-api-keys` secret (for example, in `deploy/gcp-setup.env`, `AGENT_API_KEYS`). Then re-run `gcp-setup.sh` and `cloudrun.sh`.
2. Add `PROFILE_LENS_API_KEY` under the repository's Settings → Secrets and variables → Actions → Secrets. Set `PROFILE_LENS_API_BASE_URL` as a variable, if it isn't set already.
3. Merge to `main`. The Pages workflow publishes `config.json` with the key.
4. Rollback: delete the repository secret and redeploy, which publishes no key. The site then gets `401` again but otherwise loads. Reverting the code has the same effect.
