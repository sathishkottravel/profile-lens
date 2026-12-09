# Proposal

## Why

Profile Lens exists to answer questions about a person from their website, professional profile URL or CV. The chat route is still a "Hello world!" placeholder. The ngx-prompt-kit and Spartan UI foundation is now in place (see the `chat-ui-toolkit` spec), so we can build the user-facing chat experience and validate the UX with mock data before any backend work starts.

## What Changes

- Replace the chat placeholder at the root route with a minimalist, ChatGPT-style chat workspace.
- **Sidebar:** a collapsible sidebar with conversation history grouped by date and a "New chat" button. It becomes an off-canvas drawer on mobile.
- **Welcome screen:** a welcome screen with suggested prompts about the person, shown when a conversation is empty.
- **Profile sources:**
  - Each conversation has a profile source: a website or profile URL with validation, or an attached document (CV in PDF, DOC, DOCX or TXT).
  - Attached documents show as removable chips.
  - Nothing is uploaded or parsed. Files stay in memory, and only their metadata is shown.
- **Conversation area:** a scrollable conversation area that sticks to the bottom and has a scroll-to-latest control.
- **Messages:** user and assistant messages, with assistant replies rendered as sanitized Markdown.
- **Composer:** an auto-expanding composer with Enter to send, Shift+Enter for a new line, and a send button that becomes a stop button while a reply is generating.
- **Response actions:** copy and regenerate on assistant replies.
- **Themes:** light and dark themes using the neutral palette. The theme follows the system preference, can be toggled manually, and is remembered across visits.
- **Responsive layouts:** desktop and mobile layouts.
- **Mock data:**
  - A mock assistant streams canned, profile-aware Markdown replies. They can be stopped and regenerated.
  - Seeded mock conversation history.
  - No backend, LLM or network calls.
- **New components:** generate the ngx-prompt-kit components `conversation-list`, `prompt-suggestion`, `markdown`, `message-actions-bar`, `attachment-preview` and `file-upload`, plus the Spartan primitives they and the layout need. Custom code is limited to composition, state and the mock service.

## Capabilities

### New Capabilities
- `chat-workspace`: the application shell. Covers the collapsible sidebar, conversation history, new chat, switching conversations, light and dark themes, and responsive layout.
- `chat-conversation`: chatting about a person. Covers the welcome screen and suggested prompts, the message thread and scrolling, Markdown rendering, the composer with send and stop, copy and regenerate, and mock assistant responses.
- `profile-sources`: providing the person to ask about. Covers profile URL entry and validation, document attachment and removal, and how the active source is shown in a conversation.

### Modified Capabilities
- `chat-ui-toolkit`: the requirement "Existing project structure and behavior preserved" and the utility-class scenario of "Shared theme and utility styling applied globally" both refer to the chat placeholder. This change replaces the placeholder, so the root route must now render the chat workspace. The toolkit-integration guarantees (bootstrap, builders, PostCSS) stay.

## Impact

- **Code:** `src/app/chat/` is rewritten into a shell plus child components, a signal-based store and a mock assistant service. `src/app/app.config.ts` may gain providers (for example for theme initialization). `src/styles.scss` keeps its tokens, with possible small additions such as body height and font.
- **New generated source:**
  - `libs/prompt-kit/` gains the components `conversation-list`, `prompt-suggestion`, `markdown`, `message-actions-bar`, `attachment-preview` and `file-upload`.
  - `libs/ui/` gains Spartan helm `dropdown-menu`, `input`, `attachment`, `sheet`, `separator` and any primitives the generators report.
- **Dependencies:** `marked` and `dompurify` for Markdown. The markdown generator also adds `shiki`, `katex`, `@types/katex` and `mermaid`, which are loaded lazily and only when used. More `@ng-icons/lucide` icons are used.
- **Tests:** the existing `chat.spec.ts` is replaced with specs for the store, the mock service, the theme service and the key rendering flows.
- **Out of scope:** a real backend or LLM, actually fetching URLs or parsing documents, authentication, persisting conversations to a server, and message editing or branching.
