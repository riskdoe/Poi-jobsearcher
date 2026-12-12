import test from "node:test";
import assert from "node:assert/strict";
import { buildRequest, parseResponse, resolveProvider, toGeminiSchema, jsonFromText } from "../lib/llm.mjs";

const schema = {
  type: "object", additionalProperties: false, required: ["answer"],
  properties: { answer: { type: "string" }, n: { type: "integer" } },
};
const prompt = { system: "s", user: "u", schema, name: "reply" };

test("the default provider is OpenCode Go and keeps its session header", () => {
  // Explicit overrides: CI has no key file, and this test is about the request shape.
  const p = resolveProvider("opencode-go", { apiKey: "test-key", model: "test-model" });
  assert.equal(p.kind, "openai");
  assert.match(p.baseUrl, /opencode\.ai/);
  const req = buildRequest(p, prompt);
  assert.equal(req.headers["x-opencode-session"].startsWith("jobsearcher-"), true);
  assert.equal(req.body.response_format.type, "json_schema");
});

test("openai-compatible providers use response_format on the chat completions path", () => {
  const p = resolveProvider("openai", { apiKey: "k", model: "m", baseUrl: "https://example.test/v1" });
  const req = buildRequest(p, prompt);
  assert.equal(req.url, "https://example.test/v1/chat/completions");
  assert.equal(req.headers.Authorization, "Bearer k");
  assert.equal(req.body.response_format.json_schema.schema, schema);
  assert.equal(req.body.response_format.json_schema.name, "reply");
});

test("without structured output the instruction moves into the system prompt", () => {
  const p = resolveProvider("openai", { apiKey: "k", model: "m" });
  const req = buildRequest(p, { ...prompt, structured: false });
  assert.equal(req.body.response_format, undefined);
  assert.match(req.body.messages[0].content, /Return only a JSON object/);
});

test("anthropic has no response_format, so the schema becomes a forced tool", () => {
  const p = resolveProvider("anthropic", { apiKey: "k", model: "claude-x" });
  const req = buildRequest(p, prompt);
  assert.equal(req.url, "https://api.anthropic.com/v1/messages");
  assert.equal(req.headers["x-api-key"], "k");
  assert.equal(req.headers["anthropic-version"], "2023-06-01");
  assert.equal(req.body.response_format, undefined);
  assert.equal(req.body.tool_choice.type, "tool");
  assert.equal(req.body.tool_choice.name, "reply");
  assert.deepEqual(req.body.tools[0].input_schema, schema);
});

test("gemini gets an upper-case schema without unsupported keywords", () => {
  const p = resolveProvider("gemini", { apiKey: "k", model: "gemini-x" });
  const req = buildRequest(p, prompt);
  assert.match(req.url, /models\/gemini-x:generateContent\?key=k$/);
  assert.equal(req.body.generationConfig.responseMimeType, "application/json");
  const s = req.body.generationConfig.responseSchema;
  assert.equal(s.type, "OBJECT");
  assert.equal(s.additionalProperties, undefined);
  assert.equal(s.properties.answer.type, "STRING");
  assert.equal(s.properties.n.type, "INTEGER");
});

test("toGeminiSchema leaves the original alone", () => {
  const copy = JSON.parse(JSON.stringify(schema));
  toGeminiSchema(schema);
  assert.deepEqual(schema, copy);
});

test("each provider's reply shape is unwrapped", () => {
  const openai = parseResponse({ kind: "openai" }, { choices: [{ message: { content: '{"answer":"a"}' } }] });
  assert.deepEqual(openai, { answer: "a" });

  const anthropic = parseResponse({ kind: "anthropic" }, { content: [{ type: "tool_use", input: { answer: "b" } }] });
  assert.deepEqual(anthropic, { answer: "b" });

  const gemini = parseResponse({ kind: "gemini" }, { candidates: [{ content: { parts: [{ text: '{"answer":"c"}' }] } }] });
  assert.deepEqual(gemini, { answer: "c" });
});

test("json survives fences and surrounding prose", () => {
  assert.deepEqual(jsonFromText('```json\n{"a":1}\n```'), { a: 1 });
  assert.deepEqual(jsonFromText('Here you go: {"a":2} hope that helps'), { a: 2 });
  assert.throws(() => jsonFromText("no json at all"), /did not return JSON/);
});

test("an unknown provider says which ones exist", () => {
  assert.throws(() => resolveProvider("nope"), /Use one of: opencode-go, openai, openrouter, ollama, anthropic, gemini/);
});