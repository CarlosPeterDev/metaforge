import { useState } from 'react';
import { AppProvider, useApp } from './state/store';
import { ROUTES } from './state/types';
import { About, Batch, Dashboard, Editor, Explorer, History, Privacy, SettingsView, Templates } from './ui/views';
import { Mark } from './ui/Logo';

function Shell() {
  const { route, go, online, file, stage } = useApp(); const [menu, setMenu] = useState(false);
  const view = { dashboard: <Dashboard />, explorer: <Explorer />, editor: <Editor />, privacy: <Privacy />, batch: <Batch />, templates: <Templates />, history: <History />, settings: <SettingsView />, about: <About /> }[route];
  return (
    <div className="shell">
      <a className="skip" href="#main">Skip to content</a>
      <header className="top">
        <button className="menubtn" aria-label="Menu" aria-expanded={menu} onClick={() => setMenu(m => !m)}>☰</button>
        <Mark size={28} /><b className="brand">MetaForge</b>
        <span className="spacer" />
        {file && <span className="pill" title={file.info.name}>{file.info.name}</span>}
        <span className={`pill ${online ? 'on' : 'off'}`} role="status">{online ? 'Online' : 'Offline — fully usable'}</span>
        <span className="pill local" title="Files never leave this device">Local · no upload</span>
      </header>
      <nav className={`nav${menu ? ' open' : ''}`} aria-label="Main">
        {ROUTES.map(r => <button key={r.id} className={route === r.id ? 'on' : ''} aria-current={route === r.id ? 'page' : undefined} onClick={() => { go(r.id); setMenu(false); }}><span aria-hidden>{r.icon}</span><span className="lbl">{r.label}</span></button>)}
      </nav>
      <main id="main" tabIndex={-1}>{view}{stage === 'removed' && <p className="hint" role="status">Removed from temporary workspace.</p>}</main>
    </div>
  );
}
export default function App() { return <AppProvider><Shell /></AppProvider>; }
