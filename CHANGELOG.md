# Changelog

All notable changes are documented here. Format: [Keep a Changelog](https://keepachangelog.com/), versioning: [SemVer](https://semver.org/).

## [Unreleased]

### Added
- Shared core: metadata model, adapter interface, staging with undo/redo, visual diff, safe export pipeline (stage, validate, write, reopen, verify).
- Adapters: JPEG (read + write EXIF/GPS, remove XMP/IPTC/comment), PNG (read + write text chunks and eXIf, remove XMP), ZIP-based documents (read only: DOCX, XLSX, PPTX, ODF, EPUB).
- Responsive PWA with Dashboard, Metadata Explorer, Editor, Privacy Inspector, Batch Processor, Templates, History, Settings, About.
- Interactive offline GPS editor with explicit-consent Google Maps link.
- Original branding and PWA icons.
- Unit, fuzz and Playwright tests (7 viewports, offline, network isolation, accessibility, RTL).

### Known limitations
See FORMAT_SUPPORT.md.
