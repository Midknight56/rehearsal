# Requirements: phone toolbar clearance

## Introduction

On a phone the Plan screen's Edit toolbar sat under the fixed bottom tab bar (`.screen-tabs`, 64 px) when the community fair first opened. This spec fixes only that: the Edit toolbar, the header detail above it, and the mobile scroll viewport. Kiro does every task. Nothing in the model, results or exports changes.

## Requirements

1. At 360 x 640, when the community fair first opens, `Undo` and `Redo` are fully inside the viewport above the tab bar, on one horizontal row, each hit-testable at its centre and 3 px inside every edge and corner, each with its own reason text (`Nothing to undo.`, `Nothing to redo.`) directly underneath it.
2. At 390 x 844, when the community fair first opens, the `Open JSON` input and its label are fully above the tab bar and hit-testable the same way.
3. On screens with the tab bar, the scroll viewport ends at the top edge of the bar, so browser focus scrolling and scrollIntoView never place a control under it. This reservation applies only when `.screen-tabs` exists: the landing page keeps normal document scroll. It is `screen` media only; print is unchanged.
4. Undo and Redo keep `aria-disabled` (focusable, never `disabled`), keep their reason text, and still edit by click and by keyboard (Enter, Space). DOM and Tab order stay Undo, reason, Redo, reason, Import, and so on.
5. No horizontal page overflow at 360, 390 or 1440 px. The desktop toolbar keeps Undo and Redo in one row with the reason beside each button.
6. Every feature stays: the step guide, the scenario tabs, Go to the run, every toolbar control.
7. `Open JSON` opens the browser file chooser.
