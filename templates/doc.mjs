import { esc } from "./layout.mjs";

export function docPage({ title, html, model, verifyOk, violations }) {
  return `<!doctype html><html lang="en-NZ"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title><link rel="stylesheet" href="/public/app.css"></head>
<body class="docbody">
<div class="docbar">
  <a href="javascript:history.back()">← back</a>
  <button onclick="window.print()">Print / save PDF</button>
  <span class="small ${verifyOk ? "muted" : "bad"}">${verifyOk ? `verified · ${esc(model)}` : "flagged by the fact check"}</span>
</div>
${violations.length ? `<div class="warn"><strong>Fix before sending:</strong><ul>${violations.map((v) => `<li>${esc(v)}</li>`).join("")}</ul></div>` : ""}
${html}
</body></html>`;
}