import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { ROOT } from "../lib/env.mjs";

const SKIP_DIRS = new Set(["node_modules", "data", "out", ".git"]);
const SKIP_FILES = new Set(["scripts/check-publish.mjs"]); // a scanner always contains its own patterns
const IGNORED = [/^apikey\.txt$/, /^\.env$/, /^cvs\//, /^portfolio links\.txt$/];
const PATTERNS = [
  { name: "OpenCode key", re: /\boc_sk_[A-Za-z0-9]{10,}/ },
  { name: "OpenAI-style key", re: /\bsk-[A-Za-z0-9]{20,}/ },
  { name: "Trade Me secret", re: /TRADEME_CONSUMER_SECRET=(?!\.\.\.)\S+/ }, // "=..." in usage text is a placeholder
];

const hits = [];
(function walk(dir) {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    const rel = relative(ROOT, full).replace(/\\/g, "/");
    if (SKIP_FILES.has(rel)) continue;
    if (statSync(full).isDirectory()) { if (!SKIP_DIRS.has(entry)) walk(full); continue; }
    if (statSync(full).size > 2_000_000) continue;
    let text = "";
    try { text = readFileSync(full, "utf8"); } catch { continue; }
    for (const p of PATTERNS) {
      if (p.re.test(text)) hits.push({ file: rel, kind: p.name, ignored: IGNORED.some((r) => r.test(rel)) });
    }
  }
})(ROOT);

if (!hits.length) { console.log("no keys found in the project files"); process.exit(0); }
for (const h of hits) console.log(`${h.ignored ? "ignored " : "EXPOSED "} ${h.file} (${h.kind})`);
const exposed = hits.filter((h) => !h.ignored);
console.log(exposed.length
  ? `\n${exposed.length} file(s) would be published with a key. Remove or gitignore them before publishing.`
  : "\nAll matches are in gitignored paths. Do not copy those files anywhere else.");
process.exit(exposed.length ? 1 : 0);