# Dependencies

Runtime (web): react, react-dom (MIT). Build/test: vite, @vitejs/plugin-react, vite-plugin-pwa (workbox), typescript, vitest, @playwright/test, @axe-core/playwright (MPL-2.0, test only). `npm audit` currently reports moderate advisories in build-time transitive packages (workbox glob/minimatch); they are not shipped in the app bundle.
