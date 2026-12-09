// Fails if the built web app references any absolute http(s) URL other than allow-listed ones.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
const dir = process.argv[2] ?? 'apps/web/dist';
// Allowed: Google Maps link builder (user-initiated), XML/SVG namespaces, and spec URLs inside library code.
// https://bit.ly/wb-precache appears only inside a Workbox error string (never fetched).
const allowed = [/^https:\/\/bit\.ly\/wb-precache$/, /^https:\/\/www\.google\.com\/maps\//, /^http:\/\/www\.w3\.org\//, /^http:\/\/ns\.adobe\.com\//, /^https:\/\/(react\.dev|reactjs\.org|developer\.mozilla\.org|github\.com|schema\.org)\b/, /^https?:\/\/localhost/, /^http:\/\/purl\.org\//, /^http:\/\/www\.idpf\.org\//, /^urn:/];
const bad = [];
(function walk(d) {
  for (const n of readdirSync(d)) {
    const p = join(d, n); const s = statSync(p);
    if (s.isDirectory()) { walk(p); continue; }
    if (!/\.(js|css|html|webmanifest|svg)$/.test(n)) continue;
    const txt = readFileSync(p, 'utf8');
    for (const m of txt.matchAll(/https?:\/\/[^\s"'`)<>\\]+/g)) if (!allowed.some(a => a.test(m[0]))) bad.push(`${p}: ${m[0]}`);
  }
})(dir);
if (bad.length) { console.error('Unexpected external URLs in build:\n' + [...new Set(bad)].join('\n')); process.exit(1); }
console.log('No unexpected external URLs in', dir);
