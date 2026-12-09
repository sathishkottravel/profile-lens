# Tasks

## 1. Baseline and compatibility check

- [x] 1.1 Record the baseline. Run `npx ng version`, `npm run build` and `npx ng test --watch=false`. Verify that Angular is 22.x, Node is 22.22.3 or later, and that the build and tests pass before any change.
- [x] 1.2 Confirm peer ranges against the installed versions. Run `npm view ngx-prompt-kit@latest version` and `npm view @spartan-ng/brain@latest peerDependencies`. Verify Angular 22 is within `>=21 <23` and Tailwind 4 meets `>=4`, and write the resolved versions in the PR or commit notes.
- [x] 1.3 Make sure the git working tree is committed or stashed, so each generator's diff can be reviewed on its own. Verify that `git status` is clean.

## 2. Spartan UI setup

- [x] 2.1 Run `npm install --save-dev @spartan-ng/cli`. Verify that it appears in `devDependencies` and that `npm ls @spartan-ng/cli` shows no errors.
- [x] 2.2 Run `npx ng g @spartan-ng/cli:init` and accept the defaults (helm path `libs/ui`, alias `@spartan-ng/helm`).
  - Verify that `components.json` exists and tsconfig `paths` contains the helm alias.
  - Verify that `@spartan-ng/brain` and its peers (`@angular/cdk`, `tw-animate-css`, `luxon`) are installed without `--force` or `--legacy-peer-deps`.
- [x] 2.3 Reconcile the global styles.
  - Make sure `src/styles.scss` still starts with `@use "tailwindcss";`, followed by `@import '@spartan-ng/brain/hlm-tailwind-preset.css';` and the generated theme tokens.
  - If init wrote CSS-only at-rules that Sass rejects, move them into `src/theme.css` and list that file after `src/styles.scss` in the `angular.json` `styles` array (design decision 3).
  - Verify that `npm run build` succeeds.
- [x] 2.4 Run `npx ng g @spartan-ng/cli:ui` and select `avatar`, `button`, `textarea` and `tooltip`. Verify that the folders exist under `libs/ui/` and that `npm run build` succeeds.

## 3. ngx-prompt-kit setup

- [x] 3.1 Run `npx ng add ngx-prompt-kit`. Verify that it finishes without a "Spartan missing" warning, and that `clsx` and `tailwind-merge` are in `dependencies`.
- [x] 3.2 Run `npx ng g ngx-prompt-kit:init` with the default `componentsPath` (`libs/prompt-kit`). Verify that `components.json` contains the `promptKit.componentsPath` entry and that the existing Spartan keys are unchanged.
- [x] 3.3 Run `npx ng g ngx-prompt-kit:ui --components=composer,chat-container,chat-turn`.
  - Then add any helm primitives these components report as missing (for example `npx ng g @spartan-ng/cli:ui bubble`).
  - Verify that `libs/prompt-kit/{composer,chat-container,chat-turn}` exist, the `cn()` util is present, and the tsconfig `paths` include the prompt-kit alias.
- [x] 3.4 Check that only the needed dependencies were added. Run `git diff package.json` and confirm there is no `shiki`, `mermaid`, `katex` or `gemoji`, and that `ngx-prompt-kit` and `@spartan-ng/cli` are dev-only. Verify that `npm ls` reports no invalid or extraneous packages.

## 4. Smoke test for the toolkit

- [x] 4.1 Add `src/app/chat-ui-toolkit.spec.ts`. It should have a throwaway standalone host component that imports the composer, chat-container and chat-turn imports, plus the helm button, through their generated aliases, and binds a signal to the composer's `[(value)]`.
  - Assert that `pk-composer`, `pk-chat-container-root` and the chat turn render, and that the composer emits `submitted` with the bound value.
  - Verify that `npx ng test --watch=false` passes, including the existing `chat.spec.ts`.
- [x] 4.2 Confirm that the generated components are standalone and signal-based: look for `input(`, `output(` and `model(`, and no `@NgModule` under `libs/`. Verify with a search such as `grep -r "@NgModule" libs/`, which should return nothing.

## 5. Integration verification

- [x] 5.1 Run `npm run build` (production). Verify that it exits successfully with no budget errors, and that the files under `src/app/` (except the new smoke spec), `app.routes.ts`, `app.config.ts` and `.postcssrc.json` are unchanged (`git diff --stat`).
- [x] 5.2 Run `npm start` and open http://localhost:4200. Verify that the existing "Hello world!" placeholder still renders with its Tailwind styles (bold, underlined, 3xl) and that the console shows no errors.

## Workflow follow-up

- Archive the change (`/opsx:archive`) after review, which promotes `chat-ui-toolkit` into `openspec/specs/`.
- The next change can build the actual chat screen on these components, adding `markdown` and `code-block` when model output rendering is needed.
