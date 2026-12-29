import type { Blueprint, Move } from "./data";
import type { Flow, Status } from "./Graph";

export function runState(b: Blueprint, moves: Move[], ended: boolean) {
  const status: Record<string, Status> = { lead: moves.length ? "busy" : "drawn" };
  let flows: Flow[] = [];
  moves.forEach((m, i) => {
    const key = String(i), tool = "tool" in m ? m.tool.split(".")[0] : "";
    const before = b.agents.find((a) => a.id === m.agent)?.after ?? [];
    flows = flows.filter((f) => i - Number(f.key.split("-")[0]) < 4);
    if (m.type === "start") { status[m.agent] = "busy"; (before.length ? before : ["lead"]).forEach((x) => flows.push({ from: x, to: m.agent, key: `${key}-${x}` })); }
    if (m.type === "call") { status[tool] = "busy"; flows.push({ from: m.agent, to: tool, key, tone: "connector" }); }
    if (m.type === "answer") { status[tool] = "done"; flows.push({ from: tool, to: m.agent, key, tone: "connector" }); }
    if (m.type === "stopped") { status[tool] = "drawn"; status[m.guardrail] = "failed"; flows.push({ from: m.agent, to: tool, key, tone: "guardrail" }); }
    if (m.type === "done") { status[m.agent] = "done"; if (!b.agents.some((a) => a.after.includes(m.agent))) flows.push({ from: m.agent, to: "app", key }); }
  });
  if (ended) { flows = []; status.lead = "done"; status.app = "done"; }
  return { status, flows };
}
