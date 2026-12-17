const ICON_SVG = "<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'>"
  + "<rect width='32' height='32' rx='7' fill='#1d5fd6'/>"
  + "<rect x='7' y='13.5' width='18' height='11.5' rx='2.5' fill='#ffffff'/>"
  + "<path d='M12 13.5v-2a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2' fill='none' stroke='#ffffff' stroke-width='2.6'/>"
  + "</svg>";
// The header mark and the favicon are the same drawing, so they can never drift apart.
const MARK = ICON_SVG.replace("<svg ", '<svg class="brandmark" width="20" height="20" aria-hidden="true" ');
export const FAVICON = '<link rel="icon" href="data:image/svg+xml,' + encodeURIComponent(ICON_SVG) + '">';
export const brand = () => '<a class="brand" href="/" aria-label="jobsearcher home">' + MARK + '<span>jobsearcher</span></a>';

export const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

const NAV = [
  ["/", "Jobs"],
  ["/pipeline", "Pipeline"],
  ["/stats", "Stats"],
  ["/recruiters", "Recruiters"],
  ["/profile", "Profile"],
];

export function layout({ title, body, active = "/", msg = "", err = "" }) {
  return `<!doctype html>
<html lang="en-NZ"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
${FAVICON}
<title>${esc(title)} — jobsearcher</title>
<script src="/public/theme.js"></script>
<link rel="stylesheet" href="/public/app.css">
</head><body>
<header class="top">
  ${brand()}
  <nav>${NAV.map(([href, label]) => `<a href="${href}"${href === active ? ' class="on"' : ""}>${label}</a>`).join("")}</nav>
  <div class="top-actions">
    <form method="post" action="/scan"><button class="ghost" type="submit">Scan now</button></form>
    <button type="button" class="theme-toggle" role="switch" aria-checked="false" aria-label="Dark mode" title="Dark mode"><span class="theme-knob"></span></button>
  </div>
</header>
${msg ? `<p class="flash ok">${esc(msg)}</p>` : ""}
${err ? `<p class="flash bad">${esc(err)}</p>` : ""}
<main>${body}</main>
<footer>Personal use only. Listings belong to their sources; this app stores a local copy for your own applications.</footer>
</body></html>`;
}