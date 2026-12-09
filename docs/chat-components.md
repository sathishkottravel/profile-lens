# Chat UI components

Labeled screenshots of the chat screen at 1440 px wide, light theme, using the built-in sample conversations.
App components live in `src/app/chat/ui/`; `pk-*` components come from `libs/prompt-kit`, `hlm-*` from `libs/ui` (Spartan).

## Welcome (empty conversation)

![Welcome screen with labeled components](images/chat-welcome-labeled.jpg)

| # | Component | Source | Role |
|---|-----------|--------|------|
| 1 | Sidebar | `app-chat-sidebar` inside `hlm-sidebar` | App name, new chat, conversation history |
| 2 | New chat button | `app-chat-sidebar` | Starts an empty conversation |
| 3 | Conversation list | `pk-conversation-list` | History grouped by date (Today, Yesterday, …) |
| 4 | Header | `app-chat-header` | Sidebar toggle, conversation title, theme toggle |
| 5 | Sidebar toggle | `app-chat-header` | Collapses the sidebar (opens a sheet on mobile) |
| 6 | Theme toggle | `app-chat-header` | Switches light / dark; saved as `pl-theme` |
| 7 | Welcome screen | `app-chat-welcome` | Shown while the conversation has no messages |
| 8 | Profile URL + Attach CV | `app-chat-welcome` | Adds the sources answers are based on |
| 9 | Suggested prompts | `app-chat-welcome` | One-click starter questions |
| 10 | Composer | `pk-composer` | Message input, attach (+), send / stop |
| 11 | Disclaimer | `chat.html` | Notes that data is sample-only and stays in the browser |

## Conversation

![Conversation screen with labeled components](images/chat-conversation-labeled.jpg)

| # | Component | Source | Role |
|---|-----------|--------|------|
| 1 | Sidebar | `app-chat-sidebar` | As above |
| 2 | Active conversation | `pk-conversation-list` item | Highlighted current chat; menu offers rename / delete |
| 3 | Header | `app-chat-header` | As above |
| 4 | Conversation title | `app-chat-header` | Title of the active conversation |
| 5 | Message thread | `app-chat-thread` (`pk-chat-container-root`) | Scrollable list of turns, auto-scrolls while streaming |
| 6 | User message | `pk-user-turn` | The question that was asked |
| 7 | Assistant reply | `pk-assistant-turn` + `pk-markdown` | Streamed markdown answer (tables, lists, code) |
| 8 | Code block | `pk-markdown` | Syntax-highlighted code with copy button |
| 9 | Citations | `app-reply-sources` | Sources used for the reply; URL citations show a hover card |
| 10 | Copy / Regenerate | `pk-message-actions-bar` | Copy the reply or generate it again |
| 11 | Profile sources | `app-profile-source-bar` | Chips for the profile URL and attached CVs of this chat |
| 12 | Composer | `pk-composer` | As above; shows a stop button while a reply is generating |

States not shown here: "Thinking…" shimmer while a reply is pending, the error alert with **Retry** (`reply-error`), and the destructive notice above the composer for rejected files or failed saves.
