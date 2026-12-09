import { LIMITS, MetaForgeError, type Field, type FormatAdapter, type ParsedFile, type StagedEdits } from '../model';
import { crc32 } from './crc32';
import { parseTiff, writeTiff, type TiffDoc } from './tiff';
import { applyExifEdits, exifFields } from './exif';

interface Chunk { type: string; start: number; end: number; dataStart: number; dataEnd: number }
interface TextEntry { chunk: Chunk; keyword: string; text: string | null; kind: 'tEXt' | 'iTXt' | 'zTXt' }
interface PngInternal { chunks: Chunk[]; texts: TextEntry[]; tiff: TiffDoc | null; exifChunk?: Chunk; width?: number; height?: number }

const SIG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const COMMON = ['Title', 'Author', 'Description', 'Copyright', 'Software', 'Comment', 'Creation Time', 'Source'];
const dec8 = new TextDecoder('utf-8', { fatal: false });
const latin1 = (b: Uint8Array) => { let s = ''; for (const x of b) s += String.fromCharCode(x); return s; };

function scan(bytes: Uint8Array): PngInternal {
  if (!SIG.every((x, i) => bytes[i] === x)) throw new MetaForgeError('Not a PNG file', 'png-sig');
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const chunks: Chunk[] = []; const texts: TextEntry[] = [];
  let i = 8; let width: number | undefined; let height: number | undefined;
  let tiff: TiffDoc | null = null; let exifChunk: Chunk | undefined;
  while (i + 12 <= bytes.length) {
    const len = dv.getUint32(i);
    const type = latin1(bytes.subarray(i + 4, i + 8));
    if (i + 12 + len > bytes.length) throw new MetaForgeError('PNG chunk length out of range', 'png-len');
    const c: Chunk = { type, start: i, end: i + 12 + len, dataStart: i + 8, dataEnd: i + 8 + len };
    chunks.push(c);
    if (chunks.length > 100000) throw new MetaForgeError('Too many PNG chunks', 'png-many');
    const data = bytes.subarray(c.dataStart, c.dataEnd);
    if (type === 'IHDR' && len >= 8) { width = dv.getUint32(c.dataStart); height = dv.getUint32(c.dataStart + 4); }
    else if (type === 'tEXt') {
      const z = data.indexOf(0);
      if (z > 0 && z <= 79) texts.push({ chunk: c, keyword: latin1(data.subarray(0, z)), text: latin1(data.subarray(z + 1)), kind: 'tEXt' });
    } else if (type === 'iTXt') {
      const z = data.indexOf(0);
      if (z > 0 && z <= 79 && z + 3 < data.length) {
        const compressed = data[z + 1] === 1;
        let p = z + 3; const l1 = data.indexOf(0, p); const l2 = l1 < 0 ? -1 : data.indexOf(0, l1 + 1);
        p = l2 < 0 ? data.length : l2 + 1;
        texts.push({ chunk: c, keyword: latin1(data.subarray(0, z)), text: compressed ? null : dec8.decode(data.subarray(p)), kind: 'iTXt' });
      }
    } else if (type === 'zTXt') {
      const z = data.indexOf(0);
      if (z > 0 && z <= 79) texts.push({ chunk: c, keyword: latin1(data.subarray(0, z)), text: null, kind: 'zTXt' });
    } else if (type === 'eXIf' && !exifChunk) {
      exifChunk = c;
      try { tiff = parseTiff(data); } catch { tiff = null; }
    }
    i = c.end;
    if (type === 'IEND') break;
  }
  return { chunks, texts, tiff, exifChunk, width, height };
}

function parse(bytes: Uint8Array): ParsedFile {
  const info = scan(bytes);
  const fields: Field[] = []; const notes: string[] = [];
  if (info.width != null && info.height != null) fields.push({ id: 'png.dimensions', category: 'media', label: 'Dimensions', original: `${info.width} × ${info.height} px`, value: `${info.width}×${info.height}`, kind: 'none', editable: false, readOnlyReason: 'Dimensions are part of the image header.' });
  const seen = new Set<string>();
  for (const t of info.texts) {
    if (t.keyword === 'XML:com.adobe.xmp') continue;
    if (seen.has(t.keyword)) continue; seen.add(t.keyword);
    const editable = t.text !== null;
    const cat: Field['category'] = /author/i.test(t.keyword) ? 'author' : /copyright/i.test(t.keyword) ? 'copyright' : /software/i.test(t.keyword) ? 'device' : /time|date/i.test(t.keyword) ? 'dates' : /desc|title|comment/i.test(t.keyword) ? 'general' : 'app';
    fields.push({ id: `png.text.${t.keyword}`, category: cat, label: `Text: ${t.keyword}`, original: t.text ?? `(${t.kind}, compressed)`, value: t.text, kind: 'multiline', editable, readOnlyReason: editable ? undefined : 'Compressed text chunks are not decoded; they can only be removed.', removableOnly: !editable, privacy: /author|artist|owner|user/i.test(t.keyword) ? 'author' : undefined, maxLength: 4000 });
  }
  for (const k of COMMON) if (!seen.has(k)) fields.push({ id: `png.text.${k}`, category: k === 'Author' ? 'author' : k === 'Copyright' ? 'copyright' : k === 'Software' ? 'device' : k === 'Creation Time' ? 'dates' : 'general', label: `Text: ${k}`, original: '', value: null, kind: 'multiline', editable: true, maxLength: 4000 });
  if (info.chunks.some(c => c.type === 'iTXt' && latin1(bytes.subarray(c.dataStart, c.dataStart + 17)) === 'XML:com.adobe.xmp')) fields.push({ id: 'png.xmp', category: 'embedded', label: 'XMP metadata block', original: 'present', value: 'present', kind: 'none', editable: false, removableOnly: true, privacy: 'hidden' });
  if (info.tiff) fields.push(...exifFields(info.tiff));
  else if (!info.exifChunk) fields.push(...exifFields({ little: false, ifd0: [], exif: [], gps: [], hasThumbnail: false, hasMakerNote: false, hasInterop: false }));
  else notes.push('An eXIf chunk exists but could not be parsed; it is preserved untouched.');
  const time = info.chunks.find(c => c.type === 'tIME');
  if (time && time.dataEnd - time.dataStart === 7) {
    const dv = new DataView(bytes.buffer, bytes.byteOffset + time.dataStart, 7);
    const p = (n: number) => String(n).padStart(2, '0');
    fields.push({ id: 'png.tIME', category: 'dates', label: 'Last modification time (tIME)', original: `${dv.getUint16(0)}-${p(dv.getUint8(2))}-${p(dv.getUint8(3))} ${p(dv.getUint8(4))}:${p(dv.getUint8(5))}:${p(dv.getUint8(6))} UTC`, value: null, kind: 'none', editable: false, removableOnly: true });
  }
  notes.push('PNG has no standard place for GPS other than eXIf; PNGs from some tools store location in XMP, which can be removed but not edited.');
  return { format: 'PNG', capability: 'Read + Write', fields, notes, internal: info };
}

function makeChunk(type: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + data.length); const dv = new DataView(out.buffer);
  dv.setUint32(0, data.length);
  for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
  out.set(data, 8);
  dv.setUint32(8 + data.length, crc32(out, 4, 8 + data.length));
  return out;
}
function textChunk(keyword: string, text: string): Uint8Array {
  const kw = new Uint8Array([...keyword].map(c => c.charCodeAt(0) & 0xff));
  const isLatin1 = [...text].every(c => c.charCodeAt(0) <= 0xff && c.charCodeAt(0) !== 0);
  if (isLatin1) {
    const body = new Uint8Array(kw.length + 1 + text.length); body.set(kw);
    for (let i = 0; i < text.length; i++) body[kw.length + 1 + i] = text.charCodeAt(i);
    return makeChunk('tEXt', body);
  }
  const t = new TextEncoder().encode(text);
  const body = new Uint8Array(kw.length + 5 + t.length); body.set(kw); body.set(t, kw.length + 5);
  return makeChunk('iTXt', body);
}

function write(bytes: Uint8Array, parsed: ParsedFile, edits: StagedEdits): Uint8Array {
  const info = parsed.internal as PngInternal;
  const exifTouched = Object.keys(edits).some(k => k.startsWith('exif.') || k.startsWith('gps.'));
  const textEdits = Object.entries(edits).filter(([k]) => k.startsWith('png.text.'));
  const touchedKeywords = new Set(textEdits.map(([k]) => k.slice('png.text.'.length)));
  const parts: Uint8Array[] = [bytes.subarray(0, 8)];
  const inserts: Uint8Array[] = [];

  for (const [k, v] of textEdits) {
    const kw = k.slice('png.text.'.length);
    if (kw.length < 1 || kw.length > 79 || /[^\x20-\x7e\xa1-\xff]/.test(kw)) throw new MetaForgeError(`Invalid PNG keyword "${kw}"`, 'png-keyword');
    if (v !== null && v !== '') {
      if (typeof v !== 'string') throw new MetaForgeError(`${kw}: expected text`, 'png-text');
      if (v.length > 4000) throw new MetaForgeError(`${kw}: longer than 4000 characters`, 'png-text-len');
      inserts.push(textChunk(kw, v));
    }
  }
  if (exifTouched) {
    if (info.exifChunk && !info.tiff) throw new MetaForgeError('Cannot edit EXIF: existing eXIf chunk is unreadable', 'png-exif-unreadable');
    const base: TiffDoc = info.tiff ?? { little: false, ifd0: [], exif: [], gps: [], hasThumbnail: false, hasMakerNote: false, hasInterop: false };
    const edited = applyExifEdits(base, edits);
    if (edits['exif.__removeAll'] === null) { edited.ifd0 = []; edited.exif = []; edited.gps = []; }
    if (edited.ifd0.length + edited.exif.length + edited.gps.length > 0) inserts.push(makeChunk('eXIf', writeTiff(edited)));
  }
  let inserted = false;
  const flush = () => { if (!inserted) { parts.push(...inserts); inserted = true; } };
  for (const c of info.chunks) {
    const data = bytes.subarray(c.dataStart, c.dataEnd);
    if (c.type === 'IDAT') flush();
    if (c.type === 'eXIf' && exifTouched) continue;
    if (c.type === 'tIME' && edits['png.tIME'] === null) continue;
    if ((c.type === 'tEXt' || c.type === 'iTXt' || c.type === 'zTXt')) {
      const z = data.indexOf(0);
      const kw = z > 0 ? latin1(data.subarray(0, z)) : '';
      if (kw === 'XML:com.adobe.xmp' && edits['png.xmp'] === null) continue;
      if (touchedKeywords.has(kw)) continue;
    }
    parts.push(bytes.subarray(c.start, c.end));
  }
  flush();
  const tail = info.chunks.length ? info.chunks[info.chunks.length - 1]!.end : 8;
  if (tail < bytes.length) parts.push(bytes.subarray(tail));
  const total = parts.reduce((a, p) => a + p.length, 0);
  const out = new Uint8Array(total); let o = 0;
  for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
}

export const pngAdapter: FormatAdapter = {
  id: 'png', label: 'PNG', extensions: ['png'], capability: 'Read + Write',
  limitations: [
    'Text chunks (tEXt, uncompressed iTXt) and eXIf can be read and edited. Compressed zTXt/iTXt are listed and removable only.',
    'XMP is removable but not parsed or edited.',
    'Pixel data is copied byte-for-byte.',
  ],
  detect: b => b.length > 8 && SIG.every((x, i) => b[i] === x),
  parse: b => { if (b.length > LIMITS.maxFileBytes) throw new MetaForgeError('File too large', 'too-large'); return parse(b); },
  write,
};
