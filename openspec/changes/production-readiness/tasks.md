# Tasks

## 1. Architecture and Signals review

- [x] 1.1 Review the app structure, state stores, `computed`/`effect` usage, signal inputs and outputs, OnPush and zoneless setup against current Angular guidance. Write the findings (what is sound, small fixes made, follow-ups not done) as a draft "Review findings" list for `docs/architecture.md`. Verify that every finding names a file.
- [x] 1.2 Make only the trivial fixes from design decision 8:
  - Remove the placeholder block in `src/app/app.html`.
  - Remove the unused `signal` import in `src/app/app.ts`.
  - Fix the stale theme-store path in the `src/index.html` comment.

  Verify with `npx ng build` and `npx ng test --watch=false`: the build passes and all 377 tests pass.

## 2. CI workflow

- [x] 2.1 Add `.github/workflows/ci.yml`:
  - Runs on `pull_request` and `push` to `main`, with `contents: read` and a 15 min timeout.
  - Steps: checkout, `setup-node` (Node 22, npm cache), `npm ci`, `npx ng build`, `npx ng test --watch=false`.

  Verify the YAML parses, and run the same commands locally in that order to confirm they pass.
- [x] 2.2 Document CI in `docs/setup.md`: what runs and when, how to reproduce it locally, and how to read a failure. Verify that the commands in the doc match `ci.yml` exactly.

## 3. GitHub Pages deployment

- [x] 3.1 Add `.github/workflows/deploy-pages.yml`:
  - Runs on `push` to `main` and `workflow_dispatch`.
  - Permissions: `contents: read`, `pages: write`, `id-token: write`.
  - Uses the `github-pages` environment and `concurrency` group `pages`.
  - Steps: `npm ci`, then `npx ng test --watch=false`, then `npx ng build --base-href /profile-lens/`, then write `config.json` from `vars.PROFILE_LENS_API_BASE_URL` with `node -e`/`JSON.stringify`, then copy `index.html` to `404.html`, then `configure-pages`, `upload-pages-artifact` (`dist/profile-lens/browser`) and `deploy-pages`.

  Verify the YAML parses.
- [x] 3.2 Run the deploy's build steps locally:
  - Run them with the variable empty and set (`https://api.example.com`).
  - Check that `dist/profile-lens/browser/config.json` holds the expected `apiBaseUrl` each time.
  - Check that `404.html` exists.
  - Check that `index.html` has `<base href="/profile-lens/">`.
  - Check that `git diff public/config.json` shows no change to the committed file.
- [x] 3.3 Serve `dist/profile-lens/browser` locally under `/profile-lens/`, for example by copying it into a temporary `profile-lens/` folder and running `npx http-server` on its parent.
  - Verify in the browser that the chat loads in mock mode.
  - Verify that no asset request returns 404, and that the theme and icons render.
  - Verify that an unknown path is answered with the app shell through `404.html`, not the host's not-found page. The router is unchanged, so the page stays empty; see design decision 3.
- [x] 3.4 Document the Pages release in `docs/setup.md`:
  - The one-time setting: Pages source is "GitHub Actions".
  - The optional `PROFILE_LENS_API_BASE_URL` variable.
  - The site URL.
  - How to re-run a deploy or roll back to mock mode.

  Verify that the variable name and paths match `deploy-pages.yml`.

## 4. Backend integration docs

- [x] 4.1 Write `docs/backend-integration.md`:
  - Mock mode and its trigger phrases, moved from the README, including `simulate-ingest-error`.
  - Connecting a local agent-api through `public/config.json`, and keeping that edit uncommitted.
  - Connecting the deployed site through the repository variable.
  - Requirements: HTTPS, and CORS allowing `https://sathishkottravel.github.io`.
  - No secrets in `config.json`.
  - A troubleshooting checklist: mixed content, CORS preflight, invalid URL falling back to mock mode, and `/models` failing.
  - A link to `backend-protocol.md` for the contract.

  Verify that every link resolves and that the trigger phrases match `src/app/chat/data/mock-agent.ts` and the mock API.

## 5. Architecture docs and system design diagram

- [x] 5.1 Create `docs/images/system-design.svg` as specified in design decision 6:
  - Three labeled zones: Browser, Backend and Delivery.
  - Components named as in the code.
  - Labeled arrows for `config.json`, `POST /sources`, `POST /chat` (SSE) and `GET /models`.
  - Mock and HTTP adapters, `localStorage`, LLM providers with server-side keys, and the Actions to Pages path with the variable.
  - A light background, a `viewBox`, and `<title>`/`<desc>`; no scripts or external resources.

  Verify that it renders in a browser in both light and dark page themes, and that `grep -c "<script" ` returns 0.
- [x] 5.2 Write `docs/architecture.md`:
  - The embedded diagram.
  - Layers and folders: `core`, `chat/ui`, `chat/state`, `chat/infrastructure`, `chat/data`, `chat/utils`, and `libs/`.
  - The state model and Signals conventions.
  - The reply data flow, from question to SSE events to the reducer to the UI.
  - Mock and backend modes, persistence, and testing approach.
  - The "Review findings" section from 1.1.

  Verify that every file and folder named exists.

## 6. README

- [x] 6.1 Rewrite `README.md` concisely, in under about 60 lines:
  - A one-paragraph description.
  - The embedded `docs/images/system-design.svg`.
  - The live site link.
  - A quick start: `npm ci`, `npm start`, `npm test`, `npm run build`.
  - A short note on mock mode and backend mode.
  - A docs table linking `architecture.md`, `setup.md`, `backend-integration.md`, `backend-protocol.md` and `chat-components.md`.
  - Remove the Angular CLI boilerplate.

  Verify that every link resolves and that no README content was lost without moving to a doc.

## 7. Integration check

- [ ] 7.1 Run the final checks:
  - `npx ng build` and `npx ng test --watch=false` pass, with 377 tests.
  - `openspec validate production-readiness --strict` passes.
  - `git status` shows no change to `public/config.json` from this change.
  - The README and docs render correctly in the GitHub PR preview.
  - The PR's CI check passes.

## Workflow follow-up

- After merge: set Pages source to "GitHub Actions" (and the optional variable), confirm the first deploy succeeds and the site loads at `https://sathishkottravel.github.io/profile-lens/`.
- Archive the change and update specs once the site is verified.
