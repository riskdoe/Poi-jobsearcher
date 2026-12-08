import { randomUUID } from "node:crypto";
import { ZEN_API_KEY, ZEN_BASE_URL, ZEN_MODEL } from "./env.mjs";

const SESSION = "jobsearcher-" + randomUUID();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function chatJson({ system, user, schema, name = "result", model = ZEN_MODEL, temperature = 0.3, retries = 2 }) {
  if (!ZEN_API_KEY) throw new Error("No API key: set ZEN_API_KEY in .env or put it in apikey.txt");
  const body = {
    model,
    temperature,
    messages: [
      { role: "system", content: system },
      { role: "user", content: user },
    ],
    response_format: { type: "json_schema", json_schema: { name, schema } },
  };

  let lastErr;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const res = await fetch(`${ZEN_BASE_URL}/chat/completions`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${ZEN_API_KEY}`,
          "User-Agent": "jobsearcher/0.1",
          "x-opencode-session": SESSION,
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(180000),
      });
      const text = await res.text();
      if (res.status === 429 || res.status >= 500) throw new Error(`HTTP ${res.status}: ${text.slice(0, 200)}`);
      if (!res.ok) throw Object.assign(new Error(`HTTP ${res.status}: ${text.slice(0, 400)}`), { fatal: true });
      const json = JSON.parse(text);
      const content = json.choices?.[0]?.message?.content ?? "";
      return JSON.parse(content.trim().replace(/^```(?:json)?\s*|\s*```$/g, ""));
    } catch (e) {
      lastErr = e;
      if (e.fatal) break;
      await sleep(1500 * (attempt + 1));
    }
  }
  throw lastErr;
}