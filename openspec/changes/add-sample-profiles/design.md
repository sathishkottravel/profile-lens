# Design

## Context

The welcome screen (`chat-welcome.ts`) renders `ProfileSourceBar` with `variant="prominent"`. That variant shows a URL input with Add and Attach CV buttons. Saving runs `validateProfileUrl` and then `ChatStore.setProfileUrl`, which starts ingestion. The app already depends on Spartan's `dropdown-menu` helm, a CDK menu, but doesn't use it yet. See proposal.md for why the samples are needed.

## Goals / Non-Goals

**Goals:** pick a readable sample in two clicks, reuse the existing set-URL path, and stay accessible.

**Non-Goals:**

- User-editable or configurable sample lists.
- Showing samples in the compact composer bar.
- Any backend check that a sample is reachable.

## Decisions

1. **Where the list lives.** A typed constant `SAMPLE_PROFILES: readonly { name: string; description: string; url: string }[]` sits in `src/app/chat/utils/sample-profiles.ts`.
   - It stays a constant rather than going into runtime `config.json`, because the list is product content, not deployment configuration.
   - The list:

     | Name | URL |
     |---|---|
     | Guido van Rossum | `https://gvanrossum.github.io/` |
     | Linus Torvalds | `https://github.com/torvalds` |
     | Andrej Karpathy | `https://karpathy.ai/` |
     | Martin Fowler | `https://martinfowler.com/aboutMe.html` |
     | Simon Willison | `https://simonwillison.net/about/` |

   - All five were fetched twice through agent-api's fetcher on 2026-12-10 and were readable both times.
2. **The menu.** It uses `HlmDropdownMenuImports`: an outline button "Try a sample" with `[hlmDropdownMenuTrigger]` pointing at an `<ng-template>`. That template holds an `hlm-dropdown-menu` with one `hlmDropdownMenuItem` per sample, showing the name and a one-line description.
   - The CDK menu provides keyboard navigation and focus management.
   - *Alternative*: a native `<select>`. It was rejected because it looks inconsistent with the rest of the UI and can't show a two-line item.
3. **Selecting a sample** calls a new `pickSample(url)`. It sends the URL through the same validate-and-set steps as `save()`, extracted into a shared `apply(url)` method. Behaviour is therefore identical to a typed URL, and the draft and error state are cleared.
4. **Visibility.** The menu appears only in the `prominent` form, in the same row as Add and Attach CV. Once a URL is set, the chip replaces the whole form, as it does today. On narrow screens the row wraps (`flex-wrap`).

## Risks / Trade-offs

- **[A sample site starts blocking fetches or moves]** → The URL shows "Couldn't read" with Retry, as for any URL. The list is in one file and can be fixed there.
- **[Samples are real people's public pages]** → Only public homepages and about pages that their owners publish are used, never private data.
