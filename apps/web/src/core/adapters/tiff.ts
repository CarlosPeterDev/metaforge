import { LIMITS, MetaForgeError } from '../model';

/** One raw IFD entry. `data` holds the value bytes in the file's byte order. */
export interface IfdEntry { tag: number; type: number; count: number; data: Uint8Array }

export interface TiffDoc {
  little: boolean;
  ifd0: IfdEntry[];
  exif: IfdEntry[];
  gps: IfdEntry[];
  hasThumbnail: boolean;
  hasMakerNote: boolean;
  hasInterop: boolean;
}

const TYPE_SIZE: Record<number, number> = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 6: 1, 7: 1, 8: 2, 9: 4, 10: 8, 11: 4, 12: 8 };

export const TAG = {
  ImageDescription: 0x010e, Make: 0x010f, Model: 0x0110, Orientation: 0x0112, Software: 0x0131,
  DateTime: 0x0132, Artist: 0x013b, Copyright: 0x8298, ExifIFD: 0x8769, GpsIFD: 0x8825,
  ExposureTime: 0x829a, FNumber: 0x829d, ISO: 0x8827, DateTimeOriginal: 0x9003,
  DateTimeDigitized: 0x9004, OffsetTimeOriginal: 0x9011, MakerNote: 0x927c, FocalLength: 0x920a,
  InteropIFD: 0xa005, BodySerial: 0xa431, LensModel: 0xa434, LensSerial: 0xa435, OwnerName: 0xa430,
  PixelX: 0xa002, PixelY: 0xa003, UserComment: 0x9286,
  GpsLatRef: 1, GpsLat: 2, GpsLonRef: 3, GpsLon: 4, GpsAltRef: 5, GpsAlt: 6, GpsDirRef: 0x10, GpsDir: 0x11, GpsVersion: 0,
};

export function parseTiff(buf: Uint8Array): TiffDoc {
  if (buf.length < 8) throw new MetaForgeError('TIFF header truncated', 'tiff-short');
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  const bo = String.fromCharCode(buf[0]!, buf[1]!);
  if (bo !== 'II' && bo !== 'MM') throw new MetaForgeError('Bad TIFF byte order', 'tiff-bom');
  const little = bo === 'II';
  if (dv.getUint16(2, little) !== 42) throw new MetaForgeError('Bad TIFF magic', 'tiff-magic');
  const visited = new Set<number>();

  const readIfd = (off: number, depth: number): { entries: IfdEntry[]; next: number } => {
    if (depth > LIMITS.maxIfdDepth) throw new MetaForgeError('IFD nesting too deep', 'tiff-depth');
    if (off < 8 || off + 2 > buf.length || visited.has(off)) return { entries: [], next: 0 };
    visited.add(off);
    const n = dv.getUint16(off, little);
    if (n > LIMITS.maxIfdEntries) throw new MetaForgeError('Too many IFD entries', 'tiff-entries');
    const entries: IfdEntry[] = [];
    for (let i = 0; i < n; i++) {
      const p = off + 2 + i * 12;
      if (p + 12 > buf.length) break;
      const tag = dv.getUint16(p, little), type = dv.getUint16(p + 2, little), count = dv.getUint32(p + 4, little);
      const unit = TYPE_SIZE[type];
      if (!unit) continue;
      const size = unit * count;
      if (!Number.isSafeInteger(size) || size > buf.length) continue;
      let start = p + 8;
      if (size > 4) {
        start = dv.getUint32(p + 8, little);
        if (start < 8 || start + size > buf.length) continue;
      }
      entries.push({ tag, type, count, data: buf.slice(start, start + size) });
    }
    const nextPos = off + 2 + n * 12;
    const next = nextPos + 4 <= buf.length ? dv.getUint32(nextPos, little) : 0;
    return { entries, next };
  };

  const u32 = (e: IfdEntry | undefined): number => {
    if (!e || e.data.length < 4) return 0;
    return new DataView(e.data.buffer, e.data.byteOffset, e.data.byteLength).getUint32(0, little);
  };

  const first = readIfd(dv.getUint32(4, little), 0);
  const ifd0 = first.entries;
  const exifPtr = u32(ifd0.find(e => e.tag === TAG.ExifIFD));
  const gpsPtr = u32(ifd0.find(e => e.tag === TAG.GpsIFD));
  const exif = exifPtr ? readIfd(exifPtr, 1).entries : [];
  const gps = gpsPtr ? readIfd(gpsPtr, 1).entries : [];
  let hasThumbnail = false;
  if (first.next) {
    const ifd1 = readIfd(first.next, 1).entries;
    hasThumbnail = ifd1.some(e => e.tag === 0x0201 || e.tag === 0x0111);
  }
  return {
    little, ifd0, exif, gps, hasThumbnail,
    hasMakerNote: exif.some(e => e.tag === TAG.MakerNote),
    hasInterop: exif.some(e => e.tag === TAG.InteropIFD),
  };
}

/** Serialises a TIFF structure. Thumbnail IFD, MakerNote and Interop IFD are dropped (their offsets cannot be relocated safely). */
export function writeTiff(doc: TiffDoc): Uint8Array {
  const little = doc.little;
  const strip = (es: IfdEntry[], drop: number[]) => es.filter(e => !drop.includes(e.tag));
  const exifEntries = strip(doc.exif, [TAG.MakerNote, TAG.InteropIFD]);
  const gpsEntries = doc.gps;
  const ifd0Base = strip(doc.ifd0, [TAG.ExifIFD, TAG.GpsIFD]);
  const ptr = (tag: number): IfdEntry => ({ tag, type: 4, count: 1, data: new Uint8Array(4) });
  const ifd0 = [...ifd0Base];
  if (exifEntries.length) ifd0.push(ptr(TAG.ExifIFD));
  if (gpsEntries.length) ifd0.push(ptr(TAG.GpsIFD));
  const sorted = (es: IfdEntry[]) => [...es].sort((a, b) => a.tag - b.tag);
  const ifdSize = (n: number) => 2 + n * 12 + 4;

  const ifds: { entries: IfdEntry[]; off: number }[] = [];
  let cursor = 8;
  const o0 = cursor; cursor += ifdSize(ifd0.length);
  const oE = exifEntries.length ? cursor : 0; if (oE) cursor += ifdSize(exifEntries.length);
  const oG = gpsEntries.length ? cursor : 0; if (oG) cursor += ifdSize(gpsEntries.length);
  ifds.push({ entries: sorted(ifd0), off: o0 });
  if (oE) ifds.push({ entries: sorted(exifEntries), off: oE });
  if (oG) ifds.push({ entries: sorted(gpsEntries), off: oG });

  let overflow = 0;
  for (const { entries } of ifds) for (const e of entries) if (e.data.length > 4) overflow += e.data.length + (e.data.length & 1);
  const out = new Uint8Array(cursor + overflow);
  const dv = new DataView(out.buffer);
  out[0] = out[1] = little ? 0x49 : 0x4d;
  dv.setUint16(2, 42, little); dv.setUint32(4, o0, little);
  let dataPos = cursor;
  for (const { entries, off } of ifds) {
    dv.setUint16(off, entries.length, little);
    entries.forEach((e, i) => {
      const p = off + 2 + i * 12;
      dv.setUint16(p, e.tag, little); dv.setUint16(p + 2, e.type, little); dv.setUint32(p + 4, e.count, little);
      if (e.tag === TAG.ExifIFD && e.data.every(b => b === 0)) { dv.setUint32(p + 8, oE, little); return; }
      if (e.tag === TAG.GpsIFD && e.data.every(b => b === 0)) { dv.setUint32(p + 8, oG, little); return; }
      if (e.data.length <= 4) out.set(e.data, p + 8);
      else { dv.setUint32(p + 8, dataPos, little); out.set(e.data, dataPos); dataPos += e.data.length + (e.data.length & 1); }
    });
    dv.setUint32(off + 2 + entries.length * 12, 0, little);
  }
  return out;
}

// ---- value helpers (all honour the file's byte order) ----
const view = (e: IfdEntry) => new DataView(e.data.buffer, e.data.byteOffset, e.data.byteLength);

export function ascii(e: IfdEntry | undefined): string | null {
  if (!e) return null;
  let end = e.data.length;
  while (end > 0 && e.data[end - 1] === 0) end--;
  return new TextDecoder('utf-8', { fatal: false }).decode(e.data.subarray(0, end));
}
export function makeAscii(tag: number, s: string): IfdEntry {
  const bytes = new TextEncoder().encode(s);
  const data = new Uint8Array(bytes.length + 1); data.set(bytes);
  return { tag, type: 2, count: data.length, data };
}
export function shorts(e: IfdEntry | undefined, little: boolean): number[] {
  if (!e || e.type !== 3) return [];
  const dv = view(e); const r: number[] = [];
  for (let i = 0; i + 2 <= e.data.length; i += 2) r.push(dv.getUint16(i, little));
  return r;
}
export function makeShort(tag: number, v: number, little: boolean): IfdEntry {
  const data = new Uint8Array(2); new DataView(data.buffer).setUint16(0, v, little);
  return { tag, type: 3, count: 1, data };
}
export function rationals(e: IfdEntry | undefined, little: boolean): number[] {
  if (!e || (e.type !== 5 && e.type !== 10)) return [];
  const dv = view(e); const r: number[] = [];
  for (let i = 0; i + 8 <= e.data.length; i += 8) {
    const n = e.type === 5 ? dv.getUint32(i, little) : dv.getInt32(i, little);
    const d = e.type === 5 ? dv.getUint32(i + 4, little) : dv.getInt32(i + 4, little);
    r.push(d === 0 ? NaN : n / d);
  }
  return r;
}
export function makeRationals(tag: number, vals: [number, number][], little: boolean): IfdEntry {
  const data = new Uint8Array(vals.length * 8); const dv = new DataView(data.buffer);
  vals.forEach(([n, d], i) => { dv.setUint32(i * 8, n, little); dv.setUint32(i * 8 + 4, d, little); });
  return { tag, type: 5, count: vals.length, data };
}
export function makeByte(tag: number, bytes: number[]): IfdEntry {
  return { tag, type: 1, count: bytes.length, data: Uint8Array.from(bytes) };
}

/** Decimal degrees -> [deg, min, sec] rationals (seconds kept at 1/10000 precision). */
export function degToRationals(v: number): [number, number][] {
  const a = Math.abs(v); const d = Math.floor(a); const mFull = (a - d) * 60; const m = Math.floor(mFull);
  const s = Math.round((mFull - m) * 60 * 10000);
  return [[d, 1], [m, 1], [s, 10000]];
}
export function rationalsToDeg(r: number[]): number | null {
  if (r.length < 3 || r.some(x => !Number.isFinite(x))) return null;
  return r[0]! + r[1]! / 60 + r[2]! / 3600;
}
export const findTag = (es: IfdEntry[], tag: number) => es.find(e => e.tag === tag);
export const setEntry = (es: IfdEntry[], e: IfdEntry): IfdEntry[] => [...es.filter(x => x.tag !== e.tag), e];
export const delEntry = (es: IfdEntry[], tag: number): IfdEntry[] => es.filter(x => x.tag !== tag);
