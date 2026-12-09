# Tasks

## 1. Layered folder structure (no behavior change)

- [x] 1.1 Move `components/*` to `ui/`, `services/chat-store.ts` to `state/chat-store.ts`, `services/theme.ts` to `state/theme-store.ts` (rename `ThemeService` to `ThemeStore`), and `services/mock-assistant.ts` to `infrastructure/mock-assistant.ts`, along with their specs. Update all imports and delete `services/`. Verify that `npx ng test --watch=false` passes with the same 75 tests and `npm run build` succeeds.

## 2. Models

- [x] 2.1 Rewrite `models/chat.models.ts` with `Attachment`, `ProfileSource` (URL or document), `Citation`, `MessageStatus` (pending, streaming, done, stopped, error), `Message`, `Conversation`, `AssistantRequest` (with `attempt`) and `AssistantEvent`. Port `describeSources` and `hasSources` to the source list, and add `profileUrlOf` and `documentsOf`. Add `models/chat.models.spec.ts` covering the helpers, and verify it passes.
- [x] 2.2 Update `data/mock-conversations.ts` to the new models (sources as a list, citations on the seeded replies) and `utils/document-rules.ts` to produce `ProfileSource` documents. Verify that `document-rules.spec.ts` and a seed-shape test pass.

## 3. Infrastructure

- [x] 3.1 Add `infrastructure/browser-storage.ts` with the `BROWSER_STORAGE` token (null when localStorage throws) and safe read and write helpers. Add a spec using an in-memory `Storage` fake and a fake that throws on `setItem`, and verify reads return null and writes return false instead of throwing.
- [x] 3.2 Add `infrastructure/chat-history-storage.ts` (`ChatHistoryStorage.load/save`, key `pl-chat-history`, format `{ version: 1, conversations }`).
  - Saving converts dates to ISO strings, drops `attachment.file`, and writes pending or streaming replies as stopped.
  - Loading validates the shape and revives dates.

  Verify with a spec covering: round-trip equality, no `file` in the stored JSON, an interrupted reply restored as stopped, an unknown version giving null, corrupt JSON giving null, and the difference between a missing key and an empty list.
- [x] 3.3 Update `infrastructure/mock-assistant.ts`:
  - stream `AssistantEvent`s;
  - add `firstChunkDelayMs` (default 400);
  - emit one citation per source after the text, with none for the no-source reply;
  - throw after about 40% of the chunks when the question matches `/simulate error/i` and `attempt === 1`.

  Verify that `mock-assistant.spec.ts` covers citations for URL and CV sources, no citations without sources, failure on attempt 1 with success on attempt 2, abort, and the existing no-network check.

## 4. State

- [x] 4.1 Port `ThemeStore` to `BROWSER_STORAGE`, keeping the `pl-theme` raw value used by `src/index.html`. Verify that `theme-store.spec.ts` passes with an injected storage fake, including the case where storage is unavailable.
- [x] 4.2 Rework `ChatStore` on the new models:
  - sources as a list, with `setProfileUrl` replacing any existing URL source;
  - `conversationList` mapped for `pk-conversation-list`;
  - derived `profileUrl`, `documents`, `status`, `hasHistory`, `regenerableId` and `retryableId`;
  - `cancel()`, with `stop()` kept as an alias;
  - `retry()`;
  - `attempt` counting for regenerate and retry;
  - the reply lifecycle: pending, then streaming, then done, stopped or error, keeping partial text and attaching citations.

  Verify that `chat-store.spec.ts` (using `ManualAssistant`, extended with event pushes and `fail()`) covers create, select, rename, delete, send, the pending-to-streaming transition, cancel while pending and while streaming, error keeping partial text, retry replacing only the failed reply, retry offered only on the latest reply, and citations attached on completion.
- [x] 4.3 Wire persistence into `ChatStore`:
  - load in the constructor; seed only when there's no saved key, and seed with one `console.warn` on corrupt data;
  - save through an `effect`, throttled to 500 ms while a reply streams, with an immediate save when a reply ends;
  - show the notice "History couldn't be saved in this browser." once per visit on the first failed save.

  Verify with a store spec covering: restored history used instead of seeds, an empty saved list staying empty, a rename or delete persisted, a reply saved by the time it ends, and the quota failure producing exactly one notice.

## 5. UI

- [x] 5.1 Generate the prompt-kit `source` component (`npx ng g ngx-prompt-kit:source`), which also adds the Spartan `hover-card` helm. Verify that `libs/prompt-kit/source` and `libs/ui/hover-card` exist and `npm run build` succeeds. *(Done, but `libs/prompt-kit/source` was later removed as unusable; see design.md, "Decisions made during implementation".)*
- [x] 5.2 Add `ui/reply-sources/reply-sources.ts`:
  - a "Sources" label;
  - `pk-source` with `showFavicon` false and a hover card showing title and description for URL citations;
  - a plain chip for document citations.

  Verify its spec checks that a URL citation is a link opening in a new tab with `rel` containing `noopener`, that a document citation is not a link, and that no `img` with an external `src` is rendered.
- [x] 5.3 Update `ui/chat-thread`:
  - a "Thinking…" `role="status"` indicator with the `shimmer` utility for pending replies;
  - an inline destructive alert with the error text and a Retry button (only on `retryableId`) for failed replies, keeping partial text;
  - `app-reply-sources` under done or stopped replies that have citations.

  Verify that `chat-thread.spec.ts` covers each state, Retry visibility, and no Sources row while streaming.
- [x] 5.4 Update `ui/chat-sidebar` to show "No conversations yet" when `hasHistory()` is false, and `ui/profile-source-bar` and `ui/chat-welcome` to read `profileUrl()` and `documents()`. Verify that their specs pass, including deleting the last conversation showing the empty message.
- [x] 5.5 Update the shell (`chat.ts`/`chat.html`): inject `ThemeStore`, keep `pk-composer` busy while the reply is pending or streaming, and wire `(stopped)` to `cancel()`. Verify that `chat.spec.ts` covers the full flow: send, thinking, streaming, sources; then `simulate error`, error, Retry, a complete reply; and that history survives re-creating the component with the same storage fake.

## 6. Integration checks

- [x] 6.1 Run `npx ng test --watch=false` and `npm run build`. Verify all tests pass, there are no build warnings, and the initial bundle stays under the 500 kB budget with `source` and `hover-card` only in the lazy chat chunk.
- [x] 6.2 Check manually in the browser:
  - the thinking indicator, then streaming, then the Sources row (hover card on the URL, plain CV chip, no favicon request in the network panel);
  - `simulate error`, then the error with partial text, then Retry succeeding;
  - cancel while pending;
  - reload mid-stream, with the reply restored as stopped;
  - rename and delete surviving a reload; deleting everything, then "No conversations yet" after a reload;
  - the theme still restored without a flash;
  - no console errors, in light and dark themes at 360px and 1440px.
- [x] 6.3 Record any deviations from this design in `design.md` (a "Decisions made during implementation" list). Verify that `openspec validate reactive-chat-state --strict` passes.

## Workflow follow-up

- Commit on a feature branch and open a PR, without Claude attribution in commits or the PR.
- After merge, archive the change with `/opsx:archive` and sync the specs.
