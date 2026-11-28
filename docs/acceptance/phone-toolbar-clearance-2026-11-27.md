# Phone toolbar clearance, 2026-11-27

Scope: the Edit toolbar of the Plan screen against the fixed bottom tab bar on phones. Headless Chromium, one worker, ports of `playwright.config.ts`. The installed browser was Chromium revision 1255 and the project expects 1248, so I ran the spec through a temporary config that set only `executablePath`; I deleted it afterwards.

## Result

- `npx playwright test tests/e2e/phone-toolbar-clearance.spec.ts` (through the temporary config): 26 passed, 0 failed. The spec defines 9 tests at each of 360 x 640, 390 x 844 and 1440 x 900; the Open JSON first-open test is skipped by design at 360 x 640 (reached by scrolling there). The reporter output I filtered did not print a skipped count.
- Before the fix, with the old `app.css` and the new wrapper: of the 11 first-open, landing and grouping tests, 6 failed. Undo bottom 637.7 against a bar top of 576 at 360 x 640; Open JSON input bottom 833.7 against 780 at 390 x 844; Undo and Redo not one row or not with the reason underneath; `#root` overflow `visible` where the bar exists. An earlier run on the first draft failed 10 of 18 for the same family of reasons.
- Screenshots, taken right after the example opens and before any test focus or scroll: `docs/acceptance/img/phone-toolbar-360x640.png`, `docs/acceptance/img/phone-toolbar-390x844.png`.

## What the tests cover

First-open Undo, Redo and reasons fully above the bar and hit-tested at the centre and 3 px inside every edge and corner; first-open Open JSON input and label at 390 x 844 and desktop; one-row grouping and DOM order; native focus scroll to Open JSON; Tab through the toolbar with each focused control unobscured; Undo and Redo edits by click, Enter and Space; the file chooser opening; no horizontal overflow; the landing page keeping document scroll.

## Limits

- The "no initially visible control meets the bar" test counts a control as visible only inside the scroll viewport that ends at the bar, so a control that is clipped by the scroll edge is reached by scrolling, not by overlap.
- Only this spec ran. I did not run unit tests, other e2e specs or the build gate; other tests that read `window.scrollY` or the old phone spacing may need review by the lead.
- Headless Chromium only, on a desktop browser at phone sizes. No real phone, no mobile Safari, no screen reader. This is not an accessibility conformance claim.

## Lead verification

The lead reviewed both initial screenshots. At 360 x 640, Undo and Redo share one row with each reason underneath, above the navigation. At 390 x 844, Open JSON and its native file picker are fully visible above the navigation. Lower controls can be reached by scrolling the content viewport.

`npm run verify` passed: typecheck, 312 model tests (1 existing skip), 607 UI tests, production build. The additional existing landing, keyboard viewport, layout polish and share-link checks gave 15 passes and one initial keyboard-journey failure at its first landing-page Tab (`journey.ts:13`), before opening Plan. The isolated keyboard journey then passed without a source change (1 pass, 9.6 s). The initial focus failure remains recorded; its cause was not established. The full 270-test browser suite was not run.

Kiro CLI model `auto`, session `sess_804fd592-5b23-4e8b-a44f-6d74e0beb119`, used exactly 7.887078843383085 credits across two invocations of the same session, read from the final session `creditSplit` receipt. Both invocations are stopped. Product code and regression tests were written by Kiro; the lead handled independent checks, this evidence update and release operations.
