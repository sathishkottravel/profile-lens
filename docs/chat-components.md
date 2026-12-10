# Chat UI components

Labeled screenshots of the chat screen, light theme, in mock mode.
App components live in `src/app/chat/ui/`; `pk-*` components come from `libs/prompt-kit`, `hlm-*` from `libs/ui` (Spartan).

## How the screenshots were made

They are reproducible from a production build in mock mode, so no backend or LLM is involved:

1. Run `npx ng build`, copy `dist/profile-lens/browser` to a scratch folder, and write `{ "apiBaseUrl": "" }` to its `config.json`.
2. Serve that folder locally (for example `python -m http.server 4300 --bind 127.0.0.1`) and open it. Use the light theme, the default model (`fast`) and the seeded sample conversations.
3. Show the page as a 1519×784 viewport. The images are 1519×784 px.
4. Add the profile URL `https://example.com/jane-doe`, then ask the question listed under each screenshot.
5. Draw the numbered outlines with a temporary in-page script (not part of the app), then capture.

The `simulate-*` phrases are mock-mode triggers; see [Mock mode](backend-protocol.md#configuration-and-credentials) in the protocol doc.

## Welcome (empty conversation)

![Welcome screen with labeled components](images/chat-welcome-labeled.jpg)

Reproduce: a new chat, before asking anything.

| # | Component | Source | Role |
|---|-----------|--------|------|
| 1 | Sidebar | `app-chat-sidebar` inside `hlm-sidebar` | App name, new chat, conversation history, Clear history |
| 2 | New chat button | `app-chat-sidebar` | Starts an empty conversation |
| 3 | Conversation list | `pk-conversation-list` | History grouped by date (Today, Yesterday, …) |
| 4 | Clear history | `app-clear-history-dialog` | Deletes every conversation after a confirmation; shown only when there is history |
| 5 | Header | `app-chat-header` | Sidebar toggle, conversation title, model picker, theme toggle |
| 6 | Sidebar toggle | `app-chat-header` | Collapses the sidebar (opens a sheet on mobile) |
| 7 | Model picker | `pk-model-selector` | Lists models from `GET /models` (or the mock models); the choice is saved as `profile-lens.model` |
| 8 | Theme toggle | `app-chat-header` | Switches light / dark; saved as `pl-theme` |
| 9 | Welcome screen | `app-chat-welcome` | Shown while the conversation has no messages |
| 10 | Profile URL + Add | `app-chat-welcome` | Adds the website or profile URL that answers are based on |
| 11 | Try a sample | `app-chat-welcome` | Menu of sample public profiles that fills in the URL |
| 12 | Attach CV | `app-chat-welcome` | Attaches CV documents (they stay in the browser) |
| 13 | Suggested prompts | `pk-prompt-suggestion` | One-click starter questions |
| 14 | Composer | `pk-composer` | Message input, attach (+), send / stop |
| 15 | Disclaimer | `chat.html` | Says whether answers are mocked or AI-generated |

## Conversation

![Conversation screen with labeled components](images/chat-conversation-labeled.jpg)

Reproduce: "Summarize this person in a few lines", then hover the `1` chip.

| # | Component | Source | Role |
|---|-----------|--------|------|
| 1 | Active conversation | `pk-conversation-item` | Highlighted current chat; its menu offers rename / delete |
| 2 | Conversation title | `app-chat-header` | Title of the active conversation |
| 3 | Message thread | `app-chat-thread` (`pk-chat-container-root`) | Scrollable list of turns, auto-scrolls while streaming |
| 4 | User message | `pk-user-turn` | The question that was asked |
| 5 | Agent steps | `app-agent-steps` (`pk-steps`) | Collapsed summary of what the agent did: "1 tool call, 2 passages retrieved" |
| 6 | Inline citation | `app-citation-chip` | An `[n]` marker in the reply text, shown as a chip |
| 7 | Citation preview | `hlm-hover-card` | The cited source, on hover or keyboard focus |
| 8 | Assistant reply | `pk-assistant-turn` + `pk-markdown` | Streamed Markdown answer (tables, lists, code) |
| 9 | Sources | `app-reply-sources` | Sources used for the reply; URL citations link out |
| 10 | Details | `app-reply-diagnostics` | Collapsed diagnostics (see [Details](#details-diagnostics)) |
| 11 | Copy / Regenerate | `pk-message-actions-bar` | Copy the reply (including structured blocks) or generate it again |
| 12 | Profile sources | `app-profile-source-bar` | Chips for the profile URL and attached CVs of this chat |
| 13 | Composer | `pk-composer` | As above; shows a stop button while a reply is generating |

## Agent steps

![Expanded agent steps with labeled components](images/chat-agent-steps-labeled.jpg)

Reproduce: the same reply, with "1 tool call", the tool card and "Retrieved" expanded.

| # | Component | Source | Role |
|---|-----------|--------|------|
| 1 | Steps summary | `pk-steps` | Expands or collapses the reply's steps |
| 2 | Tool card | `pk-tool` | One card per tool call, with its label (for example "Reading example.com/jane-doe") |
| 3 | Tool status badge | `pk-tool` | Processing (with a spinner), Completed or Error |
| 4 | Tool input | `pk-tool` | The arguments the tool was called with (saved up to 4 KB) |
| 5 | Tool output | `pk-tool` | The tool's result as JSON (saved up to 4 KB) |
| 6 | Call ID | `pk-tool` | The tool call's id from the backend |
| 7 | Step state and duration | `app-agent-steps` | Done, Failed or Stopped, and how long the call took |
| 8 | Retrieved toggle | `app-agent-steps` | Shows the passages the agent retrieved |
| 9 | Retrieved passages | `app-agent-steps` | Source, location and score of each passage (up to 10 per reply) |

## Details (diagnostics)

![Expanded Details panel with labeled components](images/chat-diagnostics-labeled.jpg)

Reproduce: the same reply, with Details expanded.

| # | Component | Source | Role |
|---|-----------|--------|------|
| 1 | Sources | `app-reply-sources` | As above |
| 2 | Details toggle | `hlm-collapsible` | Opens the per-reply diagnostics; closed by default |
| 3 | Details panel | `app-reply-diagnostics` | What the backend and the browser measured for this reply |
| 4 | Trace ID + copy | `app-reply-diagnostics` | The backend's trace ID, to find the request in server logs |
| 5 | Model | `app-reply-diagnostics` | The model that answered (or the one that was requested) |
| 6 | First token | `app-reply-diagnostics` | Time from sending to the first streamed text, measured in the browser |
| 7 | Total time | `app-reply-diagnostics` | Time until the reply finished |
| 8 | Tokens | `app-reply-diagnostics` | Input / output / total tokens as reported by the backend |
| 9 | Usage | `pk-usage-card` | Total tokens; there is no quota, so no limit bar |

Values the backend doesn't send show "—". The current agent-api sends no diagnostics, so with it only the model and the timings appear.

## Approval

![Approval waiting for a decision, with labeled components](images/chat-approval-labeled.jpg)

Reproduce: "Draft an intro email simulate-approval".

| # | Component | Source | Role |
|---|-----------|--------|------|
| 1 | Draft reply | `pk-markdown` | The reply so far; it continues after the decision |
| 2 | Approval card | `app-approval-card` (`pk-approval`) | The action the agent wants to take, paused until the user decides |
| 3 | Title and description | `pk-approval` | What will happen, in plain words |
| 4 | Action | `pk-approval` | The action's name, colored by severity (info, warning, destructive) |
| 5 | Parameters | `pk-approval-parameter` | The values the action would use |
| 6 | Reject / Approve | `app-approval-card` | Sends the decision; the same reply then continues |
| 7 | Approval hint | `chat.html` | Explains why new questions are blocked |
| 8 | Send disabled | `pk-composer` | No new question until the approval is decided |

A pending approval survives a reload. After a decision the card shows an Approved or Rejected badge.

## Tool error

![Failed tool call with labeled components](images/chat-tool-error-labeled.jpg)

Reproduce: "Compare their roles simulate-tool-error simulate-table".

| # | Component | Source | Role |
|---|-----------|--------|------|
| 1 | User message | `pk-user-turn` | The trigger phrases make the mock tool fail and add structured blocks |
| 2 | Failed tool card | `pk-tool` (`output-error`) | The tool call that failed |
| 3 | Error badge | `pk-tool` | Shows the call failed |
| 4 | Tool input | `pk-tool` | As above |
| 5 | Error text | `pk-tool` | The error the tool reported |
| 6 | Failed and duration | `app-agent-steps` | State and time of the failed call |
| 7 | Reply | `pk-markdown` | The reply still finishes after a failed tool |

## Structured blocks

![Structured blocks with labeled components](images/chat-structured-labeled.jpg)

Reproduce: the same reply, scrolled to its end.

| # | Component | Source | Role |
|---|-----------|--------|------|
| 1 | Table block | `app-structured-block` (`table`) | A table with a caption and column headers; scrolls sideways when wide |
| 2 | Block title | `app-structured-block` | The block's title (the table's caption) |
| 3 | Key-value block | `app-structured-block` (`key-value`) | A definition list of labels and values |
| 4 | JSON block | `app-structured-block` (`pk-code-block`) | Syntax-highlighted JSON |
| 5 | Copy JSON | `app-structured-block` | Copies the JSON |

## Clear history

![Clear history confirmation with labeled components](images/chat-clear-history-labeled.jpg)

Reproduce: select **Clear history** in the sidebar.

| # | Component | Source | Role |
|---|-----------|--------|------|
| 1 | Clear history action | `app-clear-history-dialog` | Opens the confirmation |
| 2 | Confirmation | `hlm-alert-dialog` | Modal dialog; the page behind it is blurred |
| 3 | Title | `hlm-alert-dialog` | "Clear history?" |
| 4 | Description | `hlm-alert-dialog` | How many conversations will be deleted, and that it can't be undone |
| 5 | Cancel | `hlm-alert-dialog` | Closes the dialog and returns focus to the action |
| 6 | Delete all | `hlm-alert-dialog` | Deletes every conversation, stops a reply in progress, and doesn't bring the samples back |

## States not shown

- **Live status line** while a reply is in progress, announced to screen readers: Thinking, Retrieving (for example "Searching example.com/jane-doe"), Calling a tool (with the tool's label), Writing. It is never saved with the conversation.
- **Running and stopped tools:** a running tool card shows a spinner and "Processing". Stop, or a reload during the reply, marks it Stopped.
- **Reply error** (`reply-error`): a destructive alert with **Retry** when a reply fails.
- **Composer notice:** a destructive notice above the composer for rejected files or failed saves.

## Agent UI components (openspec change: agentic-chat-ui)

Generated with `ng g ngx-prompt-kit:<name>` (prompt-kit) and `ng g @spartan-ng/cli:ui <name>` (Spartan helm). They show what the agent *observably* does: tool calls, retrieval, approvals, structured output and diagnostics.

| Component | Import path | Used by | Role |
|-----------|-------------|---------|------|
| `pk-tool` | `@prompt-kit/tool` | `app-agent-steps` | One collapsible card per tool call, with input and output or error |
| `pk-steps` (+ trigger, content, item) | `@prompt-kit/steps` | `app-agent-steps` | Groups a reply's tool cards and retrieved passages under a summary such as "1 tool call, 2 passages retrieved" |
| `pk-approval` | `@prompt-kit/approval` | `app-approval-card` | Human-in-the-loop approval card with Approve / Reject |
| `pk-code-block` | `@prompt-kit/code-block` | `app-structured-block` | Syntax-highlighted JSON blocks (shiki) |
| `pk-model-selector` | `@prompt-kit/model-selector` | `app-chat-header` | Model picker fed from `GET /models` (or mock models) |
| `pk-usage-card` | `@prompt-kit/usage-card` | `app-reply-diagnostics` | Total tokens reported by the backend (`limit = null`) |
| `hlm-hover-card` | `@spartan-ng/helm/hover-card` | `app-citation-chip` | Preview of the cited source when an inline `[n]` chip is hovered or focused |
| `hlm-collapsible` | `@spartan-ng/helm/collapsible` | `app-reply-diagnostics` | The per-reply "Details" disclosure |
| `hlm-alert-dialog` | `@spartan-ng/helm/alert-dialog` | `app-clear-history-dialog` | Confirmation before Clear history |
| `hlmBadge`, `hlm-spinner`, `hlmCard`, `hlm-input-group`, `hlm-progress` | `@spartan-ng/helm/{badge,spinner,card,input-group,progress}` | the components above | Helm primitives the generators require |

App components built on them live in `src/app/chat/ui/`: `agent-steps`, `approval-card`, `citation-chip`, `structured-block`, `reply-diagnostics` and `clear-history-dialog`.

**Inline citations don't use `pk-source`.** Its hover card did not open when hosted inside rendered Markdown, and it loads site icons from a third-party favicon service, which would tell that service which sites a reply cites. `app-citation-chip` is a small chip on the Spartan hover card instead. A URL citation is a link that opens in a new tab; a document citation is a label only.

**Intentionally not used:** `reasoning`, `chain-of-thought` and `chain-of-thought-steps`. They render model reasoning text, and the app shows only observable execution events. A `reasoning` stream event is ignored.
