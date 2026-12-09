import { LIMITS, MetaForgeError, type Field, type FormatAdapter, type ParsedFile } from '../model';
import { listZip, readZipEntry } from '../zip';

const ENT: Record<string, string> = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&apos;': "'" };
const unescapeXml = (s: string) => s.replace(/&(amp|lt|gt|quot|apos);/g, m => ENT[m]!).replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Math.min(Number(n), 0x10ffff)));
/** Minimal tag-text lookup. No DOM, no entity expansion beyond the five XML basics, nothing is executed. */
export function tagText(xml: string, tag: string): string | null {
  const m = new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</${tag}>`).exec(xml);
  return m ? unescapeXml(m[1]!.trim()) : null;
}

type Flavor = 'docx' | 'xlsx' | 'pptx' | 'odf' | 'epub' | 'zip';
const label: Record<Flavor, string> = { docx: 'DOCX', xlsx: 'XLSX', pptx: 'PPTX', odf: 'OpenDocument', epub: 'EPUB', zip: 'ZIP' };

async function text(bytes: Uint8Array, entries: ReturnType<typeof listZip>, name: string): Promise<string | null> {
  const e = entries.find(x => x.name === name);
  if (!e) return null;
  const data = await readZipEntry(bytes, e, LIMITS.maxXmlBytes);
  return new TextDecoder().decode(data);
}

async function parse(bytes: Uint8Array): Promise<ParsedFile> {
  const entries = listZip(bytes);
  const names = new Set(entries.map(e => e.name));
  let flavor: Flavor = 'zip';
  if (names.has('[Content_Types].xml')) flavor = names.has('word/document.xml') ? 'docx' : names.has('xl/workbook.xml') ? 'xlsx' : names.has('ppt/presentation.xml') ? 'pptx' : 'zip';
  else if (names.has('mimetype') && names.has('META-INF/manifest.xml')) {
    const mt = await text(bytes, entries, 'mimetype');
    flavor = mt?.startsWith('application/epub+zip') ? 'epub' : mt?.startsWith('application/vnd.oasis.opendocument') ? 'odf' : 'zip';
  }
  const fields: Field[] = []; const notes: string[] = [];
  const ro = (id: string, cat: Field['category'], lab: string, v: string | null, privacy?: Field['privacy']) => {
    if (v == null || v === '') return;
    fields.push({ id, category: cat, label: lab, original: v, value: v, kind: 'none', editable: false, readOnlyReason: 'Writing to this format is not implemented; it is read-only.', privacy });
  };
  if (flavor === 'docx' || flavor === 'xlsx' || flavor === 'pptx') {
    const core = (await text(bytes, entries, 'docProps/core.xml')) ?? '';
    const app = (await text(bytes, entries, 'docProps/app.xml')) ?? '';
    ro('doc.title', 'general', 'Title', tagText(core, 'dc:title'));
    ro('doc.subject', 'general', 'Subject', tagText(core, 'dc:subject'));
    ro('doc.keywords', 'general', 'Keywords', tagText(core, 'cp:keywords'));
    ro('doc.creator', 'author', 'Author', tagText(core, 'dc:creator'), 'author');
    ro('doc.lastModifiedBy', 'author', 'Last modified by', tagText(core, 'cp:lastModifiedBy'), 'username');
    ro('doc.created', 'dates', 'Created', tagText(core, 'dcterms:created'));
    ro('doc.modified', 'dates', 'Modified', tagText(core, 'dcterms:modified'));
    ro('doc.application', 'device', 'Application', tagText(app, 'Application'));
    ro('doc.company', 'author', 'Company', tagText(app, 'Company'), 'document');
    ro('doc.manager', 'author', 'Manager', tagText(app, 'Manager'), 'document');
    if (names.has('word/comments.xml')) fields.push({ id: 'doc.comments', category: 'privacy', label: 'Document contains comments', original: 'present', value: 'present', kind: 'none', editable: false, privacy: 'hidden' });
    if (names.has('word/vbaProject.bin') || names.has('xl/vbaProject.bin') || names.has('ppt/vbaProject.bin')) fields.push({ id: 'doc.macros', category: 'privacy', label: 'Contains VBA macros (never executed)', original: 'present', value: 'present', kind: 'none', editable: false, privacy: 'hidden' });
  } else if (flavor === 'odf') {
    const meta = (await text(bytes, entries, 'meta.xml')) ?? '';
    ro('doc.title', 'general', 'Title', tagText(meta, 'dc:title'));
    ro('doc.creator', 'author', 'Author', tagText(meta, 'dc:creator'), 'author');
    ro('doc.initialCreator', 'author', 'Initial creator', tagText(meta, 'meta:initial-creator'), 'author');
    ro('doc.created', 'dates', 'Created', tagText(meta, 'meta:creation-date'));
    ro('doc.modified', 'dates', 'Modified', tagText(meta, 'dc:date'));
    ro('doc.application', 'device', 'Generator', tagText(meta, 'meta:generator'));
  } else if (flavor === 'epub') {
    const opf = entries.find(e => e.name.toLowerCase().endsWith('.opf'));
    const x = opf ? await readZipEntry(bytes, opf, LIMITS.maxXmlBytes).then(d => new TextDecoder().decode(d)) : '';
    ro('doc.title', 'general', 'Title', tagText(x, 'dc:title'));
    ro('doc.creator', 'author', 'Author', tagText(x, 'dc:creator'), 'author');
    ro('doc.publisher', 'author', 'Publisher', tagText(x, 'dc:publisher'));
    ro('doc.date', 'dates', 'Publication date', tagText(x, 'dc:date'));
    ro('doc.language', 'general', 'Language', tagText(x, 'dc:language'));
  }
  fields.push({ id: 'zip.entries', category: 'embedded', label: 'Archive entries', original: String(entries.length), value: entries.length, kind: 'none', editable: false });
  notes.push(`${label[flavor]} metadata is read-only in this version. Remove-by-rewrite is not implemented because rewriting ZIP containers safely needs separate verification.`);
  return { format: label[flavor], capability: 'Read only', fields, notes, internal: { flavor } };
}

export const zipDocAdapter: FormatAdapter = {
  id: 'zipdoc', label: 'ZIP-based documents (DOCX, XLSX, PPTX, ODF, EPUB, ZIP)', extensions: ['docx', 'xlsx', 'pptx', 'odt', 'ods', 'odp', 'epub', 'zip'], capability: 'Read only',
  limitations: ['Read only. Core document properties are read; nothing is modified.', 'Embedded content is never executed; macros are only reported.', 'ZIP64 archives and encrypted entries are not supported.'],
  detect: b => b.length > 4 && b[0] === 0x50 && b[1] === 0x4b && (b[2] === 3 || b[2] === 5),
  parse: b => { if (b.length > LIMITS.maxFileBytes) throw new MetaForgeError('File too large', 'too-large'); return parse(b); },
};
