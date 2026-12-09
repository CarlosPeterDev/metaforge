import { useMemo, useRef, useState } from 'react';
import { useApp } from '../state/store';
import { formatCoord, googleMapsUrl, haversineKm, parseDecimal, toDms, validateCoords } from '../core/gps';
import type { Field, GpsValue } from '../core/model';
import { effective, originalValue } from '../core/staging';

const SPANS = [{ id: 'world', label: 'World', lat: 180 }, { id: 'region', label: 'Region', lat: 10 }, { id: 'city', label: 'City', lat: 0.5 }, { id: 'street', label: 'Street', lat: 0.02 }];
const W = 360, H = 220;

/** Offline coordinate canvas. It is NOT a map: no tiles are bundled, and none are fetched. */
export function GpsEditor({ field }: { field: Field }) {
  const { stageState, setEdit, online } = useApp();
  const orig = originalValue(field) as GpsValue | null;
  const eff = effective(field, stageState.edits);
  const cur = eff && typeof eff === 'object' ? eff : null;
  const [span, setSpan] = useState('region');
  const [latTxt, setLatTxt] = useState<string | null>(null);
  const [lonTxt, setLonTxt] = useState<string | null>(null);
  const [confirm, setConfirm] = useState(false);
  const [copied, setCopied] = useState(false);
  const dragging = useRef(false);
  const svg = useRef<SVGSVGElement>(null);
  const center: GpsValue = cur ?? orig ?? { lat: 0, lon: 0 };
  const spanLat = SPANS.find(s => s.id === span)!.lat;
  const spanLon = span === 'world' ? 360 : spanLat * (W / H);
  const view = useMemo(() => {
    const lat0 = span === 'world' ? 0 : center.lat, lon0 = span === 'world' ? 0 : center.lon;
    return { lat0, lon0 };
  }, [span, center.lat, center.lon]);
  const toXY = (g: GpsValue) => ({ x: W / 2 + ((g.lon - view.lon0) / spanLon) * W, y: H / 2 - ((g.lat - view.lat0) / spanLat) * H });
  const fromXY = (x: number, y: number): GpsValue => ({ lon: view.lon0 + ((x - W / 2) / W) * spanLon, lat: view.lat0 - ((y - H / 2) / H) * spanLat });

  const commit = (g: GpsValue) => {
    const lat = Math.max(-90, Math.min(90, +g.lat.toFixed(6))); let lon = +g.lon.toFixed(6);
    lon = ((lon + 180) % 360 + 360) % 360 - 180;
    setEdit(field.id, { lat, lon }); setLatTxt(null); setLonTxt(null);
  };
  const pointer = (e: React.PointerEvent) => {
    const r = svg.current!.getBoundingClientRect();
    commit(fromXY(((e.clientX - r.left) / r.width) * W, ((e.clientY - r.top) / r.height) * H));
  };
  const latStr = latTxt ?? (cur ? formatCoord(cur.lat) : ''), lonStr = lonTxt ?? (cur ? formatCoord(cur.lon) : '');
  const latN = parseDecimal(latStr), lonN = parseDecimal(lonStr);
  const check = latN == null || lonN == null ? { ok: false, error: 'Enter both latitude and longitude as decimal numbers.' } : validateCoords(latN, lonN);
  const grid = useMemo(() => {
    const step = spanLat >= 100 ? 30 : spanLat >= 8 ? 2 : spanLat >= 0.3 ? 0.1 : 0.005;
    const lines: { x1: number; y1: number; x2: number; y2: number; k: string }[] = [];
    const latMin = view.lat0 - spanLat / 2, latMax = view.lat0 + spanLat / 2, lonMin = view.lon0 - spanLon / 2, lonMax = view.lon0 + spanLon / 2;
    for (let la = Math.ceil(latMin / step) * step; la <= latMax; la += step) { const y = H / 2 - ((la - view.lat0) / spanLat) * H; lines.push({ x1: 0, y1: y, x2: W, y2: y, k: `a${la.toFixed(4)}` }); }
    for (let lo = Math.ceil(lonMin / step) * step; lo <= lonMax; lo += step) { const x = W / 2 + ((lo - view.lon0) / spanLon) * W; lines.push({ x1: x, y1: 0, x2: x, y2: H, k: `o${lo.toFixed(4)}` }); }
    return lines.slice(0, 200);
  }, [view, spanLat, spanLon]);
  const changed = JSON.stringify(cur) !== JSON.stringify(orig);
  const open = () => { if (cur) window.open(googleMapsUrl(cur), '_blank', 'noopener,noreferrer'); setConfirm(false); };

  return (
    <section className="card" aria-labelledby="gps-h">
      <h3 id="gps-h">Location</h3>
      {!orig && !cur && <p className="note warn">This file has no GPS metadata. Click the grid or type coordinates to add a location.</p>}
      <div className="seg" role="group" aria-label="Zoom level">
        {SPANS.map(s => <button key={s.id} className={span === s.id ? 'on' : ''} aria-pressed={span === s.id} onClick={() => setSpan(s.id)}>{s.label}</button>)}
      </div>
      <svg ref={svg} className="gpscanvas" viewBox={`0 0 ${W} ${H}`} role="application" tabIndex={0}
        aria-label={`Offline coordinate grid. Marker at ${cur ? `${formatCoord(cur.lat, 4)}, ${formatCoord(cur.lon, 4)}` : 'no position'}. Use arrow keys to nudge.`}
        onPointerDown={e => { dragging.current = true; (e.target as Element).setPointerCapture?.(e.pointerId); pointer(e); }}
        onPointerMove={e => { if (dragging.current) pointer(e); }} onPointerUp={() => { dragging.current = false; }}
        onKeyDown={e => {
          if (!cur) return; const st = spanLat / 40;
          const d: Record<string, [number, number]> = { ArrowUp: [st, 0], ArrowDown: [-st, 0], ArrowLeft: [0, -st], ArrowRight: [0, st] };
          const m = d[e.key]; if (m) { e.preventDefault(); commit({ ...cur, lat: cur.lat + m[0], lon: cur.lon + m[1] }); }
        }}>
        <rect width={W} height={H} className="gpsbg" />
        {grid.map(l => <line key={l.k} x1={l.x1} y1={l.y1} x2={l.x2} y2={l.y2} className="gridline" />)}
        <line x1="0" x2={W} y1={toXY({ lat: 0, lon: 0 }).y} y2={toXY({ lat: 0, lon: 0 }).y} className="gridaxis" />
        <line y1="0" y2={H} x1={toXY({ lat: 0, lon: 0 }).x} x2={toXY({ lat: 0, lon: 0 }).x} className="gridaxis" />
        {orig && changed && cur && <line x1={toXY(orig).x} y1={toXY(orig).y} x2={toXY(cur).x} y2={toXY(cur).y} className="moveline" />}
        {orig && <circle cx={toXY(orig).x} cy={toXY(orig).y} r="7" className="mk-orig"><title>Original position</title></circle>}
        {cur && <g transform={`translate(${toXY(cur).x} ${toXY(cur).y})`}><circle r="9" className="mk-new" /><circle r="3" className="mk-dot" /><title>Proposed position</title></g>}
      </svg>
      <p className="hint">Offline coordinate grid, not a map. No map tiles are bundled or loaded. Click or drag to set the position; arrow keys nudge it.{!online && ' You are offline; editing works fully.'}</p>
      <div className="row2">
        <label>Latitude (−90…90)<input inputMode="decimal" aria-invalid={!check.ok} value={latStr} onChange={e => setLatTxt(e.target.value)} onBlur={() => { if (check.ok && latN != null && lonN != null) commit({ lat: latN, lon: lonN }); }} /></label>
        <label>Longitude (−180…180)<input inputMode="decimal" aria-invalid={!check.ok} value={lonStr} onChange={e => setLonTxt(e.target.value)} onBlur={() => { if (check.ok && latN != null && lonN != null) commit({ lat: latN, lon: lonN }); }} /></label>
      </div>
      {(latTxt !== null || lonTxt !== null) && !check.ok && <p className="note err" role="alert">{check.error}</p>}
      {latTxt === null && lonTxt === null && cur && <p className="hint">{toDms(cur.lat, 'lat')} · {toDms(cur.lon, 'lon')}</p>}
      {orig && cur && changed && <p className="hint">Original: {formatCoord(orig.lat)}, {formatCoord(orig.lon)} → Proposed: {formatCoord(cur.lat)}, {formatCoord(cur.lon)} (moved {haversineKm(orig, cur).toFixed(3)} km)</p>}
      <div className="actions">
        <button disabled={!changed} onClick={() => setEdit(field.id, undefined)}>Reset to original</button>
        <button disabled={!cur} onClick={() => { void navigator.clipboard?.writeText(cur ? `${formatCoord(cur.lat)}, ${formatCoord(cur.lon)}` : '').then(() => { setCopied(true); setTimeout(() => setCopied(false), 1500); }); }}>{copied ? 'Copied' : 'Copy coordinates'}</button>
        <button disabled={!cur} onClick={() => setConfirm(true)}>Open in Google Maps…</button>
      </div>
      {confirm && cur && (
        <div className="dialog" role="alertdialog" aria-modal="true" aria-labelledby="gm-h">
          <h4 id="gm-h">Share these coordinates with Google Maps?</h4>
          <p>Opening Google Maps sends <strong>only</strong> {formatCoord(cur.lat)}, {formatCoord(cur.lon)} to Google through your browser or Maps app. Your file and its other metadata are not sent. Nothing is sent until you confirm.</p>
          {!online && <p className="note warn">You appear to be offline; the page may not load.</p>}
          <div className="actions"><button className="primary" onClick={open}>Open Google Maps</button><button onClick={() => setConfirm(false)}>Cancel</button></div>
        </div>
      )}
    </section>
  );
}
