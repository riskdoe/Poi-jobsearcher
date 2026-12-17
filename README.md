# jobsearcher

A personal job-search tool for New Zealand.

It pulls listings from NZ job boards, keeps the ones I could actually take (Wellington region or remote, in my
fields, entry level), scores them against my CV, writes a tailored CV and cover letter for the ones worth
applying to, and tracks what I have applied for.

It runs on my own machine. One Node process, SQLite, server-rendered HTML, no framework.

## Disclaimer

**This was written with AI assistance.** I decided what it should do, the filtering rules and what counts as a
good result; the code was written with an AI coding agent and checked by running it against live listings.

**It exists because I have been struggling to find work.** Reading dozens of listings that do not fit, rewriting
the same CV, and losing track of applications is the repetitive part. This removes it.

**It is an aid, not a replacement for judgement.** Read every CV and letter before sending it.

## What it does

- **Pulls** from SEEK, LinkedIn, Indeed and Student Job Search, plus Trade Me once credentials are approved.
- **Keeps** listings in your fields, in the Wellington region or NZ-remote. Senior titles are flagged, not deleted.
- **Scores** each one against `profile.json` and shows why: matched skills and gaps. No AI in this step.
- **Writes** a CV and cover letter in one AI call, then fact-checks them against your profile before saving.
- **Tracks** applications through saved → applied → screening → interview → offer, with stats and a recruiters list.

## Quick start

Requires Node 24 or newer. Chrome is needed for Indeed and Student Job Search only.

```powershell
Copy-Item profile.example.json profile.json   # then fill in your details
Copy-Item .env.example .env                   # then add one AI key

node scan.mjs          # pull and score listings
npm start              # http://localhost:5175
npm test               # test suite
```

Scanning, filtering and tracking all work without an AI key. Only document generation needs one.

## Screenshots

![Jobs list](docs/screenshots/jobs.png)
*Jobs, filtered to entry-level roles in the Wellington region: score, location, pay and application status.*

![Job detail](docs/screenshots/job.png)
*Each listing shows why it scored what it scored, and one button that writes a CV and cover letter.*

![Generated CV](docs/screenshots/cv.png)
*A generated CV, ready to print. Name, contact details and the current role are illustrative in this screenshot.*

![Stats](docs/screenshots/stats.png)
*Application funnel, reply rates and scan health.*

## Sources

| Source | How it works |
|---|---|
| SEEK | internal search API, plain HTTP |
| LinkedIn | public jobs endpoint, plain HTTP, rate limited |
| Indeed | real Chrome via Playwright |
| Student Job Search | Chrome; student roles, thin outside its season |
| Trade Me | your own OAuth token; application pending approval |
| jobs.govt.nz | not added, the site closes February 2027 |

## AI providers

`AI_PROVIDER` selects one; the default is OpenCode Go, which uses `ZEN_MODEL`.

| `AI_PROVIDER` | Key | Structured output |
|---|---|---|
| `opencode-go` (default) | `ZEN_API_KEY` | `response_format` |
| `openai` / `openrouter` | `OPENAI_API_KEY` / `OPENROUTER_API_KEY` | `response_format` |
| `ollama` | none | `response_format`, falls back to prompt-only |
| `anthropic` | `ANTHROPIC_API_KEY` | forced tool use |
| `gemini` | `GEMINI_API_KEY` | `responseSchema` |

Set `AI_MODEL` for anything other than OpenCode Go. `node scripts/llm-check.mjs` proves a provider with one call.

**Only OpenCode Go has been tested against a live API.** The other five adapters are covered by tests on the request
they build, not by real calls, so treat them as untested until `llm-check` passes with your key.

## Commands

| Command | What it does |
|---|---|
| `npm start` | web UI on http://localhost:5175 |
| `npm run scan` | fetch, filter, score, store |
| `npm run scan -- --dry` | same, but print instead of storing |
| `npm test` | test suite |
| `node scripts/llm-check.mjs` | check the AI provider |
| `node scripts/trademe-check.mjs` | check Trade Me credentials and response shape |
| `node scripts/indeed-check.mjs` | check Indeed's selectors still work |
| `npm run check:publish` | look for keys before making the repo public |

## Privacy

`profile.json`, `.env`, `apikey.txt`, `data/` and `cvs/` are gitignored. Run `npm run check:publish` before
pushing anywhere public. The app never applies to anything on your behalf.

## Limits

- Indeed and Student Job Search are browser-driven, so they are slow and can break on a redesign.
- LinkedIn limits the guest API to a few requests a minute.
- Student Job Search hides the full ad behind a login, so those listings are scored from the summary.
- Trade Me is written but untested against the live API until the application is approved.
- No cross-source dedupe: the same job can appear twice.
- SEEK sits behind Cloudflare. When it challenges, a scan opens a real Chrome on the machine running it and the
  scan page shows that window live — click the checkbox in the page and the scan carries on. The server does this
  headlessly under Xvfb; nothing to install on your side.
- Some listings arrive without a full description. Open the job, paste the ad text into **Paste the description**,
  and it is saved and re-scored.
- Clicking **Scan now** opens a live scan page (progress lines, then a short summary). One scan runs at a time.

## Developing

`AGENTS.md` has the conventions and the per-source details (endpoints, selectors, pitfalls). `profile.json` is the
only source of facts for generated documents; `lib/docs/verify.mjs` enforces that.