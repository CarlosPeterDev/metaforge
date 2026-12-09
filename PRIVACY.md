# Privacy

- MetaForge has no backend. Files you open are read locally and are never uploaded.
- No accounts, analytics, telemetry, tracking, remote AI, external metadata APIs or CDNs.
- The web app ships a Content-Security-Policy with `connect-src 'self'`; an automated test records all requests during use and fails on any non-local request.
- **Storage.** By default a file exists only in browser memory and disappears when the page closes. A setting (off by default) can keep a temporary working copy in IndexedDB; Settings has buttons to delete it. History (file names, hashes, results) and recipes are stored in IndexedDB on your device until you clear them.
- **Google Maps.** Only after you click "Open in Google Maps…" and confirm. Only the coordinates you chose are placed in the link; they are shared with Google by your browser or Maps app.
- **Exports** are saved through your browser's download mechanism.
- Removing metadata reduces exposure but does not guarantee anonymity: the file's content, name and timestamps can still identify you.
