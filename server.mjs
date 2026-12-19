import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { writeFileSync } from "node:fs";
import { ROOT, PORT } from "./lib/env.mjs";
import { DEFAULT_FIELDS } from "./lib/rules.mjs";
import { resolveProvider } from "./lib/llm.mjs";
import * as store from "./lib/db.mjs";
import { loadProfile } from "./scan.mjs";
import { startScan, scanStatus } from "./lib/scan-state.mjs";
import { challengeScreenshot, clickChallenge, reloadChallenge } from "./lib/browser-session.mjs";
import { buildDocuments } from "./lib/docs/build.mjs";
import { verifyDocuments } from "./lib/docs/verify.mjs";
import { renderCv, renderLetter } from "./lib/docs/render.mjs";
import { fetchSeekAd } from "./lib/sources/seek.mjs";
import { scoreJob } from "./lib/score.mjs";
import seedRecruiters from "./lib/recruiters.mjs";
import { layout } from "./templates/layout.mjs";
import { jobsPage, jobPage, pipelinePage, statsPage, recruitersPage, profilePage, scanPage } from "./templates/pages.mjs";
import { docPage } from "./templates/doc.mjs";

store.seedRecruiters(seedRecruiters);

const html = (res, body, status = 200) => { res.writeHead(status, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" }); res.end(body); };
const redirect = (res, to) => { res.writeHead(303, { Location: to }); res.end(); };

async function readBody(req) {
  const chunks = [];
  for await (const c of req) chunks.push(c);
  return Buffer.concat(chunks).toString("utf8");
}
async function readForm(req) {
  return new URLSearchParams(await readBody(req));
}

async function generateDocuments(jobId) {
  const profile = loadProfile();
  const job = store.getJob(jobId);
  if (!job) throw new Error("job not found");
  if (!job.description && job.source === "seek") {
    try {
      const desc = await fetchSeekAd(job.url);
      if (desc) { job.description = desc; store.setDescription(job.id, desc); }
    } catch { /* score and letter can still use the teaser */ }
  }
  const provider = resolveProvider();
  const docs = await buildDocuments(profile, job);
  const check = verifyDocuments(profile, job, docs);
  const cv = renderCv(profile, docs.cv);
  const letter = renderLetter(profile, job, docs.letter);
  const notes = check.violations.join("; ");
  const modelLabel = `${provider.name}: ${provider.model}`;
  const cvId = store.saveDocument({ jobId, kind: "cv", text: cv.text, html: cv.html, model: modelLabel, verifyOk: check.ok, verifyNotes: notes });
  const letterId = store.saveDocument({ jobId, kind: "cover_letter", text: letter.text, html: letter.html, model: modelLabel, verifyOk: check.ok, verifyNotes: notes });
  store.setApplication({ jobId, status: store.getApplication(jobId)?.status || "saved", notes: store.getApplication(jobId)?.notes || "", documentId: cvId });
  return { cvId, letterId, ok: check.ok, violations: check.violations };
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url, "http://localhost");
  const path = url.pathname;
  const msg = url.searchParams.get("msg") || "";
  const err = url.searchParams.get("err") || "";
  const profile = loadProfile();

  try {
    if (req.method === "GET" && path.startsWith("/public/")) {
      const name = path.slice("/public/".length);
      if (!/^[a-z0-9._-]+$/i.test(name)) return html(res, layout({ title: "Not found", body: "<p class='empty'>No such file.</p>" }), 404);
      try {
        const body = await readFile(ROOT + "/public/" + name);
        const type = name.endsWith(".css") ? "text/css; charset=utf-8"
          : name.endsWith(".js") ? "text/javascript; charset=utf-8"
          : name.endsWith(".svg") ? "image/svg+xml"
          : "application/octet-stream";
        res.writeHead(200, { "Content-Type": type, "Cache-Control": "public, max-age=3600" });
        return res.end(body);
      } catch { /* fall through to 404 */ }
    }

    if (req.method === "GET" && path === "/") {
      const filters = {
        q: url.searchParams.get("q") || "",
        arrangement: url.searchParams.get("arrangement") || "",
        level: url.searchParams.has("level") ? url.searchParams.get("level") : "entry",
        minScore: Number(url.searchParams.get("minScore") || 0),
        sort: url.searchParams.get("sort") || "score",
      };
      const jobs = store.listJobs(filters);
      return html(res, layout({ title: "Jobs", body: jobsPage({ jobs, filters, profile }), active: "/", msg, err }));
    }

    if (req.method === "GET" && path.startsWith("/job/")) {
      const id = decodeURIComponent(path.slice(5));
      const job = store.getJob(id);
      if (!job) return html(res, layout({ title: "Not found", body: "<p class='empty'>That job is no longer in the database.</p>", err }), 404);
      const docs = store.latestDocuments(id);
      const cv = docs.find((d) => d.kind === "cv");
      const violations = cv && !cv.verify_ok ? (cv.verify_notes || "").split("; ").filter(Boolean) : [];
      return html(res, layout({ title: job.title, body: jobPage({ job, app: store.getApplication(id), docs, violations }), active: "/", msg, err }));
    }

    if (req.method === "POST" && /^\/job\/[^/]+\/docs$/.test(path)) {
      const id = decodeURIComponent(path.split("/")[2]);
      try {
        const r = await generateDocuments(id);
        const q = r.ok
          ? `msg=${encodeURIComponent("Draft ready: CV and cover letter" + " (" + r.cvId + ", " + r.letterId + ")")}`
          : `msg=${encodeURIComponent("Draft saved but flagged by the fact check - review before sending")}`;
        return redirect(res, `/job/${encodeURIComponent(id)}?${q}`);
      } catch (e) {
        return redirect(res, `/job/${encodeURIComponent(id)}?err=${encodeURIComponent(e.message)}`);
      }
    }

    if (req.method === "POST" && /^\/job\/[^/]+\/description$/.test(path)) {
      const id = decodeURIComponent(path.split("/")[2]);
      const f = await readForm(req);
      const text = String(f.get("description") || "").trim();
      const job = store.getJob(id);
      if (!job) return redirect(res, "/");
      if (!text) return redirect(res, `/job/${encodeURIComponent(id)}?err=${encodeURIComponent("Nothing to save - the description was empty")}`);
      store.saveDescription(id, text);
      const s = scoreJob(profile, { ...job, description: text });
      store.setScore(id, s.score, s.matched, s.gaps);
      return redirect(res, `/job/${encodeURIComponent(id)}?msg=${encodeURIComponent("Description saved and score updated")}`);
    }

    if (req.method === "POST" && /^\/job\/[^/]+\/application$/.test(path)) {
      const id = decodeURIComponent(path.split("/")[2]);
      const f = await readForm(req);
      store.setApplication({
        jobId: id,
        status: f.get("status") || "saved",
        notes: f.get("notes") || "",
        nextActionAt: f.get("nextActionAt") || null,
      });
      return redirect(res, `/job/${encodeURIComponent(id)}?msg=Status saved`);
    }

    if (req.method === "POST" && /^\/application\/\d+\/status$/.test(path)) {
      const id = Number(path.split("/")[2]);
      const f = await readForm(req);
      const app = store.getApplicationById(id);
      if (app) store.setApplication({ jobId: app.job_id, status: f.get("status") || app.status, notes: app.notes, nextActionAt: app.next_action_at });
      return redirect(res, "/pipeline");
    }

    if (req.method === "POST" && /^\/application\/\d+\/remove$/.test(path)) {
      const id = Number(path.split("/")[2]);
      store.deleteApplication(id);
      return redirect(res, `/pipeline?msg=${encodeURIComponent("Removed from the pipeline")}`);
    }

    if (req.method === "GET" && path === "/pipeline") {
      const rows = store.listApplications();
      const counts = rows.reduce((a, r) => ({ ...a, [r.status]: (a[r.status] || 0) + 1 }), {});
      return html(res, layout({ title: "Pipeline", body: pipelinePage({ rows, counts }), active: "/pipeline", msg, err }));
    }

    if (req.method === "GET" && path === "/stats") {
      return html(res, layout({ title: "Stats", body: statsPage({ s: store.stats() }), active: "/stats", msg, err }));
    }

    if (req.method === "GET" && path === "/recruiters") {
      const recruiters = store.listRecruiters().map((r) => ({ ...r, jobs: store.jobsByCompany(r.name) }));
      return html(res, layout({ title: "Recruiters", body: recruitersPage({ recruiters }), active: "/recruiters", msg, err }));
    }

    if (req.method === "GET" && path === "/profile") {
      let ai;
      try { const p = resolveProvider(); ai = { label: p.label, model: p.model }; }
      catch (e) { ai = { label: "not configured", model: e.message }; }
      return html(res, layout({
        title: "Profile",
        body: profilePage({
          profile,
          ai,
          fields: profile.preferences?.fields?.length ? profile.preferences.fields : DEFAULT_FIELDS,
          titles: profile.preferences?.titles || [],
        }),
        active: "/profile", msg, err,
      }));
    }

    if (req.method === "POST" && path === "/profile/preferences") {
      const f = await readForm(req);
      const list = (v) => String(v || "").split(/[,\n]/).map((s) => s.trim()).filter(Boolean);
      const fields = [...new Set(list(f.get("fields")).map((s) => s.toLowerCase()))];
      const titles = [...new Set(list(f.get("titles")))];
      const next = { ...profile, preferences: { ...profile.preferences, fields, titles } };
      writeFileSync(ROOT + "/profile.json", JSON.stringify(next, null, 2) + "\n", "utf8");
      return redirect(res, `/profile?msg=${encodeURIComponent(`Saved: ${fields.length} field terms, ${titles.length} search terms. Applies from the next scan.`)}`);
    }

    if (req.method === "GET" && /^\/doc\/\d+(\.txt)?$/.test(path)) {
      const txt = path.endsWith(".txt");
      const id = Number(path.slice(5).replace(".txt", ""));
      const doc = store.getDocument(id);
      if (!doc) return html(res, layout({ title: "Not found", body: "<p class='empty'>No such document.</p>" }), 404);
      if (txt) { res.writeHead(200, { "Content-Type": "text/plain; charset=utf-8" }); return res.end(doc.text); }
      const violations = doc.verify_ok ? [] : (doc.verify_notes || "").split("; ").filter(Boolean);
      return html(res, docPage({ title: `${doc.kind} for ${doc.job_id}`, html: doc.html, model: doc.model, verifyOk: !!doc.verify_ok, violations }));
    }

    if (req.method === "POST" && path === "/scan") {
      startScan({ queries: (profile.preferences?.titles || []).slice(0, 5), details: 6 });
      return redirect(res, "/scan");
    }

    if (req.method === "GET" && path === "/scan") {
      return html(res, layout({ title: "Scan", body: scanPage(), active: "/", msg, err }));
    }

    if (req.method === "GET" && path === "/api/scan/status") {
      res.writeHead(200, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
      return res.end(JSON.stringify(scanStatus()));
    }

    if (req.method === "GET" && path === "/api/scan/frame") {
      const jpeg = await challengeScreenshot();
      if (!jpeg) { res.writeHead(404); return res.end("no challenge"); }
      res.writeHead(200, { "Content-Type": "image/jpeg", "Cache-Control": "no-store" });
      return res.end(jpeg);
    }

    if (req.method === "POST" && path === "/api/scan/click") {
      try {
        const { x, y } = JSON.parse((await readBody(req)) || "{}");
        await clickChallenge(x, y);
        res.writeHead(200, { "Content-Type": "application/json" });
        return res.end(JSON.stringify({ ok: true }));
      } catch (e) {
        res.writeHead(400, { "Content-Type": "application/json" });
        return res.end(JSON.stringify({ ok: false, error: e.message }));
      }
    }

    if (req.method === "POST" && path === "/api/scan/reload") {
      await reloadChallenge();
      res.writeHead(200, { "Content-Type": "application/json" });
      return res.end(JSON.stringify({ ok: true }));
    }

    if (req.method === "POST" && path === "/rescore") {
      let n = 0;
      for (const job of store.allActiveJobs()) {
        const s = scoreJob(profile, { ...job, is_entry: job.is_entry, is_local: job.is_local, is_remote: job.is_remote });
        store.setScore(job.id, s.score, s.matched, s.gaps);
        n++;
      }
      return redirect(res, `/profile?msg=${encodeURIComponent(`Re-scored ${n} jobs`)}`);
    }

    return html(res, layout({ title: "Not found", body: "<p class='empty'>No such page.</p>" }), 404);
  } catch (e) {
    console.error(e);
    return html(res, layout({ title: "Error", body: `<pre class="jd">${e.stack || e.message}</pre>` }), 500);
  }
});

server.listen(PORT, () => console.log(`jobsearcher on http://localhost:${PORT}`));