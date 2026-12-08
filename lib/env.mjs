import { readFileSync, existsSync } from "node:fs";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = dirname(fileURLToPath(import.meta.url)).replace(/[\\/]lib$/, "");

try { process.loadEnvFile(ROOT + "/.env"); } catch { /* no .env yet */ }

// The key was dropped in apikey.txt rather than .env; accept both so the user's file keeps working.
function fromFile(name) {
  const p = ROOT + "/" + name;
  return existsSync(p) ? readFileSync(p, "utf8").trim() : "";
}

export const ZEN_API_KEY = process.env.ZEN_API_KEY || fromFile("apikey.txt");
export const ZEN_BASE_URL = process.env.ZEN_BASE_URL || "https://opencode.ai/inference/go/openai/v1";
export const ZEN_MODEL = process.env.ZEN_MODEL || "deepseek-v4.1-flash";
export const PORT = Number(process.env.PORT || 5175);

// Trade Me Jobs (optional). All four are needed before the source turns on.
export const TRADEME_CONSUMER_KEY = process.env.TRADEME_CONSUMER_KEY || "";
export const TRADEME_CONSUMER_SECRET = process.env.TRADEME_CONSUMER_SECRET || "";
export const TRADEME_TOKEN = process.env.TRADEME_TOKEN || "";
export const TRADEME_TOKEN_SECRET = process.env.TRADEME_TOKEN_SECRET || "";
// Sandbox is https://api.tmsandbox.co.nz - useful while an application is pending approval.
export const TRADEME_BASE_URL = (process.env.TRADEME_BASE_URL || "https://api.trademe.co.nz").replace(/\/$/, "");

// Indeed runs through Playwright. Headless works with the real Chrome channel; set false to watch it.
export const INDEED_HEADLESS = process.env.INDEED_HEADLESS !== "false";

// AI provider for document generation. Defaults to OpenCode Go, so an existing setup keeps working.
export const AI_PROVIDER = process.env.AI_PROVIDER || "opencode-go";
export const AI_MODEL = process.env.AI_MODEL || "";
export const AI_API_KEY = process.env.AI_API_KEY || "";
export const AI_BASE_URL = process.env.AI_BASE_URL || "";
export const OPENAI_API_KEY = process.env.OPENAI_API_KEY || "";
export const ANTHROPIC_API_KEY = process.env.ANTHROPIC_API_KEY || "";
export const GEMINI_API_KEY = process.env.GEMINI_API_KEY || "";
export const OPENROUTER_API_KEY = process.env.OPENROUTER_API_KEY || "";