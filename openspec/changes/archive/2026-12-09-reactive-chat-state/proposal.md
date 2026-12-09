# Proposal

## Why

`chat-interface` built a working signal-based `ChatStore`, but it treats the chat as a throwaway demo. History is lost on every reload. A reply can only succeed, so there is no error or retry path. Nothing shows while a reply is being prepared. Replies don't say which source a claim came from. All the chat code also sits in one `services/` folder, mixing UI-facing state with browser and assistant plumbing.

This change makes the chat state durable and honest about its status, before a real backend is plugged in. That way the backend only has to replace the assistant client.

## What Changes

**Models.** Introduce one strongly typed set of models for the chat feature:
- `Conversation`, `Message`, `ProfileSource`, `Citation` and `Attachment`.
- `ProfileSource` becomes a list of typed sources, either a profile URL or an attached document. This replaces today's `{ url, documents }` pair. A conversation still has at most one URL.
- A message status now covers pending, streaming, done, stopped and error.

**ChatStore.** Rework `ChatStore` around these models, still using Angular signals and computed signals with no NgRx:
- Conversation actions: create, select, rename and delete.
- Message actions: send, regenerate, cancel, and retry for a failed reply.
- Derived state for empty, loading (a reply is pending) and error.

**Mock assistant.**
- It streams typed events: text chunks and the citations for the reply.
- It waits briefly before the first chunk, so the loading state can be seen.
- A question containing the trigger phrase `simulate error` fails partway through the reply. This is the only way errors happen; normal use never fails.

**New UI states:**
- A "thinking" indicator while a reply is pending.
- An inline error with Retry on a failed reply, which keeps any partial text.
- A "No conversations yet" state in an empty sidebar.
- A **Sources** row under each finished reply showing its citations:
  - a URL citation is a link with a hover card, using ngx-prompt-kit's `source` component;
  - a document citation is a plain chip with the file name.

**Local persistence:**
- History is saved in the browser and restored on reload.
- The seeded sample conversations appear only on the very first visit.
- A reply interrupted by a reload is restored as stopped.
- Attached documents keep only their name, size and type, never the file contents.
- Unreadable or full storage never breaks the app.

**Theme persistence.** Theme storage moves onto the same storage helper; its behavior is unchanged.

**Layering.** The chat feature splits into three layers:
- `ui/`: the components;
- `state/`: the store and theme state;
- `infrastructure/`: browser storage and the assistant client.

Dependencies point only inward: UI uses state, and state uses infrastructure.

**Not changing.** No new npm dependencies. No backend or network calls; citation links are never fetched and no favicons are loaded.

## Capabilities

### New Capabilities
- `chat-persistence`: saving and restoring conversation history in the browser, including first-visit seeding, interrupted replies, document metadata, and storage failures.
- `reply-citations`: assistant replies naming the profile sources they draw on, and showing them as sources under the reply.

### Modified Capabilities
- `chat-conversation`: "Mock assistant responses" adds citations, a pending delay and the error trigger phrase. New requirements cover the pending-reply indicator and failed replies with retry.
- `chat-workspace`: "Conversation history list" becomes "seeded on first visit, restored afterwards". A new requirement covers the empty history state.

## Impact

**Code.** Everything under `src/app/chat/` is reorganized:
- `components/` moves to `ui/`;
- `services/chat-store.ts` and `services/theme.ts` move to `state/`;
- `services/mock-assistant.ts` moves to `infrastructure/`, along with a new `infrastructure/browser-storage.ts` and `infrastructure/chat-history-storage.ts`.

**Models.** `models/chat.models.ts` is rewritten. Every component that reads sources switches from `{ url, documents }` to the source list.

**Generated code.** The ngx-prompt-kit `source` component is generated into `libs/prompt-kit/source`. It needs Spartan's `hover-card` helm, which is generated into `libs/ui/hover-card`. Both are generated code, not npm packages.

**Storage.** A new localStorage key, `pl-chat-history`, holds the history and is versioned. The existing `pl-theme` key and the pre-boot script in `src/index.html` are unchanged.

**Tests.** Existing specs are updated for the new paths and models. New specs cover persistence, the error and retry flow, the pending state, and citations.
