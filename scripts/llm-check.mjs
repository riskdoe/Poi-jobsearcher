import { chatJson, resolveProvider } from "../lib/llm.mjs";

const provider = resolveProvider();
console.log(`provider: ${provider.label} (${provider.name})`);
console.log(`model:    ${provider.model}`);
console.log(`endpoint: ${provider.baseUrl}`);
console.log(`kind:     ${provider.kind}`);

const schema = {
  type: "object",
  additionalProperties: false,
  required: ["ok", "engine"],
  properties: { ok: { type: "boolean" }, engine: { type: "string" } },
};

const started = Date.now();
const result = await chatJson({
  system: "You answer with JSON only.",
  user: 'Return {"ok": true, "engine": "<your model name>"} for a connectivity test.',
  schema,
  name: "connectivity",
  provider,
});
console.log(`\nstructured reply in ${Date.now() - started}ms:`);
console.log(JSON.stringify(result, null, 1));