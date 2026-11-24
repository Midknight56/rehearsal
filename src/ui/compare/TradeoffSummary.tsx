// The trade-off beside Run comparison (improve-12): three rows, baseline then candidate, read from the comparison's own per plan
// means (the ones the metric cards show). It computes nothing, adds no verdict and keeps its numbers when the plans change after
// the run; it then says so with the one stale wording of the app.
import type { ReactElement } from 'react';
import { STALE_TEXT } from '../../comparison/labels';
import { formatMean } from '../../comparison/paired';
import type { MetricKey } from '../../comparison/metric-keys';
import type { CompareView } from './view';

const ROWS: readonly { key: MetricKey; label: string }[] = [
  { key: 'queueWait.mean', label: 'Mean queue wait' },
  { key: 'walkingTime.mean', label: 'Mean walking time' },
  { key: 'staffHours', label: 'Staff hours' },
];

export function TradeoffSummary({ view, stale }: { view: CompareView; stale: boolean }): ReactElement {
  const star = (conditioned: boolean | undefined): string => (conditioned === true ? '*' : '');
  return (
    <section className="tradeoff" aria-label="Tradeoff summary" data-testid="tradeoff-summary">
      {stale ? <p className="tradeoff-stale"><strong>{STALE_TEXT}</strong>{' '}<span>From an older run: the plans changed after it.</span></p> : null}
      <table>
        <caption className="visually-hidden">Tradeoff, baseline to candidate</caption>
        <thead>
          <tr>
            <th scope="col">Measure</th>
            <th scope="col">Baseline</th>
            <th scope="col">Candidate</th>
          </tr>
        </thead>
        <tbody>
          {ROWS.map(({ key, label }) => {
            const metric = view.metrics.find((m) => m.key === key);
            return (
              <tr key={key} data-testid={`tradeoff-${key}`}>
                <th scope="row">{label}</th>
                <td>{metric === undefined ? 'n/a' : `${formatMean(metric.baselineMean, metric.unit)}${metric.baselineMean === null ? '' : star(metric.conditioned)}`}</td>
                <td>{metric === undefined ? 'n/a' : `${formatMean(metric.candidateMean, metric.unit)}${metric.candidateMean === null ? '' : star(metric.conditioned)}`}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className="muted tradeoff-note">Staff hours is the total time across all staff.</p>
    </section>
  );
}
