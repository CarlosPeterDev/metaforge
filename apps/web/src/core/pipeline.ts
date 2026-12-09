import { MetaForgeError, type Field, type ParsedFile, type StagedEdits, type StagedValue } from './model';
import { adapterFor, analyze, type FileInfo } from './registry';
import { validateCoords } from './gps';

export async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const d = await crypto.subtle.digest('SHA-256', bytes as unknown as BufferSource);
  return [...new Uint8Array(d)].map(b => b.toString(16).padStart(2, '0')).join('');
}

/** Checks a reparsed output against the staged edits. Returns problems (empty = verified). */
export function verifyOutput(before: Field[], after: ParsedFile, edits: StagedEdits): string[] {
  const problems: string[] = [];
  const byId = new Map(after.fields.map(f => [f.id, f]));
  for (const [id, want] of Object.entries(edits)) {
    const f = byId.get(id);
    const label = before.find(b => b.id === id)?.label ?? id;
    const v = f?.value ?? null;
    if (want === null || want === '') {
      if (v !== null && v !== '') problems.push(`${label}: expected to be removed but is still present`);
      continue;
    }
    if (!f) { problems.push(`${label}: missing from output`); continue; }
    if (typeof want === 'object') {
      const [la, lo] = String(v).split(',').map(Number);
      if (la == null || lo == null || Math.abs(la - want.lat) > 1e-4 || Math.abs(lo - want.lon) > 1e-4) problems.push(`${label}: coordinates differ after write`);
    } else if (typeof want === 'number') {
      if (typeof v !== 'number' || Math.abs(v - want) > 0.01) problems.push(`${label}: expected ${want} but found ${String(v)}`);
    } else if (String(v) !== want) problems.push(`${label}: value differs after write`);
  }
  return problems;
}

export function validateEdits(edits: StagedEdits): string[] {
  const errs: string[] = [];
  const p = edits['gps.position'];
  if (p && typeof p === 'object') { const c = validateCoords(p.lat, p.lon); if (!c.ok) errs.push(c.error ?? 'Invalid coordinates'); }
  return errs;
}

export interface ExportResult { bytes: Uint8Array; sha256: string; originalSha256: string; verification: 'verified'; }

/** Safe export: stage → validate → write temp output → reopen → verify. Never touches the original bytes. */
export async function exportEdited(original: Uint8Array, info: FileInfo, parsed: ParsedFile, edits: StagedEdits): Promise<ExportResult> {
  const adapter = adapterFor(parsed);
  if (!adapter?.write) throw new MetaForgeError(`Writing ${parsed.format} is not supported`, 'no-writer');
  const errs = validateEdits(edits);
  if (errs.length) throw new MetaForgeError(errs.join(' '), 'invalid-edits');
  const originalSha256 = await sha256Hex(original);
  const out = adapter.write(original, parsed, edits);
  const reopened = await analyze(out, info);
  if (reopened.format !== parsed.format) throw new MetaForgeError('Output was not recognised as the same format', 'verify-format');
  const problems = verifyOutput(parsed.fields, reopened, edits);
  if (problems.length) throw new MetaForgeError(`Verification failed: ${problems.join('; ')}`, 'verify-failed');
  return { bytes: out, sha256: await sha256Hex(out), originalSha256, verification: 'verified' };
}

export type { StagedValue };
