// The model's assumptions and limits beside the Compare results, from the same source as the run sheet and the printable comparison
// (src/exports/assumptions-text.ts). The README says these sentences show beside the results.
import type { ReactElement } from 'react';
import { ASSUMPTIONS, LIMITS_TEXT, NOT_A_FORECAST } from '../../exports/assumptions-text';
import { ASSUMPTIONS_TITLE } from '../../exports/run-sheet';

export function ModelLimits(): ReactElement {
  return (
    <section className="panel" aria-label={ASSUMPTIONS_TITLE}>
      <h2>{ASSUMPTIONS_TITLE}</h2>
      <ul aria-label="Model assumptions">
        {ASSUMPTIONS.map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ul>
      <p>{LIMITS_TEXT}</p>
      <p>{NOT_A_FORECAST}</p>
    </section>
  );
}