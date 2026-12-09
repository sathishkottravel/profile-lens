# Proposal

## Why

Profile Lens needs a chat interface. The `chat` route (`src/app/chat/`) is still a "Hello world!" placeholder. ngx-prompt-kit offers source-owned, standalone, signal-based Angular chat components such as a composer, a chat container and chat turns, built on Spartan UI and Tailwind CSS v4. This change installs and configures that toolkit now, so that later chat features can be built from consistent components without each one redoing the setup.

## What Changes

- Confirm that the project's stack is compatible with ngx-prompt-kit: Angular 22.3, Node 22.23 and Tailwind CSS 4.3. ngx-prompt-kit 22.5.0 supports Angular 21–22, and Spartan brain 1.11.x requires Angular `>=21 <23` and Tailwind `>=4`.
- Add Spartan UI the documented way: install `@spartan-ng/cli` as a dev dependency, run `ng g @spartan-ng/cli:init`, and generate the minimum helm primitives (`avatar`, `button`, `textarea`, `tooltip`).
- Add ngx-prompt-kit with `ng add ngx-prompt-kit` and `ng g ngx-prompt-kit:init`. Then generate a baseline set of chat components (`composer`, `chat-container`, `chat-turn`) and any helm primitives they need.
- Wire the Spartan theme into the existing global stylesheet: the `hlm-tailwind-preset.css` import and the theme tokens. The existing `@use "tailwindcss"` entry and `.postcssrc.json` stay.
- Install only the packages that the CLIs and the chosen components need. Optional extras such as `shiki`, `mermaid`, `katex` and `gemoji` are not added.
- Verify that `ng build` and `ng test` still pass.
- Out of scope: chat behavior, LLM or backend integration, routing changes, and any redesign of `src/app/chat/`. No Angular reinitialization.

## Capabilities

### New Capabilities
- `chat-ui-toolkit`: covers the project's chat UI component foundation. It defines which toolkit is installed, where the generated components live, how they are imported (standalone, signal-based), the theming and styling setup, and the requirement that the app keeps building.

### Modified Capabilities
<!-- None. No existing specs in openspec/specs/. -->

## Impact

- **Dependencies:** `@spartan-ng/cli` (dev) and `ngx-prompt-kit` (dev, schematics only, no runtime import). The generators add runtime dependencies: `@spartan-ng/brain` with its peers `@angular/cdk`, `tw-animate-css` and `luxon`, plus `clsx`, `tailwind-merge`, and `@ng-icons/core` with `@ng-icons/lucide` if the helm components need them.
- **Configuration:**
  - `package.json` and `package-lock.json`.
  - `tsconfig.json`: path aliases such as `@spartan-ng/helm/*`.
  - A new `components.json` holding the Spartan and prompt-kit component paths.
  - `src/styles.scss`: the Spartan preset and theme variables.
- **New source folders:**
  - Generated Spartan helm components, by default under `libs/ui/`.
  - Generated prompt-kit components, by default under `libs/prompt-kit/`.
- **Unchanged:** `angular.json` builders, `.postcssrc.json`, the app routes, `src/app/chat/*`, and the test setup (Vitest).
