import { makeAscii, makeRationals, makeByte, makeShort, writeTiff, type IfdEntry, type TiffDoc, degToRationals } from '../core/adapters/tiff';
import { crc32 } from '../core/adapters/crc32';

/** Minimal structurally-valid JPEG (no real image content). Synthetic: NOT a camera file. */
export function baseJpeg(extraSegments: Uint8Array[] = []): Uint8Array {
  const sof = new Uint8Array([0xff, 0xc0, 0, 11, 8, 0, 4, 0, 6, 1, 1, 0x11, 0]);
  const sos = new Uint8Array([0xff, 0xda, 0, 8, 1, 1, 0, 0, 0x3f, 0, 0x12, 0x34, 0x56, 0xff, 0xd9]);
  const parts = [new Uint8Array([0xff, 0xd8]), ...extraSegments, sof, sos];
  return concat(parts);
}
export function concat(parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((a, p) => a + p.length, 0)); let o = 0;
  for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
}
export function exifSegment(doc: TiffDoc): Uint8Array {
  const t = writeTiff(doc); const len = t.length + 8;
  const seg = new Uint8Array(len + 2);
  seg.set([0xff, 0xe1, len >> 8, len & 0xff, 0x45, 0x78, 0x69, 0x66, 0, 0]); seg.set(t, 10);
  return seg;
}
export function sampleDoc(little = true): TiffDoc {
  const ifd0: IfdEntry[] = [makeAscii(0x010f, 'AcmeCam'), makeAscii(0x0110, 'X100'), makeAscii(0x013b, 'Jane Doe'), makeShort(0x0112, 6, little)];
  const exif: IfdEntry[] = [makeAscii(0x9003, '2023:05:17 10:20:30'), makeAscii(0xa431, 'SN-12345'), makeShort(0x8827, 400, little),
    { tag: 0xbeef, type: 7, count: 3, data: Uint8Array.from([1, 2, 3]) }, { tag: 0x927c, type: 7, count: 4, data: Uint8Array.from([9, 9, 9, 9]) }];
  const gps: IfdEntry[] = [makeByte(0, [2, 3, 0, 0]), makeAscii(1, 'N'), makeRationals(2, degToRationals(48.858844), little), makeAscii(3, 'E'), makeRationals(4, degToRationals(2.294351), little)];
  return { little, ifd0, exif, gps, hasThumbnail: false, hasMakerNote: true, hasInterop: false };
}

export function pngChunk(type: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + data.length); const dv = new DataView(out.buffer);
  dv.setUint32(0, data.length); for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
  out.set(data, 8); dv.setUint32(8 + data.length, crc32(out, 4, 8 + data.length)); return out;
}
export function basePng(extra: Uint8Array[] = []): Uint8Array {
  const ihdr = new Uint8Array(13); const dv = new DataView(ihdr.buffer); dv.setUint32(0, 2); dv.setUint32(4, 3); ihdr[8] = 8; ihdr[9] = 2;
  const idat = pngChunk('IDAT', Uint8Array.from([1, 2, 3, 4, 5, 6, 7, 8]));
  return concat([Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), pngChunk('IHDR', ihdr), ...extra, idat, pngChunk('IEND', new Uint8Array(0))]);
}
export const tEXt = (k: string, v: string) => pngChunk('tEXt', Uint8Array.from([...k, '\0', ...v].map(c => c.charCodeAt(0))));

/** Builds a ZIP. `deflate` uses CompressionStream('deflate-raw'). */
export async function makeZip(files: Record<string, string>, deflate = false): Promise<Uint8Array> {
  const enc = new TextEncoder(); const locals: Uint8Array[] = []; const cds: Uint8Array[] = []; let off = 0;
  for (const [name, content] of Object.entries(files)) {
    const nb = enc.encode(name); const raw = enc.encode(content);
    let data: Uint8Array = raw; let method = 0;
    if (deflate) {
      const cs = new CompressionStream('deflate-raw'); const w = cs.writable.getWriter(); void w.write(raw as unknown as BufferSource); void w.close();
      const chunks: Uint8Array[] = []; const r = cs.readable.getReader();
      for (;;) { const { done, value } = await r.read(); if (done) break; chunks.push(value); }
      data = concat(chunks); method = 8;
    }
    const lh = new Uint8Array(30 + nb.length); const d = new DataView(lh.buffer);
    d.setUint32(0, 0x04034b50, true); d.setUint16(4, 20, true); d.setUint16(8, method, true);
    d.setUint32(18, data.length, true); d.setUint32(22, raw.length, true); d.setUint16(26, nb.length, true); lh.set(nb, 30);
    locals.push(lh, data);
    const cd = new Uint8Array(46 + nb.length); const c = new DataView(cd.buffer);
    c.setUint32(0, 0x02014b50, true); c.setUint16(10, method, true); c.setUint32(20, data.length, true); c.setUint32(24, raw.length, true);
    c.setUint16(28, nb.length, true); c.setUint32(42, off, true); cd.set(nb, 46); cds.push(cd);
    off += lh.length + data.length;
  }
  const cdBytes = concat(cds); const eocd = new Uint8Array(22); const e = new DataView(eocd.buffer);
  e.setUint32(0, 0x06054b50, true); e.setUint16(8, cds.length, true); e.setUint16(10, cds.length, true); e.setUint32(12, cdBytes.length, true); e.setUint32(16, off, true);
  return concat([...locals, cdBytes, eocd]);
}
