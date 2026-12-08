import { existsSync, readFileSync } from "node:fs";
import { ROOT } from "./lib/env.mjs";
import { searchSeek, fetchSeekAd, sleep } from "./lib/sources/seek.mjs";
import { seekJob } from "./lib/normalise.mjs";
import { classify } from "./lib/rules.mjs";
import { scoreJob } from "./lib/score.mjs";
import * as store from "./lib/db.mjs";

const DEFAULT_QUERIES = ["junior developer", "graduate developer", "software developer", "it support", "service desk"];
export const loadProfile = () => {
  const file = ROOT + "/profile.json";
  if (!existsSync(file)) throw new Error("profile.json is missing - copy profile.example.json to profile.json and fill it in.");
  return JSON.parse(readFileSync(file, "utf8"));
};

function parseArgs(argv) {
  const a = { queries: DEFAULT_QUERIES, where: "All New Zealand", pages: 1, details: 40, dry: false, maxAgeDays: 45 };
  for (const arg of argv) {
    const [k, v] = arg.replace(/^--/, "").split("=");
    if (k === "dry") a.dry = true;
    else if (k === "queries") a.queries = v.split(",").map((s) => s.trim()).filter(Boolean);
    else if (k === "where") a.where = v;
    else if (k === "pages") a.pages = Number(v);
    else if (k === "details") a.details = Number(v);
    else if (k === "max-age") a.maxAgeDays = Number(v);
  }
  return a;
}

export async function runScan(opts = {}, log = console.log) {
  const { queries = DEFAULT_QUERIES, where = "All New Zealand", pages = 1, details = 40, dry = false, maxAgeDays = 45 } = opts;
  const profile = loadProfile();
  const runStarted = new Date().toISOString();
  const runId = dry ? 0 : store.startScan("seek");
  const cutoff = new Date(Date.now() - maxAgeDays * 864e5).toISOString();

  try {
    const found = new Map();
    for (const q of queries) {
      const { items, total } = await searchSeek({ keywords: q, where, pages });
      for (const item of items) {
        const job = seekJob(item);
        if (!found.has(job.id)) found.set(job.id, job);
      }
      log(`  ${q.padEnd(22)} ${String(items.length).padStart(4)} of ${total}`);
      await sleep(1200);
    }

    const kept = [];
    for (const job of found.values()) {
      if (job.posted_at && job.posted_at < cutoff) continue;
      const c = classify(job, { locations: profile.preferences?.locations });
      if (!c.is_it) continue;
      if (!c.is_local && !c.is_remote) continue;
      Object.assign(job, c, scoreJob(profile, { ...job, ...c }));
      kept.push(job);
    }

    // Full descriptions are the expensive part. Fetch them for the best-scoring new jobs only.
    kept.sort((a, b) => b.score - a.score);
    let fetched = 0;
    for (const job of kept) {
      if (fetched >= details) break;
      const existing = dry ? null : store.getJob(job.id);
      if (existing?.description) continue;
      try {
        const desc = await fetchSeekAd(job.url);
        if (desc) {
          job.description = desc;
          Object.assign(job, scoreJob(profile, job));
          if (!dry) store.setDescription(job.id, desc);
        }
        fetched++;
      } catch (e) {
        log(`  ! ${job.title}: ${e.message}`);
      }
      await sleep(1500);
    }

    let added = 0;
    if (!dry) {
      for (const job of kept) if (store.upsertJob(job).added) added++;
      store.markStale("seek", runStarted);
      store.finishScan(runId, { fetched: found.size, kept: kept.length, added });
    }

    const summary = { fetched: found.size, kept: kept.length, added, details: fetched, queries: queries.length };
    if (dry) {
      for (const j of kept.slice(0, 30)) log(`${String(j.score).padStart(3)}  ${j.title} — ${j.company} (${j.location})${j.is_remote ? " [remote]" : ""}`);
    }
    log(`fetched ${summary.fetched}, kept ${summary.kept}, new ${summary.added}, descriptions ${summary.details}${dry ? " (dry run)" : ""}`);
    return summary;
  } catch (e) {
    if (!dry) store.finishScan(runId, { error: e.message });
    throw e;
  }
}

if (import.meta.main) {
  runScan(parseArgs(process.argv.slice(2))).catch((e) => {
    console.error("scan failed:", e.message);
    process.exit(1);
  });
}