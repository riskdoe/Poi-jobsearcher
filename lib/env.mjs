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