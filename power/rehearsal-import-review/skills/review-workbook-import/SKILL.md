---
name: review-workbook-import
description: Review a workbook import against a saved Rehearsal plan. Report changed settings, a changed title, and any cells that block import.
---

# Review a workbook import

Use this when an organizer wants to know what a workbook would change in a saved Rehearsal plan before they apply the import in the app. Nothing is applied and no file is changed.

## Steps

1. Take the saved plan and the workbook the user names. The plan is a Rehearsal scenario `.json` file, plain or exported. The workbook is one `.xlsx` file. Both need an absolute path on this computer. If the user gave a web address or a network share, say that only local files are read and ask for a local copy.
2. Call `review_workbook` once with `planPath` and `workbookPath`. If the result has `"status": "blocked"`, give each error as the app words it: the `message`, the `cell` address when there is one, and the repair instruction inside the message when there is one. Stop there. A blocked import shows no changes.
3. If the result has `"status": "ready"`:
   - Show each entry of `assumptionChanges` as the setting `path`, then the old value (`before`) to the new value (`after`).
   - Report `titleChange` on its own line as the old title to the new title. If it is null, say the title stays the same.
   - List the cells in `formulaCells`. For these cells the importer used the value the workbook saved, and it did not calculate the formula.
   - If `ignoredSheets` is not empty, name those sheets as not read.
   - If `assumptionChanges` is empty, say the workbook would change no setting.

Report only what the tool returns. Do not guess at a cause, do not suggest values, and do not describe what a change would do to results. The review compares settings. It does not run the simulation.
