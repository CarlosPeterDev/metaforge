import { LIMITS, MetaForgeError, type Field, type FormatAdapter, type ParsedFile, type StagedEdits } from '../model';
import { parseTiff, writeTiff, type TiffDoc } from './tiff';
import { applyExifEdits, exifFields } from './exif';

interface Segment { marker: number; start: number; end: number; kind: 'exif' | 'xmp' | 'iptc' | 'icc' | 'comment' | 'other' }
interface JpegInternal { segments: Segment[]; scanStart: number; tiff: TiffDoc | null; width?: number; height?: number; exifSeg?: Segment }

const EXIF_ID = [0x45, 0x78, 0x69, 0x66, 0, 0];
const XMP_ID = 'http://ns.adobe.com/xap/1.0/\0';

const startsWith = (b: Uint8Array, at: number, ids: number[]) => ids.every((x, i) => b[at + i] === x);
const startsWithStr = (b: Uint8Array, at: number, s: string) => [...s].every((c, i) => b[at + i] === c.charCodeAt(0));

function scan(bytes: Uint8Array): JpegInternal {
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8) throw new MetaForgeError('Not a JPEG file', 'jpeg-soi');
  const segments: Segment[] = [];
  let i = 2; let scanStart = bytes.length; let width: number | undefined; let height: number | undefined;
  while (i + 4 <= bytes.length) {
    if (bytes[i] !== 0xff) throw new MetaForgeError('Corrupt JPEG segment structure', 'jpeg-seg');
    let marker = bytes[i + 1]!;
    while (marker === 0xff && i + 2 < bytes.length) { i++; marker = bytes[i + 1]!; }
    if (marker === 0xd9) { scanStart = i; break; }
    if (marker === 0xda) { scanStart = i; break; }
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) { i += 2; continue; }
    const len = (bytes[i + 2]! << 8) | bytes[i + 3]!;
    if (len < 2 || i + 2 + len > bytes.length) throw new MetaForgeError('JPEG segment length out of range', 'jpeg-len');
    const start = i, end = i + 2 + len, body = i + 4;
    let kind: Segment['kind'] = 'other';
    if (marker === 0xe1 && startsWith(bytes, body, EXIF_ID)) kind = 'exif';
    else if (marker === 0xe1 && startsWithStr(bytes, body, XMP_ID)) kind = 'xmp';
    else if (marker === 0xed) kind = 'iptc';
    else if (marker === 0xe2 && startsWithStr(bytes, body, 'ICC_PROFILE')) kind = 'icc';
    else if (marker === 0xfe) kind = 'comment';
    if ((marker >= 0xc0 && marker <= 0xcf) && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
      height = (bytes[body + 1]! << 8) | bytes[body + 2]!; width = (bytes[body + 3]! << 8) | bytes[body + 4]!;
    }
    segments.push({ marker, start, end, kind });
    i = end;
    if (segments.length > 4096) throw new MetaForgeError('Too many JPEG segments', 'jpeg-many');
  }
  const exifSeg = segments.find(s => s.kind === 'exif');
  let tiff: TiffDoc | null = null;
  if (exifSeg) {
    try { tiff = parseTiff(bytes.subarray(exifSeg.start + 10, exifSeg.end)); } catch { tiff = null; }
  }
  return { segments, scanStart, tiff, width, height, exifSeg };
}

function parse(bytes: Uint8Array): ParsedFile {
  const internal = scan(bytes);
  const fields: Field[] = [];
  const notes: string[] = [];
  if (internal.width && internal.height) {
    fields.push({ id: 'jpeg.dimensions', category: 'media', label: 'Dimensions', original: `${internal.width} × ${internal.height} px`, value: `${internal.width}×${internal.height}`, kind: 'none', editable: false, readOnlyReason: 'Image dimensions are part of the pixel data and cannot be changed here.' });
  }
  if (internal.tiff) {
    fields.push(...exifFields(internal.tiff));
    if (internal.tiff.hasThumbnail || internal.tiff.hasMakerNote || internal.tiff.hasInterop) {
      notes.push('Editing EXIF rewrites the EXIF block. The embedded thumbnail, vendor maker note and interoperability IFD cannot be relocated safely and are dropped when you export an EXIF edit.');
    }
  } else if (internal.exifSeg) {
    notes.push('An EXIF block exists but could not be parsed. EXIF fields are unavailable and left untouched.');
  } else {
    fields.push(...exifFields({ little: false, ifd0: [], exif: [], gps: [], hasThumbnail: false, hasMakerNote: false, hasInterop: false }));
  }
  const seg = (kind: Segment['kind'], id: string, label: string, cat: Field['category'], privacy: Field['privacy']) => {
    const s = internal.segments.filter(x => x.kind === kind);
    if (s.length) fields.push({ id, category: cat, label, original: `${s.reduce((a, x) => a + (x.end - x.start), 0)} bytes`, value: 'present', kind: 'none', editable: false, removableOnly: true, privacy });
  };
  seg('xmp', 'seg.xmp', 'XMP metadata block', 'embedded', 'hidden');
  seg('iptc', 'seg.iptc', 'IPTC / Photoshop block', 'embedded', 'author');
  seg('comment', 'seg.comment', 'JPEG comment', 'general', 'hidden');
  seg('icc', 'seg.icc', 'ICC colour profile', 'media', undefined);
  return { format: 'JPEG', capability: 'Read + Write', fields, notes, internal };
}

function write(bytes: Uint8Array, parsed: ParsedFile, edits: StagedEdits): Uint8Array {
  const info = parsed.internal as JpegInternal;
  const exifTouched = Object.keys(edits).some(k => k.startsWith('exif.') || k.startsWith('gps.'));
  const drop = new Set<Segment['kind']>();
  if (edits['seg.xmp'] === null) drop.add('xmp');
  if (edits['seg.iptc'] === null) drop.add('iptc');
  if (edits['seg.comment'] === null) drop.add('comment');
  if (edits['seg.icc'] === null) drop.add('icc');

  let newExif: Uint8Array | null = null;
  if (exifTouched) {
    if (info.exifSeg && !info.tiff) throw new MetaForgeError('Cannot edit EXIF: the existing EXIF block is unreadable', 'jpeg-exif-unreadable');
    const base: TiffDoc = info.tiff ?? { little: false, ifd0: [], exif: [], gps: [], hasThumbnail: false, hasMakerNote: false, hasInterop: false };
    const edited = applyExifEdits(base, edits);
    if (edits['exif.__removeAll'] === null) { edited.ifd0 = []; edited.exif = []; edited.gps = []; }
    const tiff = writeTiff(edited);
    const hasAny = edited.ifd0.length + edited.exif.length + edited.gps.length > 0;
    if (hasAny) {
      const len = tiff.length + 8;
      if (len > 0xffff) throw new MetaForgeError('Resulting EXIF block exceeds the 64 KB JPEG segment limit', 'jpeg-exif-size');
      newExif = new Uint8Array(len + 2);
      newExif.set([0xff, 0xe1, (len >> 8) & 0xff, len & 0xff, 0x45, 0x78, 0x69, 0x66, 0, 0], 0);
      newExif.set(tiff, 10);
    }
  }

  const parts: Uint8Array[] = [new Uint8Array([0xff, 0xd8])];
  let exifPlaced = false;
  const placeExif = () => { if (newExif && !exifPlaced) { parts.push(newExif); exifPlaced = true; } };
  for (const s of info.segments) {
    if (s.kind === 'exif') {
      if (exifTouched) { placeExif(); continue; }
    } else if (drop.has(s.kind)) continue;
    parts.push(bytes.subarray(s.start, s.end));
    // EXIF should follow APP0/JFIF when new
    if (!info.exifSeg && s.marker === 0xe0) placeExif();
  }
  placeExif();
  parts.push(bytes.subarray(info.scanStart));
  const total = parts.reduce((a, p) => a + p.length, 0);
  const out = new Uint8Array(total); let o = 0;
  for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
}

export const jpegAdapter: FormatAdapter = {
  id: 'jpeg', label: 'JPEG', extensions: ['jpg', 'jpeg', 'jpe'], capability: 'Read + Write',
  limitations: [
    'EXIF edits drop the embedded thumbnail, maker note and interoperability IFD.',
    'XMP and IPTC are readable as blocks and removable, but their contents are not parsed or edited.',
    'Only EXIF tags listed in the editor are editable; all other EXIF tags are preserved byte-for-byte.',
  ],
  detect: b => b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
  parse: b => { if (b.length > LIMITS.maxFileBytes) throw new MetaForgeError('File too large', 'too-large'); return parse(b); },
  write,
};
