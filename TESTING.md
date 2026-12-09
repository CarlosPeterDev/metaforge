# Testing

| Layer | How | Where |
|---|---|---|
| Parsing, editing, removal, round-trip, export verification, ZIP safety, staging, GPS math, fuzz | Vitest | `apps/web/src/test` |
| Responsive (320, 430, 740x360 landscape, 820, 1280, 1920, 3440 px), overflow, RTL, a11y (axe WCAG A/AA), PWA offline, network isolation, GPS interactions, Maps consent, export, storage disclosure | Playwright + Chrome | `apps/web/e2e` |
| Desktop and Android builds | GitHub Actions build jobs | `.github/workflows` |

Limits: fixtures are synthetic; only Chrome is tested; no screen-reader testing; Firefox/Safari PWA behavior unverified; desktop/Android are build-checked only, not run on devices.
