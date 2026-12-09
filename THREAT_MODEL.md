# Threat model

Assets: user files, metadata, user privacy. Adversary: a malicious file; a network observer; a malicious dependency.

| Threat | Mitigation | Evidence |
|---|---|---|
| Malformed metadata / truncation | Bounds checks, entry caps, IFD depth cap, typed errors | 600-case mutation fuzz test |
| ZIP bomb | Entry count, per-entry and ratio limits, streaming inflate with output cap | unit test (5 MB → rejected) |
| Path traversal in ZIP | Names with `..` or leading `/` rejected; nothing is extracted to disk | unit test |
| Resource exhaustion | 512 MB file cap; segment/chunk caps | code limits (not load-tested) |
| Script/macro execution | Never executed; macros only reported; no DOM parsing of untrusted XML | by design |
| Data exfiltration | CSP `connect-src 'self'`; no third-party code | e2e request-recording test |
| Accidental data loss | Export copy by default; verified by reopening; no overwrite on web | e2e + unit tests |
| Dependency supply chain | Few runtime deps (react, react-dom); `npm audit` in CI | CI |

Out of scope / not verified: native hosts' sandboxing, signing, and Android storage permissions on real devices. Metadata removal is not anonymization.
