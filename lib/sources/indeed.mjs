import { ensureBrowser, closeBrowser, setChallenge, clearChallenge } from "../browser-session.mjs";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const BLOCKED = /just a moment|attention required|additional verification required|captcha|unusual traffic|sorry, you have been blocked|access denied/i;
const timeoutMs = () => Number(process.env.INDEED_CHALLENGE_TIMEOUT || 240) * 1000;

/**
 * Indeed serves nothing to plain HTTP (403). A real Chrome handles it, driven over CDP like SEEK.
 * Cloudflare occasionally shows a verification page (most often on job detail pages); when it does,
 * the page is handed to the scan page (setChallenge) so the person can click the checkbox there.
 */
export async function openIndeed({ log = console.log } = {}) {
  const { page } = await ensureBrowser({ profile: "indeed-profile", port: 9334 });

  const snapshot = async () => page.evaluate(() => ({
    title: document.title,
    body: (document.body?.innerText || "").slice(0, 400),
    cards: document.querySelectorAll("[data-jk]").length,
  })).catch(() => ({ title: "", body: "", cards: 0 }));

  const blocked = (s) => BLOCKED.test(s.title) || BLOCKED.test(s.body);
  const cleared = (s) => Boolean(s.title) && !blocked(s);

  /** Returns once the real page is showing; if Cloudflare is up, waits for the human to clear it. */
  async function waitPastChallenge(label) {
    let state = await snapshot();
    if (cleared(state)) return state;
    if (blocked(state)) {
      log(`  indeed needs a human: click the checkbox in the scan page (${label})`);
      setChallenge(page);
      const deadline = Date.now() + timeoutMs();
      let passed = false;
      try {
        while (Date.now() < deadline) {
          await sleep(1000);
          state = await snapshot();
          if (cleared(state)) { passed = true; break; }
        }
      } finally {
        clearChallenge();
      }
      if (!passed) throw new Error("Indeed challenge was not completed in time - run the scan again");
      return state;
    }
    // Title empty means the page is still navigating; give it a moment.
    for (let i = 0; i < 20; i++) {
      await sleep(500);
      state = await snapshot();
      if (cleared(state)) return state;
      if (blocked(state)) return waitPastChallenge(label);
    }
    return state;
  }

  async function goto(url, label) {
    await page.goto(url, { waitUntil: "domcontentloaded", timeout: 45000 }).catch(() => {});
    await sleep(400);
    await waitPastChallenge(label);
  }

  async function collect({ queries, where = "Wellington", pages = 1 }, logFn = log) {
    const found = new Map();
    for (const q of queries) {
      for (let p = 0; p < pages; p++) {
        // Indeed returns 15-16 cards a page, so the offset has to match that, not the old 10.
        const url = `https://nz.indeed.com/jobs?q=${encodeURIComponent(q)}&l=${encodeURIComponent(where)}&sort=date&start=${p * 15}`;
        await goto(url, `search "${q}"`);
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
    await goto(`https://nz.indeed.com/viewjob?jk=${job.source_id}`, `job ${job.source_id}`);
    await page.waitForSelector(
      "[data-testid='viewjob-job-content'], #jobDescriptionText, [data-testid='jobsearch-JobComponent-description']",
      { timeout: 15000 }
    ).catch(() => {});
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

  return { collect, detail, close: () => closeBrowser() };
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
