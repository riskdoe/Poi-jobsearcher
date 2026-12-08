import { htmlToText, decodeEntities } from "../normalise.mjs";

const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const strip = (s) => decodeEntities(String(s || "").replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();

/** One <li> from LinkedIn's guest search fragment. */
export function parseLinkedInCard(card) {
  return {
    id: /urn:li:jobPosting:(\d+)/.exec(card)?.[1] || "",
    title: strip((/base-search-card__title[^>]*>([\s\S]*?)<\/h3>/.exec(card) || [])[1]),
    company: strip((/base-search-card__subtitle[\s\S]*?<a[^>]*>([\s\S]*?)<\/a>/.exec(card) || [])[1]),
    location: strip((/job-search-card__location[^>]*>([\s\S]*?)<\/span>/.exec(card) || [])[1]),
    posted: (/job-search-card__listdate[^>]*datetime="([^"]+)"/.exec(card) || [])[1] || null,
  };
}

export function normaliseLinkedIn(card) {
  const location = String(card.location || "");
  const arrangement = /remote/i.test(location) ? "Remote" : /hybrid/i.test(location) ? "Hybrid" : "";
  return {
    id: "linkedin:" + card.id,
    source: "linkedin",
    source_id: String(card.id),
    url: `https://nz.linkedin.com/jobs/view/${card.id}`,
    title: card.title || "",
    company: card.company || "",
    location,
    work_arrangement: arrangement,
    salary: "",
    classification: "",
    posted_at: card.posted ? new Date(card.posted + "T00:00:00Z").toISOString() : null,
    description: "",
    bullets: [],
  };
}

async function guestSearch({ keywords, location, start }) {
  const url = "https://www.linkedin.com/jobs-guest/jobs/api/seeMoreJobPostings/search"
    + `?keywords=${encodeURIComponent(keywords)}&location=${encodeURIComponent(location)}&start=${start}`;
  const res = await fetch(url, {
    headers: { "User-Agent": UA, Accept: "text/html", "Accept-Language": "en-NZ,en;q=0.9" },
    signal: AbortSignal.timeout(30000),
  });
  if (!res.ok) throw new Error(`LinkedIn search -> HTTP ${res.status}`);
  const html = await res.text();
  return [...html.matchAll(/<li>([\s\S]*?)<\/li>/g)].map((m) => parseLinkedInCard(m[1]));
}

export async function collectLinkedIn({ queries, where = "Wellington, New Zealand", pages = 1 }, log = console.log) {
  const found = new Map();
  // The guest API tolerates only a handful of requests a minute, so keep the query set small
  // and space the calls out. A 429 keeps whatever was already collected instead of losing the source.
  for (const q of queries.slice(0, 3)) {
    for (let p = 0; p < pages; p++) {
      let cards;
      try {
        cards = await guestSearch({ keywords: q, location: where, start: p * 10 });
      } catch (e) {
        if (/429/.test(e.message)) {
          log(`  linkedin rate limited, keeping ${found.size} cards`);
          return [...found.values()];
        }
        throw e;
      }
      if (!cards.length) break;
      for (const card of cards) {
        const job = normaliseLinkedIn(card);
        if (job.source_id && !found.has(job.id)) found.set(job.id, job);
      }
      log(`  linkedin ${q.padEnd(20)} ${String(cards.length).padStart(3)} cards (page ${p + 1})`);
      await sleep(6000);
    }
  }
  return [...found.values()];
}

export async function fetchLinkedInDescription(job) {
  const res = await fetch(job.url, {
    headers: { "User-Agent": UA, Accept: "text/html", "Accept-Language": "en-NZ,en;q=0.9" },
    signal: AbortSignal.timeout(30000),
  });
  if (!res.ok) throw new Error(`LinkedIn job ${job.source_id} -> HTTP ${res.status}`);
  const page = await res.text();
  const at = page.indexOf("description__text");
  if (at < 0) return "";
  const start = page.indexOf(">", at) + 1;
  const end = page.indexOf("show-more-less-html__button", start);
  const inner = page.slice(start, end > 0 ? end : start + 20000);
  return htmlToText(inner);
}