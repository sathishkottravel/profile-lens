# Design

## Context

This builds on `chat-interface`. Today `ChatStore` (in `src/app/chat/services/chat-store.ts`) does the following:
- It holds every conversation in one `signal<ChatConversation[]>`, plus private signals for the active id, the draft sources, the generating message id, and notices.
- It exposes `computed` views and runs replies with `for await` over `AssistantClient.stream()`, using an `AbortController`.
- A message status is `'streaming' | 'done' | 'stopped'`.
- Sources are `{ url, documents }`, and documents extend prompt-kit's `Attachment` with an in-memory `File`.

The other relevant pieces:
- `ThemeService` reads and writes `pl-theme` directly, and `src/index.html` reads the same key before boot.
- The mock stream yields plain strings.
- Components live in `components/`, and services in `services/`.

Constraints carried over: Angular 22 with standalone components, zoneless change detection and OnPush; Signals only, no NgRx; no backend or network calls; no new npm dependencies. Tests run on Vitest with jsdom and use the stubs in `src/test-setup.ts`.

## Goals / Non-Goals

**Goals:**
- One set of feature models that state, UI, storage and the assistant client all share.
- Reply lifecycle states (pending, streaming, done, stopped, error) modelled explicitly, so the UI can render them without guessing.
- History that survives a reload, written defensively.
- A folder layout that makes the dependency direction obvious: `ui → state → infrastructure`, with `models` shared by all three.

**Non-Goals:**
- Syncing across tabs. The last tab to write wins; there's no `storage` event listener.
- Storing file contents, for example in IndexedDB. Restored documents are metadata only.
- Undo for delete, export or import of history, and a "clear history" control.
- Editing a sent message, or keeping several versions of a reply. Regenerate and retry still replace the reply.

## Decisions

### 1. Folder layout and dependency rule

```
src/app/chat/
  models/          chat.models.ts: types + pure helpers, imports nothing from other layers
  data/            seed conversations, canned replies, suggested prompts (unchanged role)
  utils/           profile-url.ts, document-rules.ts (unchanged role)
  infrastructure/  browser-storage.ts, chat-history-storage.ts, mock-assistant.ts
  state/           chat-store.ts, theme-store.ts
  ui/              chat-header, chat-sidebar, chat-welcome, chat-thread, profile-source-bar,
                   reply-sources (new)
  testing/         manual-assistant.ts
  chat.ts|html     shell (UI layer)
```

- Components only inject `ChatStore` and `ThemeStore`.
- State injects infrastructure through `InjectionToken`s, so tests can swap them.
- Infrastructure never imports state or UI.

There are no barrel files and no lint rule enforcing this. The rule is documented in the design and visible in the imports. *Alternative:* keeping `services/` and only splitting files. That was rejected because the request asks for an explicit separation, and the folder is the cheapest way to show it.

### 2. Models

```ts
type Attachment = { id: string; name: string; size: number; mimeType: string; file?: File };
type ProfileSource =
  | { id: string; kind: 'url'; url: string }
  | { id: string; kind: 'document'; attachment: Attachment };
type Citation = { id: string; sourceId: string; kind: 'url' | 'document';
                  label: string; href?: string; title: string; description: string };
type MessageStatus = 'pending' | 'streaming' | 'done' | 'stopped' | 'error';
type Message = { id; role: 'user' | 'assistant'; content; status; createdAt: Date;
                 sources?: readonly ProfileSource[];   // snapshot on user messages
                 citations?: readonly Citation[]; error?: string };
type Conversation = { id; title; preview; updatedAt: Date;
                      sources: readonly ProfileSource[]; messages: readonly Message[] };
```

- **Sources as a list.** A discriminated `ProfileSource` list replaces `{ url, documents }`. Citations can point at one source by `sourceId`, and adding a new source kind later is one union member. The "one URL per conversation" rule stays in the store: `setProfileUrl` replaces the existing URL source.
- **Our own `Attachment`.** It's a structural superset of prompt-kit's `Attachment`, so it can still be passed to `pk-attachment-preview`. Owning the type keeps prompt-kit out of the model layer.
- **Self-contained citations.** A `Citation` copies its label and href rather than only referencing the source. That's what makes "citations outlive a removed source" hold without lookups.
- **Two derived lists.** `Conversation` no longer extends prompt-kit's `Conversation`. The store exposes `conversationList` mapped to the prompt-kit shape `{ id, title, preview, updatedAt }`, and `profileUrl` and `documents` derived from `sources` for the UI.

*Alternative:* a separate `ProfileSources` aggregate class. Rejected: plain readonly data is easier to persist and compare.

### 3. ChatStore shape

A single root `ChatStore`, with private writable signals and public `computed`/`asReadonly` views:
- **Private state:** `_conversations`, `_activeId`, `_draftSources`, `_generatingId`, `_notices`.
- **New derived signals:**
  - `status`: `'empty' | 'pending' | 'streaming' | 'idle'` for the active conversation;
  - `isEmpty`;
  - `hasHistory`;
  - `lastError`;
  - `retryableId`: the latest assistant reply if it is in `error`;
  - `regenerableId`: the latest reply if it is `done` or `stopped`.
- **Actions:** `newChat`, `select`, `rename`, `delete`, `send`, `regenerate`, `retry` (same path as `regenerate`, but for an errored reply), `cancel`, the source actions and `dismissNotices`. `cancel` replaces `stop`; `stop` stays as an alias so `pk-composer (stopped)` wiring is unchanged.

There's no NgRx and no separate reducer or effects. Mutations stay as small `patch`/`updateMessage` helpers over immutable arrays, so every write produces new references that `computed` and OnPush pick up.

*Alternative:* one signal per conversation, or `signal` inside each message. Rejected: one array is simpler to persist in a single write, and the data volume is tiny.

### 4. Reply lifecycle

`generate()` drives each reply through its states:
- It appends an assistant message with `status: 'pending'`.
- It consumes `AssistantClient.stream(request, signal)`, which now yields `AssistantEvent = { type: 'text', text } | { type: 'citations', citations }`:
  - the first text event moves the reply to `streaming`, and later ones append;
  - a citations event attaches the citations to the reply.
- On normal completion the reply becomes `done`.
- On an exception it becomes `error` with a user-facing message ("Something went wrong while answering. Try again."). The partial text is kept, `_generatingId` is cleared, and the controller is released.
- `cancel()` aborts and marks the reply `stopped` synchronously, as today. The `finally` block skips the status write when the signal was aborted.

`AssistantRequest` gains `attempt: number`: 1 for `send`, plus 1 for each regenerate or retry of the same user message. The mock fails only when the question matches `/simulate error/i` and `attempt === 1`. This keeps the demo deterministic and lets retry visibly succeed.

### 5. Mock assistant changes

- `MockAssistant(chunkDelayMs = 25, firstChunkDelayMs = 400)`. The first delay makes `pending` visible; tests pass 0.
- **Citations:**
  - one per conversation source, built from the request's sources and emitted as a single `citations` event after the last text event;
  - the URL citation title is the domain, with a fixed description ("Public profile page provided for this conversation.");
  - the document citation title is the file name, with "Attached CV, read in your browser only.";
  - the `no-source` reply emits none.
- **Failure:** after about 40% of the chunks it throws `new Error('Simulated assistant failure')`.

### 6. Persistence

- **`infrastructure/browser-storage.ts`.** `BROWSER_STORAGE` is an `InjectionToken<Storage | null>` resolving to `localStorage`, or null when access throws. Helpers `readJson<T>(key)` and `writeJson(key, value)` swallow errors: read returns `null`, write returns `false`.
- **`infrastructure/chat-history-storage.ts`.** `ChatHistoryStorage` (root) has `load(): Conversation[] | null` and `save(list): boolean`, under key `pl-chat-history`. The format is `{ version: 1, conversations: [...] }`.
  - **Serialize:** dates become ISO strings, `attachment.file` is dropped, and `pending` or `streaming` messages are written as `stopped`.
  - **Deserialize:** it validates the shape with small type guards and revives dates. A wrong version or a failed guard returns `null`.
- **Startup.** `ChatStore` calls `load()` during construction:
  - `null` with no stored key means a first visit, so the store seeds the sample conversations;
  - `null` with an invalid stored value means corrupt data, so it seeds as well and logs `console.warn` once;
  - an array, including an empty one, is used as-is.

  This makes "deleted everything" stay empty.
- **Saving.** An `effect` in `ChatStore` watches `_conversations` and saves. During streaming, writes are throttled to at most one per 500 ms (a trailing timer), and there's an immediate write when a reply leaves `pending` or `streaming`. On the first failed `save`, the store adds the notice "History couldn't be saved in this browser." once per visit.

*Alternative:* IndexedDB, which would allow storing files. Rejected for now: it's async, so it would need a real loading state for history and more code, and the spec says file contents are not stored.

*Alternative:* saving on `beforeunload` only. Rejected: it's unreliable on mobile and loses data on crashes.

### 7. Theme

`ThemeService` is renamed `ThemeStore` and moved to `state/`. It keeps its public `theme`, `toggle()` and `set()`, but reads and writes through `readJson`/`writeJson`-style string helpers over `BROWSER_STORAGE`. It still uses the `pl-theme` raw string value, because the pre-boot script in `index.html` reads it, so the stored format must not change.

### 8. UI states

- **Pending:** inside `pk-assistant-turn`, a `<p role="status">` with the text "Thinking…" and Spartan's `shimmer` utility (from `hlm-tailwind-preset.css`, already imported). It's shown when `message.status === 'pending'`.
- **Error:** under the partial Markdown, a small `hlmAlert` with variant destructive, holding the message text and a `Retry` `hlmBtn`. Retry is shown only when `message.id === store.retryableId()`. Copy stays available.
- **Sources (new `ui/reply-sources`):** a "Sources" label, then:
  - for URL citations, `pk-source` › `pk-source-trigger [showFavicon]="false"` and `pk-source-content [title] [description]`. It is generated by `ng g ngx-prompt-kit:source`, which also generates `libs/ui/hover-card`.
  - for document citations, a `span` chip with the same muted pill classes.

  It renders only when `status` is `done` or `stopped` and there are citations. `showFavicon` must stay false, because the favicon `src` points at google.com.
- **Empty history:** in `chat-sidebar`, `@if (!store.hasHistory())` renders `<p class="text-muted-foreground px-2 text-sm">No conversations yet</p>` instead of `pk-conversation-list`.

### 9. Testing approach

- Persistence tests construct `ChatHistoryStorage` and `ChatStore` with an in-memory `Storage` fake provided via `BROWSER_STORAGE`. They cover round-trip, version mismatch, corrupt JSON, a quota error on write, and interrupted replies.
- Store tests keep using `ManualAssistant`, extended to push `AssistantEvent`s and `fail()`.
- Mock tests use `firstChunkDelayMs: 0` and fake timers.
- UI specs assert the thinking indicator, the error with Retry, the Sources row and the empty history text.

### 10. Decisions made during implementation

- **Citations don't use prompt-kit's `source` component.** The generated `pk-source` wraps Spartan's hover card around projected content. The trigger and the content sit in other component views (`pk-source-trigger`, `pk-source-content`), so the hover card's content query never links them and the preview never opens. `pk-source-content` also always loads a favicon from google.com.

  `ui/reply-sources` therefore builds URL citations directly from Spartan's `hlm-hover-card`, with a trigger link and a hover-card body showing title and description, and no images. The unused generated `libs/prompt-kit/source` was removed. `libs/ui/hover-card` (with its `tsconfig.json` path) stays.
- **Saving is called explicitly, not from an `effect`.** Every history change goes through the store's single `write()` helper, which saves immediately, or throttled while a reply is pending or streaming. A reply ending, and `cancel()`, save immediately; `ngOnDestroy` flushes a pending throttled save. Writes are synchronous and testable without change detection, and nothing is written for unrelated signal changes.
- **Throttled save can lose the last moments of a stream.** A reload mid-stream restores the text saved up to the last throttled write (at most 500 ms old), not every chunk on screen. The spec wording, "keeps the text saved so far", allows this.
- **No `conversationList` mapping.** The new `Conversation` model is already structurally compatible with `pk-conversation-list`'s input, so `conversations()` is passed straight through. The UI maps attachments to prompt-kit's `Attachment` (`type: 'file'`), keeping prompt-kit out of the model.
- **Empty history uses the existing slot.** The sidebar already rendered "No conversations yet." through `pk-conversation-list`'s `pkConversationListEmpty` slot. The store's `hasHistory` signal exists, but the sidebar doesn't need it.
- **Shared citation builder.** `data/mock-citations.ts` (`citationsFor`) is used by both the mock assistant and the seed data, so seeded replies carry the same citations a live reply would.
- **Test isolation.** Persistence uses real `localStorage` by default, so `src/test-setup.ts` clears it before every test. `testing/memory-storage.ts` is an in-memory `Storage` with a `failWrites` switch. `tsconfig.app.json` now excludes `src/test-setup.ts` and `src/app/chat/testing/**`, because the setup file uses test-runner globals.

## Risks / Trade-offs

- **[Risk] localStorage is full of huge histories** (about 5 MB limit). → The text-only data is small, and a failed write is non-fatal with a one-time notice. Pruning is a possible follow-up.
- **[Risk] Two open tabs overwrite each other's history.** → Accepted for a single-user demo, and recorded as a non-goal.
- **[Risk] A restored document has no `File`.** → Nothing reads the file today (the mock uses only names). A future backend must treat restored documents as metadata and ask the user to re-attach if it needs the content. This is documented in the model's JSDoc.
- **[Trade-off] Renames and moves across the feature make one large diff.** → Moves are done first as their own task, with tests green before any behavior change, so a reviewer can follow the history.
- **[Risk] The generated `pk-source` loads a favicon from google.com if `showFavicon` is turned on.** → It stays false, and the reply-sources spec asserts there is no `img` with an external `src`.

## Migration Plan

There is no stored history to migrate, because this change creates the key for the first time. The theme key and format are unchanged.

If a future format changes, bump `version`. An unknown version is treated as missing, so the user sees seed data rather than a crash. Rollback means reverting the commit; the stray `pl-chat-history` key is harmless to older builds, which ignore it.
