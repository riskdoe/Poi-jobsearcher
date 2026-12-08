import { INDEED_HEADLESS } from "../env.mjs";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * Student Job Search signs its catalogue API with short-lived AWS credentials, so the request cannot be
 * replayed from Node. Instead the page is driven once and the catalogue response it fetches is captured.
 * The ad body itself is behind a login, so `summary` is what we get - enough to score and to show.
 */
// SJS search is literal text matching: "junior developer" finds nothing, "developer" finds the listings.
const SJS_TERMS = ["developer", "software", "engineer", "analyst", "IT"];

export async function openSjs({ headless = INDEED_HEADLESS, log = console.log } = {}) {
  let chromium;
  try {
    ({ chromium } = await import("playwright"));
  } catch {
    throw new Error("playwright is not installed. Run: npm i playwright@1.63.0");
  }

  const browser = await chromium.launch({ headless, channel: "chrome" });
  const context = await browser.newContext({ locale: "en-NZ", timezoneId: "Pacific/Auckland" });
  // Warm the session once so the first query is not carrying the cold start.
  const warm = await context.newPage();
  await warm.goto("https://student.sjs.co.nz/jobs", { waitUntil: "domcontentloaded", timeout: 45000 });
  await warm.waitForTimeout(2000);
  await warm.close();

  // The site accepts location and q as URL parameters and puts them into its signed catalogue call, so
  // there is no need to drive the search box. A fresh page per query is required: client-side routing to a
  // new query string does not refetch the catalogue.
  async function search(q, city) {
    const p = await context.newPage();
    let items = null;
    p.on("response", async (r) => {
      if (!r.url().includes("resource=catalogue")) return;
      const json = await r.json().catch(() => null);
      if (json) items = json.items || [];
    });
    const url = `https://student.sjs.co.nz/jobs?location=${encodeURIComponent(city)}&q=${encodeURIComponent(q)}`;
    try {
      await p.goto(url, { waitUntil: "domcontentloaded", timeout: 45000 });
      for (let i = 0; i < 48; i++) {
        await sleep(250);
        if (items) break;
      }
    } finally {
      await p.close().catch(() => {});
    }
    return items || [];
  }

  async function collect({ queries, where = "Wellington", pages = 1 }, logFn = log) {
    const found = new Map();
    const city = /all new zealand/i.test(where) ? "Wellington" : String(where).split(",")[0].trim();
    for (const base of SJS_TERMS) {
      const items = await search(base, city);
      for (const item of items) {
        const job = normaliseSjs(item);
        if (job.source_id && !found.has(job.id)) found.set(job.id, job);
      }
      logFn(`  sjs ${(base + " / " + city).padEnd(32)} ${String(items.length).padStart(3)} jobs`);
      await sleep(2000);
    }
    return [...found.values()];
  }

  return { collect, detail: null, close: () => browser.close() };
}

export function normaliseSjs(item) {
  const location = [item.areaName, item.regionName].filter(Boolean).join(", ");
  const unit = /annual|year/i.test(item.payType || "") ? "per year" : "per hour";
  const pay = item.payMin
    ? item.payMax && item.payMax !== item.payMin
      ? `$${item.payMin} - $${item.payMax} ${unit}`
      : `$${item.payMin} ${unit}`
    : "";
  const description = [item.summary, ...(item.bulletPoints || [])].filter(Boolean).join("\n\n");

  return {
    id: "sjs:" + item.uuid,
    source: "sjs",
    source_id: String(item.uuid || ""),
    url: item.publicSlug ? `https://student.sjs.co.nz/jobs/${item.publicSlug}` : "https://student.sjs.co.nz/jobs",
    title: String(item.title || "").trim(),
    company: String(item.businessName || "").trim(),
    location,
    work_arrangement: /remote/i.test(location) ? "Remote" : "",
    salary: pay,
    classification: [item.classificationTitle, item.subClassificationTitle].filter(Boolean).join(" / "),
    posted_at: item.advertStartDateNz || null,
    description,
    bullets: item.bulletPoints || [],
  };
}