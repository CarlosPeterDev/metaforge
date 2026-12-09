import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { analyze, type FileInfo } from '../core/registry';
import { emptyStage, redo as sRedo, resetAll, stageMany, stageSet, undo as sUndo, type StageState } from '../core/staging';
import { exportEdited, sha256Hex } from '../core/pipeline';
import { LIMITS, MetaForgeError, type StagedEdits, type StagedValue } from '../core/model';
import { BUILTIN_RECIPES, DEFAULT_SETTINGS, type HistoryEntry, type OpenFile, type Recipe, type Route, type Settings, type Stage } from './types';
import { idbAll, idbClear, idbDel, idbGet, idbSet } from './idb';

interface Ctx {
  route: Route; go: (r: Route) => void;
  file: OpenFile | null; stage: Stage | null; error: string | null;
  openFile: (f: File) => Promise<void>; closeFile: () => Promise<void>;
  stageState: StageState; setEdit: (id: string, v: StagedValue | undefined) => void; setMany: (p: StagedEdits) => void;
  undo: () => void; redo: () => void; resetEdits: () => void;
  exportCopy: () => Promise<void>; exportMsg: string | null;
  settings: Settings; updateSettings: (p: Partial<Settings>) => void;
  history: HistoryEntry[]; addHistory: (e: Omit<HistoryEntry, 'id' | 'at'>) => void; clearHistory: () => Promise<void>;
  recipes: Recipe[]; saveRecipe: (r: Recipe) => Promise<void>; deleteRecipe: (id: string) => Promise<void>;
  online: boolean; storageEstimate: { usage?: number; quota?: number; persisted?: boolean } | null;
  clearTempData: () => Promise<void>;
}
const C = createContext<Ctx | null>(null);
export const useApp = () => { const c = useContext(C); if (!c) throw new Error('outside provider'); return c; };

export function download(bytes: Uint8Array, name: string, type = 'application/octet-stream') {
  const url = URL.createObjectURL(new Blob([bytes as unknown as BlobPart], { type }));
  const a = document.createElement('a'); a.href = url; a.download = name; a.rel = 'noopener'; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}
export function editedName(name: string) { const i = name.lastIndexOf('.'); return i > 0 ? `${name.slice(0, i)}.metaforge${name.slice(i)}` : `${name}.metaforge`; }

export function AppProvider({ children }: { children: ReactNode }) {
  const [route, go] = useState<Route>('dashboard');
  const [file, setFile] = useState<OpenFile | null>(null);
  const [stage, setStage] = useState<Stage | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [stageState, setStageState] = useState<StageState>(emptyStage());
  const [exportMsg, setExportMsg] = useState<string | null>(null);
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const [custom, setCustom] = useState<Recipe[]>([]);
  const [online, setOnline] = useState(typeof navigator === 'undefined' ? true : navigator.onLine);
  const [storageEstimate, setEstimate] = useState<Ctx['storageEstimate']>(null);
  const settingsRef = useRef(settings); settingsRef.current = settings;

  const refreshEstimate = useCallback(async () => {
    try { const e = await navigator.storage?.estimate?.(); const persisted = await navigator.storage?.persisted?.(); setEstimate({ usage: e?.usage, quota: e?.quota, persisted }); } catch { setEstimate(null); }
  }, []);

  useEffect(() => {
    const on = () => setOnline(true), off = () => setOnline(false);
    window.addEventListener('online', on); window.addEventListener('offline', off);
    (async () => {
      try {
        const s = await idbGet<Settings>('settings', 'settings'); if (s) setSettings({ ...DEFAULT_SETTINGS, ...s });
        setHistory((await idbAll<HistoryEntry>('history')).sort((a, b) => b.at - a.at));
        setCustom(await idbAll<Recipe>('templates'));
      } catch { /* IndexedDB unavailable (private mode): app still works, nothing is persisted */ }
      void refreshEstimate();
    })();
    return () => { window.removeEventListener('online', on); window.removeEventListener('offline', off); };
  }, [refreshEstimate]);

  useEffect(() => {
    const r = document.documentElement;
    if (settings.theme === 'system') r.removeAttribute('data-theme'); else r.setAttribute('data-theme', settings.theme);
    if (settings.dir === 'auto') r.removeAttribute('dir'); else r.setAttribute('dir', settings.dir);
  }, [settings.theme, settings.dir]);

  const addHistory = useCallback((e: Omit<HistoryEntry, 'id' | 'at'>) => {
    const entry: HistoryEntry = { ...e, id: crypto.randomUUID(), at: Date.now() };
    setHistory(h => [entry, ...h].slice(0, 500));
    idbSet('history', entry.id, entry).catch(() => {});
  }, []);

  const closeFile = useCallback(async () => {
    setFile(null); setStageState(emptyStage()); setExportMsg(null); setError(null);
    try { await idbDel('workspace', 'current'); } catch { /* nothing stored */ }
    setStage('removed'); setTimeout(() => setStage(null), 2500); void refreshEstimate();
  }, [refreshEstimate]);

  const openFile = useCallback(async (f: File) => {
    setError(null); setExportMsg(null); setStage('selected');
    try {
      if (f.size > LIMITS.maxFileBytes) throw new MetaForgeError(`File is larger than the ${LIMITS.maxFileBytes / 1048576} MB safety limit.`, 'too-large');
      setStage('reading'); const bytes = new Uint8Array(await f.arrayBuffer());
      setStage('processing');
      const info: FileInfo = { name: f.name, size: f.size, type: f.type, lastModified: f.lastModified };
      const parsed = await analyze(bytes, info);
      setFile({ info, bytes, parsed }); setStageState(emptyStage());
      if (settingsRef.current.retainCopies) {
        try { await idbSet('workspace', 'current', { name: f.name, bytes, at: Date.now() }); setStage('temp-stored'); } catch { setStage('ready'); }
      } else setStage('ready');
      void refreshEstimate(); go('explorer');
    } catch (e) {
      setFile(null); setStage(null);
      setError(e instanceof Error ? e.message : 'Could not read this file.');
      addHistory({ fileName: f.name, action: 'Open file', ok: false, detail: e instanceof Error ? e.message : String(e) });
    }
  }, [addHistory, refreshEstimate]);

  const exportCopy = useCallback(async () => {
    if (!file) return; setExportMsg(null);
    try {
      const r = await exportEdited(file.bytes, file.info, file.parsed, stageState.edits);
      setStage('export-ready');
      const name = editedName(file.info.name);
      download(r.bytes, name);
      setStage('exported');
      setExportMsg(`Exported ${name}. Output reopened and verified. SHA-256 ${r.sha256.slice(0, 16)}…`);
      addHistory({ fileName: file.info.name, action: `Export edited copy (${Object.keys(stageState.edits).length} change(s))`, ok: true, detail: `Saved as ${name}; verified by reopening.`, originalSha256: r.originalSha256, outputSha256: r.sha256 });
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      setExportMsg(`Export failed: ${msg}`);
      addHistory({ fileName: file.info.name, action: 'Export edited copy', ok: false, detail: msg, originalSha256: await sha256Hex(file.bytes) });
    }
  }, [file, stageState.edits, addHistory]);

  const updateSettings = useCallback((p: Partial<Settings>) => {
    setSettings(s => { const n = { ...s, ...p }; idbSet('settings', 'settings', n).catch(() => {}); return n; });
    if (p.retainCopies === false) idbDel('workspace', 'current').catch(() => {});
  }, []);

  const clearTempData = useCallback(async () => { try { await idbClear('workspace'); } catch { /* ignore */ } void refreshEstimate(); }, [refreshEstimate]);
  const clearHistory = useCallback(async () => { setHistory([]); try { await idbClear('history'); } catch { /* ignore */ } }, []);
  const saveRecipe = useCallback(async (r: Recipe) => { setCustom(c => [...c.filter(x => x.id !== r.id), r]); try { await idbSet('templates', r.id, r); } catch { /* ignore */ } }, []);
  const deleteRecipe = useCallback(async (id: string) => { setCustom(c => c.filter(x => x.id !== id)); try { await idbDel('templates', id); } catch { /* ignore */ } }, []);

  const value = useMemo<Ctx>(() => ({
    route, go, file, stage, error, openFile, closeFile, stageState,
    setEdit: (id, v) => setStageState(s => stageSet(s, id, v)), setMany: p => setStageState(s => stageMany(s, p)),
    undo: () => setStageState(sUndo), redo: () => setStageState(sRedo), resetEdits: () => setStageState(resetAll),
    exportCopy, exportMsg, settings, updateSettings, history, addHistory, clearHistory,
    recipes: [...BUILTIN_RECIPES, ...custom], saveRecipe, deleteRecipe, online, storageEstimate, clearTempData,
  }), [route, file, stage, error, openFile, closeFile, stageState, exportCopy, exportMsg, settings, updateSettings, history, addHistory, clearHistory, custom, saveRecipe, deleteRecipe, online, storageEstimate, clearTempData]);
  return <C.Provider value={value}>{children}</C.Provider>;
}
