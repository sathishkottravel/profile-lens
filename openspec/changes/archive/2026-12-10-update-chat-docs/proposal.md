# Proposal

## Why

`agentic-chat-ui` changed the chat screen a lot, but `docs/chat-components.md` still shows and describes the old one. Its two labeled screenshots predate the model picker, Clear history, "Try a sample", tool cards, retrieved passages, inline citation chips, approvals, structured blocks and the Details panel. Some of its text is also wrong now: it says inline citation chips use `pk-source`, and it describes the removed "Thinking…" shimmer. The docs should ship in the same PR as the feature, so reviewers and course readers see what was built.

## What Changes

- Retake the two existing labeled screenshots (`chat-welcome-labeled.jpg` and `chat-conversation-labeled.jpg`) from the current build, in mock mode, with numbered labels that name each component. The new labels cover the model picker, Clear history, "Try a sample", agent status and steps, tool card, "Retrieved", inline citation chip and the expanded Details panel.
- Add labeled screenshots of the agent states that one conversation view can't show:
  - an approval waiting for a decision, with the composer hint;
  - a failed tool card, with structured blocks (table, key-value list, JSON);
  - the Clear history confirmation dialog.
- Update `docs/chat-components.md`:
  - number each legend table to match its screenshot;
  - correct the inline-citation row (it's `app-citation-chip`, not `pk-source`);
  - replace the "States not shown" note;
  - list the mock trigger phrases used to reproduce each screenshot;
  - add `app-citation-chip` and `app-clear-history-dialog` to the app components.
- Check `docs/backend-protocol.md` against the shipped code, and fix any mismatch it has.
- Replace the Angular CLI boilerplate intro in `README.md` with a short description of the app. Add a "Documentation" section that links both docs and explains mock mode and `config.json`. Keep the existing build and test commands.
- No application code, tests or behaviour change.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

None. This change is documentation only, so the change sets `skip_specs: true`.

## Impact

- Files: `docs/chat-components.md`, `docs/backend-protocol.md` (only if a mismatch is found), `README.md`, and `docs/images/*.jpg` (2 replaced, 3 added).
- No code, API, dependency or config change. Screenshots are taken from a local mock-mode build, so no backend or LLM calls are made.
- Delivery: the commit goes on branch `feat/agentic-chat-ui`, in the same PR as `agentic-chat-ui`.
