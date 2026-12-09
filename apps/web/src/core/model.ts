/** Shared metadata model used by every platform host. */

export type CategoryId =
  | 'general' | 'file' | 'dates' | 'device' | 'gps' | 'camera'
  | 'author' | 'copyright' | 'media' | 'embedded' | 'app' | 'privacy';

export const CATEGORIES: { id: CategoryId; label: string }[] = [
  { id: 'general', label: 'General information' },
  { id: 'file', label: 'File properties' },
  { id: 'dates', label: 'Creation and modification' },
  { id: 'device', label: 'Device and software' },
  { id: 'gps', label: 'GPS and location' },
  { id: 'camera', label: 'Camera information' },
  { id: 'author', label: 'Author and ownership' },
  { id: 'copyright', label: 'Copyright and licensing' },
  { id: 'media', label: 'Media properties' },
  { id: 'embedded', label: 'Embedded metadata' },
  { id: 'app', label: 'Application-specific metadata' },
  { id: 'privacy', label: 'Security and privacy indicators' },
];

export type Capability =
  | 'Read + Write' | 'Read only' | 'Limited' | 'Filesystem only' | 'Unsupported' | 'Not verified';

/** How a field is edited. `none` means read-only. */
export type FieldKind = 'text' | 'multiline' | 'datetime' | 'select' | 'number' | 'gps' | 'none';

export interface Field {
  /** Stable id such as `exif.Make`. */
  id: string;
  category: CategoryId;
  label: string;
  /** Raw value as stored in the file (display string). */
  original: string;
  /** Interpreted value used by editors. `null` when the field is absent. */
  value: string | number | null;
  kind: FieldKind;
  editable: boolean;
  /** Why it is not editable (shown in the UI). */
  readOnlyReason?: string;
  /** True when the field exists only as a removable block (thumbnail, XMP...). */
  removableOnly?: boolean;
  /** Privacy flag shown by the Privacy Inspector. */
  privacy?: PrivacyKind;
  options?: { value: number; label: string }[];
  min?: number; max?: number; maxLength?: number;
  unknown?: boolean;
}

export type PrivacyKind =
  | 'gps' | 'device' | 'camera' | 'author' | 'username' | 'thumbnail'
  | 'hidden' | 'document' | 'filesystem';

export interface GpsValue {
  lat: number; lon: number; alt?: number | null; direction?: number | null;
}

export interface ParsedFile {
  format: string;
  capability: Capability;
  fields: Field[];
  notes: string[];
  /** Opaque adapter state needed for writing. */
  internal: unknown;
}

/** Staged edits. `null` means "remove this field". */
export type StagedValue = string | number | GpsValue | null;
export type StagedEdits = Record<string, StagedValue>;

export interface FormatAdapter {
  id: string;
  label: string;
  extensions: string[];
  capability: Capability;
  limitations: string[];
  detect(bytes: Uint8Array): boolean;
  parse(bytes: Uint8Array, fileName: string): ParsedFile | Promise<ParsedFile>;
  /** Present only when the adapter can safely write. */
  write?(bytes: Uint8Array, parsed: ParsedFile, edits: StagedEdits): Uint8Array;
}

export class MetaForgeError extends Error {
  constructor(message: string, public code: string) { super(message); this.name = 'MetaForgeError'; }
}

/** Hard limits applied to every untrusted input. */
export const LIMITS = {
  maxFileBytes: 512 * 1024 * 1024,
  maxZipEntries: 2000,
  maxZipEntryBytes: 8 * 1024 * 1024,
  maxZipTotalBytes: 64 * 1024 * 1024,
  maxZipRatio: 200,
  maxIfdEntries: 2000,
  maxIfdDepth: 4,
  maxXmlBytes: 2 * 1024 * 1024,
};
