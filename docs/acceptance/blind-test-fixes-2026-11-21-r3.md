# Rehearsal blind test fixes, round 3

Date: 2026-11-21. Work stays in this checkout on fix-r3. No commit, deployment, package addition or Kiro log entry.

Read all five files in `.kiro/steering/` before changes. Read only the Rehearsal sections of `D:/Projects/kiroween/blind-test/gem1/REPORT.md` and `D:/Projects/kiroween/blind-test/gem3/REPORT.md`. Viewed all 18 Rehearsal screenshots from those reports in [the contact sheet](img/r3/tester-shots.jpg), with larger crops of the invalid route and both phone Plan screenshots. The reports' script limits are not app faults. Positive results and scores are not faults.

## Problems

Each named test is in `tests/e2e/blind-test-fixes-r3.spec.ts`. Each runs at 360 by 640, 390 by 844 and 1920 by 1080. Browser runs are headless, muted and use reduced motion. Full page source screenshots do not establish overlap. The viewport test scrolls to Edit, floor plan zoom, and the page end, checks which element receives a pointer at each visible control's centre, and checks that the last control can scroll above the phone bar.

Normal viewport evidence: [360 px edit controls](img/r3/360x640-edit.png), [390 px page end](img/r3/390x844-bottom.png), [desktop plan](img/r3/1920x1080-choices.png). The folder also contains the zoom, warning and plan choice captures at all three sizes.

| Tester | Problem | State and observation before changes | Test name | Fix | Files |
| --- | --- | --- | --- | --- | --- |
| gem1 | Landing and Plan file pickers are unstyled browser buttons. Reported twice. | NOT REPRODUCED. The picker already uses the app font, transparent background, solid border and app colours on both screens at all three sizes. | R3 file picker uses the app font and border on landing and Plan | None. | Existing `src/ui/styles/app.css`; new test file. |
| gem1 | The picker looks unfinished beside custom buttons. | TASTE. The native file control has a distinct appearance; no hidden text or blocked action was found. | File picker test above checks the factual styling claim. | None. | None. |
| gem1 | The toolbar wraps into uneven rows on a phone. | TASTE. Wrapping keeps controls available; the preferred grouping is a design choice. | R3 viewport toolbar and last controls remain reachable above navigation | None. | None. |
| gem1 | Use collapsible accordion cards for the phone tables. | TASTE. The current phone cards already show labels and fields. Collapsing them would be a different interaction choice. | R3 tables use readable phone cards and keep fields inside the screen | None. | None. |
| gem3 | The Plan screen feels dense with operational parameters. | TASTE. This is the score section's judgement of information density; no missing or unreadable value was reported there. | Table and viewport checks above. | None. | None. |
| gem1 | The phone tab bar overlaps top toolbar buttons, header or fields. Sections 4, 5, 7 and summary repeat this claim. | NOT REPRODUCED. At both phone sizes the bar is fixed to the bottom, not the header. Content can scroll above it, including the final control. Normal viewport checks pass. | R3 viewport toolbar and last controls remain reachable above navigation | None. Kept existing bottom space and bar layout. | Existing `src/ui/styles/app.css`; new test file. |
| gem3 | Invalid route text has no inline error while being entered. | REPRODUCED. The focused input accepted `invalid\|station\|xyz!@#$` without an error until Enter or blur, matching the named screenshot. | R3 route warns while typing and clears when corrected | Validate route drafts as they change through the existing refusal rules. Show the linked inline warning and register the invalid field. Enter and blur still commit; typing does not commit or add history. Correction clears the warning. A bad route blocks Simulate; a corrected route runs. | `src/ui/plan/ArrivalsTable.tsx`, `src/ui/plan/fields.tsx`; new test file. |
| gem3 | The scenario buttons do not explain whether they edit a plan or run a comparison. | REPRODUCED. The navigation had only titles, with no visible explanation of the action. | R3 scenario choices explain that they switch the plan without running a comparison | Added: "Choose the plan to edit. To test two plans, open Compare." Kept it in the existing guidance area so the floor plan remains reachable in the initial view. The test also chooses the extra staff plan and checks its heading and server count. | `src/ui/plan/ScenarioTabs.tsx`, `src/ui/plan/PlanScreen.tsx`; new test file. |
| gem3 | Utility buttons collide with navigation and the zoom indicator on a phone. Sections 5, 7 and summary repeat this claim. | NOT REPRODUCED. Checked toolbar and zoom in scrolled normal viewports at all three sizes. Visible controls receive hits. The bottom bar and final control checks pass. | R3 viewport toolbar and last controls remain reachable above navigation | None. | Existing `src/ui/styles/app.css`; new test file. |
| gem1, gem3 | Arrivals and Stations are cramped vertical strips and need phone cards. | NOT REPRODUCED. Both already use one block card per row on phones, with column labels and fields within the screen edges. No table conversion was needed. | R3 tables use readable phone cards and keep fields inside the screen | None. | Existing `src/ui/styles/app.css`; new test file. |
| Job rule | Every visible text must be at least 12 px. | REPRODUCED. The new screen pixel check found map labels at 10 or 11 px and smaller marker numbers at Fit. Replay labels also used 10 or 11 px in source. This is an explicit job rule, not an extra tester claim. | R3 floor plan text is at least 12 screen pixels after Fit; existing design label checks | Map and replay labels now use at least 12 screen pixels. Marker numbers show at that size when they fit inside the marker; the full server count remains in the Stations table at every zoom. | `src/ui/floorplan/FloorPlan.tsx`, `src/replay/gameView.ts`; new test file. |

No tester reported another broken control, wrong result, clipped text or unkept on screen promise for Rehearsal. The testers' descriptions of crowd dynamics, eliminating queues and statistical significance are their interpretations, not quotations of a failed app promise. The model limits remain in place.

## Tests that failed first

| Run | Result | Evidence |
| --- | --- | --- |
| Original route and layout checks | Exit 1. Three route cases failed because `aria-invalid="true"` was absent while typing. Nine layout, table and picker cases passed. | [before.log](img/r3/before.log) |
| After route repair | Exit 0. All 12 passed. | [after.log](img/r3/after.log) |
| Scenario explanation before repair | Exit 1. All three sizes failed because the visible explanation was absent. | [choices-before.log](img/r3/choices-before.log) |
| After both repairs | Exit 0. All 15 passed. | [focused-final.log](img/r3/focused-final.log) |
| Existing near top Simulate test | Exit 0. BT-R2-2 still passed after adding the explanation. | [placement.log](img/r3/placement.log) |
| Screen text size before repair | Exit 1. All three sizes found map text below 12 screen pixels. | [font-before.log](img/r3/font-before.log) |
| First full browser run | Exit 1. 226 passed, 5 existing opt in measurements skipped, 3 failed. The extra instruction row pushed the initial drag target below the viewport. Both drag tests and the status region test failed at that drag step. | [e2e.log](img/r3/e2e.log) |
| After fitting instructions into the existing guidance area and raising map text sizes | Exit 0. All 59 checks passed, including all three failures above, new round 3 checks, round 2 checks and label layout checks. | [regression.log](img/r3/regression.log) |

No existing test, expected value, limit or skip was changed. `playwright.config.ts` adds only `--mute-audio` to the existing headless browser settings. Tokens, font families and motion rules are unchanged. Map text sizes were raised for the explicit 12 px rule.

## Full verification

`npm run verify`: exit 0. Type checking passed. Model and other non UI checks: 303 passed, with one existing opt in performance measurement skipped. UI checks: 556 passed. Build passed. [Full verify output](img/r3/verify.log).

Final `npm run verify` after the layout repair and text size changes: exit 0. Type checking, 303 model and related tests, 556 UI tests and the build passed. The one opt in model performance measurement remains skipped as before. [Final verify output](img/r3/verify-final.log).

Final `npm run test:e2e`: exit 0. 232 passed in 3.7 minutes. Five existing opt in performance measurements remain skipped by their unchanged `MEASURE=1` guard. All 18 new round 3 checks passed. Every existing check passed. [Final browser output](img/r3/e2e-final.log).

The first full browser run's three failures are resolved. No check failed a second time after its repair. The final source and report use UTF-8 without a byte order mark and LF line endings. The browser test servers are stopped after the run. Earlier acceptance images and printable files generated by the full suite are returned to their initial bytes; this round's evidence stays in `img/r3/`.
