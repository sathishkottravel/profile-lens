# Proposal

## Why

Trying ProfileLens currently means finding a profile URL that the backend can read. The obvious choice, a LinkedIn profile, usually fails. On 2026-12-10, anonymous fetches from agent-api got `HTTP 999` from LinkedIn on about 2 of every 3 attempts. The failures were random, even for public profiles. New users then see "Couldn't read" and conclude the app is broken. A few ready-made samples that are known to be readable let anyone get a working answer in one click.

## What Changes

- Add a **"Try a sample"** drop-down next to the profile URL field on the welcome screen. It lists a few public profile pages by person name.
- Choosing a sample sets it as the conversation's profile URL, exactly as if the user had typed it and pressed Add. That includes ingestion and status.
- The samples are a short, fixed list of personal homepages and GitHub or about pages. Each one was checked as readable through agent-api on 2026-12-10. LinkedIn pages are deliberately left out.
- The drop-down works the same in mock mode and backend mode.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `profile-sources`: adds a requirement for choosing a profile URL from a list of samples.

## Impact

- **Code**:
  - `src/app/chat/ui/profile-source-bar/profile-source-bar.ts`: the drop-down, shown only in the `prominent` (welcome-screen) form.
  - New `src/app/chat/utils/sample-profiles.ts` holding the list.
  - Uses the already-installed `@spartan-ng/helm/dropdown-menu`.
- **Tests**: the `profile-source-bar.spec.ts` cases.
- **No backend or protocol change.**
- **Risk**: a sample site could later block fetches or change its URL. The list lives in one file, so it's easy to update.
