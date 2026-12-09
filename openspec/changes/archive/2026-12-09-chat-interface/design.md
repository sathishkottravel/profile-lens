# Design

## Context

- **Current state:**
  - Angular 22 with standalone components, zoneless change detection, Vitest and jsdom.
  - Tailwind v4 is loaded from `src/styles.scss` together with the Spartan preset and its neutral `:root` and `:root.dark` tokens. The preset defines `@custom-variant dark (&:is(.dark *))`.
  - The root route lazy-loads `src/app/chat/chat.ts`, which is still a placeholder.
  - Already generated (see the `chat-ui-toolkit` spec):
    - prompt-kit `composer`, `chat-container` and `chat-turn`, imported through `@prompt-kit/*`;
    - helm `avatar`, `button`, `textarea`, `tooltip` and `bubble`, imported through `@spartan-ng/helm/*`.
- **Available generators, checked against the installed `ngx-prompt-kit` 22.5.0 and `@spartan-ng/cli` 1.11.3:**

  | Generator | APIs and dependencies |
  |---|---|
  | `conversation-list` | `conversations`, `activeId`, `groupBy='date'`, `(selected)`, `(renamed)`, `(deleted)`. Needs helm dropdown-menu, input and button. |
  | `prompt-suggestion` | `content`, `(clicked)` |
  | `markdown` | `content`; sanitizes through DOMPurify; `linkPolicy`. The generator adds `marked`, `dompurify`, `shiki`, `katex` and `mermaid`; the last three are dynamic `import()`s. |
  | `message-actions-bar` | `actions`, `(actionPicked)`. Needs helm button and tooltip. |
  | `attachment-preview` | `attachments`, `removable`, `(removed)`. Needs helm attachment. |
  | `file-upload` | `pk-file-upload`, with `accept`, `(filesAdded)`, and a drop area |
  | `pk-assistant-turn` | Built-in copy with "Copied" confirmation and an `aria-live` announcement (`copyText`). Hides its action row while `streaming`. Has the `[pkAssistantTurnActions]` slot. |
  | `pk-composer` | `busy` swaps send for stop. Also `attachable`, `(filesPicked)`, `(stopped)`, and the `[pkComposerTop]` slot. |

  Spartan `sidebar` provides `collapsible="offcanvas"` on desktop and automatically renders as a `hlm-sheet` drawer below its mobile breakpoint, using `HlmSidebarService.isMobile()` and `toggleSidebar()`.

## Goals / Non-Goals

**Goals:**
- Build mostly by composing generated components. Custom code covers only the layout, the state store, URL and file validation, the theme handling and the mock assistant.
- Keep a single source of truth in signals, so a real backend can later replace the mock behind one interface without touching the UI.

**Non-Goals:**
- Persisting conversations. History is held in memory and re-seeded on reload; only the theme choice persists.
- Reading files or fetching URLs.
- Message editing or branching, and like or dislike feedback.
- Internationalization.

## Decisions

1. **Feature structure under `src/app/chat/`.** These are all standalone, OnPush components:
   - `chat.ts` is the shell: the sidebar provider, `hlm-sidebar` and `hlm-sidebar-inset`.
   - `components/` contains `chat-sidebar`, `chat-header`, `chat-welcome`, `chat-thread` and `profile-source-bar`.
   - `services/` contains `chat-store.ts`, `mock-assistant.ts` and `theme.ts`.
   - `models/chat.models.ts` holds the types.
   - `data/` holds the mock conversations and the reply templates.
   - `utils/` holds `profile-url.ts` and `document-rules.ts`, which are pure functions that can be unit-tested.

   Alternative rejected: one large component, which would be hard to test and to swap pieces out of.

2. **State lives in `ChatStore`, a root-provided signal store.**
   - Writable `conversations` and `activeId` signals, with computed `activeConversation`, `messages`, `sources` and `isGenerating`.
   - Methods: `newChat`, `select`, `rename`, `delete`, `send`, `stop`, `regenerate`, `setProfileUrl` and `addDocuments`/`removeDocument`.
   - Message shape: `{ id, role, content, status: 'streaming' | 'done' | 'stopped', sources? }`.
   - A new chat is a draft. It is added to history only on the first send, which matches the "New conversation enters history" scenario.

   Alternatives rejected: NgRx (unneeded weight) and component-local state (it can't be shared between the sidebar and the thread).

3. **Mock assistant behind an `AssistantClient` interface.**
   - Method: `stream(request, signal: AbortSignal): AsyncIterable<string>`. `MockAssistant` is the implementation and is provided through an `InjectionToken`.
   - It picks a template by keyword (summary, skills, experience, education or contact, with a generic fallback) and fills in the source label. With no source, it returns the "add a profile URL or CV" reply.
   - It yields word-sized chunks every ~25 ms using `setTimeout`, and stops on `AbortSignal`.
   - The store appends chunks to the message signal. `stop()` aborts the stream and marks the message `stopped`, keeping the text so far.

   Alternative rejected: `pk-response-stream`. It animates text that is already complete and can't express "stop keeps the partial output". Owning the stream makes stopping real, and a backend can plug in later.

4. **Rendering the thread.**
   - `pk-chat-container-root`/`-content`/`-scroll-anchor` provide stick-to-bottom scrolling. A helm ghost button bound to `isAtBottom()`/`scrollToBottom()` provides "scroll to latest".
   - User messages use `pk-user-turn`, with text interpolated so it is never interpreted.
   - Assistant messages use `pk-assistant-turn` wrapping `pk-markdown [content]` with `linkPolicy` set to open links in a new tab with `rel="noopener noreferrer"`.
   - Copy comes from `pk-assistant-turn`'s `copyText`.
   - Regenerate is a `pk-message-actions-bar` with a single `regenerate` action in the `[pkAssistantTurnActions]` slot, shown only on the latest completed reply.

5. **Composer and sources.**
   - `pk-composer [(value)] [busy]="isGenerating()" attachable accept=".pdf,.doc,.docx,.txt,.md"`, with `(submitted)`, `(stopped)` and `(filesPicked)` wired to the store.
   - `[pkComposerTop]` hosts `profile-source-bar`. It shows the URL chip or an inline `hlmInput` with "Add URL", plus `pk-attachment-preview` for document chips.
   - `pk-file-upload` wraps the main area for drag and drop.
   - All file paths go through `document-rules.ts` (types, 10 MB, at most 3). Rejections appear as an inline `hlm-alert` above the composer that dismisses on the next action.
   - The welcome screen shows the same source bar prominently, plus a grid of `pk-prompt-suggestion` items.

6. **Sidebar uses Spartan `sidebar`.**
   - `collapsible="offcanvas"`; the header trigger calls `HlmSidebarService.toggleSidebar()`.
   - On mobile it renders as `hlm-sheet`, which provides the Escape, backdrop and focus-return behavior.
   - Inside it: a header with the "New chat" `hlmBtn`, and `pk-conversation-list groupBy="date"` bound to the store.
   - Selecting an item on mobile also closes the sheet.

   Alternative rejected: a hand-built sheet plus collapse, which would duplicate tested primitives.

7. **Theme.**
   - `ThemeService` holds a `theme` signal (`light`/`dark`). Its initial value comes from `localStorage['pl-theme']` or `prefers-color-scheme`. An effect toggles `document.documentElement.classList` `dark` and writes the choice to storage.
   - A tiny inline script in `src/index.html` applies the class before Angular boots, to prevent a flash of the wrong theme.
   - The header has an icon `hlmBtn` toggle using lucide sun and moon icons.
   - Only the existing neutral tokens are used; there are no custom colors.

8. **Minimal visual style.**
   - Neutral background and foreground, hairline borders (`border-border`) and no shadows or gradients.
   - Message column `max-w-3xl mx-auto`.
   - Composer is a rounded `border bg-background` box fixed to the bottom of the inset.

9. **Testing.** Use Vitest and TestBed with fake timers:
   - unit specs for the `profile-url` and `document-rules` helpers, `ChatStore` (send, stop, regenerate, new, delete) using a stub `AssistantClient`, `MockAssistant` (topic choice, abort) and `ThemeService`;
   - component specs for the welcome-to-thread flow, stop, and copy, with a clipboard stub.

   The existing `chat.spec.ts` is replaced.

10. **Decisions made during implementation:**
   - **Link handling:** `pk-markdown` uses `linkPolicy="strict"`. That is the policy that opens links in a new tab with `rel="noopener noreferrer nofollow"` and keeps only http, https and mailto links. With `default`, links stay exactly as written.
   - **Reply typography:** `pk-markdown` ships no typography styles. A small token-based `.pl-markdown` block in `src/styles.scss` styles the replies, instead of adding `@tailwindcss/typography`.
   - **Sidebar config:** `HlmSidebarService` and `provideHlmSidebarConfig({ mobileBreakpoint: '767.98px' })` are provided on the `Chat` component. Spartan's default breakpoint makes exactly 768px mobile. Providing the config app-wide would pull the whole sidebar into the initial bundle (575 kB, over budget).
   - **Header toggle:** the header has its own `hlmBtn` toggle using `aria-expanded`, because `hlmSidebarTrigger` doesn't expose the expanded state.
   - **Generated `pk-markdown` patch:** one line adds a `?? document.createDocumentFragment()` fallback. dompurify 3.5's types return `DocumentFragment | null`.
   - **Build warnings:** `angular.json` lists mermaid's CommonJS dependencies in `allowedCommonJsDependencies`. They live only in lazy chunks, and mermaid is never loaded because diagrams are off.
   - **Test setup:** a shared `src/test-setup.ts` (the `setupFiles` of the unit-test builder) stubs `ResizeObserver`, `scrollTo`, `matchMedia` and the clipboard for jsdom. `src/app/chat/testing/manual-assistant.ts` drives streaming step by step in specs.

## Risks / Trade-offs

- **The markdown generator adds `shiki`, `katex` and `mermaid`.**
  - These are lazy `import()`s, so they land in separate lazy chunks, not in the initial bundle. Only `shiki` is ever loaded, and only when a fenced code block is shown. Math and diagrams stay off.
  - Mitigation: check the initial bundle stays under the 500 kB budget and confirm the lazy chunks in the build output.
- **The Spartan sidebar's API may differ from shadcn's.**
  - Mitigation: read the generated `libs/ui/sidebar` source before using it. Fall back to `hlm-sheet` plus a width toggle only if it can't meet the specs.
- **jsdom lacks `ResizeObserver`, `scrollTo`, `matchMedia` and the clipboard.**
  - Mitigation: a shared test setup stub, extending the pattern in `chat-ui-toolkit.spec.ts`.
- **Generators overwrite files when re-run.**
  - Mitigation: generate each component once and review the diff. Never hand-edit generated files unless needed, and note any edits in the PR.
- **There is no persistence, so history resets on reload.**
  - This is an accepted trade-off for the mock phase and is documented in the UI as sample data.

## Migration Plan

All changes are additive except replacing the chat placeholder component. To roll back, revert the PR. There is no data migration.
