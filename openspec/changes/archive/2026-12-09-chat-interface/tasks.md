# Tasks

## 1. Generate components and primitives

- [x] 1.1 Generate the prompt-kit components: run `npx ng g ngx-prompt-kit:<name> --defaults` for `conversation-list`, `prompt-suggestion`, `markdown`, `message-actions-bar`, `attachment-preview` and `file-upload`. Verify that each folder exists under `libs/prompt-kit/` and that `marked` and `dompurify` are in `dependencies`.
- [x] 1.2 Generate the Spartan helm primitives: run `npx ng g @spartan-ng/cli:ui <name> --defaults` for `sidebar` (which brings `sheet`), `dropdown-menu`, `input`, `attachment`, `separator`, `alert`, plus anything the generators in 1.1 reported as missing. Verify that each `@spartan-ng/helm/*` alias is in `tsconfig.json` and that `npm ls` shows no invalid packages.
- [x] 1.3 Run `npm run build`. Verify that it succeeds, that the initial total stays under 500 kB, and that `shiki`, `katex` and `mermaid` appear only in lazy chunks.

## 2. Models, helpers and mock data

- [x] 2.1 Add `src/app/chat/models/chat.models.ts` with these types: `Conversation` (extending the prompt-kit `Conversation`), `ChatMessage`, `MessageStatus`, `ProfileSources`, `DocumentSource` and `AssistantRequest`. Verify that it compiles (`npm run build`).
- [x] 2.2 Add `utils/profile-url.ts`: `normalizeProfileUrl()` and `validateProfileUrl()`, following the profile-sources spec (http/https only, bare domain becomes https, `javascript:` is rejected). Add `profile-url.spec.ts` covering the spec scenarios and verify it passes.
- [x] 2.3 Add `utils/document-rules.ts`: `checkDocuments(existing, incoming)` enforcing PDF, DOC, DOCX, TXT and MD, 10 MB, and at most 3, and returning accepted files and rejection messages. Add `document-rules.spec.ts` (type, size and limit cases) and verify it passes.
- [x] 2.4 Add `data/mock-conversations.ts`: 5 or 6 seeded conversations spread across today, yesterday, the last 7 days and older, with sources and messages. Add `data/mock-replies.ts`: Markdown templates for summary, skills, experience, education, contact, generic and no-source, including a list, a table and a code block. Verify that they type-check against the models.

## 3. Services

- [x] 3.1 Add `services/mock-assistant.ts`: an `ASSISTANT_CLIENT` token, the `AssistantClient` interface, and `MockAssistant`, which streams word chunks every ~25 ms, chooses a template by keyword, includes the source label, and stops on `AbortSignal`. Add `mock-assistant.spec.ts` (with fake timers) covering topic choice, no-source reply, abort, and that no `HttpClient` or `fetch` is used. Verify it passes.
- [x] 3.2 Add `services/chat-store.ts`, a root signal store with `newChat`, `select`, `rename`, `delete`, `send`, `stop`, `regenerate`, `setProfileUrl`, `clearProfileUrl`, `addDocuments` and `removeDocument`. A draft chat enters history on first send and is titled from that message. Add `chat-store.spec.ts` using a stub client, covering every chat-conversation, profile-sources and chat-workspace history scenario that is logic-only. Verify it passes.
- [x] 3.3 Add `services/theme.ts`: `ThemeService` with a stored preference, a `prefers-color-scheme` default, and the `dark` class on `<html>`. Add the inline pre-boot script to `src/index.html`. Add `theme.spec.ts` (default from the system setting, toggle persists) and verify it passes.

## 4. Workspace shell and sidebar

- [x] 4.1 Read the generated `libs/ui/sidebar` source, then rebuild `src/app/chat/chat.ts` and `chat.html` as the shell: sidebar provider, `hlm-sidebar collapsible="offcanvas"` and `hlm-sidebar-inset` with header, content and composer regions. Use a neutral, minimal style. Verify the root route renders the shell in `npm start`.
- [x] 4.2 Add `components/chat-sidebar` with a "New chat" `hlmBtn` and `pk-conversation-list groupBy="date"` bound to `ChatStore` (select, rename and delete). It closes the mobile sheet after selection. Add a spec that checks seeded groups render and selecting marks the item active, and verify it passes.
- [x] 4.3 Add `components/chat-header` with the sidebar trigger (with `aria-expanded`), the active conversation title, and the theme toggle (lucide sun and moon). Verify the collapse and expand toggle and the theme toggle manually at 1280px, and with a component spec for `aria-expanded` and the theme switch.

## 5. Conversation experience

- [x] 5.1 Add `components/chat-welcome` with a heading, a prominent `profile-source-bar`, and four or more `pk-prompt-suggestion` items that send through the store. Add a spec checking that clicking a suggestion adds the user message and an assistant reply, and that the welcome screen hides. Verify it passes.
- [x] 5.2 Add `components/chat-thread`:
  - `pk-chat-container-*` containing `pk-user-turn` (literal text) and `pk-assistant-turn` with `pk-markdown` (safe links, new tab), `copyText`, and a `pk-message-actions-bar` regenerate action on the latest finished reply;
  - a scroll-to-latest `hlmBtn` driven by `isAtBottom()`.

  Add a spec covering Markdown rendering (list, table, code), sanitized `<script>`, literal user text, copy calling `navigator.clipboard.writeText` (stubbed), and regenerate replacing the last reply. Verify it passes.
- [x] 5.3 Add `components/profile-source-bar`:
  - URL chip or `hlmInput` with inline validation errors;
  - `pk-attachment-preview` for documents, with remove;
  - an `hlm-alert` for rejected files.

  Add a spec covering valid and invalid URLs and removing a document. Verify it passes.
- [x] 5.4 Wire the composer in the shell: `pk-composer` with `busy` bound to `isGenerating()`, `attachable`, `accept`, `(submitted)`, `(stopped)` and `(filesPicked)`, with the source bar in `[pkComposerTop]`. Wrap the main area in `pk-file-upload` for drag and drop. Add a spec checking stop keeps the partial reply and restores send, and that sending is blocked while generating. Verify it passes.

## 6. Integration verification

- [x] 6.1 Remove the old placeholder spec content and add a shared jsdom test setup (`ResizeObserver`, `scrollTo`, `matchMedia`, clipboard stubs) used by the chat specs. Verify `npx ng test --watch=false` passes, including the existing `app.spec.ts` and `chat-ui-toolkit.spec.ts`.
- [x] 6.2 Run `npm run build` (production). Verify there are no errors, no budget errors, and that the chat lazy chunk and the initial total are recorded in the PR notes.
- [x] 6.3 Manually check in the browser at 1440px, 1024px, 768px and 360px in both themes:
  - sidebar collapse on desktop and drawer on mobile (Escape and backdrop close);
  - no horizontal scroll;
  - suggestions, URL and CV attach, drag and drop, streaming with stop, copy, regenerate, new chat, rename and delete;
  - theme persistence after reload without a flash;
  - no console errors.

## Workflow follow-up

- Open a PR for review and archive the change (`/opsx:archive`) after merge.
- A later change can replace `MockAssistant` with a real `AssistantClient` backed by a backend.
