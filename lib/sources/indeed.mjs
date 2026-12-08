import { resolve } from "node:path";
import { ROOT, INDEED_HEADLESS } from "../env.mjs";

const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36";
const PROFILE = resolve(ROOT, "data/indeed-profile");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const BLOCKED = /just a moment|additional verification required|captcha|unusual traffic/i;

/**
 * Indeed serves nothing to plain HTTP (403) and blocks Playwright's bundled Chromium, but accepts a
 * real Chrome channel. Cookies live in a persistent profile so a challenge solved once stays solved.
 */
export async function openIndeed({ headless = INDEED_HEADLESS, log = console.log } = {}) {
  let chromium;
  try {
    ({ chromium } = await import("playwright"));
  } catch {
    throw new Error("playwright is not installed. Run: npm i playwright@1.63.0");
  }

  const context = await chromium.launchPersistentContext(PROFILE, {
    headless,
    channel: "chrome",
    locale: "en-NZ",
    timezoneId: "Pacific/Auckland",
    viewport: { width: 1280, height: 900 },
    userAgent: UA,
    args: ["--disable-blink-features=AutomationControlled"],
  });
  const page = await context.newPage();
  page.setDefaultTimeout(30000);

  const blockedPage = async () => {
    const title = await page.title().catch(() => "");
    const body = await page.evaluate(() => document.body?.innerText.slice(0, 200) || "").catch(() => "");
    return BLOCKED.test(title + " " + body);
  };

  async function goto(url, attempts = 2) {
    for (let i = 1; i <= attempts; i++) {
      const res = await page.goto(url, { waitUntil: "domcontentloaded", timeout: 45000 }).catch(() => null);
      if (res && res.status() === 200 && !(await blockedPage())) return;
      log(`  indeed: challenge on attempt ${i}/${attempts}, waiting`);
      await sleep(8000);
    }
    throw new Error(
      "Indeed blocked the request. Run `node scripts/indeed-login.mjs`, clear the check once in the window, then scan again."
    );
  }

  async function collect({ queries, where = "Wellington", pages = 1 }, logFn = log) {
    const found = new Map();
    for (const q of queries) {
      for (let p = 0; p < pages; p++) {
        // Indeed returns 15-16 cards a page, so the offset has to match that, not the old 10.
        const url = `https://nz.indeed.com/jobs?q=${encodeURIComponent(q)}&l=${encodeURIComponent(where)}&sort=date&start=${p * 15}`;
        await goto(url);
        await page.waitForSelector("[data-jk]", { timeout: 20000 }).catch(() => {});
        const rows = await page.evaluate(() => {
          const out = [];
          for (const a of document.querySelectorAll("[data-jk]")) {
            let card = a;
            for (let i = 0; i < 6 && card; i++) {
              card = card.parentElement;
              if (card?.querySelector("[data-testid='company-name']")) break;
            }
            const q = (s) => card?.querySelector(s)?.innerText?.trim() || "";
            out.push({
              jk: a.getAttribute("data-jk"),
              title: (a.innerText || "").trim(),
              company: q("[data-testid='company-name']"),
              location: q("[data-testid='text-location']"),
              salary: q("[data-testid*='salary-snippet']"),
              snippet: q("[data-testid='belowJobSnippet']"),
              text: (card?.innerText || "").slice(0, 500),
            });
          }
          return out;
        });
        for (const row of rows) {
          const job = normaliseIndeedCard(row);
          if (job.source_id && !found.has(job.id)) found.set(job.id, job);
        }
        logFn(`  indeed ${q.padEnd(22)} ${String(rows.length).padStart(4)} cards`);
        await sleep(1500);
      }
    }
    return [...found.values()];
  }

  async function detail(job) {
    await goto(`https://nz.indeed.com/viewjob?jk=${job.source_id}`, 1);
    const text = await page.evaluate(() => {
      const el = document.querySelector("[data-testid='viewjob-job-content']")
        || document.querySelector("#jobDescriptionText")
        || document.querySelector("[data-testid='jobsearch-JobComponent-description']");
      return el ? el.innerText : "";
    });
    await sleep(1200);
    let body = String(text);
    const marker = body.indexOf("Full job description");
    if (marker >= 0) body = body.slice(marker + "Full job description".length);
    return body.replace(/\n{3,}/g, "\n\n").trim();
  }

  return { collect, detail, close: () => context.close() };
}

const salaryFrom = (row) => {
  const direct = String(row.salary || "").trim();
  if (direct) return direct;
  const line = String(row.text || "").split("\n").map((s) => s.trim()).find((l) => /\$\s?[\d,]+/.test(l));
  return line ? line.replace(/^\s*\$/, "$") : "";
};

export function normaliseIndeedCard(row) {
  const location = String(row.location || "").trim();
  const arrangement = /^remote/i.test(location) || /remote/i.test(location)
    ? "Remote"
    : /^hybrid/i.test(location)
      ? "Hybrid"
      : "";
  // "Hybrid work in Wellington City 6011" -> "Wellington City 6011"
  const cleanLocation = location.replace(/^(remote|hybrid work?) (work )?in /i, "").trim();

  return {
    id: "indeed:" + row.jk,
    source: "indeed",
    source_id: String(row.jk),
    url: `https://nz.indeed.com/viewjob?jk=${row.jk}`,
    title: String(row.title || "").trim(),
    company: String(row.company || "").trim(),
    location: cleanLocation,
    work_arrangement: arrangement,
    salary: salaryFrom(row),
    classification: "",
    posted_at: null,
    description: "",
    bullets: row.snippet ? [row.snippet] : [],
  };
}