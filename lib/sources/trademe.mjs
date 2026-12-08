import { createHmac, randomBytes } from "node:crypto";
import { TRADEME_CONSUMER_KEY, TRADEME_CONSUMER_SECRET, TRADEME_TOKEN, TRADEME_TOKEN_SECRET, TRADEME_BASE_URL } from "../env.mjs";
import { htmlToText } from "../normalise.mjs";

const HOST = TRADEME_BASE_URL;
const UA = "jobsearcher/0.1";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export const trademeConfigured = () => Boolean(TRADEME_CONSUMER_KEY && TRADEME_CONSUMER_SECRET && TRADEME_TOKEN && TRADEME_TOKEN_SECRET);

const enc = (s) => encodeURIComponent(String(s)).replace(/[!'()*]/g, (c) => "%" + c.charCodeAt(0).toString(16).toUpperCase());

/** OAuth 1.0a HMAC-SHA1, per RFC 5849. Exposed for the test vector. */
export function oauthSign({ method, url, params = {}, consumerKey, consumerSecret, token, tokenSecret, nonce, timestamp }) {
  const oauth = {
    oauth_consumer_key: consumerKey,
    oauth_token: token,
    oauth_signature_method: "HMAC-SHA1",
    oauth_timestamp: String(timestamp ?? Math.floor(Date.now() / 1000)),
    oauth_nonce: nonce ?? randomBytes(16).toString("hex"),
    oauth_version: "1.0",
  };
  const all = { ...params, ...oauth };
  const normalized = Object.keys(all).sort().map((k) => `${enc(k)}=${enc(all[k])}`).join("&");
  const baseString = [method.toUpperCase(), enc(url), enc(normalized)].join("&");
  const signingKey = `${enc(consumerSecret)}&${enc(tokenSecret)}`;
  const signature = createHmac("sha1", signingKey).update(baseString).digest("base64");
  const header = "OAuth " + Object.entries({ ...oauth, oauth_signature: signature })
    .map(([k, v]) => `${enc(k)}="${enc(v)}"`).join(", ");
  return { header, baseString, signature };
}

async function tmGet(path, params = {}) {
  if (!trademeConfigured()) throw new Error("Trade Me credentials missing: set TRADEME_CONSUMER_KEY, TRADEME_CONSUMER_SECRET, TRADEME_TOKEN, TRADEME_TOKEN_SECRET in .env");
  const url = HOST + path;
  const query = new URLSearchParams(params).toString();
  const { header } = oauthSign({
    method: "GET", url, params,
    consumerKey: TRADEME_CONSUMER_KEY, consumerSecret: TRADEME_CONSUMER_SECRET,
    token: TRADEME_TOKEN, tokenSecret: TRADEME_TOKEN_SECRET,
  });
  const res = await fetch(url + (query ? "?" + query : ""), {
    headers: { Authorization: header, "User-Agent": UA, Accept: "application/json" },
    signal: AbortSignal.timeout(30000),
  });
  return res;
}

/** Trade Me serialises dates as /Date(1700000000000)/ */
const tmDate = (v) => {
  const m = String(v || "").match(/\/Date\((-?\d+)\)\//);
  return m ? new Date(Number(m[1])).toISOString() : null;
};

const first = (obj, keys) => {
  for (const k of keys) if (obj[k] !== undefined && obj[k] !== null && obj[k] !== "") return obj[k];
  return "";
};

const money = (from, to) => {
  if (!from && !to) return "";
  if (from && to) return `$${from} - $${to}`;
  return `$${from || to}`;
};

/**
 * Trade Me's result shape is only documented loosely, so every field is read defensively.
 * scripts/trademe-check.mjs prints a real response so this can be tightened after the first call.
 */
export function normaliseTradeMe(item) {
  const id = String(first(item, ["ListingId", "ListingID", "Id"]));
  const suburb = String(first(item, ["Suburb", "SuburbName"]));
  const region = String(first(item, ["Region", "RegionName", "District"]));
  const location = [suburb, region].filter(Boolean).filter((v, i, a) => a.indexOf(v) === i).join(", ");
  const salary = first(item, ["SalaryDisplay", "PayDisplay"]) ||
    money(first(item, ["PayRangeFrom", "SalaryFrom", "SalaryMin"]), first(item, ["PayRangeTo", "SalaryTo", "SalaryMax"]));

  return {
    id: "trademe:" + id,
    source: "trademe",
    source_id: id,
    url: `https://www.trademe.co.nz/a/jobs/listing/${id}`,
    title: String(first(item, ["Title", "JobTitle"])).trim(),
    company: String(first(item, ["Company", "CompanyName", "Advertiser", "MemberNickname"])).trim(),
    location,
    work_arrangement: String(first(item, ["WorkType", "JobType", "PositionType"])),
    salary,
    classification: String(first(item, ["CategoryName", "Category"])),
    posted_at: tmDate(first(item, ["StartDate", "ListingDate", "Date"])),
    description: htmlToText(first(item, ["Body", "Description", "DescriptionHtml"])),
    bullets: [],
  };
}

export async function searchTradeMe({ searchString, rows = 100, page = 1, sortOrder = "ExpiryDesc" }) {
  const params = { search_string: searchString, rows: String(rows), page: String(page), sort_order: sortOrder };
  const res = await tmGet("/v1/Search/Jobs.json", params);
  const text = await res.text();
  if (!res.ok) throw new Error(`Trade Me search "${searchString}" -> HTTP ${res.status}: ${text.slice(0, 200)}`);
  const json = JSON.parse(text);
  return { totalCount: json.TotalCount ?? 0, items: json.List || [] };
}

export async function fetchTradeMeListing(listingId) {
  const res = await tmGet(`/v1/Listing/${listingId}.json`);
  if (!res.ok) return "";
  const json = await res.json();
  return htmlToText(json.Body || json.Description || "");
}

export async function collectTradeMe({ queries, rows = 100 }, log = console.log) {
  const found = new Map();
  for (const q of queries) {
    const { items, totalCount } = await searchTradeMe({ searchString: q, rows });
    for (const item of items) {
      const job = normaliseTradeMe(item);
      if (job.source_id && !found.has(job.id)) found.set(job.id, job);
    }
    log(`  trademe ${q.padEnd(20)} ${String(items.length).padStart(4)} of ${totalCount}`);
    await sleep(1200);
  }
  return [...found.values()];
}

export { sleep };