# Setup, build and release

How to run ProfileLens locally, what CI checks, and how the GitHub Pages site is deployed. For connecting a backend, see [Backend integration](backend-integration.md).

## Prerequisites

- **Node.js 22**, which CI also uses.
- **npm 12.2.2**, pinned by `packageManager` in `package.json`. The lockfile is written by npm 12, and the npm 10 that ships with Node 22 rejects it in `npm ci`. Run `corepack enable npm` once to use the pinned version, as CI does.
- **Git.** No global Angular CLI is needed, because the commands below use `npx ng`.

## Local development

```bash
npm ci          # install the exact locked dependencies
npm start       # ng serve: http://localhost:4200, reloads on save
```

By default the app runs in **mock mode**, with no backend needed. To use a local backend, see [Backend integration](backend-integration.md#local-backend).

| Task | Command | Notes |
|------|---------|-------|
| Unit tests (watch) | `npm test` | Vitest with jsdom, through `@angular/build:unit-test` |
| Unit tests (once) | `npx ng test --watch=false` | What CI runs |
| Production build | `npx ng build` | Output: `dist/profile-lens/browser/`. Fails on a bundle budget error |
| Dev build (watch) | `npm run watch` | Unoptimized, with source maps |

## Continuous integration

`.github/workflows/ci.yml` runs on every **pull request to `main`** and every **push to `main`**. It has one job, **Build and test**, on Ubuntu with Node 22 and a 15-minute timeout:

1. `corepack enable npm`, so the pinned npm 12.2.2 is used
2. `npm ci`
3. `npx ng build` (production configuration, with bundle budgets enforced)
4. `npx ng test --watch=false`

The job has read-only repository access, and a newer push to the same branch cancels the run still in progress. The result shows as the **CI / Build and test** check on the pull request.

**Reproduce it locally** by running the same commands in order. If they pass locally but fail in CI, compare `node -v` and `npm -v` first.

**Reading a failure:**
- **Install step fails:** `package.json` and `package-lock.json` are out of sync, or the lockfile was written with a different npm version. Check that `npm -v` prints `12.2.2`, run `npm install` locally, and commit the updated lockfile.
- **Build step fails:** a compile error or a bundle budget error. The log names the file, or the budget and its size.
- **Test step fails:** the log lists the failing spec file and test name. Run `npx ng test --watch=false` locally to reproduce it.

## GitHub Pages release

The app is published at **https://sathishkottravel.github.io/profile-lens/**.

`.github/workflows/deploy-pages.yml` runs on every **push to `main`**, which includes every merged pull request. It can also be started by hand from **Actions > Deploy to GitHub Pages > Run workflow**. Only one deployment runs at a time.

**The Build job:**
1. `corepack enable npm`, `npm ci`, then `npx ng test --watch=false`. A failing test stops the run, so nothing is published and the site keeps its previous version.
2. `npx ng build --base-href /profile-lens/`, so every asset and `config.json` load from the repository sub-path.
3. It writes `dist/profile-lens/browser/config.json` from the `PROFILE_LENS_API_BASE_URL` repository variable. If the variable is unset or empty, it writes `""`, which means mock mode. If the `PROFILE_LENS_API_KEY` repository secret is set, it also writes that value as `apiKey`; otherwise the file has no key. The step log prints the file with the key shown as `"***"`. The committed `public/config.json` is not changed.
4. It copies `index.html` to `404.html`, so an unknown path under the site gets the app shell instead of GitHub's 404 page. The app has no catch-all route, so that page stays empty; open the site root instead.
5. It uploads `dist/profile-lens/browser` as the Pages artifact.

**The Deploy job** then publishes the artifact to the `github-pages` environment.

### One-time repository settings

1. **Settings > Pages > Build and deployment > Source: GitHub Actions.** Until this is set, the deploy fails at the "Configure Pages" step.
2. *Optional:* under **Settings > Secrets and variables > Actions > Variables**, add `PROFILE_LENS_API_BASE_URL` with the backend's HTTPS URL, for example `https://agent-api.example.com`.
   - It is a *variable*, not a secret, because the value ends up in the public `config.json`.
   - Never put a key or token in it.
   - The backend must allow the site's origin in CORS. See [Backend integration](backend-integration.md#deployed-site).
3. *Optional, for a backend that requires a key:* under **Settings > Secrets and variables > Actions > Secrets**, add `PROFILE_LENS_API_KEY` with the backend access key. The app sends it as the `X-API-Key` header.
   - **The key is public once deployed.** Anyone can read it from the site's `config.json`. It only limits casual use of the backend. Never use a provider key (OpenAI, Gemini and so on) here.
   - Use a **dedicated key** for the site, which the backend can revoke on its own. For agent-api, add it to `AGENT_API_KEYS` in `deploy/gcp-setup.env`, next to any other keys, then re-run `gcp-setup.sh` and `cloudrun.sh`. That updates the `agent-api-keys` secret the service reads as `API_KEYS`.
   - It is a *secret* even though the result is public, so it stays out of the repository and is masked in the Actions logs.
   - The backend's CORS must allow the `X-API-Key` header. agent-api already does.

### Re-deploying and rolling back

- **Re-deploy the current `main`:** run the workflow by hand.
- **Switch the site to mock mode:** delete the variable (or set it to empty) and re-run the workflow.
- **Change the backend:** update the variable and re-run the workflow. No code change or commit is needed.
- **Rotate the access key**, in this order, so the site never holds a key the backend rejects:
  1. Add the new key on the backend, next to the old one (for agent-api, in `AGENT_API_KEYS`), and redeploy the backend.
  2. Update the `PROFILE_LENS_API_KEY` secret and re-run this workflow.
  3. Remove the old key from the backend and redeploy it.
- **Revoke the access key:** remove it from the backend. Then delete or update the `PROFILE_LENS_API_KEY` secret and re-run the workflow. Until then, chats fail with "The assistant couldn't handle this request."
- **Roll back the code:** revert the commit on `main`. The resulting push deploys the previous version.
- **Take the site down:** Settings > Pages > Unpublish site.

### Building the Pages version locally

```bash
npx ng build --base-href /profile-lens/
```

In Git Bash on Windows, prefix the command with `MSYS_NO_PATHCONV=1`. Otherwise Git Bash rewrites `/profile-lens/` into a Windows path. The output must be served under `/profile-lens/`, for example by copying `dist/profile-lens/browser` to a `profile-lens/` folder and serving its parent folder.
