import type { Capability, Field, FormatAdapter, ParsedFile } from './model';
import { jpegAdapter } from './adapters/jpeg';
import { pngAdapter } from './adapters/png';
import { zipDocAdapter } from './adapters/zipdoc';

export const ADAPTERS: FormatAdapter[] = [jpegAdapter, pngAdapter, zipDocAdapter];

/** Formats named in the product spec that have no metadata adapter yet. Reported honestly in the UI and FORMAT_SUPPORT.md. */
export const UNIMPLEMENTED: { name: string; extensions: string[]; capability: Capability; note: string }[] = [
  { name: 'TIFF / RAW', extensions: ['tif', 'tiff', 'dng', 'cr2', 'nef', 'arw'], capability: 'Unsupported', note: 'No adapter yet. Only filesystem properties are shown.' },
  { name: 'WebP', extensions: ['webp'], capability: 'Unsupported', note: 'No adapter yet.' },
  { name: 'HEIC / HEIF', extensions: ['heic', 'heif'], capability: 'Unsupported', note: 'No adapter yet.' },
  { name: 'MP3 / FLAC / OGG / OPUS / WAV / M4A', extensions: ['mp3', 'flac', 'ogg', 'opus', 'wav', 'm4a'], capability: 'Unsupported', note: 'No audio tag adapter yet.' },
  { name: 'MP4 / MOV / MKV / WebM / AVI', extensions: ['mp4', 'mov', 'mkv', 'webm', 'avi'], capability: 'Unsupported', note: 'No container adapter yet.' },
  { name: 'PDF', extensions: ['pdf'], capability: 'Unsupported', note: 'No PDF adapter yet.' },
  { name: 'TAR', extensions: ['tar'], capability: 'Unsupported', note: 'No TAR adapter yet.' },
];

export interface FileInfo { name: string; size: number; type: string; lastModified: number }

export function detectAdapter(bytes: Uint8Array): FormatAdapter | null {
  return ADAPTERS.find(a => a.detect(bytes)) ?? null;
}

export function fileSystemFields(info: FileInfo): Field[] {
  const ro = (id: string, category: Field['category'], label: string, v: string, privacy?: Field['privacy']): Field => ({
    id, category, label, original: v, value: v, kind: 'none', editable: false, privacy,
    readOnlyReason: 'File-system value. The browser cannot change it; it is not stored inside the file.',
  });
  return [
    ro('fs.name', 'general', 'File name', info.name),
    ro('fs.size', 'file', 'File size', `${info.size.toLocaleString('en-US')} bytes`),
    ro('fs.type', 'file', 'MIME type reported by browser', info.type || '(none)'),
    ro('fs.modified', 'dates', 'File-system modified time', info.lastModified ? new Date(info.lastModified).toISOString() : '(unknown)', 'filesystem'),
  ];
}

export async function analyze(bytes: Uint8Array, info: FileInfo): Promise<ParsedFile> {
  const adapter = detectAdapter(bytes);
  const fs = fileSystemFields(info);
  if (!adapter) {
    const ext = info.name.split('.').pop()?.toLowerCase() ?? '';
    const known = UNIMPLEMENTED.find(u => u.extensions.includes(ext));
    return {
      format: known?.name ?? 'Unknown', capability: known ? 'Unsupported' : 'Filesystem only', fields: fs,
      notes: [known ? known.note : 'Format not recognised. Only filesystem properties are shown.'], internal: null,
    };
  }
  const parsed = await adapter.parse(bytes, info.name);
  return { ...parsed, fields: [...fs, ...parsed.fields] };
}

export function adapterFor(parsed: ParsedFile): FormatAdapter | null {
  return ADAPTERS.find(a => a.label.startsWith(parsed.format) || a.id === parsed.format.toLowerCase()) ?? (parsed.format === 'JPEG' ? jpegAdapter : parsed.format === 'PNG' ? pngAdapter : null);
}
