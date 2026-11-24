// The short answer under Simulate (blind test round 4). When a run ends the page used to stay where it was and only the thin status
// line said so, while the replay and the tables sit thousands of pixels further down. This card shows the three numbers that matter
// next to the button, and one button to the replay. Every number goes through formatMetricValue, like the result tables, so an
// undefined average reads n/a and a conditioned one keeps its mark and note. The card is not a live region: the status line is.
import type { ReactElement, Ref } from 'react';
import { NOT_A_FORECAST } from '../../exports/assumptions-text';
import { formatMetricValue } from '../../simulation/metrics';
import type { RunResult } from '../../simulation/simulate';
import { isReducedMotion } from '../game/motion';
import { openGameView } from '../navigation';
import { STALE_LABEL, resultsStatus } from '../state/selectors';
import type { EditorStore } from '../state/store';
import { useEditorState } from '../state/useEditorState';

export type ResultSummary = { meanWait: string; meanWaitNote: string | null; longestLine: string; busiest: string };

/** The three numbers of the card, as the text a person reads. */
export function summarizeResult(result: RunResult, labelOf: (stationId: string) => string): ResultSummary {
  const m = result.metrics;
  // The longest single line: the largest maxQueueLength of one station. metrics.queues.maxLength is the peak of all queues added together, which is not a line anyone stands in.
  let longestStation: (typeof m.stations)[number]['maxQueueLength'] | null = null;
  for (const s of m.stations) {
    if (s.maxQueueLength.value === null) continue;
    if (longestStation === null || s.maxQueueLength.value > (longestStation.value ?? 0)) longestStation = s.maxQueueLength;
  }
  const longest = longestStation === null ? 'n/a' : formatMetricValue(longestStation);
  let top: (typeof m.stations)[number] | null = null;
  for (const s of m.stations) {
    if (s.utilization.value === null) continue;
    if (top === null || s.utilization.value > (top.utilization.value ?? 0)) top = s;
  }
  return {
    meanWait: formatMetricValue(m.queueWait.mean),
    meanWaitNote: m.queueWait.mean.note,
    longestLine: longestStation === null ? longest : `${longest} people`,
    busiest: top === null ? 'n/a' : `${labelOf(top.id)}: ${formatMetricValue(top.utilization)} busy`,
  };
}

export function RunResultCard({ store, cardRef }: { store: EditorStore; cardRef?: Ref<HTMLDivElement> }): ReactElement | null {
  const state = useEditorState(store);
  const results = state.results[state.currentIndex];
  const status = resultsStatus(state, state.currentIndex);
  const running = state.run.status === 'running' || state.run.status === 'cancelling';
  if (results === undefined || results.status === 'none' || running) return null;
  const { result, snapshot } = results;
  const labelOf = (id: string): string => snapshot.stations.find((s) => s.id === id)?.label ?? id;
  const summary = summarizeResult(result, labelOf);
  return (
    <div className="run-result" role="group" aria-label="Result summary" ref={cardRef}>
      <p className="run-result-title">
        <strong>Result of this run</strong>
        {status === 'stale' ? <strong className="stale">{` ${STALE_LABEL}`}</strong> : null}
      </p>
      <dl>
        <div>
          <dt>Mean wait in line</dt>
          <dd>{summary.meanWait}</dd>
        </div>
        <div>
          <dt>Longest line</dt>
          <dd>{summary.longestLine}</dd>
        </div>
        <div>
          <dt>Busiest station</dt>
          <dd>{summary.busiest}</dd>
        </div>
      </dl>
      {summary.meanWaitNote === null ? null : <p className="muted">{summary.meanWaitNote}</p>}
      {result.completion === 'drain-capped' ? (
        <p className="muted">{`${result.unfinished.length} of ${result.metrics.admitted} attendees were unfinished at the drain cap; values marked * are from the attendees who finished.`}</p>
      ) : null}
      <p className="muted">{`Replication ${result.replication}, one example run. ${NOT_A_FORECAST}`}</p>
      <button type="button" onClick={() => openGameView(store, isReducedMotion(store.getState().prefs) ? 'auto' : 'smooth')}>Watch this run</button>
    </div>
  );
}
