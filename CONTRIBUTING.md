# Contributing

1. Open an issue before large changes.
2. Work in `apps/web` for the shared core; keep platform code isolated in `apps/desktop` and `apps/android`.
3. Every adapter change needs tests with fixtures, including a round-trip check. Never mark a format "Read + Write" without evidence.
4. Do not add network calls, CDNs, analytics or remote services. CI checks the built app for external URLs.
5. Update `CHANGELOG.md` for user-visible changes and `FORMAT_SUPPORT.md` for capability changes.
6. Run `npm run typecheck && npm test` and the Playwright suite before opening a PR.
7. Document new dependencies and their licenses in `docs/DEPENDENCIES.md`.
