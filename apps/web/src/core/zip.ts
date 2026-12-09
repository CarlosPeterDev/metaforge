import { LIMITS, MetaForgeError } from './model';

export interface ZipEntry { name: string; method: number; compSize: number; size: number; localOffset: number }

/** Reads the central directory only. Applies entry-count, size and path-traversal limits. */
export function listZip(bytes: Uint8Array): ZipEntry[] {
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let eocd = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 22 - 65535); i--) {
    if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new MetaForgeError('ZIP end-of-central-directory not found', 'zip-eocd');
  const count = dv.getUint16(eocd + 10, true);
  let p = dv.getUint32(eocd + 16, true);
  if (count > LIMITS.maxZipEntries) throw new MetaForgeError('ZIP has too many entries', 'zip-entries');
  const entries: ZipEntry[] = []; let total = 0;
  for (let i = 0; i < count; i++) {
    if (p + 46 > bytes.length || dv.getUint32(p, true) !== 0x02014b50) throw new MetaForgeError('Corrupt ZIP central directory', 'zip-cd');
    const method = dv.getUint16(p + 10, true);
    const compSize = dv.getUint32(p + 20, true), size = dv.getUint32(p + 24, true);
    const nl = dv.getUint16(p + 28, true), el = dv.getUint16(p + 30, true), cl = dv.getUint16(p + 32, true);
    const localOffset = dv.getUint32(p + 42, true);
    if (p + 46 + nl > bytes.length) throw new MetaForgeError('Corrupt ZIP entry name', 'zip-name');
    const name = new TextDecoder().decode(bytes.subarray(p + 46, p + 46 + nl));
    if (name.startsWith('/') || name.split(/[\\/]/).includes('..')) throw new MetaForgeError(`Unsafe ZIP path rejected: ${name}`, 'zip-traversal');
    total += size;
    if (total > LIMITS.maxZipTotalBytes * 16) throw new MetaForgeError('ZIP declares an unreasonable total size', 'zip-bomb');
    entries.push({ name, method, compSize, size, localOffset });
    p += 46 + nl + el + cl;
  }
  return entries;
}

/** Inflates a single entry with a hard output cap and ratio check (ZIP-bomb defence). */
export async function readZipEntry(bytes: Uint8Array, e: ZipEntry, maxBytes = LIMITS.maxZipEntryBytes): Promise<Uint8Array> {
  if (e.size > maxBytes) throw new MetaForgeError(`ZIP entry too large: ${e.name}`, 'zip-entry-size');
  if (e.compSize > 0 && e.size / e.compSize > LIMITS.maxZipRatio) throw new MetaForgeError(`Suspicious compression ratio: ${e.name}`, 'zip-ratio');
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const lo = e.localOffset;
  if (lo + 30 > bytes.length || dv.getUint32(lo, true) !== 0x04034b50) throw new MetaForgeError('Corrupt ZIP local header', 'zip-local');
  const start = lo + 30 + dv.getUint16(lo + 26, true) + dv.getUint16(lo + 28, true);
  const raw = bytes.subarray(start, start + e.compSize);
  if (e.method === 0) return raw.slice();
  if (e.method !== 8) throw new MetaForgeError(`Unsupported ZIP compression method ${e.method}`, 'zip-method');
  const ds = new DecompressionStream('deflate-raw');
  const w = ds.writable.getWriter();
  void w.write(raw as unknown as BufferSource).then(() => w.close()).catch(() => {});
  const reader = ds.readable.getReader();
  const chunks: Uint8Array[] = []; let got = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    got += value.length;
    if (got > maxBytes) { await reader.cancel(); throw new MetaForgeError(`ZIP entry expands beyond limit: ${e.name}`, 'zip-expand'); }
    chunks.push(value);
  }
  const out = new Uint8Array(got); let o = 0;
  for (const c of chunks) { out.set(c, o); o += c.length; }
  return out;
}
