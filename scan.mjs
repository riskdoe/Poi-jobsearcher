import { existsSync, readFileSync } from "node:fs";
import { ROOT } from "./lib/env.mjs";
import { searchSeek, searchSeekHtml, searchSeekWithBrowser, fetchSeekAd, sleep } from "./lib/sources/seek.mjs";
import { collectTradeMe, fetchTradeMeListing, trademeConfigured } from "./lib/sources/trademe.mjs";
import { collectLinkedIn, fetchLinkedInDescription } from "./lib/sources/linkedin.mjs";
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

const SOURCES = {
  seek: {
    configured: () => true,
    detail: (job) => fetchSeekAd(job.url),
    async collect({ queries, where, pages }, log) {
      const found = new Map();
      const add = (items) => {
        for (const item of items) {
          const job = seekJob(item);
          if (!found.has(job.id)) found.set(job.id, job);
        }
      };
      let mode = "api";
      for (let qi = 0; qi < queries.length; qi++) {
        const q = queries[qi];
        let result;
        if (mode === "api") {
          try {
            result = await searchSeek({ keywords: q, where, pages });
          } catch (e) {
            if (/HTTP (403|429)/.test(e.message)) {
              mode = "html";
              log("  seek search API blocked, switching to the HTML search pages");
            } else throw e;
          }
        }
        // The JSON API returns 100 per query; an HTML page holds 32, so take three pages to match it.
        if (mode === "html") {
          try {
            result = await searchSeekHtml({ keywords: q, where, pages: Math.max(pages, 3) });
          } catch (e) {
            if (/blocked by Cloudflare/.test(e.message)) {
              mode = "human";
              log("  seek HTML pages are behind a Cloudflare check");
            } else throw e;
          }
        }
        if (mode === "human") {
          // Human-in-the-loop: a visible Chrome window opens, the person clears the check once, and
          // the remaining queries run in that browser session.
          const rest = queries.slice(qi);
          log("  opening a Chrome window for the Cloudflare check; the scan continues once it passes");
          add(await searchSeekWithBrowser({ queries: rest, where, pages: Math.max(pages, 3), log }));
          log(`  seek ${rest.length} queries via browser`);
          break;
        }
        add(result.items);
        log(`  seek ${q.padEnd(24)} ${String(result.items.length).padStart(4)} ${mode === "api" ? "of " + result.total : "cards (html)"}`);
        await sleep(1200);
      }
      return [...found.values()];
    },
  },  trademe: {
    configured: trademeConfigured,
    detail: (job) => fetchTradeMeListing(job.source_id),
    collect: (args, log) => collectTradeMe(args, log),
  },
  linkedin: {
    configured: () => true,
    detail: (job) => fetchLinkedInDescription(job),
    collect: (args, log) => collectLinkedIn(args, log),
  },
  sjs: {
    configured: () => true,
    async open(args, log) {
      const { openSjs } = await import("./lib/sources/sjs.mjs");
      const s = await openSjs({ log });
      return { collect: (a) => s.collect(a, log), detail: null, close: s.close };
    },
  },
  indeed: {
    configured: () => true,
    // Heavy: a real Chrome per run. Opened lazily so SEEK-only scans never pay for it.
    async open(args, log) {
      const { openIndeed } = await import("./lib/sources/indeed.mjs");
      const s = await openIndeed({ log });
      return { collect: (a) => s.collect(a, log), detail: s.detail, close: s.close };
    },
  },
};

function parseArgs(argv) {
  const a = { queries: null, where: "All New Zealand", pages: 1, details: 40, dry: false, maxAgeDays: 45, sources: null };
  for (const arg of argv) {
    const [k, v] = arg.replace(/^--/, "").split("=");
    if (k === "dry") a.dry = true;
    else if (k === "queries") a.queries = v.split(",").map((s) => s.trim()).filter(Boolean);
    else if (k === "sources") a.sources = v.split(",").map((s) => s.trim()).filter(Boolean);
    else if (k === "where") a.where = v;
    else if (k === "pages") a.pages = Number(v);
    else if (k === "details") a.details = Number(v);
    else if (k === "max-age") a.maxAgeDays = Number(v);
  }
  return a;
}

/** One source at a time, so a broken board cannot take the others down with it. */
export async function runScan(opts = {}, log = console.log) {
  const { where = "All New Zealand", pages = 1, details = 40, dry = false, maxAgeDays = 45, sources } = opts;
  const profile = loadProfile();
  // One source of truth for search terms, whether the scan came from the CLI or the button.
  const queries = opts.queries?.length ? opts.queries : (profile.preferences?.titles?.length ? profile.preferences.titles : DEFAULT_QUERIES);
  const wanted = sources || Object.keys(SOURCES);
  const chosen = wanted.filter((s) => SOURCES[s]?.configured());
  const skipped = wanted.filter((s) => !SOURCES[s]?.configured());

  const summary = { fetched: 0, kept: 0, added: 0, details: 0, perSource: {} };
  if (skipped.length) log(`  skipped (no credentials): ${skipped.join(", ")}`);

  for (const source of chosen) {
    const runStarted = new Date().toISOString();
    const runId = dry ? 0 : store.startScan(source);
    const cutoff = new Date(Date.now() - maxAgeDays * 864e5).toISOString();
    let session = null;
    try {
      session = (await SOURCES[source].open?.({}, log)) || null;
      const collect = session?.collect ?? SOURCES[source].collect;
      const fetchDetail = session?.detail ?? SOURCES[source].detail;
      const found = await collect({ queries, where, pages, rows: 100 }, log);

      const kept = [];
      for (const job of found) {
        if (job.posted_at && job.posted_at < cutoff) continue;
        const c = classify(job, { locations: profile.preferences?.locations, fields: profile.preferences?.fields });
        if (!c.is_it) continue;
        if (!c.is_local && !c.is_remote) continue;
        Object.assign(job, c, scoreJob(profile, { ...job, ...c }));
        kept.push(job);
      }

      // Full descriptions are the expensive part: only the best-scoring matches that lack one.
      kept.sort((a, b) => b.score - a.score);
      // A browser page load per job is slower than an API call, so Indeed gets a tighter cap.
      const detailCap = source === "indeed" ? Math.min(details, 15) : details;
      let fetched = 0;
      for (const job of kept) {
        if (!fetchDetail || fetched >= detailCap) break;
        const existing = dry ? null : store.getJob(job.id);
        if (existing?.description) continue;
        try {
          const desc = await fetchDetail(job);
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
        store.markStale(source, runStarted);
        store.finishScan(runId, { fetched: found.length, kept: kept.length, added });
      }

      summary.fetched += found.length;
      summary.kept += kept.length;
      summary.added += added;
      summary.details += fetched;
      summary.perSource[source] = { fetched: found.length, kept: kept.length, added, descriptions: fetched };
      log(`  ${source}: fetched ${found.length}, kept ${kept.length}, new ${added}, descriptions ${fetched}`);

      if (dry) {
        for (const j of kept.slice(0, 20)) log(`${String(j.score).padStart(3)}  ${j.title} — ${j.company} (${j.location})${j.is_remote ? " [remote]" : ""}`);
      }
    } catch (e) {
      if (!dry) store.finishScan(runId, { error: e.message });
      summary.perSource[source] = { error: e.message };
      log(`  ${source} failed: ${e.message}`);
    } finally {
      if (session) await session.close().catch(() => {});
    }
  }

  log(`${dry ? "(dry run) " : ""}fetched ${summary.fetched}, kept ${summary.kept}, new ${summary.added}, descriptions ${summary.details}`);
  return summary;
}

if (import.meta.main) {
  runScan(parseArgs(process.argv.slice(2))).catch((e) => {
    console.error("scan failed:", e.message);
    process.exit(1);
  });
}