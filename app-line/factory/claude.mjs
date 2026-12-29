// One agent call, through Claude Code on this computer. Each station gets only the tools
// it needs, and file tools can't leave the folder they start in.
import { spawn } from "node:child_process";
import { relative, isAbsolute } from "node:path";

export const MODELS = { worker: "claude-sonnet-5-6", reviewer: "claude-opus-5-6" };

export function agent({ prompt, instructions, cwd, tools = "", schema, model = MODELS.worker, budget = 1, onActivity = () => {}, signal }) {
  const args = [
    "-p", "--output-format", "stream-json", "--verbose",
    "--model", model,
    "--system-prompt", instructions,
    "--restricted", "--tools", tools, "--permission-mode", "acceptEdits",
    "--strict-mcp-config", "--setting-sources", "", "--no-session-persistence",
    "--max-budget-usd", String(budget),
  ];
  if (schema) args.push("--json-schema", JSON.stringify(schema));

  return new Promise((resolve, reject) => {
    const child = spawn("claude", args, { cwd, signal });
    let rest = "", errors = "", final;
    const short = (p = "") => (isAbsolute(p) ? relative(cwd, p) : p);
    const line = (text) => {
      let m;
      try {
        m = JSON.parse(text);
      } catch {
        return;
      }
      if (m.type === "result") final = m;
      if (m.type !== "assistant") return;
      for (const part of m.message?.content ?? []) {
        if (part.type === "text" && !schema) onActivity({ kind: "say", text: part.text });
        if (part.type !== "tool_use") continue;
        const { name, input } = part;
        if (name === "Read") onActivity({ kind: "read", file: short(input.file_path) });
        if (name === "Glob" || name === "Grep") onActivity({ kind: "search", text: input.pattern });
        if (name === "Edit") onActivity({ kind: "edit", file: short(input.file_path), before: input.old_string, after: input.new_string });
        if (name === "Write") onActivity({ kind: "write", file: short(input.file_path), after: input.content });
      }
    };
    child.stdout.setEncoding("utf8");
    child.stdout.on("data", (d) => {
      rest += d;
      const lines = rest.split("\n");
      rest = lines.pop();
      lines.forEach(line);
    });
    child.stderr.on("data", (d) => (errors += d));
    child.stdin.on("error", () => {});
    child.on("error", (e) => reject(e.code === "ENOENT" ? new Error("Claude Code isn't installed. See https://claude.com/claude-code") : e));
    child.on("close", () => {
      if (rest) line(rest);
      if (!final) return reject(new Error(errors.trim().slice(0, 400) || "The agent stopped without an answer"));
      const usage = {
        model: Object.entries(final.modelUsage ?? {}).sort((a, b) => b[1].costUSD - a[1].costUSD)[0]?.[0] ?? model,
        usd: final.total_cost_usd ?? 0,
        seconds: Math.round((final.duration_ms ?? 0) / 100) / 10,
        turns: final.num_turns,
      };
      if (final.is_error || (schema && !final.structured_output)) {
        return reject(Object.assign(new Error(final.subtype === "error_max_budget_usd" ? "An agent reached its spending limit" : String(final.result ?? final.subtype).slice(0, 400)), { usage }));
      }
      resolve({ output: schema ? final.structured_output : final.result, usage });
    });
    child.stdin.end(prompt);
  });
}
