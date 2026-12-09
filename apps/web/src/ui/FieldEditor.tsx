import { useApp } from '../state/store';
import type { Field } from '../core/model';
import { effective } from '../core/staging';

/** Field-specific control. Edits go to the staged model only; the file is never touched here. */
export function FieldEditor({ field }: { field: Field }) {
  const { stageState, setEdit } = useApp();
  const cur = effective(field, stageState.edits);
  const dirty = field.id in stageState.edits;
  const id = `f-${field.id}`;
  const val = cur == null || typeof cur === 'object' ? '' : String(cur);
  const wrap = (control: React.ReactNode) => (
    <div className={`field${dirty ? ' dirty' : ''}`}>
      <label htmlFor={id}>{field.label}{dirty && <span className="chip chg">edited</span>}</label>
      {control}
      <div className="fieldfoot">
        {field.maxLength && field.kind !== 'number' && <span className="hint">{val.length}/{field.maxLength}</span>}
        {dirty && <button className="link" onClick={() => setEdit(field.id, undefined)}>Reset</button>}
        {!dirty && (cur !== null && cur !== '') && <button className="link" onClick={() => setEdit(field.id, null)}>Remove</button>}
      </div>
    </div>
  );
  if (field.kind === 'text') return wrap(<input id={id} value={val} maxLength={field.maxLength} onChange={e => setEdit(field.id, e.target.value === '' && field.value == null ? undefined : e.target.value)} />);
  if (field.kind === 'multiline') return wrap(<textarea id={id} rows={3} value={val} maxLength={field.maxLength} onChange={e => setEdit(field.id, e.target.value === '' && field.value == null ? undefined : e.target.value)} />);
  if (field.kind === 'datetime') return wrap(<input id={id} type="datetime-local" step={1} value={val} onChange={e => setEdit(field.id, e.target.value || null)} />);
  if (field.kind === 'select') return wrap(
    <select id={id} value={val} onChange={e => setEdit(field.id, e.target.value === '' ? null : Number(e.target.value))}>
      <option value="">(not set)</option>{field.options?.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
    </select>);
  if (field.kind === 'number') {
    const slider = field.id === 'gps.direction';
    return wrap(<div className="numrow">
      <input id={id} type="number" min={field.min} max={field.max} step={slider ? 0.01 : 1} value={val}
        aria-invalid={val !== '' && (Number(val) < (field.min ?? -Infinity) || Number(val) > (field.max ?? Infinity))}
        onChange={e => { if (e.target.value === '') setEdit(field.id, null); else { const n = Number(e.target.value); if (Number.isFinite(n)) setEdit(field.id, n); } }} />
      {slider && <input type="range" aria-label={`${field.label} slider`} min={0} max={359} value={val === '' ? 0 : Math.round(Number(val))} onChange={e => setEdit(field.id, Number(e.target.value))} />}
    </div>);
  }
  return null;
}
