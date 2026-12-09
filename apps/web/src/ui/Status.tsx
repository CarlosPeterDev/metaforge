import { useApp } from '../state/store';
import { STAGE_LABEL } from '../state/types';

export function ProcessingBanner() {
  const { file, stage, settings, online } = useApp();
  return (
    <aside className="banner" aria-label="Privacy and processing status">
      <strong>Local processing — Browser</strong>
      <ul>
        <li>Your file is processed on this device. <b>No upload is taking place</b>; choosing a file in the browser does not send it anywhere.</li>
        <li>{file ? (settings.retainCopies ? 'A temporary working copy is stored in this browser (IndexedDB) because you turned that setting on.' : 'The file is held in browser memory only. Closing or reloading the page discards it.') : 'No file is open.'}</li>
        <li>Network: {online ? 'online' : 'offline'}. MetaForge makes no network requests while inspecting or editing.</li>
      </ul>
      {stage && <p className="stage" role="status">Status: {STAGE_LABEL[stage]}</p>}
    </aside>
  );
}

export function NoFile() {
  const { go } = useApp();
  return <div className="card"><p>No file is open yet.</p><button className="primary" onClick={() => go('dashboard')}>Open a file</button></div>;
}

export function CapBadge({ cap }: { cap: string }) {
  const cls = cap === 'Read + Write' ? 'ok' : cap === 'Read only' || cap === 'Limited' ? 'mid' : 'bad';
  return <span className={`chip ${cls}`}>{cap}</span>;
}
