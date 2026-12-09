import { defineConfig } from '@playwright/test';

const exe = process.env.METAFORGE_CHROME_PATH;
const launchOptions = exe ? { executablePath: exe } : {};
const use = { launchOptions, baseURL: 'http://localhost:4173', serviceWorkers: 'allow' as const };
export default defineConfig({
  testDir: 'e2e', timeout: 60_000, fullyParallel: false, retries: 0, reporter: [['list']],
  webServer: { command: 'npm run build && npx vite preview --port 4173 --strictPort', url: 'http://localhost:4173', reuseExistingServer: !process.env.CI, timeout: 180_000 },
  projects: [
    { name: 'phone-small', use: { ...use, viewport: { width: 320, height: 568 }, hasTouch: true, isMobile: true } },
    { name: 'phone-large', use: { ...use, viewport: { width: 430, height: 932 }, hasTouch: true, isMobile: true } },
    { name: 'phone-landscape', use: { ...use, viewport: { width: 740, height: 360 }, hasTouch: true, isMobile: true } },
    { name: 'tablet', use: { ...use, viewport: { width: 820, height: 1180 }, hasTouch: true } },
    { name: 'laptop', use: { ...use, viewport: { width: 1280, height: 720 } } },
    { name: 'desktop', use: { ...use, viewport: { width: 1920, height: 1080 } } },
    { name: 'ultrawide', use: { ...use, viewport: { width: 3440, height: 1440 } } },
  ],
});
