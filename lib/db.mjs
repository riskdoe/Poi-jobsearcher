import { DatabaseSync } from "node:sqlite";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { ROOT } from "./env.mjs";

export const DB_PATH = process.env.DB_PATH || ROOT + "/data/jobs.db";
mkdirSync(dirname(DB_PATH), { recursive: true });

export const db = new DatabaseSync(DB_PATH);
db.exec("PRAGMA journal_mode = WAL");
db.exec(`
CREATE TABLE IF NOT EXISTS jobs (
  id               TEXT PRIMARY KEY,
  source           TEXT NOT NULL,
  source_id        TEXT NOT NULL,
  url              TEXT NOT NULL,
  title            TEXT NOT NULL,
  company          TEXT NOT NULL DEFAULT '',
  location         TEXT NOT NULL DEFAULT '',
  work_arrangement TEXT NOT NULL DEFAULT '',
  salary           TEXT NOT NULL DEFAULT '',
  classification   TEXT NOT NULL DEFAULT '',
  posted_at        TEXT,
  description      TEXT NOT NULL DEFAULT '',
  bullets          TEXT NOT NULL DEFAULT '[]',
  is_remote        INTEGER NOT NULL DEFAULT 0,
  is_local         INTEGER NOT NULL DEFAULT 0,
  is_entry         INTEGER NOT NULL DEFAULT 1,
  score            INTEGER NOT NULL DEFAULT 0,
  matched          TEXT NOT NULL DEFAULT '[]',
  gaps             TEXT NOT NULL DEFAULT '[]',
  first_seen       TEXT NOT NULL,
  last_seen        TEXT NOT NULL,
  active           INTEGER NOT NULL DEFAULT 1
);
CREATE INDEX IF NOT EXISTS jobs_feed ON jobs(active, score DESC);

CREATE TABLE IF NOT EXISTS applications (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  job_id         TEXT NOT NULL UNIQUE,
  status         TEXT NOT NULL DEFAULT 'saved',
  applied_at     TEXT,
  document_id    INTEGER,
  notes          TEXT NOT NULL DEFAULT '',
  next_action_at TEXT,
  created_at     TEXT NOT NULL,
  updated_at     TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS documents (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  job_id       TEXT NOT NULL,
  kind         TEXT NOT NULL,
  text         TEXT NOT NULL,
  html         TEXT NOT NULL,
  model        TEXT NOT NULL DEFAULT '',
  verify_ok    INTEGER NOT NULL DEFAULT 0,
  verify_notes TEXT NOT NULL DEFAULT '',
  created_at   TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS documents_job ON documents(job_id, kind, created_at DESC);

CREATE TABLE IF NOT EXISTS recruiters (
  id       INTEGER PRIMARY KEY AUTOINCREMENT,
  name     TEXT NOT NULL UNIQUE,
  url      TEXT NOT NULL DEFAULT '',
  focus    TEXT NOT NULL DEFAULT '',
  location TEXT NOT NULL DEFAULT '',
  notes    TEXT NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS scan_runs (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  source      TEXT NOT NULL,
  started_at  TEXT NOT NULL,
  finished_at TEXT,
  fetched     INTEGER NOT NULL DEFAULT 0,
  kept        INTEGER NOT NULL DEFAULT 0,
  added       INTEGER NOT NULL DEFAULT 0,
  error       TEXT NOT NULL DEFAULT ''
);
`);

export const now = () => new Date().toISOString();

const S = {
  upsert: db.prepare(`
    INSERT INTO jobs (id, source, source_id, url, title, company, location, work_arrangement, salary,
                      classification, posted_at, description, bullets, is_remote, is_local, is_entry,
                      score, matched, gaps, first_seen, last_seen, active)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,1)
    ON CONFLICT(id) DO UPDATE SET
      title=excluded.title, company=excluded.company, location=excluded.location,
      work_arrangement=excluded.work_arrangement, salary=excluded.salary,
      classification=excluded.classification, posted_at=excluded.posted_at,
      is_remote=excluded.is_remote, is_local=excluded.is_local, is_entry=excluded.is_entry,
      last_seen=excluded.last_seen, active=1
  `),
  exists: db.prepare("SELECT 1 AS x FROM jobs WHERE id = ?"),
  score: db.prepare("UPDATE jobs SET score=?, matched=?, gaps=? WHERE id=?"),
  desc: db.prepare("UPDATE jobs SET description=?, bullets=? WHERE id=? AND description = ''"),
  descSave: db.prepare("UPDATE jobs SET description = ? WHERE id = ?"),
  get: db.prepare("SELECT * FROM jobs WHERE id = ?"),
  stale: db.prepare("UPDATE jobs SET active = 0 WHERE source = ? AND last_seen < ? AND active = 1"),
  scanStart: db.prepare("INSERT INTO scan_runs (source, started_at) VALUES (?, ?)"),
  scanEnd: db.prepare("UPDATE scan_runs SET finished_at=?, fetched=?, kept=?, added=?, error=? WHERE id=?"),
  appGet: db.prepare("SELECT * FROM applications WHERE job_id = ?"),
  appDelete: db.prepare("DELETE FROM applications WHERE id = ?"),
  appUpsert: db.prepare(`
    INSERT INTO applications (job_id, status, applied_at, document_id, notes, next_action_at, created_at, updated_at)
    VALUES (?,?,?,?,?,?,?,?)
    ON CONFLICT(job_id) DO UPDATE SET
      status=excluded.status,
      applied_at=COALESCE(applications.applied_at, excluded.applied_at),
      document_id=COALESCE(excluded.document_id, applications.document_id),
      notes=excluded.notes, next_action_at=excluded.next_action_at, updated_at=excluded.updated_at
  `),
  docInsert: db.prepare(`
    INSERT INTO documents (job_id, kind, text, html, model, verify_ok, verify_notes, created_at)
    VALUES (?,?,?,?,?,?,?,?)
  `),
  docGet: db.prepare("SELECT * FROM documents WHERE id = ?"),
  docLatest: db.prepare("SELECT * FROM documents WHERE job_id = ? ORDER BY id DESC LIMIT 2"),
  recInsert: db.prepare("INSERT OR IGNORE INTO recruiters (name, url, focus, location, notes) VALUES (?,?,?,?,?)"),
};

export function upsertJob(job) {
  const seen = S.exists.get(job.id);
  S.upsert.run(
    job.id, job.source, job.source_id, job.url, job.title, job.company || "", job.location || "",
    job.work_arrangement || "", job.salary || "", job.classification || "", job.posted_at || null,
    job.description || "", JSON.stringify(job.bullets || []),
    job.is_remote ? 1 : 0, job.is_local ? 1 : 0, job.is_entry ? 1 : 0,
    job.score || 0, JSON.stringify(job.matched || []), JSON.stringify(job.gaps || []), now(), now()
  );
  return { added: !seen };
}

export const setScore = (id, score, matched, gaps) => S.score.run(score, JSON.stringify(matched), JSON.stringify(gaps), id);
export const setDescription = (id, description, bullets = []) => S.desc.run(description, JSON.stringify(bullets), id);
/** Manual paste from the job page: overwrites whatever was there. */
export const saveDescription = (id, description) => S.descSave.run(description, id);
export const getJob = (id) => S.get.get(id);
export const markStale = (source, sinceIso) => S.stale.run(source, sinceIso).changes;
export const startScan = (source) => Number(S.scanStart.run(source, now()).lastInsertRowid);
export const finishScan = (id, r) => S.scanEnd.run(now(), r.fetched || 0, r.kept || 0, r.added || 0, r.error || "", id);

export function listJobs({ q = "", source = "", arrangement = "", level = "", minScore = 0, sort = "score", limit = 300 } = {}) {
  const w = ["active = 1"];
  const p = [];
  if (q) { w.push("(title LIKE ? OR company LIKE ?)"); p.push(`%${q}%`, `%${q}%`); }
  if (source) { w.push("source = ?"); p.push(source); }
  if (arrangement === "remote") w.push("is_remote = 1");
  if (arrangement === "hybrid") w.push("work_arrangement LIKE '%Hybrid%'");
  if (arrangement === "onsite") w.push("is_remote = 0 AND work_arrangement NOT LIKE '%Hybrid%'");
  if (level === "entry") w.push("is_entry = 1");
  if (minScore) { w.push("score >= ?"); p.push(Number(minScore)); }
  const order = sort === "newest" ? "posted_at DESC" : sort === "company" ? "company ASC, score DESC" : "score DESC, posted_at DESC";
  return db.prepare(
    `SELECT j.*, a.status AS app_status, a.id AS app_id
     FROM jobs j LEFT JOIN applications a ON a.job_id = j.id
     WHERE ${w.join(" AND ")} ORDER BY ${order} LIMIT ?`
  ).all(...p, Number(limit));
}

export const getApplication = (jobId) => S.appGet.get(jobId) || null;
/** Removes a saved/tracked application from the pipeline. The job row and its documents stay. */
export const deleteApplication = (id) => S.appDelete.run(id).changes;

export function setApplication({ jobId, status, notes = "", nextActionAt = null, documentId = null }) {
  const t = now();
  S.appUpsert.run(jobId, status, status === "applied" ? t : null, documentId, notes, nextActionAt, t, t);
  return getApplication(jobId);
}

export const listApplications = () => db.prepare(`
  SELECT a.*, j.title, j.company, j.url, j.location, j.source, j.score, j.active AS job_active,
         (SELECT id FROM documents d WHERE d.job_id = j.id AND d.kind='cv' ORDER BY d.id DESC LIMIT 1) AS cv_id
  FROM applications a JOIN jobs j ON j.id = a.job_id
  ORDER BY CASE a.status WHEN 'interview' THEN 0 WHEN 'screening' THEN 1 WHEN 'applied' THEN 2 WHEN 'saved' THEN 3 ELSE 4 END,
           a.updated_at DESC
`).all();

export function saveDocument(d) {
  return Number(S.docInsert.run(d.jobId, d.kind, d.text, d.html, d.model || "", d.verifyOk ? 1 : 0, d.verifyNotes || "", now()).lastInsertRowid);
}
export const getDocument = (id) => S.docGet.get(id);
export const latestDocuments = (jobId) => S.docLatest.all(jobId);

export const seedRecruiters = (list) => { for (const r of list) S.recInsert.run(r.name, r.url || "", r.focus || "", r.location || "", r.notes || ""); };
export const listRecruiters = () => db.prepare("SELECT * FROM recruiters ORDER BY name").all();

export const getApplicationById = (id) => db.prepare("SELECT * FROM applications WHERE id = ?").get(id) || null;
export const allActiveJobs = () => db.prepare("SELECT * FROM jobs WHERE active = 1").all();
export const jobsByCompany = (term) =>
  db.prepare("SELECT id, title, company, score FROM jobs WHERE active = 1 AND company LIKE ? ORDER BY score DESC LIMIT 5").all(`%${term}%`);

export function stats() {
  const j = db.prepare("SELECT COUNT(*) n FROM jobs WHERE active = 1").get().n;
  const byStatus = Object.fromEntries(db.prepare("SELECT status, COUNT(*) n FROM applications GROUP BY status").all().map(r => [r.status, r.n]));
  const bySource = db.prepare(`
    SELECT j.source,
           COUNT(a.id) AS total,
           SUM(CASE WHEN a.applied_at IS NOT NULL THEN 1 ELSE 0 END) AS applied,
           SUM(CASE WHEN a.status IN ('screening','interview','offer') THEN 1 ELSE 0 END) AS replies,
           SUM(CASE WHEN a.status = 'interview' THEN 1 ELSE 0 END) AS interviews,
           SUM(CASE WHEN a.status = 'offer' THEN 1 ELSE 0 END) AS offers
    FROM applications a JOIN jobs j ON j.id = a.job_id GROUP BY j.source
  `).all();
  const latency = db.prepare(`
    SELECT AVG(julianday(a.updated_at) - julianday(a.applied_at)) AS days
    FROM applications a
    WHERE a.applied_at IS NOT NULL AND a.status IN ('screening','interview','offer','rejected')
  `).get().days;
  const lastRuns = db.prepare("SELECT * FROM scan_runs ORDER BY id DESC LIMIT 5").all();
  return { jobs: j, byStatus, bySource, latencyDays: latency == null ? null : Math.round(latency * 10) / 10, lastRuns };
}