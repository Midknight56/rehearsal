// Layout panel: the keyboard and form equivalent of every floor plan action that is not a station move (requirement 3.7).
import { useMemo, useState, type ReactElement } from 'react';
import { parseWhole } from '../../imports/numbers';
import type { EditorStore } from '../state/store';
import { useEditorState } from '../state/useEditorState';
import { groupBlockedCells, rectLabel } from './blockedRects';
import { CommitInput, PairInput, attempt } from './fields';

const cellParse = (text: string): number | null => {
  const p = parseWhole(text);
  return p.ok && p.value >= 0 ? p.value : null;
};
const cellParseError = (name: 'x' | 'y', text: string): string => `${name} must be a whole number of 0 or more (got "${text.trim()}")`;

export function LayoutPanel({ store }: { store: EditorStore }): ReactElement {
  const { scenario } = useEditorState(store);
  const { layout } = scenario;
  const [x, setX] = useState('');
  const [y, setY] = useState('');
  const rects = useMemo(() => groupBlockedCells(layout.blockedCells), [layout.blockedCells]);
  const [addError, setAddError] = useState<string | null>(null);

  const resize = (axis: 'cols' | 'rows') => (text: string): string | null => {
    const p = parseWhole(text);
    if (!p.ok) return `must be a whole number from 1 to 80 (got "${text.trim()}")`;
    return attempt(store, { type: 'layout/resize', cols: axis === 'cols' ? p.value : layout.cols, rows: axis === 'rows' ? p.value : layout.rows });
  };

  const addCell = (): void => {
    const px = cellParse(x);
    const py = cellParse(y);
    if (px === null || py === null) return setAddError('Blocked cell x and y must be whole numbers of 0 or more.');
    if (layout.blockedCells.some((b) => b[0] === px && b[1] === py)) return setAddError(`Cell (${px}, ${py}) is already blocked.`);
    const text = attempt(store, { type: 'layout/toggle-blocked', cell: [px, py] });
    setAddError(text);
    if (text === null) {
      setX('');
      setY('');
    }
  };

  return (
    <div>
      <h2>Layout</h2>
      <p>
        <label>Columns <CommitInput label="Columns" value={String(layout.cols)} inputMode="numeric" width="4em" onCommit={resize('cols')} /></label>{' '}
        <label>Rows <CommitInput label="Rows" value={String(layout.rows)} inputMode="numeric" width="4em" onCommit={resize('rows')} /></label>
      </p>
      <p>
        Entrance (x, y){' '}
        <PairInput labelX="Entrance x" labelY="Entrance y" value={layout.entrance} parse={cellParse} parseError={cellParseError} onCommit={(cell) => attempt(store, { type: 'layout/set-entrance', cell })} />
      </p>
      <p>
        Exit (x, y){' '}
        <PairInput labelX="Exit x" labelY="Exit y" value={layout.exit} parse={cellParse} parseError={cellParseError} onCommit={(cell) => attempt(store, { type: 'layout/set-exit', cell })} />
      </p>
      <h3>Blocked cells</h3>
      <p className="muted column-note">Squares nobody can walk through, such as a wall or a stage. A line such as (16, 20) to (23, 23) means every square from column 16, row 20 to column 23, row 23. Type a column x and a row y below and activate Add cell to block one more.</p>
      <ul aria-label="Blocked cells">
        {rects.map((r) => {
          const label = rectLabel(r);
          return (
            <li key={`${r.x0},${r.y0},${r.x1},${r.y1}`}>
              {label}{' '}
              <button type="button" aria-label={`Remove ${label.replace(/, \d+ cells?$/, '')}`} onClick={() => attempt(store, r.cells.length === 1 ? { type: 'layout/toggle-blocked', cell: r.cells[0] as [number, number] } : { type: 'layout/unblock-cells', cells: r.cells })}>Remove</button>
            </li>
          );
        })}
      </ul>
      <p className="control-row">
        <label>
          x <input aria-label="Blocked cell x" placeholder="x" inputMode="numeric" value={x} style={{ width: '4em' }} onChange={(e) => setX(e.target.value)} />
        </label>
        <label>
          y <input aria-label="Blocked cell y" placeholder="y" inputMode="numeric" value={y} style={{ width: '4em' }} onChange={(e) => setY(e.target.value)} />
        </label>
        <button type="button" onClick={addCell}>Add cell</button>
        {addError === null ? null : <span className="field-error">{addError}</span>}
      </p>
    </div>
  );
}
