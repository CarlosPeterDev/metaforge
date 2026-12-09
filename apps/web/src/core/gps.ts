import type { GpsValue } from './model';

export interface CoordCheck { ok: boolean; error?: string }

/** Validates decimal degrees. Never swaps axes: lat must be within ±90. */
export function validateCoords(lat: number, lon: number): CoordCheck {
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return { ok: false, error: 'Coordinates must be numbers.' };
  if (lat < -90 || lat > 90) return { ok: false, error: 'Latitude must be between -90 and 90. (Longitude was not swapped.)' };
  if (lon < -180 || lon > 180) return { ok: false, error: 'Longitude must be between -180 and 180.' };
  return { ok: true };
}

export function parseDecimal(text: string): number | null {
  const t = text.trim().replace(',', '.');
  if (t === '' || !/^[-+]?\d+(\.\d+)?$/.test(t)) return null;
  return Number(t);
}

export function formatCoord(v: number, digits = 6): string { return v.toFixed(digits); }

export function toDms(v: number, axis: 'lat' | 'lon'): string {
  const ref = axis === 'lat' ? (v >= 0 ? 'N' : 'S') : (v >= 0 ? 'E' : 'W');
  const a = Math.abs(v);
  const d = Math.floor(a);
  const m = Math.floor((a - d) * 60);
  const s = ((a - d) * 60 - m) * 60;
  return `${d}° ${m}′ ${s.toFixed(2)}″ ${ref}`;
}

/** Link only contains the coordinates the user chose to open. */
export function googleMapsUrl(g: Pick<GpsValue, 'lat' | 'lon'>): string {
  const q = `${g.lat.toFixed(6)},${g.lon.toFixed(6)}`;
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q)}`;
}

export function haversineKm(a: GpsValue, b: GpsValue): number {
  const R = 6371, rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad, dLon = (b.lon - a.lon) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
