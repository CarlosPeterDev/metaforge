import type { Field, StagedEdits } from './model';

export interface RecipeLike { removePrivacy: string[]; set: StagedEdits }

/** Builds staged edits for a recipe. Only fields the format can really remove/write are staged; others are reported as skipped. */
export function recipeEdits(fields: Field[], r: RecipeLike, writable: boolean): { edits: StagedEdits; skipped: string[] } {
  const edits: StagedEdits = {}; const skipped: string[] = [];
  const has = (f: Field) => f.value !== null && f.value !== '' || f.removableOnly;
  for (const f of fields) {
    if (!f.privacy || !r.removePrivacy.includes(f.privacy) || !has(f)) continue;
    if (writable && (f.editable || f.removableOnly)) edits[f.id] = null; else skipped.push(f.label);
  }
  if (r.removePrivacy.includes('gps')) {
    if (edits['gps.position'] === null) { delete edits['gps.altitude']; delete edits['gps.direction']; }
  }
  for (const [id, v] of Object.entries(r.set)) {
    const f = fields.find(x => x.id === id);
    if (f && writable && f.editable) edits[id] = v; else skipped.push(f?.label ?? id);
  }
  return { edits, skipped };
}

export const PRIVACY_INFO: Record<string, { label: string; consequence: string }> = {
  gps: { label: 'GPS coordinates', consequence: 'Photos will no longer show where they were taken. Map apps and photo libraries cannot place them on a map.' },
  device: { label: 'Device identifiers', consequence: 'Make, model and serial numbers are removed. Some software uses them to apply lens or colour corrections.' },
  camera: { label: 'Camera information', consequence: 'Lens details are removed. Photo organisers cannot filter by lens.' },
  author: { label: 'Author names', consequence: 'Authorship and owner names are removed. This can weaken your ability to show who created the file.' },
  username: { label: 'Usernames', consequence: 'Account or login names recorded by the creating app are removed.' },
  thumbnail: { label: 'Embedded thumbnails', consequence: 'Preview thumbnails are dropped. A stale thumbnail may still show an older, uncropped version of the picture, so removal is a privacy gain.' },
  hidden: { label: 'Hidden metadata', consequence: 'Vendor notes, XMP, comments and similar blocks are removed. Some editors lose non-destructive edit history stored there.' },
  document: { label: 'Document properties', consequence: 'Company/manager and similar properties are removed.' },
  filesystem: { label: 'File-system information', consequence: 'File-system timestamps are not stored in the file and cannot be removed from inside it. Exported copies get new timestamps from your system.' },
};
