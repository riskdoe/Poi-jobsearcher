import { runScan } from "../scan.mjs";
import { getChallenge } from "./browser-session.mjs";

let state = { running: false, startedAt: null, finishedAt: null, lines: [], summary: null, error: null };

export const getScanState = () => state;

export function startScan(opts) {
  if (state.running) return false;
  state = { running: true, startedAt: new Date().toISOString(), finishedAt: null, lines: [], summary: null, error: null };
  const log = (line) => {
    state.lines.push({ at: Date.now(), text: String(line) });
    if (state.lines.length > 500) state.lines.shift();
  };
  runScan(opts, log)
    .then((summary) => { state.summary = summary; })
    .catch((e) => { state.error = e.message; })
    .finally(() => { state.running = false; state.finishedAt = new Date().toISOString(); });
  return true;
}

export function scanStatus() {
  const c = getChallenge();
  return {
    running: state.running, startedAt: state.startedAt, finishedAt: state.finishedAt,
    lines: state.lines.slice(-120), summary: state.summary, error: state.error,
    challenge: c ? { since: c.since } : null,
  };
}