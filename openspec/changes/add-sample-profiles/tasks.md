# Tasks

## 1. Sample list

- [x] 1.1 Add `src/app/chat/utils/sample-profiles.ts` with `SAMPLE_PROFILES` (the five entries from design §1), each with a name, a one-line description and a URL. Verify that every URL passes `validateProfileUrl`, in a unit test in `sample-profiles.spec.ts`.

## 2. Try a sample menu

- [x] 2.1 In `profile-source-bar.ts`:
  - Extract the validate-and-set logic of `save()` into `apply(url)`.
  - Add a "Try a sample" outline button with a Spartan dropdown menu listing `SAMPLE_PROFILES`, shown only in the `prominent` form.
  - Choosing an item calls `apply(sample.url)`.
  - Let the form row wrap on narrow screens.

  Verify with new cases in `profile-source-bar.spec.ts`:
  - The trigger is present in `prominent` and absent in `compact`.
  - Opening the menu lists the 5 names.
  - Choosing "Guido van Rossum" sets `store.profileUrl()` to `https://gvanrossum.github.io/` and shows the chip.

  Also verify that the existing tests still pass with `npm test`.
- [x] 2.2 Verify in the browser with `ng serve` in mock mode:
  - Open the menu with the mouse and choose a sample. The chip appears and moves from Reading to ready.
  - Repeat with the keyboard only (Tab, Enter, arrows, Enter).
  - `npm run build` passes.

## 3. Integration check

- [x] 3.1 With agent-api running locally and `public/config.json` pointing at it, choose each of the 5 samples in turn. Verify that each reaches ready and that a question gets an answer with a citation.
