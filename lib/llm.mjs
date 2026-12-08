import { randomUUID } from "node:crypto";
import {
  ZEN_API_KEY, ZEN_BASE_URL, ZEN_MODEL,
  AI_PROVIDER, AI_MODEL, AI_API_KEY, AI_BASE_URL,
  OPENAI_API_KEY, ANTHROPIC_API_KEY, GEMINI_API_KEY, OPENROUTER_API_KEY,
} from "./env.mjs";

const SESSION = "jobsearcher-" + randomUUID();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * Three request shapes cover every provider worth supporting:
 *  - openai    : OpenAI, OpenRouter, Groq, Ollama's /v1, OpenCode Go. Structured output via response_format.
 *  - anthropic : no structured-output field at all, so a single tool with the JSON schema as its input_schema
 *                and tool_choice forcing it is the only reliable path.
 *  - gemini    : responseSchema, but its OpenAPI dialect needs upper-case types and rejects extra keywords.
 */
const DEFS = {
  "opencode-go": {
    kind: "openai", label: "OpenCode Go",
    baseUrl: ZEN_BASE_URL, apiKey: ZEN_API_KEY, model: ZEN_MODEL,
    headers: { "x-opencode-session": SESSION },
  },
  openai: { kind: "openai", label: "OpenAI", baseUrl: "https://api.openai.com/v1", apiKey: OPENAI_API_KEY },
  openrouter: { kind: "openai", label: "OpenRouter", baseUrl: "https://openrouter.ai/api/v1", apiKey: OPENROUTER_API_KEY },
  ollama: { kind: "openai", label: "Ollama (local)", baseUrl: "http://127.0.0.1:11434/v1", apiKey: "ollama" },
  anthropic: { kind: "anthropic", label: "Anthropic", baseUrl: "https://api.anthropic.com/v1", apiKey: ANTHROPIC_API_KEY },
  gemini: { kind: "gemini", label: "Google Gemini", baseUrl: "https://generativelanguage.googleapis.com/v1beta", apiKey: GEMINI_API_KEY },
};

export const providerNames = () => Object.keys(DEFS);

export function resolveProvider(name = AI_PROVIDER, overrides = {}) {
  const def = DEFS[name];
  if (!def) throw new Error(`Unknown AI provider "${name}". Use one of: ${providerNames().join(", ")}`);
  const p = {
    ...def,
    ...overrides,
    name,
    model: overrides.model || AI_MODEL || def.model || "",
    apiKey: overrides.apiKey || def.apiKey || AI_API_KEY,
    baseUrl: (overrides.baseUrl || AI_BASE_URL || def.baseUrl).replace(/\/$/, ""),
    headers: { ...def.headers, ...(overrides.headers || {}) },
  };
  if (!p.model) throw new Error(`No model set for "${name}". Set AI_MODEL in .env.`);
  if (!p.apiKey) throw new Error(`No API key for "${name}". Set AI_API_KEY, or the provider's own variable.`);
  return p;
}

const STD_HEADERS = { "Content-Type": "application/json", "User-Agent": "jobsearcher/0.1" };

/** Gemini wants upper-case OpenAPI types and none of the JSON Schema keywords it does not implement. */
export function toGeminiSchema(schema) {
  if (Array.isArray(schema)) return schema.map(toGeminiSchema);
  if (!schema || typeof schema !== "object") return schema;
  const out = {};
  for (const [k, v] of Object.entries(schema)) {
    if (["$schema", "additionalProperties", "definitions", "$defs"].includes(k)) continue;
    if (k === "type" && typeof v === "string") { out.type = v.toUpperCase(); continue; }
    if (k === "properties") { out.properties = Object.fromEntries(Object.entries(v).map(([p, s]) => [p, toGeminiSchema(s)])); continue; }
    if (k === "items") { out.items = toGeminiSchema(v); continue; }
    out[k] = toGeminiSchema(v);
  }
  return out;
}

export function buildRequest(provider, { system, user, schema, name = "result", temperature = 0.3, structured = true }) {
  if (provider.kind === "anthropic") {
    return {
      url: `${provider.baseUrl}/messages`,
      headers: { ...STD_HEADERS, "x-api-key": provider.apiKey, "anthropic-version": "2023-06-01", ...provider.headers },
      body: {
        model: provider.model,
        max_tokens: 8000,
        temperature,
        system,
        messages: [{ role: "user", content: user }],
        tools: [{ name, description: "Return the structured result and nothing else.", input_schema: schema }],
        tool_choice: { type: "tool", name },
      },
    };
  }

  if (provider.kind === "gemini") {
    return {
      url: `${provider.baseUrl}/models/${provider.model}:generateContent?key=${encodeURIComponent(provider.apiKey)}`,
      headers: { ...STD_HEADERS, ...provider.headers },
      body: {
        systemInstruction: { parts: [{ text: system }] },
        contents: [{ role: "user", parts: [{ text: user }] }],
        generationConfig: {
          temperature,
          responseMimeType: "application/json",
          ...(structured ? { responseSchema: toGeminiSchema(schema) } : {}),
        },
      },
    };
  }

  return {
    url: `${provider.baseUrl}/chat/completions`,
    headers: { ...STD_HEADERS, Authorization: `Bearer ${provider.apiKey}`, ...provider.headers },
    body: {
      model: provider.model,
      temperature,
      messages: [
        { role: "system", content: structured ? system : `${system}\n\nReturn only a JSON object that matches the requested schema. No prose, no code fences.` },
        { role: "user", content: user },
      ],
      ...(structured ? { response_format: { type: "json_schema", json_schema: { name, schema } } } : {}),
    },
  };
}

export function jsonFromText(text) {
  const s = String(text || "").trim().replace(/^```(?:json)?\s*|\s*```$/g, "");
  try { return JSON.parse(s); } catch { /* fall through */ }
  const start = s.search(/[[{]/);
  const end = Math.max(s.lastIndexOf("}"), s.lastIndexOf("]"));
  if (start >= 0 && end > start) return JSON.parse(s.slice(start, end + 1));
  throw new Error("Model did not return JSON: " + s.slice(0, 160));
}

export function parseResponse(provider, json) {
  if (provider.kind === "anthropic") {
    const tool = (json.content || []).find((b) => b.type === "tool_use");
    if (tool?.input) return tool.input;
    const text = (json.content || []).filter((b) => b.type === "text").map((b) => b.text).join("");
    return jsonFromText(text);
  }
  if (provider.kind === "gemini") {
    const parts = json.candidates?.[0]?.content?.parts || [];
    return jsonFromText(parts.map((p) => p.text || "").join(""));
  }
  return jsonFromText(json.choices?.[0]?.message?.content ?? "");
}

async function post(req) {
  const res = await fetch(req.url, { method: "POST", headers: req.headers, body: JSON.stringify(req.body), signal: AbortSignal.timeout(180000) });
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch { /* keep text for the error */ }
  return { res, text, json };
}

export async function chatJson({ system, user, schema, name = "result", model, provider = resolveProvider(undefined, model ? { model } : {}), temperature = 0.3, retries = 2 }) {
  let lastErr;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      let { res, text, json } = await post(buildRequest(provider, { system, user, schema, name, temperature }));
      // Not every OpenAI-compatible host accepts response_format; fall back to prompt-only JSON once.
      if (res.status === 400 && /response_format|json_schema|structured/i.test(text)) {
        ({ res, text, json } = await post(buildRequest(provider, { system, user, schema, name, temperature, structured: false })));
      }
      if (res.status === 429 || res.status >= 500) throw new Error(`HTTP ${res.status}: ${text.slice(0, 200)}`);
      if (!res.ok) throw Object.assign(new Error(`HTTP ${res.status}: ${text.slice(0, 400)}`), { fatal: true });
      return parseResponse(provider, json);
    } catch (e) {
      lastErr = e;
      if (e.fatal) break;
      await sleep(1500 * (attempt + 1));
    }
  }
  throw lastErr;
}