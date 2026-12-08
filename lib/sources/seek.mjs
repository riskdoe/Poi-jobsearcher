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
import { extractSeekAd } from "../normalise.mjs";

const run = promisify(execFile);
const CURL = process.platform === "win32" ? "curl.exe" : "curl";

/**
 * SEEK's edge returns 403 to Node's TLS fingerprint but 200 to curl's, so ad pages go through
 * curl.exe. The site's own canonical host is nz.seek.com.
 */
async function curlHtml(url) {
  const { stdout } = await run(CURL, [
    "-sL", "--compressed", "--max-time", "25", "-A", UA,
    "-H", "Accept-Language: en-NZ,en;q=0.9", url,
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

export { sleep };