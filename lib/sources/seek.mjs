const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36";
const BASE = "https://nz.seek.com/api/jobsearch/v5/search";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function searchSeek({ keywords, where = "All New Zealand", pages = 1, pageSize = 100, workArrangement = "", gapMs = 1500 }) {
  const jobs = [];
  let total = 0;
  for (let page = 1; page <= pages; page++) {
    const u = new URL(BASE);
    u.searchParams.set("siteKey", "NZ-Main");
    u.searchParams.set("sourcesystem", "houston");
    u.searchParams.set("keywords", keywords);
    u.searchParams.set("where", where);
    u.searchParams.set("page", String(page));
    u.searchParams.set("pagesize", String(pageSize));
    if (workArrangement) u.searchParams.set("workarrangement", workArrangement);

    const res = await fetch(u, {
      headers: { "User-Agent": UA, Accept: "application/json", "Accept-Language": "en-NZ,en;q=0.9", Referer: "https://www.seek.co.nz/" },
      signal: AbortSignal.timeout(30000),
    });
    if (!res.ok) throw new Error(`SEEK search "${keywords}" -> HTTP ${res.status}`);
    const data = await res.json();
    total = data.totalCount ?? total;
    for (const item of data.data || []) jobs.push(item);
    if (!data.data?.length || page * pageSize >= total) break;
    await sleep(gapMs);
  }
  return { items: jobs, total };
}

import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { extractSeekAd, decodeEntities } from "../normalise.mjs";

const run = promisify(execFile);
const CURL = process.platform === "win32" ? "curl.exe" : "curl";

/**
 * SEEK's edge returns 403 to Node's TLS fingerprint but 200 to curl's, so ad pages go through
 * curl.exe. The site's own canonical host is nz.seek.com.
 */
async function curlHtml(url) {
  // Cloudflare challenges plain HTTP/2 requests from the Linux container but lets HTTP/1.1 with a
  // full browser header set through (same public IP as the desktop, where plain curl works).
  const { stdout } = await run(CURL, [
    "-sL", "--compressed", "--http1.1", "--max-time", "25", "-A", UA,
    "-H", "Accept: text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    "-H", "Accept-Language: en-NZ,en;q=0.9",
    "-H", "Upgrade-Insecure-Requests: 1",
    "-H", "Sec-Fetch-Dest: document",
    "-H", "Sec-Fetch-Mode: navigate",
    "-H", "Sec-Fetch-Site: none",
    url,
  ], { maxBuffer: 16 * 1024 * 1024 });
  return stdout;
}

export async function fetchSeekAd(url) {
  const id = String(url).match(/\/job\/(\d+)/)?.[1];
  if (!id) throw new Error("not a SEEK job url: " + url);
  const target = `https://nz.seek.com/job/${id}`;
  let html = "";
  try {
    html = await curlHtml(target);
  } catch {
    const res = await fetch(target, { headers: { "User-Agent": UA, Accept: "text/html" }, signal: AbortSignal.timeout(30000) });
    if (!res.ok) throw new Error(`SEEK ad ${id} -> HTTP ${res.status}`);
    html = await res.text();
  }
  return extractSeekAd(html);
}

const NUM_WORDS = {
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17,
  eighteen: 18, nineteen: 19, twenty: 20, thirty: 30,
};

/** "1d ago", "Listed seven days ago", "Listed twenty two days ago" -> ISO date. */
export function listingDateFromLabel(label, nowMs = Date.now()) {
  const s = String(label || "").toLowerCase();
  let n = null;
  const digits = s.match(/(\d+)\s*d(?:ays?)?\b/) || s.match(/(\d+)\s*days?/);
  if (digits) n = Number(digits[1]);
  else {
    const vals = s.replace(/listed|ago|days?|day/g, " ").split(/[\s-]+/).map((w) => NUM_WORDS[w]).filter((v) => v !== undefined);
    if (vals.length) n = vals.reduce((a, b) => a + b, 0);
  }
  if (n === null) {
    if (/just listed|today|new/.test(s)) n = 0;
    else if (/yesterday/.test(s)) n = 1;
    else return null;
  }
  return new Date(nowMs - n * 864e5).toISOString();
}

const cleanHtml = (s) => decodeEntities(String(s).replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();

/**
 * The public search pages (www.seek.co.nz/jobs?keywords=..) are server-rendered and answer even when
 * the JSON search API is behind a Cloudflare block. Cards carry data-automation attributes, so the
 * output is shaped like the API's items and flows through seekJob() unchanged.
 */
export function parseSeekHtml(html, nowMs = Date.now()) {
  const items = [];
  for (const m of String(html).matchAll(/<article[\s\S]*?<\/article>/g)) {
    const a = m[0];
    const id = /data-job-id="(\d+)"/.exec(a)?.[1];
    if (!id) continue;
    const field = (name) => {
      const f = new RegExp('data-automation="' + name + '"[^>]*>([\\s\\S]*?)<\\/(?:span|div|strong|a|p)>').exec(a);
      return f ? cleanHtml(f[1]) : "";
    };
    const text = cleanHtml(a);
    const title = field("jobTitle") || (/aria-label="([^"]+)"/.exec(a) || [])[1] || "";
    const company = field("jobCompany");
    const location = field("jobCardLocation") || field("jobLocation");
    const arrangement = /\(\s*(hybrid|remote)\s*\)/i.exec(text)?.[1] || "";
    const salary = /\$\s?[\d,.]+\s*(?:(?:–|-|to)\s*\$?\s?[\d,.]+)?(?:\s*(?:per hour|a year|per annum|p\.a\.|p\/h))?/i.exec(text)?.[0] || "";
    const cls = field("jobClassification").replace(/^\(|\)$/g, "");
    const sub = field("jobSubClassification");
    const short = field("jobShortDescription");
    items.push({
      id: Number(id),
      title,
      advertiser: { description: company },
      locations: location ? [{ label: location }] : [],
      workArrangements: arrangement ? { displayText: arrangement[0].toUpperCase() + arrangement.slice(1).toLowerCase() } : {},
      classifications: cls || sub ? [{ classification: { description: cls }, subclassification: { description: sub } }] : [],
      salaryLabel: salary,
      listingDate: listingDateFromLabel(field("jobListingDate"), nowMs),
      bulletPoints: short ? [short] : [],
    });
  }
  return items;
}

export async function searchSeekHtml({ keywords, where = "All New Zealand", pages = 1, gapMs = 1500 }) {
  const items = [];
  for (let page = 1; page <= pages; page++) {
    const u = new URL("https://www.seek.co.nz/jobs");
    u.searchParams.set("keywords", keywords);
    if (where) u.searchParams.set("where", where);
    if (page > 1) u.searchParams.set("page", String(page));
    const html = await curlHtml(u.toString());
    if (/Attention Required|Sorry, you have been blocked|Just a moment|captcha/i.test(html)) throw new Error(`SEEK HTML search "${keywords}" -> blocked by Cloudflare`);
    const pageItems = parseSeekHtml(html);
    items.push(...pageItems);
    if (pageItems.length < 10) break;
    await sleep(gapMs);
  }
  return { items, total: items.length };
}

import { resolve } from "node:path";
import { ROOT } from "../env.mjs";

const SEEK_PROFILE = resolve(ROOT, "data/seek-profile");
const CHALLENGE_RE = /Just a moment|Attention Required|Sorry, you have been blocked|captcha/i;

export const isChallengePage = (html) => CHALLENGE_RE.test(String(html));

/**
 * Cloudflare's check cannot be solved by curl or a headless browser. This opens a visible Chrome
 * window on the machine running the scan, waits for the person to finish the check once, then reuses
 * that session for every remaining query. Cookies persist in data/seek-profile, so later scans
 * usually skip the prompt until the clearance expires.
 */
export async function searchSeekWithBrowser({ queries, where = "All New Zealand", pages = 3, timeoutMs = Number(process.env.SEEK_CHALLENGE_TIMEOUT || 240) * 1000, gapMs = 1500, log = console.log }) {
  if (process.platform === "linux" && !process.env.DISPLAY) {
    throw new Error("SEEK is behind a Cloudflare check and this machine has no display for a human to solve it - run the scan from the desktop app");
  }
  let chromium;
  try { ({ chromium } = await import("playwright")); } catch { throw new Error("playwright is not installed"); }

  const context = await chromium.launchPersistentContext(SEEK_PROFILE, {
    channel: "chrome",
    headless: false,
    locale: "en-NZ",
    timezoneId: "Pacific/Auckland",
    viewport: { width: 1280, height: 900 },
    args: ["--disable-blink-features=AutomationControlled"],
  });
  const page = context.pages()[0] || await context.newPage();
  const items = [];
  try {
    let solved = false;
    for (const q of queries) {
      for (let p = 1; p <= pages; p++) {
        const u = new URL("https://www.seek.co.nz/jobs");
        u.searchParams.set("keywords", q);
        if (where) u.searchParams.set("where", where);
        if (p > 1) u.searchParams.set("page", String(p));
        await page.goto(u.toString(), { waitUntil: "domcontentloaded", timeout: 45000 }).catch(() => {});

        if (!solved) log(`  SEEK needs a human: complete the Cloudflare check in the Chrome window (waiting up to ${Math.round(timeoutMs / 1000)}s)`);
        const deadline = Date.now() + (solved ? 15000 : timeoutMs);
        let pageItems = [];
        let passed = false;
        while (Date.now() < deadline) {
          if (!context.pages().length) throw new Error("SEEK challenge window was closed before the check was completed");
          const state = await page.evaluate(() => ({ title: document.title, articles: document.querySelectorAll("article").length })).catch(() => ({ title: "", articles: 0 }));
          if (state.title && !CHALLENGE_RE.test(state.title)) {
            solved = true;
            passed = true;
            if (state.articles > 0) pageItems = parseSeekHtml(await page.content());
            break;
          }
          await sleep(1500);
        }
        if (!passed) throw new Error("SEEK challenge was not completed in time - run the scan again when you can solve it");
        items.push(...pageItems);
        if (pageItems.length < 10) break;
        await sleep(gapMs);
      }
    }
  } finally {
    await context.close().catch(() => {});
  }
  return items;
}
export { sleep };