import type { Page } from '@playwright/test';
import { baseJpeg, exifSegment, sampleDoc } from '../src/test/fixtures';

export const jpegBuffer = () => Buffer.from(baseJpeg([exifSegment(sampleDoc())]));
export async function openSample(page: Page) {
  await page.goto('/');
  await page.setInputFiles('input[type=file]', { name: 'sample.jpg', mimeType: 'image/jpeg', buffer: jpegBuffer() });
  await page.getByRole('heading', { name: 'sample.jpg' }).waitFor();
}
export async function nav(page: Page, name: string) {
  const menu = page.getByRole('button', { name: 'Menu' });
  if (await menu.isVisible()) await menu.click();
  await page.getByRole('navigation', { name: 'Main' }).getByRole('button', { name }).click();
}
export const ROUTE_NAMES = ['Dashboard', 'Metadata Explorer', 'Editor', 'Privacy Inspector', 'Batch Processor', 'Templates', 'History', 'Settings', 'About MetaForge'];
