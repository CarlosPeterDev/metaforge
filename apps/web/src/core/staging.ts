import type { Field, GpsValue, StagedEdits, StagedValue } from './model';

export interface StageState { edits: StagedEdits; past: StagedEdits[]; future: StagedEdits[] }
export const emptyStage = (): StageState => ({ edits: {}, past: [], future: [] });

const same = (a: StagedValue | undefined, b: StagedValue | undefined) => JSON.stringify(a) === JSON.stringify(b);

export function stageSet(s: StageState, id: string, v: StagedValue | undefined): StageState {
  if (same(s.edits[id], v)) return s;
  const edits = { ...s.edits };
  if (v === undefined) delete edits[id]; else edits[id] = v;
  return { edits, past: [...s.past.slice(-199), s.edits], future: [] };
}
export function stageMany(s: StageState, patch: StagedEdits): StageState {
  const edits = { ...s.edits, ...patch };
  if (same(edits as unknown as StagedValue, s.edits as unknown as StagedValue)) return s;
  return { edits, past: [...s.past.slice(-199), s.edits], future: [] };
}
export const undo = (s: StageState): StageState => s.past.length ? { edits: s.past[s.past.length - 1]!, past: s.past.slice(0, -1), future: [s.edits, ...s.future] } : s;
export const redo = (s: StageState): StageState => s.future.length ? { edits: s.future[0]!, past: [...s.past, s.edits], future: s.future.slice(1) } : s;
export const resetAll = (s: StageState): StageState => Object.keys(s.edits).length ? { edits: {}, past: [...s.past, s.edits], future: [] } : s;

export type DiffStatus = 'added' | 'removed' | 'changed' | 'unchanged';
export interface DiffRow { id: string; label: string; status: DiffStatus; before: string; after: string; gpsBefore?: GpsValue; gpsAfter?: GpsValue }

const display = (v: StagedValue | undefined): string => v == null ? '' : typeof v === 'object' ? `${v.lat.toFixed(6)}, ${v.lon.toFixed(6)}` : String(v);

/** Interprets a field's original value in staged-value space. */
export function originalValue(f: Field): StagedValue {
  if (f.kind === 'gps') {
    if (typeof f.value !== 'string') return null;
    const [la, lo] = f.value.split(',').map(Number);
    return la != null && lo != null ? { lat: la, lon: lo } : null;
  }
  return f.value;
}

export function effective(f: Field, edits: StagedEdits): StagedValue {
  return f.id in edits ? edits[f.id]! : originalValue(f);
}

export function buildDiff(fields: Field[], edits: StagedEdits): DiffRow[] {
  const rows: DiffRow[] = [];
  for (const f of fields) {
    const o = originalValue(f);
    const touched = f.id in edits;
    const n = touched ? edits[f.id]! : o;
    const empty = (v: StagedValue) => v === null || v === '';
    let status: DiffStatus = 'unchanged';
    if (touched && !same(o, n)) status = empty(o) && !empty(n) ? 'added' : !empty(o) && empty(n) ? 'removed' : 'changed';
    if (f.removableOnly && touched && n === null) status = 'removed';
    const before = f.removableOnly ? (o ? String(o) : '') : f.kind === 'gps' ? display(o) : f.original;
    rows.push({
      id: f.id, label: f.label, status, before,
      after: f.removableOnly ? (status === 'removed' ? '' : before) : display(n),
      gpsBefore: f.kind === 'gps' && o && typeof o === 'object' ? o : undefined,
      gpsAfter: f.kind === 'gps' && n && typeof n === 'object' ? n : undefined,
    });
  }
  return rows;
}
