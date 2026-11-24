# Rehearsal import review power

A Kiro power in the Agent Plugins format. It lets an organizer ask Kiro what a workbook would change in a saved Rehearsal plan before the import is applied. It gives Kiro two things:

- One skill, `review-workbook-import`. It tells Kiro how to report the result: each changed setting from the old value to the new value, a changed title on its own line, the cells where the importer used a formula's saved value, and the error and cell when the import is blocked.
- One MCP server, `workbook`, with one tool, `review_workbook`. It runs the import code of the app itself, bundled into `server/review.cjs`.

The tool reads two files and writes nothing. Both paths must be absolute paths on this computer. A web address and a network path are refused, and so is a file above 2,097,152 bytes. The server starts no network connection.

## What it needs

- Node 22.12 or later.
- A saved plan as a Rehearsal scenario `.json` file, plain or exported, and one `.xlsx` workbook with the `Arrivals` and `Stations` sheets.
- No network and no `node_modules` folder. `server/review.cjs` holds every library it uses.

## Install

From the root of this repository:

```powershell
kiro-cli powers install power/rehearsal-import-review
```

The next Kiro CLI session loads the power. It activates when you talk about a workbook import or about what a workbook would change.

## Use

Ask in plain words, for example: `What would harbor-hall.xlsx change in my saved plan D:\plans\fair.json?` Tool calls from a power ask for approval unless you trust them in the session.

## Rebuild the server

`server/review.cjs` is built from `tools/power-import-review/server.ts`. After a change to the import code of the app, rebuild it and commit the result:

```powershell
npm run build:power
```

## Uninstall

```powershell
kiro-cli powers uninstall rehearsal-import-review
```

## Limits

- The review compares settings, cohorts and stations. It does not run the simulation, and it says nothing about results. Scenario results are not a forecast.
- Sheets other than `Arrivals`, `Stations` and `Settings` are listed by name and never opened.
- A formula is never calculated. The saved value is used, and the cell is listed. A formula with no saved value blocks the import.
- The server runs on your machine with your user's access to the two files you name. Review it before you install.