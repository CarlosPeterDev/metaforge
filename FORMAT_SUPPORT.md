# Format support

Labels: Read + Write, Read only, Limited, Filesystem only, Unsupported, Not verified. "Tested" means automated tests in this repo using **synthetic fixtures built in code**; no real-camera or real-Office files have been tested yet.

| Format | Capability | Tested | Details and limits |
|---|---|---|---|
| JPEG | Read + Write | Synthetic fixtures | EXIF text, dates, orientation, ISO, GPS position/altitude/direction editable; XMP, IPTC, comment, ICC removable. Unknown EXIF tags preserved. EXIF rewrite drops thumbnail, maker note, interop IFD. XMP/IPTC contents not parsed. |
| PNG | Read + Write | Synthetic fixtures | tEXt and uncompressed iTXt editable; eXIf editable; XMP/tIME removable; zTXt listed, removable only. Pixel data copied byte-for-byte. |
| DOCX, XLSX, PPTX | Read only | Synthetic fixtures | Core/app properties read. Macros/comments reported, never executed. No writing. |
| ODT, ODS, ODP | Read only | Not verified | meta.xml parser exists; no ODF fixture tested. |
| EPUB | Read only | Not verified | OPF Dublin Core read; no EPUB fixture tested. |
| ZIP | Read only | Synthetic fixtures | Entry count only. Limits on entries, size, ratio, traversal. |
| TIFF, RAW, WebP, HEIC | Unsupported | – | No adapter. Filesystem fields only. |
| MP3, FLAC, OGG, OPUS, WAV, M4A | Unsupported | – | No adapter. |
| MP4, MOV, MKV, WebM, AVI | Unsupported | – | No adapter. |
| PDF | Unsupported | – | No adapter. |
| TAR | Unsupported | – | No adapter. |
| Filesystem | Filesystem only | Browser | Name, size, MIME, last-modified from the browser. Creation/access time, permissions, xattrs, ownership are **not available** in the web version and not implemented natively yet. |

Platform restrictions: the web version cannot overwrite originals. Desktop/Android write support equals web (same core).
