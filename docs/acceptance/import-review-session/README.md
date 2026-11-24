# Proof: the rehearsal-import-review power in one headless Kiro session

Date: 2026-11-24. Tool: Kiro CLI 3.5.0 (`kiro-cli --version` printed `kiro-cli 3.5.0`), model `auto`, harness V3 (`--v3`). The power is `power/rehearsal-import-review/`. Files here: `session-output.txt` (the output of the session, as captured by PowerShell) and this page.

## Files the session read

A fresh folder `C:\Temp\rehearsal-import-proof` held two copies, renamed so the prompt does not give the answer away:

- `current.json`, a copy of `public/examples/harbor-hall/plus-one-checkin.json` (the saved plan).
- `incoming.xlsx`, a copy of `tests/imports/fixtures/harbor-hall-formula-saved.xlsx` (the workbook).

## Commands, in the order they ran

From the repository root, in PowerShell:

```powershell
kiro-cli powers install .\power\rehearsal-import-review
```

Output: `Installed power "rehearsal-import-review"`, exit code 0. Then, from the proof folder:

```powershell
kiro-cli chat --v3 --model auto --no-interactive --trust-workspace --trust-tools="kiro_powers,@rehearsal-import-review" "Do a workbook import review of C:/Temp/rehearsal-import-proof/incoming.xlsx against C:/Temp/rehearsal-import-proof/current.json. Which staffing setting and title would change? Which cell uses a saved formula value?" 2>&1 | Tee-Object -FilePath .\proof.log
```

The prompt names no tool and no skill. Exit code 0. The session ended at 11:10 AM.

```powershell
kiro-cli powers uninstall rehearsal-import-review
```

The first attempt failed with `EBUSY: resource busy or locked, rm '...\.kiro\powers\installed\rehearsal-import-review'`, as the first uninstall of the other power did. The next attempt printed `Uninstalled power "rehearsal-import-review"`, and the `installed` folder held no `rehearsal-import-review` entry after it.

## Tool calls seen

Lines of `session-output.txt` that name a tool: `Kiro Powers` 1, `Tool Load` 1, `@rehearsal-import-review/workbook/review_workbook` 1. The last one is the tool of the `workbook` server that the power's `mcp.json` declares, and the next status line for it reads `Completed`.

## The answer

The session answered that the import is ready and nothing is blocked, and that it applied nothing. It gave:

- `stations.checkin.servers` would change from 2 to 1.
- The title "Harbor Hall Community Fair: extra check-in staff" would become "Harbor Hall Community Fair: baseline".
- `Stations!C3` is the cell where the importer used the value the workbook saved.
- No sheet was left unread.

These match the test `tests/kiro/import-review.test.ts`, case "valid staffing change".

The PowerShell lines near the top of `session-output.txt` (`NativeCommandError`) are how PowerShell shows a program that writes to its error stream; the exit code was 0.
