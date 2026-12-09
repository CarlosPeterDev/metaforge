# continue.md — project state

Updated: 2026-12-09

## Done and evidenced
- Web/PWA: core, adapters (JPEG rw, PNG rw, ZIP-docs ro), UI, offline, CSP. `npm test`: 24 passing. Playwright: 63 passing (7 viewports × 9 tests) on local Chrome.
- Branding, docs.

## Not done / unverified
- Desktop (Tauri) and Android hosts: see status below.
- No real-device or real-file testing. Fixtures are synthetic.
- No audio/video/PDF/TIFF/WebP/HEIC/TAR adapters; no document writing.
- Overwrite-original + backup/restore: not implemented on any platform.
- Releases/signing: workflows exist; no release has been cut.

## Next steps
1. Confirm CI results on GitHub; fix failures.
2. Add real fixtures (camera JPEG, DOCX from Word/LibreOffice).
3. Add WebP/TIFF/PDF/MP3 adapters; OOXML writing.
4. Native overwrite with verified backup (desktop first).
