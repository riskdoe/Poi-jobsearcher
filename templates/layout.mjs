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
<link rel="icon" href="data:,">
<title>${esc(title)} — jobsearcher</title>
<link rel="stylesheet" href="/public/app.css">
</head><body>
<header class="top">
  <a class="brand" href="/">jobsearcher</a>
  <nav>${NAV.map(([href, label]) => `<a href="${href}"${href === active ? ' class="on"' : ""}>${label}</a>`).join("")}</nav>
  <form method="post" action="/scan"><button class="ghost" type="submit">Scan now</button></form>
</header>
${msg ? `<p class="flash ok">${esc(msg)}</p>` : ""}
${err ? `<p class="flash bad">${esc(err)}</p>` : ""}
<main>${body}</main>
<footer>Personal use only. Listings belong to their sources; this app stores a local copy for your own applications.</footer>
</body></html>`;
}