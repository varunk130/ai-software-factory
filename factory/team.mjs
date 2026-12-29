// Runs a finished agent team in Claude Code and writes down every move it makes.
import { spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { canLockDown, profile } from "../app-line/factory/sandbox.mjs";
import { lockedCopy, readPart, toolName } from "./plugin.mjs";
import { QUICK } from "./makers.mjs";

const node = realpathSync(process.execPath);
const quote = (s) => `'${s.replaceAll("'", `'\\''`)}'`;

/**
 * Runs code the factory wrote, with no network and nothing to read but the plugin folder.
 * recorded: the code is already saved in this repository, so it may be rerun without the macOS sandbox.
 */
export function tryParts(pluginDir, jobs, { recorded = false } = {}) {
  if (!canLockDown && !recorded) throw new Error("New parts only run on macOS, where the system can lock them down.");
  const box = realpathSync(pluginDir);
  return new Promise((resolve, reject) => {
    const run = ["--permission", `--allow-fs-read=${box}`, "--max-old-space-size=256", join(box, "kit/try.mjs")];
    const [command, args] = canLockDown ? ["/usr/bin/sandbox-exec", ["-p", profile(box), node, ...run]] : [node, run];
    const child = spawn(command, args, { cwd: box, env: { PATH: "/usr/bin:/bin" }, timeout: 15000, killSignal: "SIGKILL" });
    let out = "", err = "";
    child.stdout.setEncoding("utf8").on("data", (d) => (out += d));
    child.stderr.setEncoding("utf8").on("data", (d) => (err += d));
    child.stdin.on("error", () => {});
    child.on("error", reject);
    child.on("close", () => {
      const answer = out.split("\u0001").at(-1);
      try {
        resolve(JSON.parse(answer));
      } catch {
        resolve(jobs.map(() => ({ ok: false, error: (err || "The part stopped without an answer").slice(0, 300) })));
      }
    });
    child.stdin.end(JSON.stringify(jobs));
  });
}

export const resultSchema = ({ item }) => {
  const field = ({ type, choices }) => (type === "number" ? { type: ["number", "null"] } : type === "choice" ? { type: "string", enum: choices } : { type: "string" });
  const object = (properties) => ({ type: "object", properties, required: Object.keys(properties), additionalProperties: false });
  return object({
    headline: { type: "string" },
    items: { type: "array", items: object(Object.fromEntries(item.fields.map((f) => [f.name, field(f)]))) },
    actions: { type: "array", items: object({ title: { type: "string" }, to: { type: "string" }, text: { type: "string" }, status: { type: "string", enum: ["waiting", "done", "blocked"] } }) },
  });
};

const clip = (s, n) => (s.length > n ? s.slice(0, n) + "…" : s);
const words = (content) => (typeof content === "string" ? content : (content ?? []).map((c) => c.text ?? "").join("\n"));

/** Returns { result, moves, usd, seconds }. A move is one thing an agent did, with the time it happened. */
export async function runTeam(pluginDir, id, blueprint, ask, { budget = 2, onMove = () => {}, signal } = {}) {
  if (!canLockDown) throw new Error("Agent teams only run on macOS, where the system can lock their code down.");
  const base = realpathSync(mkdtempSync(join(tmpdir(), "factory-team-")));
  const plugin = join(base, "plugin", id);
  const work = join(base, "work");
  try {
    lockedCopy(pluginDir, plugin, `/usr/bin/sandbox-exec -f ${quote(join(base, "rules.sb"))} ${quote(node)} ${quote(join(plugin, "kit/guard.mjs"))}`);
    writeFileSync(join(base, "rules.sb"), profile(plugin));
    const servers = Object.fromEntries(blueprint.connectors.map((c) => [`plugin_${id}_${c.id}`, { command: "/usr/bin/sandbox-exec", args: ["-f", join(base, "rules.sb"), node, join(plugin, "kit/connector.mjs"), c.id] }]));
    mkdirSync(work);
    const lead = readPart(plugin, "skills/start/SKILL.md").replace(/^---[\s\S]*?---\s*/, "");
    const team = blueprint.agents.map((a) => `- ${id}:${a.id} (${a.does})${a.after.length ? `, after ${a.after.join(" and ")}` : ", can start at once"}`).join("\n");
    const args = [
      "-p", "--output-format", "stream-json", "--verbose", "--forward-subagent-text",
      "--plugin-dir", plugin, "--mcp-config", JSON.stringify({ mcpServers: servers }), "--strict-mcp-config",
      "--model", QUICK, "--system-prompt", `${lead}\n\n## Your team\n\nUse these exact names for subagent_type:\n${team}\n\nNever run a teammate in the background. Today is 28 December 2026.`,
      "--restricted", "--tools", "Agent,Read", "--allowedTools", "Agent", ...blueprint.connectors.flatMap((c) => c.tools.map((t) => toolName(id, `${c.id}.${t.name}`))),
      "--permission-mode", "dontAsk", "--setting-sources", "", "--no-session-persistence",
      "--max-budget-usd", String(Math.max(0.01, budget)), "--json-schema", JSON.stringify(resultSchema(blueprint)),
    ];
    return await follow(args, { cwd: work, id, ask, onMove, signal });
  } finally {
    rmSync(base, { recursive: true, force: true });
  }
}

function follow(args, { cwd, id, ask, onMove, signal }) {
  return new Promise((resolve, reject) => {
    const began = Date.now();
    const child = spawn("claude", args, { cwd, signal, timeout: 600000 });
    const moves = [], calls = new Map(), who = new Map();
    let rest = "", errors = "", final;
    const move = (m) => {
      const full = { t: Date.now() - began, ...m };
      moves.push(full);
      onMove(full);
    };
    const read = (text) => {
      let m;
      try {
        m = JSON.parse(text);
      } catch {
        return;
      }
      if (m.type === "result") return (final = m);
      if (m.type !== "assistant" && m.type !== "user") return;
      const agent = m.parent_tool_use_id ? who.get(m.parent_tool_use_id) : "lead";
      for (const part of Array.isArray(m.message?.content) ? m.message.content : []) {
        if (part.type === "tool_use" && (part.name === "Agent" || part.name === "Task")) {
          const name = String(part.input.subagent_type ?? "").split(":").at(-1);
          who.set(part.id, name);
          move({ type: "start", agent: name, task: clip(part.input.prompt ?? "", 1500) });
        } else if (part.type === "tool_use" && part.name.startsWith(`mcp__plugin_${id}_`)) {
          const tool = part.name.slice(`mcp__plugin_${id}_`.length).replace("__", ".");
          calls.set(part.id, { agent, tool });
          move({ type: "call", agent, tool, input: part.input });
        } else if (part.type === "tool_result" && calls.has(part.tool_use_id)) {
          const answer = words(part.content);
          const stop = answer.match(/\[([a-z0-9-]+)\] ([\s\S]+)/);
          if (part.is_error && stop) move({ type: "stopped", ...calls.get(part.tool_use_id), guardrail: stop[1], reason: clip(stop[2].trim(), 300) });
          else move({ type: "answer", ...calls.get(part.tool_use_id), ok: !part.is_error, output: clip(answer, 1200) });
        } else if (part.type === "tool_result" && who.has(part.tool_use_id)) {
          const report = words(part.content).replace(/^[\s\S]*?The report follows:\s*/, "").replace(/\s*(agentId:|<usage>)[\s\S]*$/, "");
          move({ type: "done", agent: who.get(part.tool_use_id), ok: !part.is_error, report: clip(said.get(part.tool_use_id) ?? report.trim(), 4000) });
        } else if (part.type === "text" && m.type === "assistant" && m.parent_tool_use_id) said.set(m.parent_tool_use_id, part.text.trim());
      }
    };
    const said = new Map();
    child.stdout.setEncoding("utf8").on("data", (d) => {
      rest += d;
      const lines = rest.split("\n");
      rest = lines.pop();
      lines.forEach(read);
    });
    child.stderr.on("data", (d) => (errors += d));
    child.stdin.on("error", () => {});
    child.on("error", (e) => reject(e.code === "ENOENT" ? new Error("Claude Code isn't installed. See https://claude.com/claude-code") : e));
    child.on("close", () => {
      if (rest) read(rest);
      const usage = { usd: final?.total_cost_usd ?? 0, seconds: Math.round((Date.now() - began) / 100) / 10, models: Object.fromEntries(Object.entries(final?.modelUsage ?? {}).map(([k, v]) => [k, v.costUSD])) };
      if (!final?.structured_output) return reject(Object.assign(new Error(final?.subtype === "error_max_budget_usd" ? "The team reached its spending limit" : String(final?.result ?? errors ?? "The team stopped without an answer").slice(0, 400)), { usage, moves }));
      resolve({ result: final.structured_output, moves, ...usage });
    });
    child.stdin.end(ask);
  });
}
