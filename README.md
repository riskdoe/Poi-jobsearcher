# jobsearcher

A personal job-search tool for New Zealand.

It pulls listings from NZ job boards, keeps only the ones I could actually take (Wellington region or remote,
entry level), scores them against my CV and portfolio, writes a tailored CV and cover letter for the ones worth
applying to, and tracks what I have applied for.

It runs on my own machine. Nothing is uploaded anywhere, and there is no server to deploy.

---

## Disclaimer

**This project was written with AI assistance.** I decided what it should do, the filtering rules, the document
policy and what counts as a good result; the code was written with an AI coding agent and checked by running it
against live listings and reading its output. It is as much a learning exercise as a tool.

**It exists because I have been struggling to find work.** Applying for entry-level IT and development roles
means reading dozens of listings that do not fit, rewriting the same CV for each one, and losing track of what
went where. This removes the repetitive part so the time goes into the applications themselves.

**It is a job-search aid, not a replacement for judgement.** Read every CV and cover letter before sending it.
The app verifies what it writes against a facts-only profile, but it cannot know your circumstances, and a human
still has to decide whether an application is worth sending.

---

## What it does

- **Pulls listings** from SEEK, LinkedIn, Indeed and Student Job Search, and from Trade Me Jobs once you add your
  own API credentials. The adapter layer keeps the boards separate so one breaking cannot take the other down.
- **Filters** to IT roles reachable from Upper Hutt, Lower Hutt, Petone, Porirua or Wellington, plus New Zealand
  remote roles. Senior titles and "3+ years" ads are kept but flagged, not deleted.
- **Scores** each listing against the profile in `profile.json` — matched skills, missing skills, title fit,
  location fit — and explains the score. No AI in this part, so it is cheap and repeatable.
- **Writes a CV and a cover letter** for one job in a single AI call, so the two documents agree with each other.
  The model may select, reorder and reword, but every CV bullet names the profile bullet it came from.
- **Checks its own work.** A verifier rejects unknown employers, invented numbers, unlisted projects and private
  links. A flagged draft is stored but marked, with the problems shown before you can treat it as ready.
- **Tracks applications** through saved → applied → screening → interview → offer, with notes, a next-action
  date, and stats on reply rates and time to first response.
- **Lists NZ tech recruiters** so the same listings can be checked against the agencies that advertise them.

## How it works

```
scan      SEEK search API ──▶ normalise ──▶ IT + location rules ──▶ keyword score ──▶ SQLite
                                        │
                                        └──▶ full job description (only for the best new matches)

server    jobs list ──▶ job page ──▶ "Generate CV + cover letter"
                                        │
                                        ├──▶ AI call (one, returns both documents)
                                        ├──▶ fact check against profile.json
                                        └──▶ stored draft ──▶ print / copy
```

## Requirements

- **Node.js 24 or newer** (tested on 26.7). SQLite is built into Node, so the only npm dependency is
  `playwright`, and only for Indeed and Student Job Search.
- **Chrome installed** for those two sources, which drive the real Chrome channel. SEEK, LinkedIn and Trade Me need
  no browser.
- **Windows, macOS or Linux.** On Windows the SEEK ad pages are fetched with the built-in `curl.exe`, because the
  site rejects Node's TLS fingerprint with a 403.
- **One AI provider key** for document generation, chosen from the table below. Scanning, scoring, filtering and
  tracking all work without a key.

## Setup

1. **Get an AI key in place.** Create `.env` from the example:

   ```powershell
   Copy-Item .env.example .env
   ```

   The default provider is OpenCode Go: set `ZEN_API_KEY=...`, or drop the key into `apikey.txt` in the project
   root. Both are gitignored. For any other provider set `AI_PROVIDER` and `AI_MODEL` as shown under
   [AI providers](#ai-providers).

2. **Fill in your profile.** Copy the example, then replace the placeholders:

   ```powershell
   Copy-Item profile.example.json profile.json
   ```

   `profile.json` is the only source of facts for every document: identity, links, skills, education, experience
   with one bullet per line, projects, target roles and preferred locations. It is gitignored, so your details
   stay out of the repository.

3. **Pull listings.** About a minute for SEEK alone, roughly two across every configured source:

   ```powershell
   npm run scan
   ```

   `npm run scan -- --dry` shows what would be kept without writing to the database.

4. **Start the app.**

   ```powershell
   npm start
   ```

   Then open <http://localhost:5175>.

5. **Optional: refresh from the browser.** The **Scan now** button in the header runs a smaller scan.

### Trade Me Jobs

Trade Me has no anonymous access. It needs credentials for your own account:

1. Register a developer application at <https://www.trademe.co.nz/MyTradeMe/Api/MyApplications.aspx>.
   You get a **consumer key** and **consumer secret**.
2. Open <https://developer.trademe.co.nz/api-overview/authentication> and use the **Generate an access token**
   form: paste the key and secret, choose Production (or Sandbox while approval is pending), tick
   `MyTradeMeRead`, and sign in. It returns a **token** and **token secret** immediately.
3. Put all four values in `.env`.
4. Verify it:

   ```powershell
   node scripts/trademe-check.mjs
   ```

   This makes one real search and prints the raw response, the normalised job and a listing description, so a
   changed response shape is obvious straight away.
5. `npm run scan` now includes Trade Me. Any source without credentials is skipped with a note, never an error.

### Indeed

Indeed refuses plain HTTP requests and Playwright's bundled Chromium, but accepts the real Chrome channel.

- One browser per scan, reusing a profile in `data/indeed-profile`, so cookies survive between runs.
- If a scan reports that Indeed blocked the request, run `node scripts/indeed-login.mjs`, clear the check once in
  the window that opens, and scan again. The profile keeps the result.
- `INDEED_HEADLESS=false` watches the browser work, which is the fastest way to see what changed when Indeed
  updates its page.
- Each listing description is a full page load, so a scan caps them at 15 (12 from the browser button). Listings
  without a description are still scored from their card.
- `node scripts/indeed-check.mjs` proves the selectors still work and prints the parsed cards.

### LinkedIn

No login and no browser: the public jobs endpoint returns ten cards per request and paginates with `start=10`.
It rate-limits aggressively (429 after two quick queries), so the adapter caps itself at three searches spaced six
seconds apart and keeps whatever it already collected. Full ad text is readable on the job page.

### Student Job Search

Student and graduate roles, Wellington filtered through the site's own `location=` parameter. It is a Next.js app
that signs its catalogue calls with short-lived AWS credentials, so the adapter drives the page and reads the
response rather than calling the API. Two limits worth knowing: the ad body is behind a login, so scoring uses the
summary, and the board is seasonal, so in December it holds very few technology listings.

### Not added

- **jobs.govt.nz** — the public sector board, which would suit Wellington, is closing on 1 February 2027 and has
  stopped accepting new vacancies. Not worth an adapter.

## AI providers

Document generation goes through one interface. The provider is chosen with `AI_PROVIDER`, and each one needs a
different mechanism to return structured JSON, which is what makes the CV and letter reliable enough to verify:

| Provider | `AI_PROVIDER` | Key | Structured output |
|---|---|---|---|
| OpenCode Go (default) | `opencode-go` | `ZEN_API_KEY` | `response_format` |
| OpenAI | `openai` | `OPENAI_API_KEY` | `response_format` |
| OpenRouter | `openrouter` | `OPENROUTER_API_KEY` | `response_format` |
| Ollama (local) | `ollama` | none | `response_format`, falls back to prompt-only |
| Anthropic | `anthropic` | `ANTHROPIC_API_KEY` | forced tool use |
| Google Gemini | `gemini` | `GEMINI_API_KEY` | `responseSchema` |

`AI_MODEL` names the model for everything except OpenCode Go, which uses `ZEN_MODEL`. `AI_API_KEY` overrides a
provider's own variable, and `AI_BASE_URL` points an OpenAI-compatible provider at another host.

```powershell
# switch provider without touching code
$env:AI_PROVIDER="gemini"; $env:AI_MODEL="gemini-2.5-flash"; $env:GEMINI_API_KEY="..."
node scripts/llm-check.mjs
```

`scripts/llm-check.mjs` makes one real structured-output call and prints the provider, model, endpoint and round
trip, so a bad key or model name fails in seconds rather than inside a CV generation.

## Commands

| Command | What it does |
|---|---|
| `npm start` | Web UI on http://localhost:5175 |
| `npm run scan` | Fetch, filter, score and store listings |
| `npm run scan -- --dry` | Same, but print instead of storing |
| `npm test` | Run the test suite (`node --test`) |
| `npm run check:publish` | Scan the project files for API keys before making the repo public |

## Configuration

`.env` (all optional except the key):

| Variable | Default | Purpose |
|---|---|---|
| `AI_PROVIDER` | `opencode-go` | Which AI provider writes documents: `opencode-go`, `openai`, `openrouter`, `ollama`, `anthropic`, `gemini` |
| `AI_MODEL` | — | Model name for every provider except `opencode-go`, which uses `ZEN_MODEL` |
| `AI_API_KEY` | — | One key for whichever provider is selected, instead of the per-provider variable |
| `AI_BASE_URL` | — | Point an OpenAI-compatible provider at another host |
| `ZEN_API_KEY` | from `apikey.txt` | OpenCode Go key for CV and cover letter generation |
| `ZEN_MODEL` | `deepseek-v4.1-flash` | Model used for documents |
| `ZEN_BASE_URL` | OpenCode Go endpoint | Point at a different OpenAI-compatible API |
| `TRADEME_CONSUMER_KEY` / `_SECRET` | empty | Trade Me developer application |
| `TRADEME_TOKEN` / `_SECRET` | empty | OAuth token for your own Trade Me account |
| `TRADEME_BASE_URL` | `api.trademe.co.nz` | Set to `https://api.tmsandbox.co.nz` while an app is pending |
| `PORT` | `5175` | Web UI port |
| `DB_PATH` | `data/jobs.db` | SQLite database location |

`profile.json`:

| Section | Used for |
|---|---|
| `identity` | Name, contact details, work rights, public links |
| `summary`, `skills`, `education` | CV content and the keyword score |
| `experience` | CV roles; every bullet needs a stable `id` so the verifier can trace rewrites |
| `projects` | CV projects; `public: false` means never link it, `notes` is internal and never shown |
| `preferences` | Search titles, locations (which also widen the local-area filter), and titles to exclude |

Start from `profile.example.json`; the tracked example is safe to read, the real `profile.json` is not tracked.

## What it will not do

- **It never applies for you.** No form submissions, no account actions, no messages to employers. It produces
  documents; you press apply.
- **It does not crawl at scale.** One request at a time with a delay, caches what it fetches, and stops on a 403
  or 429. Personal, local, low volume.
- **It does not publish itself.** No hosting, no accounts, no telemetry.

## Privacy and keys

- Everything lives in this folder: `profile.json`, `data/jobs.db`, and the generated documents in the database.
- `profile.json`, `apikey.txt`, `.env`, `data/`, `cvs/` and `portfolio links.txt` are gitignored.
- `npm run check:publish` reports any file containing something that looks like a key. Run it before pushing
  anywhere public.

## Known gaps

- **Trade Me Jobs** — the adapter is written and the OAuth signing is tested against the specification, but it has
  not made a real call yet: that needs your account's token. Registration now goes through Trade Me approval, so
  the Sandbox environment is available for testing while that is pending.
- **Indeed** — built and working, but it is the slow one: a real Chrome page per query and per job description,
  because Indeed serves nothing to plain HTTP. See the setup note above.
- **SJS descriptions** — the full ad is behind a login, so those listings are scored from the summary only.
- **jobs.govt.nz** — not added; the site closes on 1 February 2027.
- **PDF export** — use the browser's print dialog on a document page (the stylesheet is print-ready). No headless
  PDF generation yet.
- **Scheduling** — scans run when you press the button or run the command. No daily job yet.

## Layout

```
server.mjs              web UI and routes
scan.mjs                the scan pipeline (also a CLI)
lib/db.mjs              schema and every SQL statement
lib/sources/            one adapter per job board
lib/rules.mjs           IT / location / entry-level rules
lib/score.mjs           keyword scoring against the profile
lib/docs/               document prompt, fact verifier, renderer
templates/              server-rendered pages
profile.json            your facts and preferences
data/jobs.db            generated database
test/                   node:test suites
```

`AGENTS.md` describes the conventions and constraints for anyone (or any agent) changing the code.

## License

MIT. See [LICENSE](LICENSE).