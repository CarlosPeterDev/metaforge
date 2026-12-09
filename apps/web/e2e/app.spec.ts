import { test, expect } from '@playwright/test';
import { AxeBuilder } from '@axe-core/playwright';
import { openSample, nav, ROUTE_NAMES, jpegBuffer } from './helpers';
import { analyze } from '../src/core/registry';
import { readFileSync } from 'node:fs';

test('every screen has no horizontal overflow and no clipped nav (with a file open)', async ({ page }) => {
  await openSample(page);
  for (const r of ROUTE_NAMES) {
    await nav(page, r);
    await page.waitForTimeout(100);
    const o = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth }));
    expect(o.sw, `overflow on ${r}`).toBeLessThanOrEqual(o.cw);
  }
});

test('RTL layout has no overflow', async ({ page }) => {
  await openSample(page); await nav(page, 'Settings');
  await page.getByLabel('Text direction').selectOption('rtl');
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  for (const r of ['Editor', 'Metadata Explorer']) { await nav(page, r); const o = await page.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.clientWidth]); expect(o[0]).toBeLessThanOrEqual(o[1]!); }
});

test('accessibility: no serious or critical axe violations', async ({ page }) => {
  await openSample(page);
  for (const r of ['Metadata Explorer', 'Editor', 'Privacy Inspector', 'Dashboard']) {
    await nav(page, r);
    const res = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
    const bad = res.violations.filter(v => v.impact === 'serious' || v.impact === 'critical');
    expect(bad.map(v => `${v.id}: ${v.nodes[0]?.html}`), r).toEqual([]);
  }
});

test('network isolation: only same-origin requests, and Maps is never contacted without consent', async ({ page, context }) => {
  const external: string[] = [];
  page.on('request', q => { const u = new URL(q.url()); if (!['localhost', ''].includes(u.hostname) && u.protocol.startsWith('http')) external.push(q.url()); });
  const mapsHits: string[] = [];
  await context.route(/google\./, r => { mapsHits.push(r.request().url()); return r.fulfill({ status: 200, contentType: 'text/html', body: 'ok' }); });
  await openSample(page); await nav(page, 'Editor');
  await page.getByRole('button', { name: 'Open in Google Maps…' }).click();
  await expect(page.getByRole('alertdialog')).toContainText('only');
  await page.getByRole('button', { name: 'Cancel' }).click();
  expect(external).toEqual([]); expect(mapsHits).toEqual([]);
  const popup = page.waitForEvent('popup');
  await page.getByRole('button', { name: 'Open in Google Maps…' }).click();
  await page.getByRole('button', { name: 'Open Google Maps' }).click();
  const p = await popup; await p.waitForLoadState();
  expect(mapsHits).toHaveLength(1);
  expect(mapsHits[0]).toMatch(/^https:\/\/www\.google\.com\/maps\/search\/\?api=1&query=48\.8588\d+%2C2\.2943\d+$/);
  expect(mapsHits[0]).not.toMatch(/Make|AcmeCam|Jane/);
});

test('GPS editor: click moves marker, staged diff updates, undo/redo, reset, invalid input rejected', async ({ page }) => {
  await openSample(page); await nav(page, 'Editor');
  const lat = page.getByLabel(/^Latitude/), lon = page.getByLabel(/^Longitude/);
  await expect(lat).toHaveValue(/^48\.858/);
  await page.getByRole('button', { name: 'Street' }).click();
  const box = (await page.locator('.gpscanvas').boundingBox())!;
  await page.mouse.click(box.x + box.width * 0.75, box.y + box.height * 0.25);
  await expect(lon).not.toHaveValue(/^2\.2943/);
  await expect(page.locator('p.hint', { hasText: /moved \d/ })).toBeVisible();
  await expect(page.locator('table.diff')).toContainText('GPS position');
  await page.getByRole('button', { name: 'Undo' }).click(); await expect(lon).toHaveValue(/^2\.294/);
  await page.getByRole('button', { name: 'Redo' }).click(); await expect(lon).not.toHaveValue(/^2\.2943/);
  await page.getByRole('button', { name: 'Reset to original' }).click(); await expect(lon).toHaveValue(/^2\.294/);
  await lat.fill('200'); await expect(page.getByRole('alert')).toContainText('Latitude');
  await lat.fill('10'); await lon.fill('20'); await lon.blur();
  await expect(lat).toHaveValue('10.000000'); await expect(lon).toHaveValue('20.000000');
});

test('edit + export produces a verified copy that re-parses with the staged values', async ({ page }) => {
  await openSample(page); await nav(page, 'Editor');
  await page.getByLabel('Camera make').fill('EditedMake');
  await page.getByLabel(/^Latitude/).fill('-33.8688'); await page.getByLabel(/^Longitude/).fill('151.2093'); await page.getByLabel(/^Longitude/).blur();
  const dl = page.waitForEvent('download');
  await page.getByRole('button', { name: /Export edited copy/ }).click();
  const d = await dl; expect(d.suggestedFilename()).toBe('sample.metaforge.jpg');
  const path = await d.path(); const bytes = new Uint8Array(readFileSync(path!));
  const parsed = await analyze(bytes, { name: 'sample.metaforge.jpg', size: bytes.length, type: '', lastModified: 0 });
  expect(parsed.fields.find(f => f.id === 'exif.Make')?.value).toBe('EditedMake');
  expect(String(parsed.fields.find(f => f.id === 'gps.position')?.value)).toMatch(/^-33\.868/);
  await expect(page.getByRole('status').filter({ hasText: 'verified' })).toBeVisible();
});

test('privacy inspector stages GPS removal; storage disclosure is shown; nothing persisted by default', async ({ page }) => {
  await openSample(page);
  await expect(page.getByText('No upload is taking place').first()).toBeVisible();
  await expect(page.getByText('held in browser memory only').first()).toBeVisible();
  const stored = await page.evaluate(async () => { const dbs = await indexedDB.databases?.(); if (!dbs?.some(d => d.name === 'metaforge')) return 0; return await new Promise<number>(res => { const r = indexedDB.open('metaforge'); r.onsuccess = () => { const t = r.result.transaction('workspace'); const c = t.objectStore('workspace').count(); c.onsuccess = () => res(c.result); }; }); });
  expect(stored).toBe(0);
  await nav(page, 'Privacy Inspector');
  await page.getByRole('checkbox', { name: /GPS coordinates/ }).check();
  await page.getByRole('button', { name: /Stage removal/ }).click();
  await expect(page.locator('table.diff')).toContainText('removed');
});

test('unsupported formats are reported honestly', async ({ page }) => {
  await page.goto('/');
  await page.setInputFiles('input[type=file]', { name: 'song.mp3', mimeType: 'audio/mpeg', buffer: Buffer.from([0x49, 0x44, 0x33, 3, 0, 0, 0, 0, 0, 0]) });
  await expect(page.getByText('Unsupported').first()).toBeVisible();
  await nav(page, 'Editor'); await expect(page.getByText('editing is disabled')).toBeVisible();
});

test('PWA: installable manifest, works offline after first load, edits offline', async ({ page, context }) => {
  await page.goto('/');
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  await page.reload(); await page.waitForFunction(() => !!navigator.serviceWorker.controller);
  const m = await page.evaluate(async () => (await fetch('/manifest.webmanifest')).json());
  expect(m.display).toBe('standalone'); expect(m.icons.length).toBeGreaterThanOrEqual(3);
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Open a file' })).toBeVisible();
  await expect(page.getByText('Offline — fully usable')).toBeVisible();
  await page.setInputFiles('input[type=file]', { name: 'sample.jpg', mimeType: 'image/jpeg', buffer: jpegBuffer() });
  await page.getByRole('heading', { name: 'sample.jpg' }).waitFor();
  await nav(page, 'Editor');
  await page.getByLabel(/^Latitude/).fill('1'); await page.getByLabel(/^Longitude/).fill('2'); await page.getByLabel(/^Longitude/).blur();
  const dl = page.waitForEvent('download');
  await page.getByRole('button', { name: /Export edited copy/ }).click();
  await dl;
  await context.setOffline(false);
});
