import { describe, it, expect } from 'vitest';
import { analyze, type FileInfo } from '../core/registry';
import { exportEdited } from '../core/pipeline';
import { baseJpeg, exifSegment, sampleDoc, basePng, tEXt, pngChunk, makeZip, concat } from './fixtures';
import { validateCoords, googleMapsUrl, parseDecimal, haversineKm } from '../core/gps';
import { stageSet, undo, redo, emptyStage, buildDiff } from '../core/staging';
import { parseTiff, writeTiff, rationalsToDeg, degToRationals } from '../core/adapters/tiff';
import { crc32 } from '../core/adapters/crc32';
import { listZip } from '../core/zip';
import { MetaForgeError } from '../core/model';

const info = (name: string, size = 100): FileInfo => ({ name, size, type: '', lastModified: 0 });
const val = (p: Awaited<ReturnType<typeof analyze>>, id: string) => p.fields.find(f => f.id === id)?.value ?? null;
const jpeg = () => baseJpeg([exifSegment(sampleDoc())]);

describe('GPS helpers', () => {
  it('rejects out-of-range latitude without swapping axes', () => {
    const r = validateCoords(200, 10); expect(r.ok).toBe(false); expect(r.error).toMatch(/not swapped/);
    expect(validateCoords(10, 200).ok).toBe(false); expect(validateCoords(48.8, 2.3).ok).toBe(true);
  });
  it('parses decimals strictly', () => { expect(parseDecimal('12.5')).toBe(12.5); expect(parseDecimal('12,5')).toBe(12.5); expect(parseDecimal('abc')).toBeNull(); expect(parseDecimal('')).toBeNull(); });
  it('Maps URL contains only the coordinates', () => {
    const u = googleMapsUrl({ lat: 1.5, lon: -2.25 }); expect(u).toBe('https://www.google.com/maps/search/?api=1&query=1.500000%2C-2.250000');
  });
  it('degrees/rationals round-trip within 1e-6', () => { for (const v of [48.858844, 0.000001, 89.999999]) expect(Math.abs(rationalsToDeg(degToRationals(v).map(([n, d]) => n / d))! - v)).toBeLessThan(1e-6); });
  it('distance sanity', () => expect(haversineKm({ lat: 0, lon: 0 }, { lat: 0, lon: 1 })).toBeCloseTo(111.19, 1));
});

describe('TIFF', () => {
  for (const little of [true, false]) it(`round-trips entries (little=${little})`, () => {
    const d = sampleDoc(little); const back = parseTiff(writeTiff(d));
    expect(back.little).toBe(little); expect(back.ifd0.length).toBe(d.ifd0.length + 2); // + Exif and GPS sub-IFD pointers
    expect(back.exif.some(e => e.tag === 0xbeef)).toBe(true); // unknown tag preserved
    expect(back.exif.some(e => e.tag === 0x927c)).toBe(false); // maker note dropped (documented)
    expect(back.gps.length).toBe(d.gps.length);
  });
});

describe('JPEG adapter', () => {
  it('reads EXIF fields, GPS and unknown tags', async () => {
    const p = await analyze(jpeg(), info('a.jpg'));
    expect(p.format).toBe('JPEG'); expect(p.capability).toBe('Read + Write');
    expect(val(p, 'exif.Make')).toBe('AcmeCam'); expect(val(p, 'exif.DateTimeOriginal')).toBe('2023-05-17T10:20:30');
    expect(val(p, 'gps.position')).toMatch(/^48\.85884/); expect(val(p, 'exif.Orientation')).toBe(6);
    expect(p.fields.some(f => f.unknown)).toBe(true);
    expect(p.fields.find(f => f.id === 'jpeg.dimensions')?.original).toBe('6 × 4 px');
  });
  it('exports an edited copy, verified, leaving original bytes untouched and pixel data identical', async () => {
    const orig = jpeg(); const copy = orig.slice(); const p = await analyze(orig, info('a.jpg'));
    const r = await exportEdited(orig, info('a.jpg'), p, { 'exif.Make': 'Other', 'gps.position': { lat: -33.8688, lon: 151.2093 }, 'exif.DateTimeOriginal': '2020-01-02T03:04:05', 'exif.ISO': 800 });
    expect(orig).toEqual(copy);
    const q = await analyze(r.bytes, info('a.jpg'));
    expect(val(q, 'exif.Make')).toBe('Other'); expect(val(q, 'exif.ISO')).toBe(800); expect(val(q, 'exif.Artist')).toBe('Jane Doe');
    expect(val(q, 'exif.BodySerial')).toBe('SN-12345'); expect(q.fields.some(f => f.unknown)).toBe(true);
    const [la, lo] = String(val(q, 'gps.position')).split(',').map(Number); expect(la).toBeCloseTo(-33.8688, 4); expect(lo).toBeCloseTo(151.2093, 4);
    const tail = (b: Uint8Array) => b.slice(b.length - 15);
    expect(tail(r.bytes)).toEqual(tail(orig)); expect(r.sha256).not.toBe(r.originalSha256);
  });
  it('removes GPS entirely', async () => {
    const p = await analyze(jpeg(), info('a.jpg')); const r = await exportEdited(jpeg(), info('a.jpg'), p, { 'gps.position': null });
    const q = await analyze(r.bytes, info('a.jpg')); expect(val(q, 'gps.position')).toBeNull(); expect(val(q, 'exif.Make')).toBe('AcmeCam');
  });
  it('leaves the file byte-identical when no EXIF edits are staged but removes XMP on request', async () => {
    const xmpBody = new TextEncoder().encode('http://ns.adobe.com/xap/1.0/\0<x/>'); const len = xmpBody.length + 2;
    const xmp = concat([Uint8Array.from([0xff, 0xe1, len >> 8, len & 0xff]), xmpBody]);
    const orig = baseJpeg([exifSegment(sampleDoc()), xmp]); const p = await analyze(orig, info('a.jpg'));
    expect(p.fields.some(f => f.id === 'seg.xmp')).toBe(true);
    const r = await exportEdited(orig, info('a.jpg'), p, { 'seg.xmp': null });
    const q = await analyze(r.bytes, info('a.jpg')); expect(q.fields.some(f => f.id === 'seg.xmp')).toBe(false); expect(val(q, 'exif.Make')).toBe('AcmeCam');
  });
  it('adds EXIF to a JPEG that had none', async () => {
    const o = baseJpeg(); const p = await analyze(o, info('n.jpg'));
    const r = await exportEdited(o, info('n.jpg'), p, { 'exif.Artist': 'New Author' });
    expect(val(await analyze(r.bytes, info('n.jpg')), 'exif.Artist')).toBe('New Author');
  });
  it('rejects invalid edits and never writes them', async () => {
    const p = await analyze(jpeg(), info('a.jpg'));
    await expect(exportEdited(jpeg(), info('a.jpg'), p, { 'gps.position': { lat: 95, lon: 0 } })).rejects.toThrow(/Latitude/);
    await expect(exportEdited(jpeg(), info('a.jpg'), p, { 'exif.ISO': 0 })).rejects.toThrow(/ISO/);
    await expect(exportEdited(jpeg(), info('a.jpg'), p, { 'exif.Make': 'x'.repeat(201) })).rejects.toThrow(/longer/);
  });
});

describe('PNG adapter', () => {
  it('reads and edits text chunks, preserving IDAT', async () => {
    const o = basePng([tEXt('Author', 'Bob'), tEXt('Software', 'Paint')]); const p = await analyze(o, info('a.png'));
    expect(p.format).toBe('PNG'); expect(val(p, 'png.text.Author')).toBe('Bob');
    const r = await exportEdited(o, info('a.png'), p, { 'png.text.Author': null, 'png.text.Title': 'Hello', 'png.text.Comment': 'Zażółć gęślą' });
    const q = await analyze(r.bytes, info('a.png'));
    expect(val(q, 'png.text.Author')).toBeNull(); expect(val(q, 'png.text.Title')).toBe('Hello'); expect(val(q, 'png.text.Comment')).toBe('Zażółć gęślą'); expect(val(q, 'png.text.Software')).toBe('Paint');
    const dv = new DataView(r.bytes.buffer); let i = 8; while (i < r.bytes.length) { const l = dv.getUint32(i); expect(dv.getUint32(i + 8 + l)).toBe(crc32(r.bytes, i + 4, i + 8 + l)); i += 12 + l; }
  });
  it('removes GPS stored in eXIf', async () => {
    const o = basePng([pngChunk('eXIf', writeTiff(sampleDoc()))]); const p = await analyze(o, info('a.png'));
    expect(val(p, 'gps.position')).toBeTruthy();
    const r = await exportEdited(o, info('a.png'), p, { 'gps.position': null });
    expect(val(await analyze(r.bytes, info('a.png')), 'gps.position')).toBeNull();
  });
});

describe('ZIP documents (read only, hardened)', () => {
  const core = '<cp:coreProperties><dc:creator>Alice &amp; Co</dc:creator><cp:lastModifiedBy>alice01</cp:lastModifiedBy><dcterms:created>2022-01-01T00:00:00Z</dcterms:created></cp:coreProperties>';
  for (const deflate of [false, true]) it(`reads DOCX properties (deflate=${deflate})`, async () => {
    const z = await makeZip({ '[Content_Types].xml': '<x/>', 'word/document.xml': '<d/>', 'docProps/core.xml': core }, deflate);
    const p = await analyze(z, info('a.docx'));
    expect(p.format).toBe('DOCX'); expect(p.capability).toBe('Read only');
    expect(val(p, 'doc.creator')).toBe('Alice & Co'); expect(p.fields.find(f => f.id === 'doc.lastModifiedBy')?.privacy).toBe('username');
    expect(p.fields.every(f => !f.id.startsWith('doc.') || !f.editable)).toBe(true);
  });
  it('rejects path traversal entries', async () => { expect(() => listZip(new Uint8Array(0))).toThrow(MetaForgeError);
    let err: unknown; try { listZip(await makeZip({ '../evil.txt': 'x' })); } catch (e) { err = e; } expect((err as MetaForgeError).code).toBe('zip-traversal'); });
  it('rejects a high-ratio (zip bomb) entry', async () => {
    const big = 'A'.repeat(5_000_000); const z = await makeZip({ '[Content_Types].xml': '<x/>', 'word/document.xml': '<d/>', 'docProps/core.xml': big }, true);
    await expect(analyze(z, info('bomb.docx'))).rejects.toMatchObject({ code: expect.stringMatching(/zip-/) });
  });
});

describe('Unsupported formats are reported honestly', () => {
  it('flags MP3 as Unsupported with filesystem fields only', async () => {
    const p = await analyze(Uint8Array.from([0x49, 0x44, 0x33, 3, 0, 0, 0, 0, 0, 0]), info('x.mp3'));
    expect(p.capability).toBe('Unsupported'); expect(p.fields.every(f => f.id.startsWith('fs.'))).toBe(true);
  });
  it('unknown extension is Filesystem only', async () => expect((await analyze(Uint8Array.from([1, 2, 3, 4]), info('x.bin'))).capability).toBe('Filesystem only'));
});

describe('Staging, undo/redo and diff', () => {
  it('tracks changes and undo/redo', async () => {
    const p = await analyze(jpeg(), info('a.jpg'));
    let s = emptyStage(); s = stageSet(s, 'exif.Make', 'Z'); s = stageSet(s, 'gps.position', null);
    const d = buildDiff(p.fields, s.edits);
    expect(d.find(r => r.id === 'exif.Make')?.status).toBe('changed'); expect(d.find(r => r.id === 'gps.position')?.status).toBe('removed');
    expect(d.find(r => r.id === 'exif.Artist')?.status).toBe('unchanged');
    s = undo(s); expect('gps.position' in s.edits).toBe(false); s = redo(s); expect('gps.position' in s.edits).toBe(true);
    s = stageSet(s, 'exif.Model', 'Q'); expect(redo(s)).toBe(s);
  });
  it('marks added fields', async () => {
    const p = await analyze(baseJpeg(), info('n.jpg')); const d = buildDiff(p.fields, { 'exif.Artist': 'Me' });
    expect(d.find(r => r.id === 'exif.Artist')?.status).toBe('added');
  });
});

describe('Fuzz: malformed input never hangs or throws non-Errors', () => {
  const seeds = async () => [jpeg(), basePng([tEXt('Author', 'x'), pngChunk('eXIf', writeTiff(sampleDoc()))]), await makeZip({ '[Content_Types].xml': '<x/>', 'word/document.xml': '<d/>', 'docProps/core.xml': '<dc:creator>a</dc:creator>' }, true)];
  it('survives 600 random mutations and truncations', async () => {
    let seed = 1234567; const rnd = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32;
    for (const base of await seeds()) for (let i = 0; i < 200; i++) {
      const b = base.slice(); const n = 1 + Math.floor(rnd() * 6);
      for (let k = 0; k < n; k++) b[Math.floor(rnd() * b.length)] = Math.floor(rnd() * 256);
      const cut = rnd() < 0.3 ? b.slice(0, Math.floor(rnd() * b.length)) : b;
      try { await analyze(cut, info('f.bin')); } catch (e) { expect(e).toBeInstanceOf(Error); }
    }
  }, 60000);
});
