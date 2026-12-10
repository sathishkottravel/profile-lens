# Architecture

ProfileLens is a single-page Angular 22 app. It answers questions about a person, using a profile URL or attached CVs as its sources. It is built from standalone components, uses Signals for all state and runs **zoneless**. It talks to an assistant through one port, `ChatApiService`, which runs either in the browser (mock mode) or against a backend over HTTP and Server-Sent Events.

![ProfileLens system design](images/system-design.svg)

Related docs: [Setup, build and release](setup.md) · [Backend integration](backend-integration.md) · [Backend protocol](backend-protocol.md) · [Chat UI components](chat-components.md)

## Layers and folders

| Folder | Layer | What lives there |
|---|---|---|
| `src/app/core/` | Bootstrap | `app-config.ts` loads `config.json` before the app starts (`provideAppInitializer`) and provides `APP_CONFIG` |
| `src/app/chat/ui/` | UI | Presentational components: sidebar, header, profile source bar, thread, agent steps, approval card, citations, diagnostics, structured blocks, clear-history dialog |
| `src/app/chat/chat.ts` | UI (page) | The chat workspace. It composes the UI components and the composer and is the only route, loaded lazily (`app.routes.ts`) |
| `src/app/chat/state/` | State | `ChatStore`, `ModelStore`, `ThemeStore` and the pure `reply-reducer.ts` |
| `src/app/chat/infrastructure/` | Infrastructure | `chat-api/`: the `ChatApiService` port, its `MockChatApi` and `HttpChatApi` adapters, the protocol types, the SSE reader and error codes. Also `browser-storage.ts` and `chat-history-storage.ts` |
| `src/app/chat/data/` | Mock data | Canned replies, citations, conversations and agent events used by `MockChatApi` |
| `src/app/chat/models/` | Model | `chat.models.ts`: conversations, messages, sources, citations, tool steps |
| `src/app/chat/utils/` | Pure helpers | Citation markers, profile URL rules, document rules, sample profiles, structured blocks |
| `src/app/chat/testing/` | Test doubles | `ManualChatApi`, a `ChatApiService` that tests drive by hand, and `memory-storage.ts`, an in-memory `Storage` |
| `libs/ui/`, `libs/prompt-kit/` | UI kit | Owned source for the Spartan UI primitives and the ngx-prompt-kit chat components (composer, chat container, markdown, steps…), imported through `tsconfig.json` path aliases |

Dependencies point downward: UI → state → infrastructure. Components never call `ChatApiService` or storage directly.

## State and Signals

- **Stores own the state.** Each store keeps **private writable signals**. It exposes them read-only (`asReadonly()`) or as `computed()` values, for example `ChatStore.messages`, `status`, `isGenerating`, `profileIngestion` and `lastError`.
- **Methods are the only way in.** State changes only through store methods (`send`, `stop`, `retry`, `regenerate`, `decide`, `setProfileUrl`, `addDocuments` and others), so components only read signals and call methods.
- **Components** are standalone and `OnPush`. They use signal `input()`, `output()` and `model()`. Rendering follows signal reads; there is no `zone.js`.
- **Effects** are used only to sync with the DOM: `ThemeStore` toggles the `dark` class on `<html>`, and `CitationMarkers` (in `citation-chip.ts`) places inline citation chips. No effect copies one signal into another.
- **Async work** uses `async`/`await`, `AsyncIterable` streams and `AbortController`, not RxJS. Stopping a reply, leaving a conversation, or removing a source aborts the matching request.

## How a reply flows

1. The user sends a question. `Chat` calls `ChatStore.send(text)`.
2. `ChatStore` adds the user message and an empty assistant message, then marks the reply as generating. If the profile URL hasn't been read yet, it waits for ingestion first (`POST /sources`, then polling `GET /sources/{id}`).
3. `ChatStore` calls `ChatApiService.streamReply(request, signal)`. The request carries the question, the sources, the history and the chosen model.
4. The adapter yields `ReplyEvent`s:
   - `HttpChatApi` sends `POST /chat` and reads the SSE body with `readSseData` (`sse.ts`). It parses each event with `protocol.ts`, and raises errors, timeouts and bad streams as a typed `ChatApiError`.
   - `MockChatApi` produces the same events from `chat/data/` with realistic delays.
5. For each event, `ChatStore` applies `reply-reducer.ts`, a pure `(message, event) → message` function, to the assistant message. Text, citations, tool steps, retrievals, status, approval requests, structured blocks and diagnostics all build up there.
6. The UI updates automatically, because `computed` signals derive the thread from the new message. The reply ends on `done`, which may pause for an approval, or on an error, which offers Retry when retrying can help.

## Modes: mock or backend

At startup `APP_CONFIG.apiBaseUrl` comes from `config.json`. The `ChatApiService` factory then creates `HttpChatApi` when a URL is set, and `MockChatApi` otherwise. Nothing else in the app depends on the mode, apart from the composer's "Sample data" notice. Switching backends needs no rebuild: change `config.json` (locally) or the `PROFILE_LENS_API_BASE_URL` variable (on the Pages site). See [Backend integration](backend-integration.md).

## Persistence

`ChatHistoryStorage` saves conversations, with their messages and sources, to `localStorage` under the `pl-chat-history` key. The saved data has a version number, and unreadable or unknown versions are ignored. While a reply streams, saves are throttled; otherwise the store saves at once. The chosen model (`profile-lens.model`) and theme (`pl-theme`) are stored the same way. When storage is blocked, everything still works for the current visit.

## Testing

- **Unit tests** use Vitest with jsdom, through `@angular/build:unit-test`: 36 spec files next to the code they test.
- **Store tests** drive `ChatStore` with `ManualChatApi`, so each event, error and abort is controlled by the test.
- **Adapter tests:** `HttpChatApi` is tested against a faked `fetch` (`http-chat-api.spec.ts`), and `MockChatApi` on its own.
- **Pure parts** (`reply-reducer`, `protocol`, `sse`, `utils/`) are tested directly. Components are tested through `TestBed` with signal inputs.
- CI runs `npx ng test --watch=false` on every pull request (see [Setup](setup.md#continuous-integration)).

## Review findings

The review covered the app structure and its use of Angular Signals. It compared them with current Angular guidance for standalone components, Signals and zoneless change detection. **The design is sound.** The review fixed only three trivial issues and lists the rest as follow-ups.

### What is sound

- **State lives in signal stores.** `ChatStore`, `ModelStore` and `ThemeStore` (`src/app/chat/state/`) each hold private writable signals. They expose them through `asReadonly()` and `computed()`, and change state only through methods. Components read state and call methods; they never write signals.
- **Zoneless and OnPush.** There is no `zone.js`, and all 13 components in `src/app/chat/` use `ChangeDetectionStrategy.OnPush`. Rendering is driven by signal reads alone.
- **Signal-based component API.** Components use `input()`, `input.required()`, `output()` (`clear-history-dialog.ts`) and `model()` (`reply-diagnostics.ts`). There are no `@Input`/`@Output` decorators and no NgModules.
- **Few, justified effects.** There are only two `effect()`s, and both sync signals to the DOM:
  - `theme-store.ts` sets the `<html>` class.
  - `CitationMarkers` in `citation-chip.ts` renders inline citation chips. It uses `untracked()` so DOM work does not create dependencies.
  - No effect copies one signal into another.
- **Async work without RxJS.** Streaming uses `AsyncIterable` and `AbortController`, so stopping a reply aborts the HTTP request. There are no subscriptions to leak. Cleanup uses `DestroyRef` (`citation-chip.ts`) and `ngOnDestroy` (`chat-store.ts`).
- **The backend sits behind one port.** `ChatApiService` (`chat-api/chat-api.service.ts`) is abstract. Its factory picks `MockChatApi` or `HttpChatApi` from the runtime `APP_CONFIG`, so the UI and stores never know which mode is active.
- **Config is loaded before bootstrap.** `provideAppInitializer` in `src/app/core/app-config.ts` loads `config.json`, so one build serves any backend.
- **Lazy loading.** The only route loads `Chat` lazily (`app.routes.ts`). Sidebar providers are scoped to `Chat` (`chat.ts`), so they stay in the lazy chunk.

### Fixed in this change

- `src/app/app.html`: removed the Angular CLI placeholder comment block.
- `src/app/app.ts`: removed the unused `signal` import.
- `src/index.html`: fixed the stale path in the theme script comment, from `chat/services/theme.ts` to `chat/state/theme-store.ts`.

### Follow-ups (not done, to avoid refactoring)

- **`ChatStore` is large.** `chat-store.ts` has 704 lines. Ingestion and reply streaming could move into separate helpers. It is well covered by tests (`chat-store*.spec.ts`), so this can be done safely later.
- **`ChatStore` is root-scoped**, so its `ngOnDestroy` runs only when the app is destroyed. That is fine with a single route. If more routes are added, provide it on `Chat` instead.
- **`ModelStore` starts its request in the constructor.** Angular's `resource()` could later model the loading state more declaratively.
- **The theme storage key is duplicated.** `THEME_STORAGE_KEY` (`theme-store.ts`) is repeated in the inline pre-boot script in `src/index.html`. Both places carry a comment, but nothing enforces the match.
- **No linter.** Adding `angular-eslint` and a lint step in CI would catch issues like the unused import automatically.
- **No catch-all route.** `app.routes.ts` has only `''`. On an unknown path (for example `/profile-lens/foo` on Pages, served through `404.html`) the router reports `NG04002` and the page stays empty. A `{ path: '**', redirectTo: '' }` route would fix it, but it was left out to keep app behavior unchanged.
- **Cosmetic:** `app.routes.ts` quotes its object keys (`"path"`).
