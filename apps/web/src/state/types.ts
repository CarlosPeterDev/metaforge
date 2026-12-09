import type { ParsedFile, StagedEdits } from '../core/model';
import type { FileInfo } from '../core/registry';

export type Stage = 'selected' | 'reading' | 'processing' | 'ready' | 'temp-stored' | 'export-ready' | 'exported' | 'removed';
export const STAGE_LABEL: Record<Stage, string> = {
  selected: 'Selected from device', reading: 'Reading locally', processing: 'Processing in browser',
  ready: 'Held in browser memory only', 'temp-stored': 'Temporary copy stored locally (IndexedDB)',
  'export-ready': 'Export ready', exported: 'Exported', removed: 'Removed from temporary workspace',
};

export interface OpenFile { info: FileInfo; bytes: Uint8Array; parsed: ParsedFile; }
export interface HistoryEntry { id: string; at: number; fileName: string; action: string; ok: boolean; detail: string; originalSha256?: string; outputSha256?: string }
export interface Recipe { id: string; name: string; builtin?: boolean; removePrivacy: string[]; set: StagedEdits }
export interface Settings { theme: 'system' | 'light' | 'dark'; dir: 'auto' | 'ltr' | 'rtl'; retainCopies: boolean }
export const DEFAULT_SETTINGS: Settings = { theme: 'system', dir: 'auto', retainCopies: false };
export type Route = 'dashboard' | 'explorer' | 'editor' | 'privacy' | 'batch' | 'templates' | 'history' | 'settings' | 'about';
export const ROUTES: { id: Route; label: string; icon: string }[] = [
  { id: 'dashboard', label: 'Dashboard', icon: '⌂' }, { id: 'explorer', label: 'Metadata Explorer', icon: '☰' },
  { id: 'editor', label: 'Editor', icon: '✎' }, { id: 'privacy', label: 'Privacy Inspector', icon: '⚑' },
  { id: 'batch', label: 'Batch Processor', icon: '⧉' }, { id: 'templates', label: 'Templates', icon: '❖' },
  { id: 'history', label: 'History', icon: '↺' }, { id: 'settings', label: 'Settings', icon: '⚙' }, { id: 'about', label: 'About MetaForge', icon: 'ⓘ' },
];
export const BUILTIN_RECIPES: Recipe[] = [
  { id: 'b-gps', name: 'Remove GPS metadata', builtin: true, removePrivacy: ['gps'], set: {} },
  { id: 'b-author', name: 'Remove author information', builtin: true, removePrivacy: ['author', 'username'], set: {} },
  { id: 'b-device', name: 'Remove device identifiers (keep camera settings)', builtin: true, removePrivacy: ['device'], set: {} },
  { id: 'b-all', name: 'Remove all detected privacy metadata', builtin: true, removePrivacy: ['gps', 'author', 'username', 'device', 'thumbnail', 'hidden', 'document'], set: {} },
];
