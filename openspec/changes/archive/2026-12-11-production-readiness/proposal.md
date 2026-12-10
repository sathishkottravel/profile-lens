# Proposal

## Why

ProfileLens is complete as a feature, but it is not ready to release:
- **No automated checks:** there is no CI, so a broken build or failing test can be merged to `main` unnoticed.
- **No hosted copy:** the app only runs on a developer's machine through `ng serve`.
- **Outdated docs:** the README is mostly the Angular CLI boilerplate. Nothing explains how the parts fit together, how to set the app up, or how to connect a backend.

Now that the agentic chat UI is merged and archived, it is a good point to add CI, a public deployment and the docs, without changing app behavior.

## What Changes

- **Architecture and Signals review:**
  - Review the Angular structure and how Signals are used: the stores, `computed`, `effect`, signal inputs and outputs, OnPush, and zoneless change detection.
  - Record the findings in a "Review findings" section of `docs/architecture.md`.
  - Fix only small, low-risk issues the review finds, such as leftover CLI placeholder markup, an unused import and a stale file path in a comment. Anything bigger is noted as a follow-up, not refactored.
- **CI workflow:** a GitHub Actions workflow builds the app with the production configuration and runs the unit tests once on Node 22, for every pull request to `main` and every push to `main`.
- **GitHub Pages release:**
  - A deploy workflow runs on every push to `main` and can also be started by hand.
  - It builds the app for the `/profile-lens/` sub-path, runs the tests, and publishes to GitHub Pages.
  - It also publishes a `404.html` fallback.
- **Backend URL for the deployed site:**
  - The deploy writes the deployed `config.json` from a repository variable, `PROFILE_LENS_API_BASE_URL`, so the public site can use a hosted backend.
  - When the variable is unset or empty, the site runs in mock mode.
  - The committed `public/config.json` and the build itself are unchanged.
- **Documentation:**
  - `docs/architecture.md`: the layers, state and Signals, data flow, mock and backend modes, and the review findings.
  - `docs/setup.md`: prerequisites, local development, tests, build, CI and the Pages deployment, including one-time repository settings.
  - `docs/backend-integration.md`: connecting agent-api or another backend, both locally and for the deployed site, covering `config.json`, CORS, HTTPS and troubleshooting. It links to the existing `docs/backend-protocol.md` and does not repeat it.
- **System design diagram:** a hand-made, labeled SVG, `docs/images/system-design.svg`. It shows the browser app's layers, runtime config, the mock and HTTP adapters, browser storage, the backend and LLM providers, and the GitHub Actions to Pages release path.
- **README:**
  - Rewrite it to be concise: what the app is, the embedded diagram, a quick start, the live site link and a short list of links to the docs.
  - Remove the CLI boilerplate.
  - Mock-mode details move to `docs/backend-integration.md`.
- **Preserve behavior:** app behavior does not change. The existing 377 tests and the production build must still pass.

## Capabilities

### New Capabilities
- `build-and-release`: automated build and test checks on pull requests and `main`, and the GitHub Pages release of the app. This covers the sub-path base, the fallback page and the per-deployment backend URL.

### Modified Capabilities
<!-- None: the app's runtime behavior is unchanged; docs and the review do not change requirements. -->

## Impact

- **New files:**
  - `.github/workflows/ci.yml`
  - `.github/workflows/deploy-pages.yml`
  - `docs/architecture.md`, `docs/setup.md` and `docs/backend-integration.md`
  - `docs/images/system-design.svg`
- **Changed files:**
  - `README.md` is rewritten.
  - Small cleanups from the review: `src/app/app.html` (CLI placeholder comments), `src/app/app.ts` (unused `signal` import) and `src/index.html` (stale theme-store path in a comment).
- **No changes to:** dependencies, app code paths, `angular.json` budgets, or `public/config.json`.
- **Repository settings (one time, by the owner):**
  - Set Pages to deploy from "GitHub Actions".
  - Optionally set the `PROFILE_LENS_API_BASE_URL` variable.
- **Outside this repo:**
  - A hosted backend must allow the Pages origin (`https://sathishkottravel.github.io`) in CORS and must be served over HTTPS.
  - Changes to agent-api are out of scope and are only documented here.
