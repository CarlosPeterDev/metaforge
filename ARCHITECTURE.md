# Architecture

```
apps/web/src/core      pure TypeScript, no DOM: model, adapters, staging, pipeline, recipes
apps/web/src/state     React state, IndexedDB wrapper
apps/web/src/ui        views and controls
apps/desktop           Tauri 2 shell: loads the built web app in a native window
apps/android           Kotlin host: WebView serving the bundled web app from assets
```

## Shared core
`FormatAdapter` (`src/core/model.ts`) defines `detect`, `parse`, and optional `write`. Only adapters that implement `write` can edit; the UI disables editing otherwise. Adapters: JPEG, PNG, ZIP documents. Registry detects by magic bytes, never by extension alone.

## Edit flow
parse → fields → staged edits (`StageState`, undo/redo) → `buildDiff` → `exportEdited`: validate → write temp output in memory → reparse → `verifyOutput` against the staged values → download. Original bytes are never mutated. Unknown EXIF tags are preserved byte-for-byte; the thumbnail, maker note and interop IFD are dropped when EXIF is rewritten (shown to the user).

## Platform differences
| | Web/PWA | Desktop (Tauri) | Android |
|---|---|---|---|
| UI + core | same bundle | same bundle | same bundle |
| File access | file input / drag-drop | webview file input (native dialog) | WebView file chooser (Storage Access Framework) |
| Overwrite original | not offered | not implemented | not implemented |
| Native storage | IndexedDB | webview IndexedDB | WebView IndexedDB |

Desktop and Android currently wrap the web core. Native workers, SQLite and native filesystem timestamps are **not implemented**.

## Security boundaries
CSP restricts to same origin. Parsers enforce limits (`LIMITS` in `model.ts`). No `eval`, no embedded script execution.
