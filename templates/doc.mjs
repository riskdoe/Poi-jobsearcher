import { esc, brand, FAVICON } from "./layout.mjs";

export function docPage({ title, html, model, verifyOk, violations }) {
  return `<!doctype html><html lang="en-NZ"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
${FAVICON}
<script src="/public/theme.js"></script>
<link rel="stylesheet" href="/public/app.css"></head>
<body class="docbody">
<header class="docbar">
  ${brand()}
  <a class="small muted" href="javascript:history.back()">← back</a>
  <button onclick="window.print()">Print / save PDF</button>
  <button type="button" class="theme-toggle" role="switch" aria-checked="false" aria-label="Dark mode" title="Dark mode"><span class="theme-knob"></span></button>
  <span class="small docstatus ${verifyOk ? "muted" : "bad"}">${verifyOk ? `verified · ${esc(String(model || "").split(": ").pop())}` : "flagged by the fact check"}</span>
</header>
${violations.length ? `<div class="warn"><strong>Fix before sending:</strong><ul>${violations.map((v) => `<li>${esc(v)}</li>`).join("")}</ul></div>` : ""}
${html}
</body></html>`;
}