// Browser Back and Forward between the screens (Plan, Game view, Compare, Run sheet). Each change of screen pushes one history entry
// that holds only the name of the place, never the scenarios: the open scenarios and unsaved edits stay in the store, so going back
// shows the same state. The page's own first entry is marked, not duplicated, so Back from the first screen leaves the page as before.
// The address does not change. The landing screen has no entry of its own.
import { requestHeadingFocus } from './focus';
import { getPlanSection, openCompare, openGameView, openPlan, subscribePlanSection, type PlanSection } from './navigation';
import type { EditorStore } from './state/store';

type Place = { screen: 'plan' | 'compare' | 'print'; section: PlanSection };
const MARK = 'rehearsalPlace';

const placeOf = (store: EditorStore): Place | null => {
  const { screen } = store.getState();
  return screen === 'landing' ? null : { screen, section: screen === 'plan' ? getPlanSection() : 'plan' };
};
const samePlace = (a: Place | null, b: Place | null): boolean => a !== null && b !== null && a.screen === b.screen && a.section === b.section;
const entryOf = (place: Place): Record<string, Place> => ({ [MARK]: place });

function readPlace(state: unknown): Place | null {
  if (typeof state !== 'object' || state === null) return null;
  const place = (state as Record<string, unknown>)[MARK];
  if (typeof place !== 'object' || place === null) return null;
  const { screen, section } = place as Record<string, unknown>;
  if (screen !== 'plan' && screen !== 'compare' && screen !== 'print') return null;
  return { screen, section: section === 'game' ? 'game' : 'plan' };
}

/** Starts the history of the screens for one store; returns the function that stops it. */
export function installHistory(store: EditorStore): () => void {
  if (typeof window === 'undefined' || typeof window.history?.pushState !== 'function') return () => undefined;
  let current = placeOf(store);
  // While a Back or Forward is applied, the screen changes it causes are not new entries.
  let restoring = false;
  if (current !== null) window.history.replaceState({ ...(window.history.state as object | null), ...entryOf(current) }, '');

  const sync = (): void => {
    if (restoring) return;
    const next = placeOf(store);
    if (next === null || samePlace(next, current)) return;
    // The first screen after the landing screen takes over the page's own entry; every later change adds one.
    if (current === null) window.history.replaceState({ ...(window.history.state as object | null), ...entryOf(next) }, '');
    else window.history.pushState(entryOf(next), '');
    current = next;
  };

  const onPop = (event: PopStateEvent): void => {
    const target = readPlace(event.state);
    if (target === null) return;
    restoring = true;
    try {
      if (target.screen === 'compare') openCompare(store);
      else if (target.screen === 'print') {
        requestHeadingFocus();
        store.dispatch({ type: 'screen/set', screen: 'print' });
      } else if (target.section === 'game') openGameView(store);
      else openPlan(store);
    } finally {
      restoring = false;
    }
    current = placeOf(store);
  };

  const stopStore = store.subscribe(sync);
  const stopSection = subscribePlanSection(sync);
  window.addEventListener('popstate', onPop);
  return () => {
    stopStore();
    stopSection();
    window.removeEventListener('popstate', onPop);
  };
}