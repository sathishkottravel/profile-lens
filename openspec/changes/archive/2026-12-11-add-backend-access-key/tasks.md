# Tasks

## 1. Runtime configuration

- [x] 1.1 Add `apiKey: string | null` to `AppConfig` and `MOCK_CONFIG` (`null`) in `src/app/core/app-config.ts`. In `loadAppConfig()`:
  - Keep a non-empty string unchanged.
  - Treat an all-whitespace value as empty.
  - Map missing, empty or non-string values to `null`, without a console warning.
  - Update the doc comments so they no longer say config holds no secrets: it holds no secrets apart from the public access key.

  Verify with tests in `app-config.spec.ts`:
  - `apiKey` is kept, while `token` and other unknown fields are dropped. The existing "dropping secrets" test is updated accordingly.
  - An empty or whitespace-only `apiKey` gives `null`.
  - `apiKey: 123` and `apiKey: {}` give `null` and produce no warning.
  - A missing or broken file gives `{ apiBaseUrl: null, apiKey: null }`.
- [x] 1.2 Add a test asserting that the committed `public/config.json` has no `apiKey` field, or an empty one. Verify that it passes with the committed file, and fails if a key is added locally.

## 2. Sending the header

- [x] 2.1 Give `HttpChatApi` an optional `apiKey`, without breaking the existing `new HttpChatApi(BASE, fetchFn)` and idle-timeout call sites. In `send()`, set `X-API-Key` after merging the caller's headers, only when a key is configured. `backendId` stays the URL. Update the class comment.

  Verify with tests in `http-chat-api.spec.ts`:
  - With a key, `ingest`, `ingestionStatus`, `streamReply` and `listModels` each send `X-API-Key: <key>`.
  - Without a key, no request has an `X-API-Key` header.
  - No request has an `Authorization` header.
  - The key does not appear in any request URL or body.
- [x] 2.2 Pass `apiKey` from `APP_CONFIG` into `HttpChatApi` in the `ChatApiService` factory (`chat-api.service.ts`). Mock mode is unchanged. Verify with tests in `chat-api.service.spec.ts`:
  - A config with a URL and a key sends the header.
  - A config with a key but no URL yields the mock API, and no fetch is made.
- [x] 2.3 Verify that a `401` response is still classified as non-retryable `invalid_request`, and that the error's user-facing message doesn't include the key. Add a case to `http-chat-api.spec.ts`. Then run `npx ng test --watch=false`; the whole suite must pass.

## 3. Deployment

- [x] 3.1 Update the "Write config.json" step in `.github/workflows/deploy-pages.yml`:
  - Pass `secrets.PROFILE_LENS_API_KEY` through `env:` as `API_KEY`, alongside `API_BASE_URL`.
  - In `node`, write `apiKey` only when it is non-empty after trimming. The value itself is written unchanged.
  - Replace the `cat` with a print that shows `apiKey` as `"***"`, or `null` when absent.
  - Never interpolate `${{ secrets.* }}` into the script text.

  Verify:
  - Run the same `node` command locally with `API_KEY` unset, empty, and `site-key-1`. Check the written file and the redacted print in each case.
  - `public/config.json` is not modified by the step.
  - The workflow YAML still parses, for example with `npx yaml-lint` or `node -e` and the `yaml` package.
- [x] 3.2 Update `docs/setup.md`:
  - Explain how to add the `PROFILE_LENS_API_KEY` repository secret.
  - Say the key is public once deployed and should be a dedicated key the backend can revoke alone.
  - Give the rotation order: add the new key on the backend, update the secret and redeploy the site, then remove the old key.

  Verify that the steps match the workflow's secret and variable names.

## 4. Protocol and integration docs

- [x] 4.1 Update `docs/backend-protocol.md`:
  - In "Configuration and credentials", replace "ignores every other field / never put secrets" with: `apiBaseUrl`, plus an optional public `apiKey` sent as `X-API-Key`. Provider credentials still never leave the backend, and there is no `Authorization` header.
  - Add `X-API-Key` to the CORS allowed headers in the prose and in the FastAPI example.

  Verify that the example's `allow_headers` includes `X-API-Key`.
- [x] 4.2 Update `docs/backend-integration.md`:
  - Remove "ProfileLens sends no API key yet".
  - Document running locally with either `AUTH_DISABLED=true` or a local, uncommitted `apiKey`.
  - Change the troubleshooting row for `401`/`403` to point at a missing or revoked key.
  - Add `X-API-Key` to the CORS headers.

  Verify that no doc still says the app sends no key.

## 5. Integration check

- [x] 5.1 End-to-end against the deployed agent-api:
  1. Add a dedicated site key to agent-api, and serve the built app locally with a `config.json` that holds the Cloud Run URL and that key. Do not commit it.
  2. Check that ingest, chat and model list succeed, using a model whose provider has credit. The browser network tab must show `X-API-Key` on each request and no `Authorization` header.
  3. Change the key to a wrong value and check that a chat fails with the non-retryable message.

  Note that `https://sathishkottravel.github.io` is already the allowed CORS origin, so a local check needs agent-api's `CORS_ORIGINS` to include the local origin temporarily. Alternatively, run the check on the deployed site once the secret is set.

## Workflow follow-up

- Add the dedicated site key to agent-api's `AGENT_API_KEYS` and the `PROFILE_LENS_API_KEY` repository secret, and set the `PROFILE_LENS_API_BASE_URL` variable. Then merge to deploy.
- Revert the uncommitted local edits that hard-code the Cloud Run URL in `public/config.json` and `deploy-pages.yml`.
- Archive this change after review: run `openspec archive add-backend-access-key` from `profile-lens`.
