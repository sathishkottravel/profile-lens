# Tasks

## 1. Capture setup

- [x] 1.1 Build with `npx ng build`. Copy `dist/profile-lens/browser` to the scratchpad, write `{ "apiBaseUrl": "" }` as its `config.json`, and serve it on `127.0.0.1` (not port 4200).
- [x] 1.2 In a new browser tab, set the viewport to 1519×784 and the light theme. Check the app is in mock mode: model `fast` and the mock disclaimer are shown.
- [x] 1.3 Write the label overlay script in the scratchpad. It takes a list of `{ n, selector, text, color }`, draws an outlined box and a numbered tag for each, and can remove them. Match the colors and tag style of the current `docs/images/chat-conversation-labeled.jpg`.

## 2. Screenshots

- [x] 2.1 `chat-welcome-labeled.jpg`. Labels:
  - sidebar, New chat, conversation list, Clear history;
  - header, sidebar toggle, model picker, theme toggle;
  - welcome screen, profile URL, "Try a sample", Attach CV, suggested prompts;
  - composer, disclaimer.
- [x] 2.2 `chat-conversation-labeled.jpg`. With `https://example.com/jane-doe`, ask "Summarize this person in a few lines" (the skills reply is too tall for one frame), with the steps collapsed and the `[1]` chip's hover card open. Labels:
  - active conversation, title, thread, user message;
  - agent steps, inline citation chip and its preview, assistant reply;
  - sources, Details, copy and regenerate;
  - profile sources, composer.
- [x] 2.3 `chat-agent-steps-labeled.jpg` (added, because the expanded steps don't fit next to the reply). Same reply, with the tool card and "Retrieved" expanded. Labels: steps summary, tool card, status badge, input, output, call ID, state and duration, Retrieved toggle, passages.
- [x] 2.4 `chat-diagnostics-labeled.jpg` (added for the same reason). Same reply, with Details expanded. Labels: sources, Details toggle and panel, trace ID with copy, model, first token, total time, tokens, usage card.
- [x] 2.5 `chat-approval-labeled.jpg`. Ask "Draft an intro email simulate-approval" and leave it pending. Labels: draft reply, approval card, title and description, action, parameters, Reject and Approve, the composer hint, and the disabled send button.
- [x] 2.6 `chat-tool-error-labeled.jpg` and `chat-structured-labeled.jpg` (split in two, because the blocks don't fit under the reply). Ask "Compare their roles simulate-tool-error simulate-table". Labels for the error shot: the failed tool card, error badge, input, error text, "Failed" and duration, and the reply that still finishes. Labels for the blocks shot: the table block and its caption, the key-value block, the JSON block and Copy JSON.
- [x] 2.7 `chat-clear-history-labeled.jpg`. Open Clear history and capture the dialog: the action, the dialog, the title, the count and "can't be undone" text, Cancel, and Delete all. Cancel afterwards.
- [x] 2.8 Save each capture in `docs/images/`, replacing the two existing files. Keep the capture tool's JPEG: re-encoding it at quality 85 made the files 25–40% bigger and adds a second round of JPEG loss. Open each image and check no label covers a control or the text it names, and retake any that fail.

## 3. Documentation

- [x] 3.1 `docs/chat-components.md` intro: correct the viewport to 1519×784. Say the screenshots come from mock mode, and give the reproduction steps from tasks 1.1–1.2, with the question or trigger phrase for each screenshot.
- [x] 3.2 Rewrite the Welcome and Conversation legend tables to match the new numbers, and add a section with a table for each new screenshot: agent steps, Details, approval, tool error, structured blocks and Clear history.
- [x] 3.3 Replace the "States not shown" note. It should describe the live agent status line (Thinking, Searching, Calling a tool, Writing), Stop, the reply error with Retry, and the destructive notice above the composer.
- [x] 3.4 In the Agent UI components table:
  - replace the `pk-source` row with `app-citation-chip` (hlm hover card), with one sentence on why;
  - add `app-citation-chip` to the list of app components;
  - keep the note about reasoning components not being used.
- [x] 3.5 Check `docs/backend-protocol.md` against `protocol.ts`, `http-chat-api.ts` and `mock-chat-api.ts`: event names, fields, the approval resume, `GET /models` and the mock trigger phrases. Fix only what doesn't match.
- [x] 3.6 `README.md`: replace the Angular CLI intro with a 2–3 sentence description of ProfileLens. Add a "Documentation" section linking both docs, explaining mock mode versus `public/config.json` (`apiBaseUrl`), and listing the `simulate-*` trigger phrases. Keep the existing serve, build and test sections.

## 4. Verification

- [x] 4.1 Check every image link and in-doc anchor in `README.md` and `docs/*.md` resolves (for example with a grep of the paths against `ls docs/images`), and that no old image is left unreferenced.
- [x] 4.2 Check the change has no code diff: `git status` shows changes only under `docs/`, `README.md` and `openspec/changes/update-chat-docs/`. Run `openspec validate update-chat-docs --strict`.
- [x] 4.3 Stop the scratch server and close the browser tab.

## Workflow follow-up

- Commit the docs together with the `agentic-chat-ui` work on `feat/agentic-chat-ui`, leaving out `public/config.json`, the `assistant-backend` spec edit and `.claude/`. Then open the single PR, but only when the user asks.
- Archive `update-chat-docs` and `agentic-chat-ui` after the PR is reviewed.
