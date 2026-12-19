# jobsearcher — agent guide

Personal NZ job-search app for a single user. Not multi-tenant, not deployed.
Node 26, no framework, built-in `node:sqlite`, server-rendered HTML. Runs on this Windows machine.

## Commands

- `node server.mjs` — web UI on http://localhost:5175 (PORT to change)
- `node scan.mjs` — fetch, filter, score, store. Flags: `--dry`, `--pages=`, `--details=`, `--queries=a,b`, `--where=`, `--max-age=`
- `node --test` — tests
- `node scripts/dbcheck.mjs` / `node scripts/list.mjs` — inspect the database quickly
- `node scripts/shots.mjs` — regenerate the README screenshots (needs the server running)
- No build step, no bundler, no TypeScript. `playwright` is the only dependency worth adding, and only for
  Indeed/PDF. Anything else needs a stated reason the stdlib cannot do it.

## Layout

`server.mjs` routes and HTML responses. `lib/db.mjs` is the only place SQL lives. `lib/sources/*` one file per
board. `lib/normalise.mjs`, `lib/rules.mjs`, `lib/score.mjs` are pure functions — keep them pure and tested.
`lib/docs/*` builds, verifies and renders the CV and cover letter. `templates/*.mjs` are template functions
(plain template literals, auto-escaped through `esc`), `public/app.css` the stylesheet.
`profile.json` is data, not code, and is never committed. `data/jobs.db` is generated.

## Non-negotiable rules

1. **Facts only in documents.** `profile.json` is the single source of truth. The LLM may select, reorder and
   reword; it may never add an employer, date, title, technology, metric, or a claim about the hiring company the
   ad does not support. Every CV bullet must name the profile bullet it rewrites in `src`.
   `lib/docs/verify.mjs` decides. It checks facts, not wording: invented numbers, technologies, proper nouns,
   unknown source ids and private links block a document; free paraphrasing does not, because a legitimate
   rewrite can share no words with its source. A flagged document is still stored, marked `verify_ok = 0`, and
   the UI shows the violations as "fix before sending" — never silently pass a flagged draft as ready. The
   applicant still reads every draft.
2. **Never auto-submit anything.** No POST to a job board, no form fills, no account actions. Generate documents;
   the user applies manually and the app records the status.
3. **Polite fetching.** One request at a time per source, >= 1.2s between requests, cache job descriptions in the
   database, stop on 403/429 instead of retrying. Personal, local, low volume. No public deploy, no
   redistribution of scraped data, no bulk crawlers.
4. **Adapters normalise, never leak shape.** Every source returns the job row shape built in
   `lib/normalise.mjs`. If a board changes, fix the adapter; never add source-specific columns.
5. **Filters are rules, not vibes.** `lib/rules.mjs` decides: IT role, Wellington region or remote, entry level.
   Location must survive the Auckland trap — "Mount Wellington, Auckland" is not Wellington; a named non-Wellington
   region wins. Seniority is a flag (`is_entry`), not a delete: the UI filters, the database keeps.
6. **Personal data and secrets stay local.** `ZEN_API_KEY` from `.env` or `apikey.txt`; Trade Me OAuth vars
   when they exist. `profile.json` holds real personal details and is gitignored; `profile.example.json` is the
   tracked template. `.env`, `apikey.txt`, `data/`, `cvs/` are gitignored too.

## Sources (verified 2026-12-08)

- **SEEK search** — `GET https://nz.seek.com/api/jobsearch/v5/search?siteKey=NZ-Main&sourcesystem=houston&keywords=..&where=All+New+Zealand&page=1&pagesize=100[&workarrangement=1|2|3]`
  with a browser UA and `Referer: https://www.seek.co.nz/`. Normal `fetch` works. `1` on-site, `2` hybrid,
  `3` remote. Fields: `totalCount`, `data[].{id,title,advertiser.description,locations[].label,workTypes[],workArrangements.displayText,salaryLabel,listingDate,teaser,bulletPoints[]}`.
  Paginate with `page`; `pagesize` 100 works.
- **Cloudflare challenge browser (shared)** — a real Chrome spawned directly with `--remote-debugging-port` (no
  automation flags) gets through where curl and Playwright-launched Chrome do not. `lib/browser-session.mjs` owns
  it (`ensureBrowser({ profile, port })`, plus `Xvfb :99` on Linux without `DISPLAY`), the active `challenge` page,
  and `challengeScreenshot` / `clickChallenge` / `reloadChallenge`. One browser at a time; asking for another
  profile closes the current one. While a check is up the adapter calls `setChallenge(page)` and polls until the
  page clears. The scan page (`/scan`) polls `/api/scan/status`, streams `/api/scan/frame` (JPEG screenshots) and
  posts clicks to `/api/scan/click`, which forwards to `page.mouse.click(x, y)`. Never call `setViewportSize` on
  the CDP page: the emulated viewport does not match the Xvfb window and clicks miss.
- **SEEK Cloudflare** — the API answers 403 "Attention Required" and, when the challenge level rises, so do
  the HTML pages ("Just a moment..."). `searchSeekWithBrowser` uses `ensureBrowser({ profile: "seek-profile",
  port: 9333 })`, calls `setChallenge(page)` while a check is up, waits `SEEK_CHALLENGE_TIMEOUT` seconds (default
  240). Scan order: API → curl HTML (HTTP/1.1 + browser headers) → human browser.
- **Scan state** — `lib/scan-state.mjs` runs `runScan` in the background and keeps lines/summary/challenge for
  `/api/scan/status`. `POST /scan` starts it and redirects to `/scan`; one scan at a time.
- **SEEK ad page** — `https://nz.seek.com/job/<id>`. **Node's fetch gets 403** (TLS fingerprint); `curl.exe`
  gets 200. `fetchSeekAd` therefore shells out to curl, with a fetch fallback. The ad body lives in the element
  carrying `data-automation="jobAdDetails"`; `extractSeekAd` pulls it out and strips tags. No JSON-LD JobPosting.
- **Trade Me Jobs** — `GET https://api.trademe.co.nz/v1/Search/Jobs.json`, OAuth 1.0a HMAC-SHA1 with the user's
  own token (401 without). Params: `search_string`, `rows` (max 500 authenticated), `page`, `sort_order=ExpiryDesc`
  for newest, `region` (jobs region id), `salary_min/max`, `date_from`. Dates arrive as `/Date(ms)/`. Detail comes
  from `/v1/Listing/{id}.json` (`Body`). `TRADEME_BASE_URL` switches to `https://api.tmsandbox.co.nz`.
  `normaliseTradeMe` reads every field defensively because the shape is only loosely documented;
  `node scripts/trademe-check.mjs` prints a real response, so tighten field names from that rather than guessing.
- **Indeed** — 403 to plain HTTP including `/m/jobs`, and 403 to Playwright's bundled Chromium. It runs on the same
  real-Chrome-over-CDP session as SEEK (`ensureBrowser({ profile: "indeed-profile", port: 9334 })`, no Playwright
  launch). Cloudflare mostly challenges *detail* pages ("Just a moment..." / "Additional Verification Required"):
  `waitPastChallenge` calls `setChallenge(page)` until the human clears it in the scan page, waits
  `INDEED_CHALLENGE_TIMEOUT` seconds (default 240), then carries on; timeout fails only that job's description.
  The `window.mosaic` payloads carry no results, so extraction is DOM-based and selector-driven:
  `[data-jk]` cards, `[data-testid='company-name']`, `[data-testid='text-location']` (carries "Remote in ..." /
  "Hybrid work in ..."), salary from a `$` line in the card text, and `[data-testid='viewjob-job-content']` on
  `/viewjob?jk=<id>` for the ad (strip the header up to "Full job description").
- **LinkedIn** — plain `fetch` works, no browser, no login:
  `GET https://www.linkedin.com/jobs-guest/jobs/api/seeMoreJobPostings/search?keywords=..&location=..&start=0` returns
  an HTML fragment of `<li>` cards (10 per page, `start` steps by 10 — despite the name it is a search, not
  "more"). Fields: `data-entity-urn` for the id, `base-search-card__title`, `base-search-card__subtitle`,
  `job-search-card__location`, `job-search-card__listdate[datetime]`. The ad is at
  `/jobs/view/<id>` inside `description__text`. **Rate limited: 429 after ~2 rapid queries** — cap the query set,
  space calls 6s, and return partial results on 429 rather than failing the source.
- **Student Job Search** — `student.sjs.co.nz`. Next.js app whose catalogue API
  (`…execute-api.ap-southeast-2.amazonaws.com/prod/jobs?resource=catalogue`) is **AWS SigV4-signed with short-lived
  STS credentials**, so it cannot be replayed from Node. Drive `https://student.sjs.co.nz/jobs?location=Wellington&q=developer`
  in Playwright and capture the `resource=catalogue` response; a fresh page per query is required because
  client-side routing does not refetch. Search is **literal**: "developer" works, "junior developer" returns
  nothing, so use single terms. Items carry `uuid`, `publicSlug`, `businessName`, `regionName`, `payMin/Max`,
  `classificationTitle`. The ad body is behind a login, so `summary` is all there is.
- **jobs.govt.nz** — deliberately not implemented: the site stops publishing vacancies and closes on 1 Feb 2027.
- **Recruiters** — RCSA member directory plus a hand-maintained seed in `lib/recruiters.mjs`. Verified URLs only.

## LLM

One interface in `lib/llm.mjs`, six providers, three request shapes. `AI_PROVIDER` selects one and defaults to
`opencode-go`, so existing setups keep working.

- **openai kind** (opencode-go, openai, openrouter, ollama): `POST {base}/chat/completions` with
  `response_format: {type:"json_schema"}`. Not every compatible host accepts that field; the client retries once
  without it and moves the schema instruction into the system prompt.
- **anthropic kind**: `POST {base}/messages`. There is no structured-output field, so the JSON schema becomes the
  `input_schema` of a single tool and `tool_choice` forces it. Headers: `x-api-key`, `anthropic-version: 2023-06-01`.
- **gemini kind**: `POST {base}/models/{model}:generateContent?key=...` with `responseMimeType: application/json`
  and a converted `responseSchema` — upper-case types, `additionalProperties` stripped.

Only OpenCode Go has been exercised against a live API. The other adapters are verified by unit tests on the
request they build, so a live call is the only proof; `scripts/llm-check.mjs` is that call.

OpenCode Go specifics: use `https://opencode.ai/inference/go/openai/v1` (the non-`/go` base bills from balance and
returns 402), send `x-opencode-session` or the API returns `MissingSessionID`, and `ZEN_API_KEY` also falls back to
`apikey.txt`. Model is env-driven, never hardcoded. One call per job returns both the CV and the letter, so they
agree; cache both as `documents` and never re-call on render. `node scripts/llm-check.mjs` proves a provider in one
request.

## Documents

- `{cv, letter}` JSON only. Rendering to HTML is deterministic (`lib/docs/render.mjs`); the model never emits HTML.
- Stored in `documents` (`kind = 'cv' | 'cover_letter'`) with `text` (paste into application forms) and `html`
  (print/PDF). Regenerating writes new rows for both.
- Cover letter is NZ convention: 150-420 words, 3-4 paragraphs, role title and reference up front, one specific
  reason for this employer from the ad, one or two proof points, no salary, NZ English, no "To Whom It May
  Concern" when the ad names someone. Sign-off is rendered by the app, not by the model.
- Never mention work rights unless `identity.workRights` is set. Never link a `public: false` profile or project.
- `cv.projects` picks at most three project ids; rendering uses the choice and falls back to all. Project `notes`
  are internal and are stripped before the model sees anything — they must never reach a document.
- Never write repository visibility, "private", release status or publish caveats into a CV or letter.
- No em dashes or en dashes in generated documents (they read as machine-written). The prompt asks for it and
  `tidyDashes` in the renderer enforces it, so the guarantee does not depend on the model obeying.

## Testing

Pure modules get `node:test` coverage. No test may hit the network; captured shapes go in `test/fixtures/`.
Minimum per change: normalise (source shape), rules (accept and reject cases), score ordering, and the verifier
rejecting a fabricated bullet or number.

## Style

Plain ESM `.mjs`. No classes unless stateful. No ORM, no query builder, no template engine. SQL only in
`lib/db.mjs`. Comment only the why the code cannot show. `shortcut:` comments mark known limits.