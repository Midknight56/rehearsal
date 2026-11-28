# Design: phone toolbar clearance

- `src/ui/plan/PlanScreen.tsx`: Undo and its reason, Redo and its reason, are each wrapped in `<span className="edit-pair">`. The DOM order is unchanged.
- `src/ui/styles/app.css`: the old global `#root { padding-bottom: 64px }` is removed. A final block `@media screen and (max-width: 640px)` makes `#root:has(.screen-tabs)` the scroll viewport (`height: calc(100dvh - 64px)`, `overflow-y: auto`) and sets `html`/`body:has(.screen-tabs)` to `overflow: hidden`. The landing page has no bar, so it is untouched. The block also compacts the phone header: `h1` 22 px, a tighter step guide with the steps in one wrapping row, smaller margins. The two `.edit-pair` boxes are each 50% minus half the gap, so they share one row, with the reason under the button.
- Desktop: `.edit-pair` is an inline flex row, so the reason stays beside its button.
- Trade-off: a scroll container inside the page replaces window scroll on phones with the bar. Code or tests that read `window.scrollY` on a phone would need `#root`. Not checked outside the focused spec.
- Test: `tests/e2e/phone-toolbar-clearance.spec.ts`, three sizes, headless Chromium, one worker.
