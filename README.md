# ProfileLens

ProfileLens is a chat app for asking questions about a person, based on their website or profile URL. CVs can be attached as well; they never leave the browser. Replies stream in with citations, and the app shows what the agent observably does: tool calls, retrieved passages, approvals for actions, structured blocks and per-reply diagnostics. It runs on its own in mock mode, or against a backend such as agent-api.

Built with Angular 22.3, [Spartan UI](https://www.spartan.ng/) and ngx-prompt-kit components.

## Documentation

- [Chat UI components](docs/chat-components.md): labeled screenshots of every screen and state, and the component behind each part.
- [Backend protocol](docs/backend-protocol.md): the HTTP and Server-Sent Events contract a backend implements, including the optional agent events.

### Mock mode or a backend

The app reads `public/config.json` at startup:

```json
{ "apiBaseUrl": "http://localhost:8080" }
```

- With a valid `apiBaseUrl`, the app talks to that backend.
- With an empty, missing or invalid value, the app runs in **mock mode**: replies are simulated in the browser and no network requests are made.
- Never put secrets in `config.json`; it is a public file. LLM keys stay on the backend.

In mock mode, these phrases in a question trigger the other paths:

| Phrase | What happens |
|--------|--------------|
| `simulate error` | The reply fails part-way, and Retry succeeds |
| `simulate-approval` | The reply pauses for Approve or Reject, then continues |
| `simulate-tool-error` | A tool call fails, and the reply still finishes |
| `simulate-table` | The reply adds a table, a key-value list and a JSON block |

A profile URL containing `simulate-ingest-error` fails to be read the first time.

## Development server

To start a local development server, run:

```bash
ng serve
```

Once the server is running, open your browser and navigate to `http://localhost:4200/`. The application will automatically reload whenever you modify any of the source files.

## Code scaffolding

Angular CLI includes powerful code scaffolding tools. To generate a new component, run:

```bash
ng generate component component-name
```

For a complete list of available schematics (such as `components`, `directives`, or `pipes`), run:

```bash
ng generate --help
```

## Building

To build the project run:

```bash
ng build
```

This will compile your project and store the build artifacts in the `dist/` directory. By default, the production build optimizes your application for performance and speed.

## Running unit tests

To execute unit tests with the [Vitest](https://vitest.dev/) test runner, use the following command:

```bash
ng test
```

## Running end-to-end tests

For end-to-end (e2e) testing, run:

```bash
ng e2e
```

Angular CLI does not come with an end-to-end testing framework by default. You can choose one that suits your needs.

## Additional Resources

For more information on using the Angular CLI, including detailed command references, visit the [Angular CLI Overview and Command Reference](https://angular.dev/tools/cli) page.
