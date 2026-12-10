# Backend integration

ProfileLens runs in one of two modes, chosen at startup from `config.json`:

- **Mock mode:** replies are simulated in the browser.
- **Backend mode:** the app talks to a server that implements the [backend protocol](backend-protocol.md), such as **agent-api**.

This page covers how to switch modes, locally and on the deployed site, and how to fix common connection problems. For the endpoints, payloads and stream events, see the [backend protocol](backend-protocol.md). For how the modes fit into the app, see [Architecture](architecture.md).

## How the mode is chosen

At startup the app fetches `config.json` from next to `index.html`:

```json
{ "apiBaseUrl": "https://agent-api.example.com" }
```

| `apiBaseUrl` | Mode |
|---|---|
| An absolute `http://` or `https://` URL | Backend mode, using that server |
| A root-relative path such as `/api` | Backend mode, using the app's own origin (behind a reverse proxy or an `ng serve` proxy) |
| Empty, missing, invalid, or the file can't be loaded | **Mock mode**. An invalid value also logs a console warning |

- The app reads only `apiBaseUrl` and ignores every other field. **Never put secrets in `config.json`**, because anyone can download it.
- LLM provider keys stay on the backend. The app never sends them.

## Mock mode

Mock mode needs no server and makes no network requests. Replies are canned Markdown chosen by the question's topic. They come with citations, tool activity, retrieved passages and diagnostics.

These phrases in a question (any letter case) trigger the other paths:

| Phrase | What happens |
|--------|--------------|
| `simulate error` | The reply fails part-way, and Retry succeeds |
| `simulate-approval` | The reply pauses for Approve or Reject, then continues |
| `simulate-tool-error` | A tool call fails, and the reply still finishes |
| `simulate-table` | The reply adds a table, a key-value list and a JSON block |

A profile URL containing `simulate-ingest-error` fails to be read the first time, and reading it again succeeds.

## Local backend

To run against a local agent-api, which serves `http://localhost:8080` by default:

1. **Start agent-api** (see its README).
   - ProfileLens sends no API key yet, so start agent-api with `AUTH_DISABLED=true` for local use.
   - Keep `CORS_ORIGINS=http://localhost:4200`.
2. **Point the app at it** in `public/config.json`:
   ```json
   { "apiBaseUrl": "http://localhost:8080" }
   ```
3. **Run `npm start`** and open `http://localhost:4200`. The model picker fills from `GET /models`, which shows the app is connected.

> Keep the `config.json` edit **uncommitted**. The committed file holds `""`, so a fresh clone, CI and the default deployment all run in mock mode. Discard the edit with `git checkout public/config.json`.

Any other backend works the same way, as long as it implements the [protocol](backend-protocol.md).

## Deployed site

The GitHub Pages site at `https://sathishkottravel.github.io/profile-lens/` gets its `config.json` from the deploy workflow, not from the repository. It writes the value of the **`PROFILE_LENS_API_BASE_URL`** Actions variable, or `""` (mock mode) when the variable is unset. To change the backend, update the variable and re-run the deploy. See [Setup: GitHub Pages release](setup.md#github-pages-release).

The backend must meet these requirements, or the browser blocks the requests:

- **HTTPS.** The site is served over HTTPS, so an `http://` backend is blocked as mixed content.
- **CORS:**
  - Allow the origin `https://sathishkottravel.github.io`. That is the origin only: no path and no trailing slash.
  - Allow the methods `GET` and `POST`, and the headers `Content-Type` and `Accept`. Credentials are not needed.
  - For agent-api, add the origin to `CORS_ORIGINS`.
- **Streaming that isn't buffered** for `/chat`. See the [deployment notes](backend-protocol.md#deployment-notes) in the protocol.
- **Access control.** The app sends no API key, so a backend behind the public site is open to anyone who finds it. Prefer rate limits, a spending cap on the provider keys, or a cheap default model. Mock mode is the safe default for a public demo.

## Troubleshooting

Open the browser's developer tools and check the Console and Network tabs.

| Symptom | Likely cause | Fix |
|---|---|---|
| The composer footer says "Sample data. Answers are mocked…", but a backend is configured | `apiBaseUrl` is invalid (not `http(s)`, or a typo), or `config.json` failed to load | Look for the `config.json: ignoring invalid apiBaseUrl` console warning. Check the URL. On Pages, check the variable and the "Write config.json" step log |
| Every request fails with a network error; the console shows `Mixed Content` | An `http://` backend behind the HTTPS site | Serve the backend over HTTPS |
| The console shows `blocked by CORS policy`; the `OPTIONS` preflight fails | The backend doesn't allow the app's origin | Add the exact origin (`http://localhost:4200` or `https://sathishkottravel.github.io`) to the backend's CORS list |
| Requests get `401` or `403` | The backend requires an API key, which the app doesn't send | For agent-api, set `AUTH_DISABLED=true` (local) or put an authenticating proxy in front |
| The model picker shows only "Default model" | `GET /models` failed or returned an invalid response. This is not shown as an error | Open `<apiBaseUrl>/models` in the browser. It should return `{ default, models: [...] }` |
| A reply arrives all at once at the end | A proxy is buffering the SSE stream | Turn off buffering for `/chat` ([deployment notes](backend-protocol.md#deployment-notes)) |
| A profile URL ends as unread | The site blocks anonymous fetches (for example LinkedIn) | Use a public website, or attach a CV instead |
