# Design

## Context

The existing screenshots (`docs/images/*-labeled.jpg`, 1519×784, light theme, JPEG) have a colored outline around each component and a numbered tag such as "7 Assistant reply, markdown (pk-markdown)". Each number matches a row in that screenshot's legend table in `docs/chat-components.md`. No script for making them is in the repo.

The agent UI exposes stable hooks to aim labels at, for example `data-testid="agent-status"`, `model-picker`, `clear-history`, `approval-card`, `citation-chip`, `diagnostics-panel` and `approval-hint`, plus the component host selectors (`app-*`, `pk-*`).

## Goals / Non-Goals

**Goals:**
- Screenshots that match the shipped UI and use the same labeling style as before, so old and new screenshots look alike.
- Screenshots anyone can reproduce: the docs say which build, mode, viewport, theme and trigger phrases produce each one.

**Non-Goals:**
- Automated screenshot tests or visual regression testing.
- A dark-theme or mobile set.
- Committing a labeling tool or adding a dependency.

## Decisions

### 1. Capture from a mock-mode production build

Build with `npx ng build`, copy `dist/profile-lens/browser` to the scratchpad, write `{ "apiBaseUrl": "" }` as its `config.json`, and serve it on `127.0.0.1` with a static server.

- **Why:** mock replies are deterministic and show every agent event (trace `mock-tr-*`, model `mock:fast`). No backend or LLM is called, and the user's `public/config.json` and their history on `localhost:4200` stay untouched.
- **Alternative:** `ng serve` against agent-api. Rejected: that needs a live backend, the replies vary between runs, and agent-api sends no `diagnostics`, `retrieval` or approval events yet.

### 2. Draw labels with a temporary in-page overlay

A short script, run through the browser automation's JavaScript tool, draws an absolutely positioned box and a numbered tag over each target's bounding rectangle, using the old screenshots' colors. The screenshot is then saved to disk and converted to JPEG (quality about 85) in `docs/images/`.

- **Why:** this reproduces the existing look and needs nothing installed. The overlay is never part of the app.
- **Alternative:** annotating in an image editor. Rejected: slow, and hard to keep consistent across 5 images.
- **Not committed:** the script stays in the scratchpad. The docs describe the setup in prose, which is enough to retake the screenshots.

### 3. Fixed sample data

- Use a new chat, light theme, and the 1519×784 viewport of the existing screenshots. The docs' "1440 px" note is corrected to match.
- Use the profile URL `https://example.com/jane-doe`, a neutral domain.
- Use the default model `mock:fast`, except where a screenshot shows the picker.

Questions and states for each screenshot:

| Image | How it's produced |
|-------|-------------------|
| `chat-welcome-labeled.jpg` | Empty new chat. History from the seeded samples, so "Clear history" is visible. |
| `chat-conversation-labeled.jpg` | "What are their key skills?", with the tool card and "Retrieved" expanded, Details expanded, and the citation chip's hover card open. |
| `chat-approval-labeled.jpg` (new) | "Draft an intro email simulate-approval", left pending. Shows the approval card, the composer hint and the blocked send. |
| `chat-structured-labeled.jpg` (new) | "Compare their roles simulate-tool-error simulate-table": a failed tool card plus the table, key-value and JSON blocks. |
| `chat-clear-history-labeled.jpg` (new) | The Clear history dialog open over the conversation, with the count shown. |

Before the welcome screenshot, history is reset by clearing localStorage in the scratch origin. That origin is separate from `localhost:4200`, so the user's own history is never touched.

### 4. One legend table per image

Each image gets its own section and numbered table (columns #, Component, Source, Role), as now. Rows the earlier screenshot already explained say "As above".

The existing "Agent UI components" table stays as the import-path reference, with these fixes:
- The `pk-source` row is removed. Inline chips are `app-citation-chip`.
- A sentence explains why (`design.md` of `agentic-chat-ui`, Implementation notes).

## Risks / Trade-offs

- **[Labels cover the content they describe]** → Put tags outside the box edge, as before. Where space is tight, put tags inside the top-right corner, and take each screenshot again until no tag hides a control.
- **[The hover card closes before the capture]** → Hover with the automation, then take the screenshot in the same batch. If it still closes, document the chip and show the hover card in its own small crop.
- **[Screenshots go stale with the next UI change]** → The reproduction steps in the docs make retaking them a short, mechanical task.
- **[Binary images add to repository size]** → 5 JPEGs of about 60–90 KB each, the same as now.

## Implementation notes

- **Viewport:** the automated browser's viewport is 1920×991 CSS px, and its screenshots are scaled to 1519×784. For text the same size as in the old screenshots, the page is shown with CSS `zoom` 1920/1519, so it lays out as a 1519×784 viewport. Full-height (`h-svh`) containers are pinned to the visible height so the zoomed page doesn't overflow. The overlay divides element positions by the zoom.
- **8 images instead of 5:** the expanded tool card, the Details panel and the structured blocks don't fit in one 784 px frame next to the reply. The conversation shot uses the shorter summary reply with the steps collapsed. The agent steps, Details, tool error and structured blocks each get their own shot.
- **Dialog labels:** the CDK dialog renders in the browser's top layer (a popover), so the label layer is moved into that popover to appear above the dialog's backdrop.
- **No re-encoding:** the capture tool already writes JPEG files of 40–115 KB, so they are used as captured.
