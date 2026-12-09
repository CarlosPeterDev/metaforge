import type { Field, GpsValue, StagedEdits } from '../model';
import { validateCoords } from '../gps';
import {
  TAG, type IfdEntry, type TiffDoc, ascii, shorts, rationals, rationalsToDeg, degToRationals,
  makeAscii, makeShort, makeRationals, makeByte, findTag, setEntry, delEntry,
} from './tiff';

type Where = 'ifd0' | 'exif';
interface TextSpec { id: string; tag: number; where: Where; category: Field['category']; label: string; kind: 'text' | 'multiline'; privacy?: Field['privacy']; max?: number }

const TEXT_FIELDS: TextSpec[] = [
  { id: 'exif.ImageDescription', tag: TAG.ImageDescription, where: 'ifd0', category: 'general', label: 'Image description', kind: 'multiline', max: 2000 },
  { id: 'exif.Make', tag: TAG.Make, where: 'ifd0', category: 'device', label: 'Camera make', kind: 'text', privacy: 'device', max: 200 },
  { id: 'exif.Model', tag: TAG.Model, where: 'ifd0', category: 'device', label: 'Camera model', kind: 'text', privacy: 'device', max: 200 },
  { id: 'exif.Software', tag: TAG.Software, where: 'ifd0', category: 'device', label: 'Software', kind: 'text', max: 200 },
  { id: 'exif.Artist', tag: TAG.Artist, where: 'ifd0', category: 'author', label: 'Artist / author', kind: 'text', privacy: 'author', max: 200 },
  { id: 'exif.OwnerName', tag: TAG.OwnerName, where: 'exif', category: 'author', label: 'Camera owner name', kind: 'text', privacy: 'author', max: 200 },
  { id: 'exif.Copyright', tag: TAG.Copyright, where: 'ifd0', category: 'copyright', label: 'Copyright', kind: 'text', max: 500 },
  { id: 'exif.BodySerial', tag: TAG.BodySerial, where: 'exif', category: 'device', label: 'Camera body serial number', kind: 'text', privacy: 'device', max: 100 },
  { id: 'exif.LensModel', tag: TAG.LensModel, where: 'exif', category: 'camera', label: 'Lens model', kind: 'text', privacy: 'camera', max: 200 },
  { id: 'exif.LensSerial', tag: TAG.LensSerial, where: 'exif', category: 'camera', label: 'Lens serial number', kind: 'text', privacy: 'device', max: 100 },
];

interface DateSpec { id: string; tag: number; where: Where; label: string }
const DATE_FIELDS: DateSpec[] = [
  { id: 'exif.DateTimeOriginal', tag: TAG.DateTimeOriginal, where: 'exif', label: 'Date taken (embedded)' },
  { id: 'exif.DateTimeDigitized', tag: TAG.DateTimeDigitized, where: 'exif', label: 'Date digitized (embedded)' },
  { id: 'exif.DateTime', tag: TAG.DateTime, where: 'ifd0', label: 'Date modified (embedded)' },
];

export const ORIENTATIONS = [
  { value: 1, label: '1 – Normal' }, { value: 2, label: '2 – Mirrored horizontally' }, { value: 3, label: '3 – Rotated 180°' },
  { value: 4, label: '4 – Mirrored vertically' }, { value: 5, label: '5 – Mirrored, rotated 90° CCW' }, { value: 6, label: '6 – Rotated 90° CW' },
  { value: 7, label: '7 – Mirrored, rotated 90° CW' }, { value: 8, label: '8 – Rotated 90° CCW' },
];

const KNOWN_TAGS = new Set<number>([
  ...TEXT_FIELDS.map(t => t.tag), ...DATE_FIELDS.map(d => d.tag), TAG.Orientation, TAG.ISO, TAG.ExposureTime,
  TAG.FNumber, TAG.FocalLength, TAG.OffsetTimeOriginal, TAG.ExifIFD, TAG.GpsIFD, TAG.MakerNote, TAG.InteropIFD,
  TAG.PixelX, TAG.PixelY,
]);

/** EXIF `YYYY:MM:DD HH:MM:SS` -> `YYYY-MM-DDTHH:MM:SS` (for datetime-local). */
export function exifToLocal(s: string): string | null {
  const m = /^(\d{4}):(\d{2}):(\d{2})[ T](\d{2}):(\d{2}):(\d{2})$/.exec(s.trim());
  return m ? `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6]}` : null;
}
export function localToExif(s: string): string | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(s.trim());
  return m ? `${m[1]}:${m[2]}:${m[3]} ${m[4]}:${m[5]}:${m[6] ?? '00'}` : null;
}

export function gpsFromDoc(doc: TiffDoc): GpsValue | null {
  const l = doc.little;
  const lat = rationalsToDeg(rationals(findTag(doc.gps, TAG.GpsLat), l));
  const lon = rationalsToDeg(rationals(findTag(doc.gps, TAG.GpsLon), l));
  if (lat == null || lon == null) return null;
  const latRef = ascii(findTag(doc.gps, TAG.GpsLatRef)) ?? 'N';
  const lonRef = ascii(findTag(doc.gps, TAG.GpsLonRef)) ?? 'E';
  const g: GpsValue = { lat: latRef.startsWith('S') ? -lat : lat, lon: lonRef.startsWith('W') ? -lon : lon };
  if (!validateCoords(g.lat, g.lon).ok) return null;
  const alt = rationals(findTag(doc.gps, TAG.GpsAlt), l)[0];
  if (alt != null && Number.isFinite(alt)) {
    const ref = findTag(doc.gps, TAG.GpsAltRef)?.data[0] ?? 0;
    g.alt = ref === 1 ? -alt : alt;
  }
  const dir = rationals(findTag(doc.gps, TAG.GpsDir), l)[0];
  if (dir != null && Number.isFinite(dir)) g.direction = dir;
  return g;
}

export function exifFields(doc: TiffDoc): Field[] {
  const f: Field[] = [];
  const l = doc.little;
  const pick = (w: Where) => (w === 'ifd0' ? doc.ifd0 : doc.exif);
  for (const t of TEXT_FIELDS) {
    const v = ascii(findTag(pick(t.where), t.tag));
    f.push({ id: t.id, category: t.category, label: t.label, original: v ?? '', value: v, kind: t.kind, editable: true, privacy: v ? t.privacy : undefined, maxLength: t.max });
  }
  for (const d of DATE_FIELDS) {
    const raw = ascii(findTag(pick(d.where), d.tag));
    f.push({ id: d.id, category: 'dates', label: d.label, original: raw ?? '', value: raw ? exifToLocal(raw) : null, kind: 'datetime', editable: true });
  }
  const off = ascii(findTag(doc.exif, TAG.OffsetTimeOriginal));
  if (off) f.push({ id: 'exif.OffsetTimeOriginal', category: 'dates', label: 'Timezone offset (embedded)', original: off, value: off, kind: 'none', editable: false, readOnlyReason: 'Timezone offset is preserved but not editable yet.' });
  const ori = shorts(findTag(doc.ifd0, TAG.Orientation), l)[0];
  f.push({ id: 'exif.Orientation', category: 'media', label: 'Orientation', original: ori != null ? String(ori) : '', value: ori ?? null, kind: 'select', editable: true, options: ORIENTATIONS });
  const iso = shorts(findTag(doc.exif, TAG.ISO), l)[0];
  f.push({ id: 'exif.ISO', category: 'camera', label: 'ISO speed', original: iso != null ? String(iso) : '', value: iso ?? null, kind: 'number', editable: true, min: 1, max: 6553500 > 65535 ? 65535 : 65535 });
  const ro = (id: string, label: string, v: string | null) => f.push({ id, category: 'camera', label, original: v ?? '', value: v, kind: 'none', editable: false, readOnlyReason: 'Technical capture value; editing would misrepresent the capture.' });
  const et = rationals(findTag(doc.exif, TAG.ExposureTime), l)[0];
  ro('exif.ExposureTime', 'Exposure time', et != null && Number.isFinite(et) ? (et < 1 ? `1/${Math.round(1 / et)} s` : `${et} s`) : null);
  const fn = rationals(findTag(doc.exif, TAG.FNumber), l)[0];
  ro('exif.FNumber', 'Aperture', fn != null && Number.isFinite(fn) ? `f/${fn.toFixed(1)}` : null);
  const fl = rationals(findTag(doc.exif, TAG.FocalLength), l)[0];
  ro('exif.FocalLength', 'Focal length', fl != null && Number.isFinite(fl) ? `${fl.toFixed(1)} mm` : null);

  const g = gpsFromDoc(doc);
  f.push({ id: 'gps.position', category: 'gps', label: 'GPS position', original: g ? `${g.lat.toFixed(6)}, ${g.lon.toFixed(6)}` : '', value: g ? `${g.lat},${g.lon}` : null, kind: 'gps', editable: true, privacy: g ? 'gps' : undefined });
  f.push({ id: 'gps.altitude', category: 'gps', label: 'GPS altitude (m)', original: g?.alt != null ? String(g.alt) : '', value: g?.alt ?? null, kind: 'number', editable: true, min: -1000, max: 100000, privacy: g?.alt != null ? 'gps' : undefined });
  f.push({ id: 'gps.direction', category: 'gps', label: 'Image direction (°)', original: g?.direction != null ? String(g.direction) : '', value: g?.direction ?? null, kind: 'number', editable: true, min: 0, max: 359.99, privacy: g?.direction != null ? 'gps' : undefined });

  if (doc.hasThumbnail) f.push({ id: 'exif.thumbnail', category: 'embedded', label: 'Embedded EXIF thumbnail', original: 'present', value: 'present', kind: 'none', editable: false, removableOnly: true, privacy: 'thumbnail' });
  if (doc.hasMakerNote) f.push({ id: 'exif.makernote', category: 'app', label: 'Maker note (vendor data)', original: 'present', value: 'present', kind: 'none', editable: false, removableOnly: true, privacy: 'hidden' });
  for (const [where, es] of [['IFD0', doc.ifd0], ['Exif', doc.exif]] as const) {
    for (const e of es) {
      if (KNOWN_TAGS.has(e.tag)) continue;
      f.push({ id: `exif.unknown.${where}.${e.tag.toString(16)}`, category: 'embedded', label: `Unknown tag 0x${e.tag.toString(16).padStart(4, '0')} (${where})`, original: `type ${e.type}, ${e.data.length} bytes`, value: null, kind: 'none', editable: false, unknown: true, readOnlyReason: 'Unknown field: preserved untouched, not interpreted.' });
    }
  }
  return f;
}

/** Applies staged edits to a copy of the TIFF doc. Throws on invalid values. */
export function applyExifEdits(src: TiffDoc, edits: StagedEdits): TiffDoc {
  const doc: TiffDoc = { ...src, ifd0: [...src.ifd0], exif: [...src.exif], gps: [...src.gps] };
  const l = doc.little;
  const put = (w: Where, e: IfdEntry) => { if (w === 'ifd0') doc.ifd0 = setEntry(doc.ifd0, e); else doc.exif = setEntry(doc.exif, e); };
  const del = (w: Where, tag: number) => { if (w === 'ifd0') doc.ifd0 = delEntry(doc.ifd0, tag); else doc.exif = delEntry(doc.exif, tag); };

  for (const t of TEXT_FIELDS) {
    if (!(t.id in edits)) continue;
    const v = edits[t.id];
    if (v === null || v === '') { del(t.where, t.tag); continue; }
    if (typeof v !== 'string') throw new Error(`${t.label}: expected text`);
    if (t.max && v.length > t.max) throw new Error(`${t.label}: longer than ${t.max} characters`);
    put(t.where, makeAscii(t.tag, v));
  }
  for (const d of DATE_FIELDS) {
    if (!(d.id in edits)) continue;
    const v = edits[d.id];
    if (v === null || v === '') { del(d.where, d.tag); continue; }
    const ex = typeof v === 'string' ? localToExif(v) : null;
    if (!ex) throw new Error(`${d.label}: invalid date/time`);
    put(d.where, makeAscii(d.tag, ex));
  }
  if ('exif.Orientation' in edits) {
    const v = edits['exif.Orientation'];
    if (v === null) del('ifd0', TAG.Orientation);
    else if (typeof v === 'number' && v >= 1 && v <= 8) put('ifd0', makeShort(TAG.Orientation, v, l));
    else throw new Error('Orientation must be 1–8');
  }
  if ('exif.ISO' in edits) {
    const v = edits['exif.ISO'];
    if (v === null) del('exif', TAG.ISO);
    else if (typeof v === 'number' && Number.isInteger(v) && v >= 1 && v <= 65535) put('exif', makeShort(TAG.ISO, v, l));
    else throw new Error('ISO must be a whole number between 1 and 65535');
  }
  if (edits['exif.thumbnail'] === null) { /* thumbnail IFD is always dropped on write */ }

  // ---- GPS ----
  const posEdit = edits['gps.position'];
  const altEdit = 'gps.altitude' in edits ? edits['gps.altitude'] : undefined;
  const dirEdit = 'gps.direction' in edits ? edits['gps.direction'] : undefined;
  const existing = gpsFromDoc(src);
  if (posEdit === null) {
    doc.gps = [];
  } else {
    let g: GpsValue | null = existing;
    if (posEdit !== undefined) {
      if (typeof posEdit !== 'object') throw new Error('GPS position must be a coordinate pair');
      const c = validateCoords(posEdit.lat, posEdit.lon);
      if (!c.ok) throw new Error(c.error);
      g = { ...(existing ?? { lat: 0, lon: 0 }), lat: posEdit.lat, lon: posEdit.lon };
    }
    if (g) {
      let gps = doc.gps.length ? doc.gps : [makeByte(TAG.GpsVersion, [2, 3, 0, 0])];
      if (posEdit !== undefined) {
        gps = setEntry(gps, makeAscii(TAG.GpsLatRef, g.lat < 0 ? 'S' : 'N'));
        gps = setEntry(gps, makeRationals(TAG.GpsLat, degToRationals(g.lat), l));
        gps = setEntry(gps, makeAscii(TAG.GpsLonRef, g.lon < 0 ? 'W' : 'E'));
        gps = setEntry(gps, makeRationals(TAG.GpsLon, degToRationals(g.lon), l));
      }
      if (altEdit !== undefined) {
        gps = delEntry(delEntry(gps, TAG.GpsAlt), TAG.GpsAltRef);
        if (altEdit !== null) {
          if (typeof altEdit !== 'number' || !Number.isFinite(altEdit) || altEdit < -1000 || altEdit > 100000) throw new Error('Altitude out of range');
          gps = setEntry(gps, makeByte(TAG.GpsAltRef, [altEdit < 0 ? 1 : 0]));
          gps = setEntry(gps, makeRationals(TAG.GpsAlt, [[Math.round(Math.abs(altEdit) * 100), 100]], l));
        }
      }
      if (dirEdit !== undefined) {
        gps = delEntry(delEntry(gps, TAG.GpsDir), TAG.GpsDirRef);
        if (dirEdit !== null) {
          if (typeof dirEdit !== 'number' || !Number.isFinite(dirEdit) || dirEdit < 0 || dirEdit >= 360) throw new Error('Direction must be 0–359.99');
          gps = setEntry(gps, makeAscii(TAG.GpsDirRef, 'T'));
          gps = setEntry(gps, makeRationals(TAG.GpsDir, [[Math.round(dirEdit * 100), 100]], l));
        }
      }
      doc.gps = gps;
    } else if (altEdit != null || dirEdit != null) {
      throw new Error('Set a GPS position before editing altitude or direction.');
    }
  }
  if (edits['exif.makernote'] === null) doc.exif = delEntry(doc.exif, TAG.MakerNote); // always dropped on write anyway
  return doc;
}
