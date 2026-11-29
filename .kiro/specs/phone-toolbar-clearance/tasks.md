# Tasks: phone toolbar clearance

Kiro does every task. No git commit, switch, branch, checkout, stash or reset.

- [x] 1. Tests first: `tests/e2e/phone-toolbar-clearance.spec.ts` for 360 x 640, 390 x 844 and 1440 x 900. Verify: the first-open, grouping and landing tests fail on the old CSS. (Requirements 1 to 7)
- [x] 2. Wrap Undo and Redo with their reasons in `edit-pair` in `PlanScreen.tsx`. (Requirements 1, 4)
- [x] 3. Replace the global bottom padding with a screen-only scroll viewport above the bar when `.screen-tabs` exists, and compact the phone header. (Requirements 1 to 3, 5, 6)
- [x] 4. Run only the new spec; write `docs/acceptance/phone-toolbar-clearance-2026-11-27.md` and the log row. (Requirement 7)
- [x] 5. Repair three older tests the scroll viewport broke (blind-test-fixes BT16 and NR1, design-spacing page-ends-above-the-bar): 12 px gaps in the phone toolbar and tabs, #root positioned so nothing escapes its scroll box, and a window.scrollTo forward to #root while the bar exists (ScreenTabs.tsx). Tests not edited.
