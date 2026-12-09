import { useMemo, useRef, useState } from 'react';
import { download, editedName, useApp } from '../state/store';
import { CATEGORIES, type Field } from '../core/model';
import { buildDiff, originalValue } from '../core/staging';
import { ADAPTERS, UNIMPLEMENTED, analyze } from '../core/registry';
import { exportEdited, sha256Hex } from '../core/pipeline';
import { PRIVACY_INFO, recipeEdits } from '../core/recipes';
import type { Recipe } from '../state/types';
import { CapBadge, NoFile, ProcessingBanner } from './Status';
import { FieldEditor } from './FieldEditor';
import { GpsEditor } from './GpsEditor';
import { Mark } from './Logo';

const fmtBytes = (n?: number) => n == null ? 'unknown' : n > 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.round(n / 1024)} KB`;

export function Dashboard() {
  const { openFile, error, history, online, storageEstimate, settings } = useApp();
  const input = useRef<HTMLInputElement>(null); const [over, setOver] = useState(false);
  return (
    <div className="stack">
      <section className={`drop${over ? ' over' : ''}`} onDragOver={e => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)}
        onDrop={e => { e.preventDefault(); setOver(false); const f = e.dataTransfer.files[0]; if (f) void openFile(f); }}>
        <h2>Open a file</h2>
        <p>Drop a file here or choose one. It is read in this browser and never uploaded.</p>
        <input ref={input} type="file" hidden onChange={e => { const f = e.target.files?.[0]; if (f) void openFile(f); e.target.value = ''; }} />
        <button className="primary" onClick={() => input.current?.click()}>Choose file…</button>
        {error && <p className="note err" role="alert">{error}</p>}
      </section>
      <ProcessingBanner />
      <section className="grid2">
        <div className="card"><h3>Privacy overview</h3><ul className="plain">
          <li>No accounts, analytics, telemetry or remote AI.</li><li>All app assets are bundled; no CDN is used.</li>
          <li>Google Maps opens only after you confirm, and only with the coordinates you choose.</li>
          <li>Metadata removal reduces exposure; it does not guarantee anonymity.</li></ul></div>
        <div className="card"><h3>Platform capabilities (this browser)</h3><ul className="plain">
          <li>Status: {online ? 'online' : 'offline'}</li>
          <li>Service worker: {'serviceWorker' in navigator ? 'available' : 'unavailable'}</li>
          <li>Storage: {storageEstimate?.quota ? `${fmtBytes(storageEstimate.usage)} used of ${fmtBytes(storageEstimate.quota)}` : 'estimate unavailable'}</li>
          <li>Persistent storage granted: {storageEstimate?.persisted == null ? 'unknown' : storageEstimate.persisted ? 'yes' : 'no'}</li>
          <li>Working copies retained: {settings.retainCopies ? 'yes (setting on)' : 'no (default)'}</li>
          <li>Overwrite original: not available in the web version; export a copy.</li></ul></div>
      </section>
      <section className="card"><h3>Supported formats</h3><SupportTable /></section>
      <section className="card"><h3>Recent operations</h3>
        {history.length === 0 ? <p className="hint">Nothing yet. Operations you perform appear here and stay on this device.</p> :
          <ul className="plain">{history.slice(0, 5).map(h => <li key={h.id}>{h.ok ? '✓' : '✗'} {h.action} — {h.fileName} <span className="hint">{new Date(h.at).toLocaleString()}</span></li>)}</ul>}
      </section>
    </div>
  );
}

export function SupportTable() {
  return (
    <div className="tablewrap"><table><thead><tr><th>Format</th><th>Capability</th><th>Notes</th></tr></thead><tbody>
      {ADAPTERS.map(a => <tr key={a.id}><td>{a.label}</td><td><CapBadge cap={a.capability} /></td><td>{a.limitations.join(' ')}</td></tr>)}
      {UNIMPLEMENTED.map(u => <tr key={u.name}><td>{u.name}</td><td><CapBadge cap={u.capability} /></td><td>{u.note}</td></tr>)}
    </tbody></table></div>
  );
}

export function Explorer() {
  const { file, go } = useApp(); const [q, setQ] = useState(''); const [cat, setCat] = useState('all'); const [onlyEditable, setOnlyEditable] = useState(false); const [copied, setCopied] = useState('');
  const fields = file?.parsed.fields ?? [];
  const visible = useMemo(() => fields.filter(f => (cat === 'all' || f.category === cat) && (!onlyEditable || f.editable) && (f.original !== '' || f.removableOnly || f.editable) && (`${f.label} ${f.original}`.toLowerCase().includes(q.toLowerCase()))), [fields, q, cat, onlyEditable]);
  if (!file) return <NoFile />;
  const report = () => {
    const lines = [`MetaForge report for ${file.info.name}`, `Format: ${file.parsed.format} (${file.parsed.capability})`, '', ...visible.map(f => `[${f.category}] ${f.label}: ${f.original || '(empty)'}${f.editable ? ' [editable]' : ''}`)];
    download(new TextEncoder().encode(lines.join('\n')), `${file.info.name}.metadata.txt`, 'text/plain');
  };
  return (
    <div className="stack">
      <ProcessingBanner />
      <div className="card"><h2>{file.info.name}</h2>
        <p>{file.parsed.format} · <CapBadge cap={file.parsed.capability} /> · {fmtBytes(file.info.size)}</p>
        {file.parsed.notes.map((n, i) => <p key={i} className="note">{n}</p>)}
        <div className="toolbar">
          <input type="search" placeholder="Search metadata…" aria-label="Search metadata" value={q} onChange={e => setQ(e.target.value)} />
          <select aria-label="Category" value={cat} onChange={e => setCat(e.target.value)}><option value="all">All categories</option>{CATEGORIES.map(c => <option key={c.id} value={c.id}>{c.label}</option>)}</select>
          <label className="inline"><input type="checkbox" checked={onlyEditable} onChange={e => setOnlyEditable(e.target.checked)} /> Editable only</label>
          <button onClick={report}>Export report</button><button className="primary" onClick={() => go('editor')}>Edit…</button>
        </div></div>
      {CATEGORIES.map(c => { const rows = visible.filter(f => f.category === c.id); if (!rows.length) return null; return (
        <section key={c.id} className="card"><h3>{c.label}</h3><dl className="meta">
          {rows.map(f => <div key={f.id} className="metarow"><dt>{f.label} {f.editable ? <span className="chip ok">editable</span> : f.removableOnly ? <span className="chip mid">removable</span> : <span className="chip">read-only</span>} {f.unknown && <span className="chip bad">unknown</span>}</dt>
            <dd>{f.kind === 'gps' && f.original ? <GpsPreview f={f} /> : <span className="val">{f.original || '—'}</span>}
              {f.original && <button className="link" onClick={() => { void navigator.clipboard?.writeText(f.original); setCopied(f.id); setTimeout(() => setCopied(''), 1200); }}>{copied === f.id ? 'Copied' : 'Copy'}</button>}
              {!f.editable && f.readOnlyReason && <span className="hint"> {f.readOnlyReason}</span>}</dd></div>)}
        </dl></section>); })}
    </div>
  );
}
function GpsPreview({ f }: { f: Field }) { const { go } = useApp(); return <span className="val">{f.original} <button className="link" onClick={() => go('editor')}>Show on grid</button></span>; }

export function Editor() {
  const { file, stageState, undo, redo, resetEdits, exportCopy, exportMsg, go } = useApp();
  const [busy, setBusy] = useState(false); const [showAll, setShowAll] = useState(false);
  if (!file) return <NoFile />;
  const writable = file.parsed.capability === 'Read + Write';
  const fields = file.parsed.fields;
  const edits = stageState.edits; const n = Object.keys(edits).length;
  const diff = buildDiff(fields, edits); const changed = diff.filter(d => d.status !== 'unchanged');
  const editable = fields.filter(f => f.editable && f.kind !== 'gps');
  const gps = fields.find(f => f.kind === 'gps');
  return (
    <div className="stack">
      <ProcessingBanner />
      <div className="card"><h2>Edit {file.info.name}</h2>
        {!writable && <p className="note warn">{file.parsed.format} is <b>{file.parsed.capability.toLowerCase()}</b> in MetaForge, so editing is disabled. Nothing here can be written safely.</p>}
        {file.parsed.notes.map((x, i) => <p key={i} className="note">{x}</p>)}
        <div className="actions sticky">
          <button disabled={!stageState.past.length} onClick={undo}>Undo</button><button disabled={!stageState.future.length} onClick={redo}>Redo</button>
          <button disabled={!n} onClick={resetEdits}>Discard all edits</button>
          <button className="primary" disabled={!writable || !n || busy} onClick={async () => { setBusy(true); await exportCopy(); setBusy(false); }}>Export edited copy ({n})</button>
        </div>
        {exportMsg && <p className={`note ${exportMsg.startsWith('Export failed') ? 'err' : 'okmsg'}`} role="status">{exportMsg}</p>}
        <p className="hint">The original file is never modified. Overwriting the original is not available in the web version because the browser cannot guarantee a safe, backed-up replacement.</p>
      </div>
      {writable && gps && <GpsEditor field={gps} />}
      {writable && <section className="card"><h3>Fields</h3><div className="fieldgrid">{editable.map(f => <FieldEditor key={f.id} field={f} />)}</div></section>}
      <section className="card"><h3>Visual diff {n ? `(${changed.length} change${changed.length === 1 ? '' : 's'})` : ''}</h3>
        {changed.length === 0 ? <p className="hint">No staged changes. Edit a field to preview exactly what will be written.</p> : null}
        <div className="tablewrap"><table className="diff"><thead><tr><th>Field</th><th>Status</th><th>Original</th><th>Modified</th></tr></thead><tbody>
          {(showAll ? diff : changed).map(r => <tr key={r.id} className={`d-${r.status}`}><td>{r.label}</td><td><span className={`chip st-${r.status}`}>{r.status}</span></td><td>{r.before || '—'}</td><td>{r.after || '—'}</td></tr>)}
        </tbody></table></div>
        <label className="inline"><input type="checkbox" checked={showAll} onChange={e => setShowAll(e.target.checked)} /> Show unchanged fields too</label>
        {diff.some(d => d.status !== 'unchanged' && d.gpsBefore && d.gpsAfter && JSON.stringify(d.gpsBefore) !== JSON.stringify(d.gpsAfter)) && <p className="hint">The position change is drawn on the location grid above (hollow marker = original, filled = proposed).</p>}
      </section>
      <button className="link" onClick={() => go('privacy')}>Open Privacy Inspector</button>
    </div>
  );
}

export function Privacy() {
  const { file, setMany, go, stageState } = useApp(); const [sel, setSel] = useState<string[]>([]);
  if (!file) return <NoFile />;
  const writable = file.parsed.capability === 'Read + Write';
  const found = file.parsed.fields.filter(f => f.privacy && (f.value !== null && f.value !== '' || f.removableOnly));
  const kinds = [...new Set(found.map(f => f.privacy!))];
  const toggle = (k: string) => setSel(s => s.includes(k) ? s.filter(x => x !== k) : [...s, k]);
  const apply = () => { const { edits } = recipeEdits(file.parsed.fields, { removePrivacy: sel, set: {} }, writable); setMany(edits); go('editor'); };
  return (
    <div className="stack"><div className="card"><h2>Privacy Inspector</h2>
      <p>Detected in <b>{file.info.name}</b>. Nothing is removed until you stage it and export a copy.</p>
      {kinds.length === 0 && <p className="note okmsg">No privacy-relevant metadata was detected in the fields MetaForge can read. The format may hold data it cannot inspect.</p>}
      {kinds.map(k => { const items = found.filter(f => f.privacy === k); const removable = items.filter(f => writable && (f.editable || f.removableOnly)); return (
        <div key={k} className="privgroup"><label className="inline"><input type="checkbox" disabled={!removable.length} checked={sel.includes(k)} onChange={() => toggle(k)} /> <b>{PRIVACY_INFO[k]?.label ?? k}</b> ({items.length})</label>
          <ul className="plain">{items.map(f => <li key={f.id}>{f.label}: <span className="val">{f.original || 'present'}</span>{!(writable && (f.editable || f.removableOnly)) && <span className="chip bad">cannot remove in this format</span>}{f.id in stageState.edits && <span className="chip chg">removal staged</span>}</li>)}</ul>
          <p className="hint"><b>If removed:</b> {PRIVACY_INFO[k]?.consequence}</p></div>); })}
      <p className="note">Removing metadata does not guarantee anonymity. Content of the file itself (faces, text, landmarks), file names and your system timestamps can still identify you.</p>
      <div className="actions"><button className="primary" disabled={!sel.length} onClick={apply}>Stage removal of selected ({sel.length})</button></div>
    </div></div>
  );
}

type BatchState = { name: string; status: 'queued' | 'working' | 'done' | 'failed' | 'skipped' | 'cancelled'; msg: string };
export function Batch() {
  const { recipes, addHistory } = useApp();
  const [files, setFiles] = useState<File[]>([]); const [rid, setRid] = useState('b-gps'); const [rows, setRows] = useState<BatchState[]>([]); const [running, setRunning] = useState(false);
  const cancel = useRef(false); const input = useRef<HTMLInputElement>(null);
  const recipe = recipes.find(r => r.id === rid)!;
  const upd = (i: number, p: Partial<BatchState>) => setRows(r => r.map((x, j) => j === i ? { ...x, ...p } : x));
  const run = async () => {
    cancel.current = false; setRunning(true); setRows(files.map(f => ({ name: f.name, status: 'queued', msg: '' })));
    for (let i = 0; i < files.length; i++) {
      const f = files[i]!;
      if (cancel.current) { upd(i, { status: 'cancelled', msg: 'Cancelled' }); continue; }
      upd(i, { status: 'working', msg: 'Processing locally…' });
      try {
        const bytes = new Uint8Array(await f.arrayBuffer()); const info = { name: f.name, size: f.size, type: f.type, lastModified: f.lastModified };
        const parsed = await analyze(bytes, info);
        if (parsed.capability !== 'Read + Write') { upd(i, { status: 'skipped', msg: `${parsed.format} is ${parsed.capability.toLowerCase()}; not modified.` }); continue; }
        const { edits, skipped } = recipeEdits(parsed.fields, recipe, true);
        if (!Object.keys(edits).length) { upd(i, { status: 'skipped', msg: 'Nothing to change.' }); continue; }
        const r = await exportEdited(bytes, info, parsed, edits);
        download(r.bytes, editedName(f.name));
        addHistory({ fileName: f.name, action: `Batch: ${recipe.name}`, ok: true, detail: `${Object.keys(edits).length} change(s), verified${skipped.length ? `; skipped: ${skipped.join(', ')}` : ''}`, originalSha256: r.originalSha256, outputSha256: r.sha256 });
        upd(i, { status: 'done', msg: `${Object.keys(edits).length} change(s), verified.` });
      } catch (e) { const m = e instanceof Error ? e.message : String(e); upd(i, { status: 'failed', msg: m }); addHistory({ fileName: f.name, action: `Batch: ${recipe.name}`, ok: false, detail: m }); }
      await new Promise(r => setTimeout(r, 0));
    }
    setRunning(false);
  };
  const done = rows.filter(r => !['queued', 'working'].includes(r.status)).length;
  const exportReport = () => download(new TextEncoder().encode(['file,status,message', ...rows.map(r => `"${r.name.replace(/"/g, '""')}",${r.status},"${r.msg.replace(/"/g, '""')}"`)].join('\n')), 'metaforge-batch-report.csv', 'text/csv');
  return (
    <div className="stack"><div className="card"><h2>Batch Processor</h2>
      <p>Applies a recipe to many files locally. Each file is verified by reopening the output, and each result downloads as a separate edited copy (your browser may ask to allow multiple downloads).</p>
      <input ref={input} type="file" multiple hidden onChange={e => { setFiles([...(e.target.files ?? [])]); setRows([]); e.target.value = ''; }} />
      <div className="toolbar"><button onClick={() => input.current?.click()}>Choose files… ({files.length})</button>
        <select aria-label="Recipe" value={rid} onChange={e => setRid(e.target.value)}>{recipes.map(r => <option key={r.id} value={r.id}>{r.name}</option>)}</select>
        <button className="primary" disabled={!files.length || running} onClick={run}>Run</button><button disabled={!running} onClick={() => { cancel.current = true; }}>Cancel</button>
        <button disabled={!rows.length || running} onClick={exportReport}>Export report</button></div>
      {rows.length > 0 && <><progress max={rows.length} value={done} aria-label="Batch progress" /> <span className="hint">{done}/{rows.length}</span></>}
      <div className="tablewrap"><table><thead><tr><th>File</th><th>Status</th><th>Details</th></tr></thead><tbody>
        {(rows.length ? rows : files.map(f => ({ name: f.name, status: 'queued', msg: '' }))).map((r, i) => <tr key={i}><td>{r.name}</td><td><span className={`chip st-${r.status}`}>{r.status}</span></td><td>{r.msg}</td></tr>)}</tbody></table></div>
    </div></div>
  );
}

export function Templates() {
  const { recipes, saveRecipe, deleteRecipe, file, setMany, go } = useApp();
  const [name, setName] = useState(''); const [rm, setRm] = useState<string[]>([]); const [copyright, setCopyright] = useState('');
  const save = () => { if (!name.trim()) return; const set: Recipe['set'] = copyright.trim() ? { 'exif.Copyright': copyright.trim() } : {}; void saveRecipe({ id: crypto.randomUUID(), name: name.trim(), removePrivacy: rm, set }); setName(''); setRm([]); setCopyright(''); };
  const apply = (r: Recipe) => { if (!file) return; const { edits } = recipeEdits(file.parsed.fields, r, file.parsed.capability === 'Read + Write'); setMany(edits); go('editor'); };
  return (
    <div className="stack"><div className="card"><h2>Templates and recipes</h2><p>Recipes are stored only on this device (IndexedDB). Applying one stages changes for review; nothing is written until you export.</p>
      <ul className="plain">{recipes.map(r => <li key={r.id}><b>{r.name}</b> {r.builtin && <span className="chip">built-in</span>}<span className="hint"> removes: {r.removePrivacy.join(', ') || 'nothing'}{Object.keys(r.set).length ? `; sets: ${Object.keys(r.set).join(', ')}` : ''}</span>
        <div className="actions"><button disabled={!file} onClick={() => apply(r)}>Apply to open file</button>{!r.builtin && <button onClick={() => void deleteRecipe(r.id)}>Delete</button>}</div></li>)}</ul></div>
      <div className="card"><h3>Create recipe</h3>
        <label>Name<input value={name} onChange={e => setName(e.target.value)} maxLength={80} /></label>
        <fieldset><legend>Remove</legend>{Object.entries(PRIVACY_INFO).filter(([k]) => k !== 'filesystem').map(([k, v]) => <label key={k} className="inline"><input type="checkbox" checked={rm.includes(k)} onChange={() => setRm(s => s.includes(k) ? s.filter(x => x !== k) : [...s, k])} /> {v.label}</label>)}</fieldset>
        <label>Set copyright (optional)<input value={copyright} onChange={e => setCopyright(e.target.value)} maxLength={500} /></label>
        <div className="actions"><button className="primary" disabled={!name.trim()} onClick={save}>Save recipe</button></div></div></div>
  );
}

export function History() {
  const { history, clearHistory } = useApp();
  return (
    <div className="stack"><div className="card"><h2>History</h2>
      <p className="hint">Stored only on this device. Contains file names and hashes, never file contents. Backup restoration applies to overwrite operations, which the web version does not offer.</p>
      <div className="actions"><button disabled={!history.length} onClick={() => void clearHistory()}>Clear history</button></div>
      {history.length === 0 ? <p>No operations yet.</p> : <div className="tablewrap"><table><thead><tr><th>When</th><th>Action</th><th>File</th><th>Result</th></tr></thead><tbody>
        {history.map(h => <tr key={h.id}><td>{new Date(h.at).toLocaleString()}</td><td>{h.action}</td><td>{h.fileName}</td><td>{h.ok ? '✓' : '✗'} {h.detail}{h.outputSha256 && <div className="hint">SHA-256 out {h.outputSha256.slice(0, 16)}…</div>}</td></tr>)}</tbody></table></div>}
    </div></div>
  );
}

export function SettingsView() {
  const { settings, updateSettings, storageEstimate, clearTempData, clearHistory, online, file } = useApp();
  return (
    <div className="stack"><div className="card"><h2>Settings</h2>
      <label>Theme<select value={settings.theme} onChange={e => updateSettings({ theme: e.target.value as typeof settings.theme })}><option value="system">Match system</option><option value="light">Light</option><option value="dark">Dark</option></select></label>
      <label>Text direction<select value={settings.dir} onChange={e => updateSettings({ dir: e.target.value as typeof settings.dir })}><option value="auto">Automatic</option><option value="ltr">Left to right</option><option value="rtl">Right to left</option></select></label>
      <label className="inline"><input type="checkbox" checked={settings.retainCopies} onChange={e => updateSettings({ retainCopies: e.target.checked })} /> Keep a temporary working copy of the open file in this browser (IndexedDB)</label>
      <p className="hint">Off by default. When off, files exist in memory only and vanish when the page closes. When on, the copy persists until you close the file or press delete below.</p></div>
      <div className="card"><h3>Browser storage</h3><ul className="plain"><li>Used: {fmtBytes(storageEstimate?.usage)} of {fmtBytes(storageEstimate?.quota)}</li><li>Persistent storage: {storageEstimate?.persisted == null ? 'unknown' : storageEstimate.persisted ? 'granted' : 'not granted (the browser may clear data under pressure)'}</li><li>Connection: {online ? 'online' : 'offline'}</li><li>Open file in memory: {file ? file.info.name : 'none'}</li></ul>
        <div className="actions"><button onClick={() => void clearTempData()}>Delete temporary working copies</button><button onClick={() => void clearHistory()}>Delete history</button></div></div></div>
  );
}

export function About() {
  return (
    <div className="stack"><div className="card about"><Mark size={72} /><h2>MetaForge</h2><p>Version {__APP_VERSION__} (pre-release)</p>
      <p>A cross-platform, offline-first metadata editor and privacy inspector. Your files stay on your device.</p>
      <ul className="plain"><li>No accounts, uploads, telemetry, analytics or remote AI.</li><li>Open source under the MIT license.</li><li>Export Edited Copy is the default and, on the web, the only write mode.</li></ul>
      <p className="hint">Formats marked read-only or unsupported are listed on the Dashboard. See FORMAT_SUPPORT.md in the repository for evidence and limits.</p></div>
      <div className="card"><h3>Supported formats</h3><SupportTable /></div></div>
  );
}
export { sha256Hex, originalValue };
