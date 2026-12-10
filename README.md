# ProfileLens

ProfileLens is a chat app for asking questions about a person, based on their website or profile URL. CVs can be attached as well; they never leave the browser. Replies stream in with citations, and the app shows what the agent observably does: tool calls, retrieved passages, approvals for actions, structured blocks and per-reply diagnostics. It runs on its own in mock mode, or against a backend such as agent-api.

Built with Angular 22 (standalone, Signals, zoneless), [Spartan UI](https://www.spartan.ng/) and ngx-prompt-kit components.

**Live demo:** https://sathishkottravel.github.io/profile-lens/

![ProfileLens system design](docs/images/system-design.svg)

## Quick start

Requires Node.js 22.

```bash
npm ci       # install
npm start    # dev server at http://localhost:4200
npm test     # unit tests (Vitest), watch mode
npm run build  # production build to dist/profile-lens/browser
```

The app reads `public/config.json` at startup:
- **Empty `apiBaseUrl` (the default):** mock mode. Replies are simulated in the browser, and no backend is needed.
- **A URL, such as `http://localhost:8080`:** the app uses that backend.

Never put secrets in `config.json`. See [Backend integration](docs/backend-integration.md).

## Documentation

| Doc | What it covers |
|---|---|
| [Architecture](docs/architecture.md) | Layers, state and Signals, how a reply flows, mock and backend modes, review findings |
| [Setup, build and release](docs/setup.md) | Local development, tests, CI, and the GitHub Pages deployment and its settings |
| [Backend integration](docs/backend-integration.md) | Connecting agent-api or another backend, locally and on Pages; mock trigger phrases; troubleshooting |
| [Backend protocol](docs/backend-protocol.md) | The HTTP and Server-Sent Events contract a backend implements, including the optional agent events |
| [Chat UI components](docs/chat-components.md) | Labeled screenshots of every screen and state, and the component behind each part |

## CI and deployment

Every pull request runs the build and the unit tests (`.github/workflows/ci.yml`). Every push to `main` is tested, built and published to GitHub Pages (`.github/workflows/deploy-pages.yml`). See [Setup](docs/setup.md) for details.
