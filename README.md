# MetaForge

![MetaForge](assets/branding/png/metaforge-logo-light.png)

A cross-platform, offline-first metadata editor and privacy inspector. Your files stay on your device.

> **Status: early pre-release (v0.1.0-dev).** The web/PWA app is implemented and tested. Desktop (Tauri) and Android hosts compile in CI (artifacts produced) but have **never been run on a real device**. See [FORMAT_SUPPORT.md](FORMAT_SUPPORT.md) and [continue.md](continue.md) for exact status. Nothing here claims more than the evidence shows.

## What works today (web / PWA)

- Open a file locally (never uploaded) and browse metadata by category, with search, copy and report export.
- Edit JPEG and PNG metadata with field-specific controls (text, date/time pickers, select, number/slider), an interactive GPS editor, and a visual diff.
- Undo/redo, **Export Edited Copy** with reopen-and-verify. The original is never modified.
- Privacy Inspector with selective removal and plain-language consequences.
- Batch processing with per-file status, progress and cancel; local recipes; local history.
- Installable PWA that starts and works offline after the first load.
- Read-only metadata for DOCX/XLSX/PPTX/ODF/EPUB/ZIP with ZIP-bomb and path-traversal protection.

## What does not work yet

See [FORMAT_SUPPORT.md](FORMAT_SUPPORT.md). In short: no audio, video, PDF, TIFF/RAW, WebP, HEIC or TAR adapters; no document writing; the web version cannot overwrite originals; no offline map tiles (an offline coordinate grid is used instead).

## Privacy

No accounts, uploads, telemetry, analytics, remote AI or CDNs. A strict Content-Security-Policy limits the web app to its own origin. "Open in Google Maps" is an explicit, confirmed action that sends only the chosen coordinates. See [PRIVACY.md](PRIVACY.md) and [THREAT_MODEL.md](THREAT_MODEL.md). Removing metadata does not guarantee anonymity.

## Run it

```bash
cd apps/web
npm ci
npm run dev        # development
npm run build      # production + service worker
npm test           # unit tests
npx playwright test  # browser tests (needs Chrome; set METAFORGE_CHROME_PATH)
```

## Downloads

Releases are published on the [Releases page](../../releases). No stable release exists yet; this section will link to the latest stable release once one is published.

## Repository layout

| Path | Purpose |
|---|---|
| `apps/web` | React + TypeScript + Vite PWA and the shared core (`src/core`) |
| `apps/desktop` | Tauri 2 shell (Windows, macOS, Linux) |
| `apps/android` | Kotlin WebView host (APK/AAB) |
| `assets/branding` | Logo, icons, brand guide |
| `.github/workflows` | CI and release automation |

License: MIT.
