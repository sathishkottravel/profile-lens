# Design

## Context

See `proposal.md` for the motivation. Current state, checked in the code:

- **Framework:** Angular 22.3 with standalone components, and one lazy route (`''` loads `Chat`).
  - Change detection is zoneless: there is no `zone.js` and no polyfills.
  - All 13 app components use `ChangeDetectionStrategy.OnPush`.
- **State:**
  - `ChatStore`, `ModelStore` and `ThemeStore` (`src/app/chat/state/`) keep private writable signals.
  - They expose `asReadonly()` and `computed` values, and components never write state directly.
  - There are only two `effect`s, and both sync to the DOM: the `<html>` theme class in `ThemeStore`, and the citation chips in `CitationChip`.
  - There are no RxJS subscriptions and no decorator `@Input`/`@Output`.
- **Backend:**
  - `ChatApiService` picks `MockChatApi` or `HttpChatApi` from `APP_CONFIG`.
  - `APP_CONFIG` is loaded before bootstrap from a relative `config.json` (`src/app/core/app-config.ts`).
  - Because the path is relative, it already works under a sub-path.
- **Build and tests:**
  - The build output is `dist/profile-lens/browser`, and `<base href="/">` is set in `src/index.html`.
  - Tests use `@angular/build:unit-test` (Vitest with jsdom): 36 spec files and 377 tests.
  - `.github/` does not exist yet.
- **Docs:** `docs/` has `chat-components.md` and `backend-protocol.md`. `backend-protocol.md` already covers CORS for local development (around line 228).

## Goals / Non-Goals

**Goals:**
- Every pull request gets a fast build-and-test signal.
- Every merge to `main` is deployed to Pages, with the backend chosen by a repository variable.
- The docs and the diagram let a new developer understand, run and connect the app without reading the code.

**Non-Goals:**
- Lint, e2e or coverage gates. No linter is configured, and adding one is a separate change.
- Refactoring `ChatStore`. It has 704 lines and is listed as a follow-up only.
- Changing agent-api: CORS for the Pages origin, and hosting.
- A custom domain, PR preview deployments, or versioned releases.

## Decisions

1. **Two workflows instead of one.**
   - `ci.yml` runs on `pull_request` and `push` to `main`. It is read-only, with `contents: read` permission.
   - `deploy-pages.yml` runs on `push` to `main` and on `workflow_dispatch`. It has the `pages: write` and `id-token: write` permissions, uses the `github-pages` environment, and has `concurrency: { group: pages, cancel-in-progress: false }`.
   - The deploy repeats the build and the tests, so it never publishes a broken commit, even when started by hand.
   - *Alternative:* one workflow with a deploy job gated on `main`. That would give write permissions to the workflow that also runs for pull requests. Keeping them separate is simpler to reason about.
2. **Official Pages actions.**
   - The deploy uses `actions/configure-pages`, `actions/upload-pages-artifact` and `actions/deploy-pages`.
   - Setup uses `actions/setup-node` with Node 22, `cache: npm` and `npm ci`.
   - *Alternative:* a `gh-pages` branch with a third-party push action. That adds a generated branch and a token. The Actions source is the current GitHub recommendation.
3. **Sub-path through a build flag, not a source change.**
   - The deploy runs `npx ng build --base-href /profile-lens/`.
   - `src/index.html` keeps `/` for local development.
   - After the build, the deploy copies `index.html` to `404.html`, so unknown paths load the app shell instead of the GitHub Pages 404 page.
   - The router is not changed: it has only the root route and no catch-all route. So on an unknown path the shell boots, the router reports `NG04002` (no match) and the page stays empty. The same happens with `ng serve`.
   - A `**` redirect was considered and left out, to avoid changing app behavior. It is listed as a follow-up in the review findings.
4. **Runtime config written after the build.**
   - A workflow step writes `dist/profile-lens/browser/config.json` as `{"apiBaseUrl": "<value>"}`, with the value from `vars.PROFILE_LENS_API_BASE_URL` (empty when unset).
   - The JSON is built with `node -e` using `JSON.stringify`, so any value is escaped safely.
   - The app's `normalizeApiBaseUrl` still validates the value: an invalid value means mock mode with a console warning.
   - The value comes from a repository *variable*, not a secret, because `config.json` is public anyway.
   - *Alternative:* an Angular `fileReplacements` configuration. That bakes the URL into a build configuration and needs a commit to change it.
5. **Tests in CI.** Use `npx ng test --watch=false`, which runs once under jsdom, so CI needs no browser. Budgets stay as they are: a budget error already fails `ng build`.
6. **Diagram as a hand-made SVG.**
   - `docs/images/system-design.svg` uses plain shapes and `<text>`, no scripts and no external fonts (a `font-family` stack only), so GitHub's image sanitizer renders it.
   - It has a solid light background, so it stays readable in GitHub's dark theme.
   - It has a `viewBox` with a width of about 1200, and a `<title>`/`<desc>` for accessibility.
   - It has three labeled zones:
     - **Browser (Angular app):** UI components, the stores, `ChatApiService` with its Mock and HTTP adapters, the runtime `config.json` and `localStorage`.
     - **Backend (agent-api or any compatible backend):** REST plus SSE, ingestion, the agent and tools, and the LLM providers with keys on the server.
     - **Delivery:** GitHub to Actions CI to Pages deploy to `github.io/profile-lens`, with the repository variable feeding `config.json`.
   - Arrows are labeled with what flows: `POST /chat` (SSE), `POST /sources`, `GET /models`, and `config.json`.
   - The README embeds it with `![System design](docs/images/system-design.svg)`, and `docs/architecture.md` embeds it too.
7. **Where the docs live.**
   - `docs/architecture.md` has the layers, the state model and Signals, data flow, the two modes, and the review findings.
   - `docs/setup.md` covers local development, tests, build, CI and the Pages settings.
   - `docs/backend-integration.md` covers connecting a backend, locally and on Pages, and the mock trigger phrases that move out of the README. It links to `backend-protocol.md` for the contract and does not repeat it.
   - The README stays under about 60 lines: a pitch, the diagram, the live site link, a quick start and a table of doc links.
8. **The review fixes only trivial issues:**
   - Remove the CLI placeholder comment block in `src/app/app.html`.
   - Remove the unused `signal` import in `src/app/app.ts`.
   - Fix the stale path `src/app/chat/services/theme.ts` to `src/app/chat/state/theme-store.ts` in the `src/index.html` comment.
   - Everything else becomes a written finding, so behavior and tests stay untouched.

## Risks / Trade-offs

- **[The Pages source is not set to "GitHub Actions"]** The first deploy fails at `configure-pages`. → `docs/setup.md` lists the one-time setting. `enablement: true` is not used, because it needs an admin token rather than `GITHUB_TOKEN`.
- **[The hosted backend uses `http://` or does not allow the Pages origin in CORS]** The browser blocks the requests, and the chat shows its retryable network error. → `docs/backend-integration.md` documents that HTTPS and CORS are required, with the exact origin and a troubleshooting checklist.
- **[`packageManager: npm@12.2.2` does not match the npm that ships with Node 22]** `npm ci` might warn. → Use the npm from `setup-node`, and verify on the first run. If it fails, enable corepack in the workflow rather than editing `package.json`.
- **[The test run is slow or flaky in CI]** → Tests are already deterministic with jsdom and fake timers. The run takes about a minute locally. Add a job timeout (15 min).
- **[A public demo connected to a paid backend runs up cost]** → The default is mock mode when the variable is unset. The docs advise rate limits on the backend.

## Migration Plan

1. Merge the PR. `ci.yml` runs on the PR itself before the merge.
2. One time, in the repository settings: set Pages to deploy from "GitHub Actions". Optionally set `PROFILE_LENS_API_BASE_URL` under Actions variables.
3. The merge to `main` triggers the deploy, and the site appears at `https://sathishkottravel.github.io/profile-lens/`.
4. **Rollback:**
   - Re-run the deploy workflow for an earlier commit, or revert on `main`.
   - Clearing the variable and re-running the deploy puts the site back in mock mode.
   - Disabling Pages takes the site down.
