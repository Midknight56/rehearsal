// The tab bar: Plan, Game view, Compare, Run sheet. A nav named Screens holding four buttons, aria-current="page" on the current
// one. On a desktop it sits in the top bar; at 640 px and below it is the 64 px bar at the bottom (src/ui/styles/app.css).
// The buttons call the same code as the buttons of each screen's toolbar (openCompare, openRunSheet), so the two cannot differ.
import { useEffect, type ReactElement } from 'react';
import { openCompare, openGameView, openPlan, setPlanSection, usePlanSection } from './navigation';
import { openRunSheet } from './print/PrintControls';
import type { EditorStore } from './state/store';
import { useEditorState } from './state/useEditorState';

/** On a phone #root is the scroll viewport above the bar (app.css), so window.scrollTo has nothing to scroll. While the bar exists, a call to it scrolls #root instead. */
function useWindowScrollToRoot(): void {
  useEffect(() => {
    const root = document.getElementById('root');
    if (root === null) return undefined;
    const original = window.scrollTo;
    window.scrollTo = ((a?: ScrollToOptions | number, b?: number): void => {
      if (getComputedStyle(root).overflowY !== 'auto') {
        (original as (x?: ScrollToOptions | number, y?: number) => void).call(window, a, b);
        return;
      }
      const top = typeof a === 'object' ? (a.top ?? 0) : (b ?? 0);
      const left = typeof a === 'object' ? (a.left ?? 0) : (a ?? 0);
      // The document itself cannot scroll, so a request at or past its end means the end of the page, which is the end of #root.
      const docEnd = document.documentElement.scrollHeight - window.innerHeight;
      root.scrollTo(left, top >= docEnd ? root.scrollHeight : top);
    }) as typeof window.scrollTo;
    return () => { window.scrollTo = original; };
  }, []);
}

type TabId = 'plan' | 'game' | 'compare' | 'sheet';

export function ScreenTabs({ store }: { store: EditorStore }): ReactElement {
  const { screen } = useEditorState(store);
  const section = usePlanSection();
  useWindowScrollToRoot();
  // Game view is a section of the Plan screen; any other screen is no longer at it.
  useEffect(() => {
    if (screen !== 'plan') setPlanSection('plan');
  }, [screen]);
  const current: TabId = screen === 'compare' ? 'compare' : screen === 'print' ? 'sheet' : section === 'game' ? 'game' : 'plan';
  const tabs: { id: TabId; label: string; open: () => void }[] = [
    { id: 'plan', label: 'Plan', open: () => openPlan(store) },
    { id: 'game', label: 'Game view', open: () => openGameView(store) },
    { id: 'compare', label: 'Compare', open: () => { if (screen !== 'compare') openCompare(store); } },
    { id: 'sheet', label: 'Run sheet', open: () => { if (screen !== 'print') openRunSheet(store); } },
  ];
  return (
    <nav aria-label="Screens" className="screen-tabs">
      {tabs.map((t) => (
        <button key={t.id} type="button" aria-current={current === t.id ? 'page' : undefined} onClick={t.open}>{t.label}</button>
      ))}
    </nav>
  );
}
