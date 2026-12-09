# continue.md — project state

Updated: 2026-12-09

## Done and evidenced
- Web/PWA: core, adapters (JPEG rw, PNG rw, ZIP-docs ro), UI, offline, CSP. `npm test`: 24 passing. Playwright: 63 passing (7 viewports × 9 tests) on local Chrome.
- Branding, docs.

## CI evidence (GitHub Actions, commit 829b0a7)
- CI (typecheck, 24 unit tests, npm audit prod, PWA build, external-URL check, 63 Playwright tests): passed.
- Desktop build on ubuntu-22.04, windows-latest, macos-latest: passed; installers uploaded as workflow artifacts. Never launched or tested on a real machine.
- Android build: APK and AAB built (unsigned, no signing secrets configured). Never installed or run on a device or emulator.
- Release workflow exists but has never run; no tag or release has been created.

## Not done / unverified
- Windows/macOS/Linux/Android apps: built only. Acceptance items "tested" are NOT met.
- Android: no INTERNET permission, so the Google Maps link opens via the system browser intent; untested.
- No real-device or real-file testing. Fixtures are synthetic.
- No audio/video/PDF/TIFF/WebP/HEIC/TAR adapters; no document writing.
- Overwrite-original + backup/restore: not implemented on any platform.
- Releases/signing: workflows exist; no release has been cut.

## Next steps
1. Confirm CI results on GitHub; fix failures.
2. Add real fixtures (camera JPEG, DOCX from Word/LibreOffice).
3. Add WebP/TIFF/PDF/MP3 adapters; OOXML writing.
4. Native overwrite with verified backup (desktop first).
