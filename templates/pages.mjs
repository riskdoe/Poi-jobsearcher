import { esc } from "./layout.mjs";

const STATUSES = ["saved", "applied", "screening", "interview", "offer", "rejected", "withdrawn", "no_reply"];

const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

export const ago = (iso) => {
  if (!iso) return "";
  const d = Math.round((Date.now() - new Date(iso).getTime()) / 864e5);
  if (d <= 0) return "today";
  if (d === 1) return "yesterday";
  return `${d}d ago`;
};

const arrTag = (j) => {
  const t = j.is_remote ? "Remote" : j.work_arrangement || "";
  return t ? `<span class="tag ${j.is_remote ? "remote" : ""}">${esc(t)}</span>` : "";
};

export function jobsPage({ jobs, filters, profile }) {
  const opt = (v, label, cur) => `<option value="${esc(v)}"${v === cur ? " selected" : ""}>${esc(label)}</option>`;
  return `<section class="bar">
  <form class="filters" method="get" action="/">
    <input type="search" name="q" placeholder="Title or company" value="${esc(filters.q)}">
    <select name="arrangement">${opt("", "Anywhere", filters.arrangement)}${opt("remote", "Remote", filters.arrangement)}${opt("hybrid", "Hybrid", filters.arrangement)}${opt("onsite", "On-site", filters.arrangement)}</select>
    <select name="level">${opt("", "All levels", filters.level)}${opt("entry", "Entry level only", filters.level)}</select>
    <select name="minScore">${opt("0", "Any score", filters.minScore)}${opt("50", "50+", filters.minScore)}${opt("70", "70+", filters.minScore)}</select>
    <select name="sort">${opt("score", "Best match", filters.sort)}${opt("newest", "Newest", filters.sort)}${opt("company", "Company", filters.sort)}</select>
    <button type="submit">Filter</button>
  </form>
  <p class="muted">${jobs.length} listings · ${esc(profile.identity.location)} · Wellington region and NZ remote</p>
</section>
<div class="tablewrap"><table class="jobs">
<thead><tr><th>Score</th><th>Job</th><th>Where</th><th>Pay</th><th>Posted</th><th></th></tr></thead>
<tbody>
${jobs.map((j) => `<tr>
  <td><span class="score s${Math.floor(j.score / 20)}">${j.score}</span></td>
  <td>
    <a class="jobtitle" href="/job/${encodeURIComponent(j.id)}">${esc(j.title)}</a>
    <div class="sub">${esc(j.company)}${j.classification ? " · " + esc(j.classification) : ""}</div>
    ${j.app_status ? `<span class="tag status-${esc(j.app_status)}">${esc(j.app_status)}</span>` : ""}
  </td>
  <td>${esc(j.location || "—")} ${arrTag(j)}</td>
  <td>${esc(j.salary || "—")}</td>
  <td>${ago(j.posted_at)}</td>
  <td><a class="btn small" href="${esc(j.url)}" target="_blank" rel="noopener">Open</a></td>
</tr>`).join("")}
</tbody></table></div>
${jobs.length ? "" : '<p class="empty">No listings yet. Hit <strong>Scan now</strong> to pull from SEEK.</p>'}`;
}

export function jobPage({ job, app, docs, violations = [] }) {
  const chips = (list, cls) => list.map((x) => `<span class="chip ${cls}">${esc(x)}</span>`).join("");
  const cv = docs.find((d) => d.kind === "cv");
  const letter = docs.find((d) => d.kind === "cover_letter");
  return `<article class="detail">
<header>
  <p class="muted"><a href="/">← Jobs</a> · ${[esc(job.source), ago(job.posted_at)].filter(Boolean).join(" · ")}</p>
  <h1>${esc(job.title)}</h1>
  <p class="sub big">${esc(job.company)} · ${esc(job.location || "")} ${arrTag(job)} ${job.salary ? "· " + esc(job.salary) : ""}</p>
  <p class="muted">${esc(job.classification || "")}</p>
</header>
<section class="grid2">
  <div class="card">
    <h2>Why this score: ${job.score}</h2>
    <p class="muted small">Matched in the ad</p>
    <p>${chips(JSON.parse(job.matched || "[]"), "good") || '<span class="muted">nothing yet</span>'}</p>
    <p class="muted small">Ad asks for, not in your profile</p>
    <p>${chips(JSON.parse(job.gaps || "[]"), "gap") || '<span class="muted">none</span>'}</p>
  </div>
  <div class="card">
    <h2>Application</h2>
    <form class="appform" method="post" action="/job/${encodeURIComponent(job.id)}/application">
      <select name="status">${STATUSES.map((s) => `<option value="${s}"${app?.status === s ? " selected" : ""}>${s}</option>`).join("")}</select>
      <input type="date" name="nextActionAt" value="${esc((app?.next_action_at || "").slice(0, 10) || today())}">
      <textarea name="notes" rows="3" placeholder="Notes, recruiter name, interview time">${esc(app?.notes || "")}</textarea>
      <button type="submit">Save status</button>
    </form>
    <hr>
    <form method="post" action="/job/${encodeURIComponent(job.id)}/docs">
      <button type="submit">${cv ? "Regenerate CV + cover letter" : "Generate CV + cover letter"}</button>
    </form>
    ${violations.length ? `<div class="warn"><strong>Verifier flagged this draft:</strong><ul>${violations.map((v) => `<li>${esc(v)}</li>`).join("")}</ul></div>` : ""}
    ${cv ? `<p class="small">CV draft #${cv.id} ${cv.verify_ok ? "✓ verified" : "⚠ flagged"} · <a href="/doc/${cv.id}">view / print</a> · <a href="/doc/${cv.id}.txt">text</a></p>` : ""}
    ${letter ? `<p class="small">Letter draft #${letter.id} ${letter.verify_ok ? "✓ verified" : "⚠ flagged"} · <a href="/doc/${letter.id}">view / print</a> · <a href="/doc/${letter.id}.txt">text</a></p>` : ""}
  </div>
</section>
<section class="card">
  <h2>Job description</h2>
  ${job.description
    ? `<pre class="jd">${esc(job.description)}</pre>`
    : '<p class="muted">No full description was captured for this listing. Open the ad, copy the description, and paste it below so scoring and document generation can use it.</p>'}
  <p><a class="btn" href="${esc(job.url)}" target="_blank" rel="noopener">Open on ${esc(job.source)}</a></p>
  <details class="paste" ${job.description ? "" : "open"}>
    <summary>${job.description ? "Edit or replace the description" : "Paste the description"}</summary>
    <form method="post" action="/job/${encodeURIComponent(job.id)}/description">
      <textarea name="description" rows="10" placeholder="Copy the description from the ad and paste it here">${esc(job.description || "")}</textarea>
      <button type="submit">Save description</button>
    </form>
  </details>
</section>
</article>`;
}

export function pipelinePage({ rows, counts }) {
  return `<section class="bar">
  <h1>Pipeline</h1>
  <p class="muted">${Object.entries(counts).map(([k, v]) => `${esc(k)} ${v}`).join(" · ")}</p>
</section>
${rows.length ? `<div class="tablewrap"><table class="jobs"><thead><tr><th>Status</th><th>Job</th><th>Notes</th><th>Next</th><th>CV</th><th></th></tr></thead><tbody>
${rows.map((r) => {
  const expired = r.status === "saved" && !r.job_active;
  return `<tr>
  <td><form class="inline" method="post" action="/application/${r.id}/status">
    <select name="status" onchange="this.form.submit()">${STATUSES.map((s) => `<option value="${s}"${r.status === s ? " selected" : ""}>${s}</option>`).join("")}</select>
  </form></td>
  <td><a class="jobtitle" href="/job/${encodeURIComponent(r.job_id)}">${esc(r.title)}</a><div class="sub">${esc(r.company)} · ${esc(r.source)} · score ${r.score}</div>${expired ? `<div class="small"><span class="tag expired">no longer listed</span> <span class="muted">dropped off ${esc(r.source)}</span></div>` : ""}</td>
  <td class="small">${esc(r.notes || "")}</td>
  <td class="small">${esc((r.next_action_at || "").slice(0, 10))}</td>
  <td>${r.cv_id ? `<a href="/doc/${r.cv_id}">open</a>` : "—"}</td>
  <td>${r.status === "saved" ? `<form class="inline" method="post" action="/application/${r.id}/remove" onsubmit="return confirm('Remove this saved job from the pipeline?')"><button class="ghost small" type="submit">Remove</button></form>` : ""}</td>
</tr>`;
}).join("")}</tbody></table></div>` : '<p class="empty">Nothing tracked yet. Open a job and save a status.</p>'}`;
}

export function statsPage({ s }) {
  const funnel = ["saved", "applied", "screening", "interview", "offer"].map((k) => `${esc(k)} <strong>${s.byStatus[k] || 0}</strong>`).join(" → ");
  return `<h1>Stats</h1>
<p class="muted">${s.jobs} active listings in the database.</p>
<div class="cards">
  <div class="card"><p class="muted small">Applications</p><h2>${Object.values(s.byStatus).reduce((a, b) => a + b, 0)}</h2></div>
  <div class="card"><p class="muted small">Replies (screening+)</p><h2>${(s.byStatus.screening || 0) + (s.byStatus.interview || 0) + (s.byStatus.offer || 0)}</h2></div>
  <div class="card"><p class="muted small">Interviews</p><h2>${s.byStatus.interview || 0}</h2></div>
  <div class="card"><p class="muted small">Days to first reply (avg)</p><h2>${s.latencyDays ?? "—"}</h2></div>
</div>
<h2>Funnel</h2><p>${funnel}</p>
<h2>By source</h2>
<div class="tablewrap"><table class="jobs"><thead><tr><th>Source</th><th>Tracked</th><th>Applied</th><th>Replies</th><th>Interviews</th><th>Offers</th></tr></thead><tbody>
${s.bySource.map((r) => `<tr><td>${esc(r.source)}</td><td>${r.total}</td><td>${r.applied || 0}</td><td>${r.replies || 0}</td><td>${r.interviews || 0}</td><td>${r.offers || 0}</td></tr>`).join("") || '<tr><td colspan="6" class="muted">No applications yet</td></tr>'}
</tbody></table></div>
<h2>Scans</h2>
<div class="tablewrap"><table class="jobs"><thead><tr><th>Source</th><th>Started</th><th>Fetched</th><th>Kept</th><th>New</th><th>Error</th></tr></thead><tbody>
${s.lastRuns.map((r) => `<tr><td>${esc(r.source)}</td><td>${esc(r.started_at.slice(0, 16).replace("T", " "))}</td><td>${r.fetched}</td><td>${r.kept}</td><td>${r.added}</td><td class="small">${esc(r.error)}</td></tr>`).join("")}
</tbody></table></div>`;
}

export function recruitersPage({ recruiters }) {
  return `<h1>Recruiters</h1>
<p class="muted">NZ tech agencies that hire in Wellington. Jobs they advertise show up in the Jobs list under their own name.</p>
<div class="tablewrap"><table class="jobs"><thead><tr><th>Agency</th><th>Focus</th><th>Where</th><th>Their jobs here</th></tr></thead><tbody>
${recruiters.map((r) => `<tr>
  <td><a class="jobtitle" href="${esc(r.url)}" target="_blank" rel="noopener">${esc(r.name)}</a></td>
  <td>${esc(r.focus)}</td><td class="small">${esc(r.location)}</td>
  <td>${r.jobs ? r.jobs.map((j) => `<a href="/job/${encodeURIComponent(j.id)}">${esc(j.title)}</a>`).join("<br>") : '<span class="muted">—</span>'}</td>
</tr>`).join("")}
</tbody></table></div>`;
}

export function profilePage({ profile, ai, fields = [], titles = [] }) {
  const id = profile.identity;
  const prefForm = `<form class="card" method="post" action="/profile/preferences">
  <h2>What this app looks for</h2>
  <p class="muted small">Applies from the next scan. Listings already stored are not re-checked.</p>
  <label class="fieldrow">Job fields — a listing is kept when any of these appears in its title or classification
    <textarea name="fields" rows="4" spellcheck="false">${esc(fields.join(", "))}</textarea>
  </label>
  <label class="fieldrow">Search terms — what the scanner asks each board for
    <textarea name="titles" rows="4" spellcheck="false">${esc(titles.join(", "))}</textarea>
  </label>
  <button type="submit">Save and use on next scan</button>
</form>`;
  return `<h1>Profile</h1>
<p class="muted">This file is the only source of facts for every CV and cover letter. Edit <code>profile.json</code> to change it.</p>
${id.workRights ? "" : '<p class="warn">Work rights are not set. Cover letters will not mention them until you add <code>identity.workRights</code>.</p>'}
<div class="grid2">
<div class="card">
  <h2>${esc(id.name)}</h2>
  <p>${esc(id.headline)}</p>
  <p class="small">${esc(id.location)} · ${esc(id.phone)} · ${esc(id.email)}</p>
  <p class="small muted">Documents generated with: ${esc(ai?.label || "unknown")} · ${esc(ai?.model || "")}</p>
  <p class="small">${(id.links || []).map((l) => `${esc(l.label)}${l.public ? "" : " (private)"}`).join(" · ")}</p>
</div>
<div class="card">
  <h2>Skills</h2>
  <ul class="skills">${(profile.skills || []).map((s) => `<li><strong>${esc(s.category)}:</strong> ${esc(s.items.join(", "))}</li>`).join("")}</ul>
</div>
</div>
<div class="card"><h2>Experience</h2>
${(profile.experience || []).map((e) => `<p><strong>${esc(e.title)}</strong> — ${esc(e.org)} <span class="muted small">${esc(e.start)} → ${esc(e.end || "present")} · ${e.bullets.length} bullets</span></p>`).join("")}
</div>
<div class="card"><h2>Target roles</h2><p>${(profile.preferences?.titles || []).map((t) => `<span class="chip">${esc(t)}</span>`).join("")}</p></div>
${prefForm}
<form method="post" action="/rescore"><button type="submit">Re-score all jobs against this profile</button></form>`;
}

export function scanPage() {
  return `<section class="bar">
  <h1>Scan</h1>
  <p class="muted" id="scan-summary">Starting…</p>
</section>
<div id="challenge" class="card" hidden>
  <h2>A site needs a human check</h2>
  <p class="muted small">Click the checkbox in the window below (SEEK or Indeed hit a Cloudflare check). The scan carries on by itself once it passes.</p>
  <div class="challenge-wrap"><img id="challenge-img" alt="Cloudflare verification window" draggable="false"></div>
  <p><button type="button" id="challenge-reload" class="ghost">Reload page</button></p>
</div>
<pre id="scan-log" class="jd scanlog"></pre>
<p><a class="btn" href="/">Back to jobs</a></p>
<script>
(function () {
  var logEl = document.getElementById("scan-log");
  var summary = document.getElementById("scan-summary");
  var box = document.getElementById("challenge");
  var img = document.getElementById("challenge-img");
  var frameTimer = null, clickTimer = null;

  function startFrames() {
    if (frameTimer) return;
    (function tick() {
      img.src = "/api/scan/frame?t=" + Date.now();
      frameTimer = setTimeout(tick, 900);
    })();
  }
  function stopFrames() { clearTimeout(frameTimer); frameTimer = null; }

  img.addEventListener("click", function (ev) {
    if (!img.naturalWidth) return;
    var r = img.getBoundingClientRect();
    var x = Math.round((ev.clientX - r.left) * (img.naturalWidth / r.width));
    var y = Math.round((ev.clientY - r.top) * (img.naturalHeight / r.height));
    clearTimeout(clickTimer);
    clickTimer = setTimeout(function () {
      fetch("/api/scan/click", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ x: x, y: y }) });
    }, 250);
  });

  document.getElementById("challenge-reload").addEventListener("click", function () {
    fetch("/api/scan/reload", { method: "POST" });
  });

  function refresh() {
    fetch("/api/scan/status", { cache: "no-store" }).then(function (r) { return r.json(); }).then(function (s) {
      logEl.textContent = (s.lines || []).map(function (l) { return l.text; }).join("\\n") || "Starting…";
      logEl.scrollTop = logEl.scrollHeight;
      if (s.running) summary.textContent = "Scanning…";
      else if (s.error) summary.textContent = "Failed: " + s.error;
      else if (s.summary) summary.textContent = "Done: fetched " + s.summary.fetched + ", kept " + s.summary.kept + ", new " + s.summary.added;
      if (s.challenge) { box.hidden = false; startFrames(); } else { box.hidden = true; stopFrames(); }
      if (s.running || s.challenge) setTimeout(refresh, 1000);
    }).catch(function () { setTimeout(refresh, 1500); });
  }
  refresh();
})();
</script>`;
}