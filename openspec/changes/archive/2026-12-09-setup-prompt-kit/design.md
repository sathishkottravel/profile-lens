# Design

## Context

Current state, observed in the repo:
- **Angular:** CLI 22.3.0 and core 22.3.2, with standalone components and zoneless defaults. `app.config.ts` uses `provideRouter`. Builders are `@angular/build:application` and `@angular/build:unit-test`, with Vitest and jsdom.
- **Runtime:** Node 22.23.4 and npm 12.2.2.
- **Tailwind:** v4.3 through PostCSS. `.postcssrc.json` loads `@tailwindcss/postcss`, and the global stylesheet is **SCSS**: `src/styles.scss` contains `@use "tailwindcss";`.
- **Spartan:** none of `components.json`, `libs/` or tsconfig `paths` exist yet.
- **Compatibility:**
  - `ngx-prompt-kit@22.5.0` supports Angular 21–22 and Node 22.22.3 or later. It ships only schematics; its dependencies are `@angular-devkit/*` and `@schematics/angular` ^22.
  - `@spartan-ng/brain@1.11.x` peers are `@angular/{core,common,forms,cdk}` `>=21 <23`, `tailwindcss >=4`, `tw-animate-css` and `luxon`. Both packages are compatible, so no Angular upgrade is needed.

The official sequence (https://ngx-prompt-kit.pianonic.ch/installation) is:
1. `@spartan-ng/cli` init.
2. Spartan helm `ui`, with at least avatar, button, textarea and tooltip.
3. `ng add ngx-prompt-kit`.
4. `ng g ngx-prompt-kit:<component>`. This generates source that the project owns, with no runtime dependency on the package.

## Goals / Non-Goals

**Goals:**
- Follow the official CLI and schematic sequence so the project stays upgradeable through the same generators.
- Keep each generator's changes visible and reviewable, one step at a time.

**Non-Goals:**
- Changing how `src/app/chat/` behaves or looks. The placeholder stays as it is.
- Optional heavy extras: shiki, mermaid, katex, gemoji, and the model icons asset copy.
- Dark-mode toggling or a custom theme palette. The Spartan default theme tokens are enough for now.

## Decisions

1. **Use the generators rather than hand-copying source.**
   - The library is distributed as schematics, and `ng add` patches `clsx` and `tailwind-merge` and adds the `cn()` helper.
   - Alternative rejected: copying files from GitHub. That route drifts from upstream and misses the dependency patching.

2. **Keep the generators' default locations (`libs/ui` for helm, `libs/prompt-kit` for prompt-kit) and their tsconfig path aliases** (`@spartan-ng/helm/*` and the prompt-kit import path).
   - Generated code imports through these aliases, so changing the locations means editing generated files.
   - `src/app` stays untouched. A top-level `libs/` folder is additive and keeps third-party-derived source apart from app code.
   - Alternative considered: `--path=src/app/ui/...`. It is cleaner inside `src/`, but it fights alias conventions and makes later upstream regeneration harder.

3. **Keep `src/styles.scss` as the global stylesheet; do not switch to `styles.css`.**
   - Add the Spartan preset after the Tailwind entry: `@import '@spartan-ng/brain/hlm-tailwind-preset.css';`, `tw-animate-css` if init requires it, and the theme `:root` variables that init generates.
   - If the Spartan init targets a `.css` file or writes CSS-only syntax (`@theme`, `@custom-variant`), move it into `styles.scss` or into a sibling `src/theme.css` that is listed in `angular.json` `styles`. Choose whichever builds cleanly.
   - Alternative rejected: renaming to `styles.css`. That changes the existing project configuration.

4. **Baseline components are `composer`, `chat-container` and `chat-turn`.**
   - These are the minimum chat shell. Each pulls in only the helm primitives it needs (button, textarea, bubble). `markdown` and `code-block` are deferred because they add `marked` and `shiki`; we add them with the first feature that renders model output.

5. **Use the npm, `npx ng` variants of all commands** (not Bun).
   - The project pins `packageManager: npm`, and `angular.json` sets `cli.packageManager: npm`.

6. **Verify compilation with one dedicated smoke spec**, for example `src/app/chat-ui-toolkit.spec.ts`.
   - It imports the baseline component imports into a throwaway standalone host and checks that each renders.
   - This proves the "importable" and "styled" requirements without touching the chat feature component.

## Risks / Trade-offs

- **The Spartan init or `ng add` may rewrite `styles.scss` with CSS-only at-rules that Sass rejects.**
  - Mitigation: review the diff after each generator. Move the CSS-only rules into a plain `.css` file listed in `angular.json` `styles`, then re-run the build.
- **Generators may overwrite files** (`components.json`, existing aliases).
  - Mitigation: run each generator on a clean git tree, review it with `git diff`, and do one generator per commit-sized step.
- **Peer dependencies are auto-installed** (`@angular/cdk`, `luxon`, `tw-animate-css`), which grows the dependency surface.
  - Mitigation: these are required peers of `@spartan-ng/brain`. Confirm `npm ls` shows no extraneous or invalid entries.
- **Bundle budget:** the 500 kB initial warning and the 8 kB per-component style error.
  - Mitigation: the baseline components are tree-shaken while unused by routes. Check the production build output.
- **The docs show two different import paths** (`libs/prompt-kit/<name>` and `ngx-prompt-kit/<name>`).
  - Mitigation: use whatever alias the generator actually writes into the tsconfig `paths`, and record it in the smoke spec.

## Migration Plan

All changes are additive. To roll back:
1. Revert the commit(s).
2. Delete `libs/` and `components.json`.
3. Run `npm install` to restore the previous lockfile state.

There is no data or runtime migration.
