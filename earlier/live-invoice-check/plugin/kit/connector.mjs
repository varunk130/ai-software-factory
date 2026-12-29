// Serves one connector to any AI app that speaks the Model Context Protocol (MCP).
import { readFileSync } from "node:fs";
import { createInterface } from "node:readline";
import { fileURLToPath, pathToFileURL } from "node:url";
import { dirname, join } from "node:path";

const dir = join(dirname(fileURLToPath(import.meta.url)), "..", "connectors", process.argv[2]);
const about = JSON.parse(readFileSync(join(dir, "connector.json"), "utf8"));
const data = JSON.parse(readFileSync(join(dir, "data.json"), "utf8"));
const { tools } = await import(pathToFileURL(join(dir, "tools.mjs")).href);

const send = (message) => process.stdout.write(JSON.stringify({ jsonrpc: "2.0", ...message }) + "\n");
const text = (value, isError = false) => ({ content: [{ type: "text", text: typeof value === "string" ? value : JSON.stringify(value) }], isError });

createInterface({ input: process.stdin }).on("line", async (line) => {
  const { id, method, params } = JSON.parse(line);
  if (id === undefined) return;
  if (method === "initialize") return send({ id, result: { protocolVersion: params.protocolVersion, capabilities: { tools: {} }, serverInfo: { name: about.id, version: "1.0.0" } } });
  if (method === "tools/list") return send({ id, result: { tools: about.tools.map(({ name, description, inputSchema }) => ({ name, description, inputSchema })) } });
  if (method === "tools/call") {
    try {
      return send({ id, result: text(await tools[params.name](params.arguments ?? {}, data)) });
    } catch (error) {
      return send({ id, result: text(error.message, true) });
    }
  }
  send({ id, result: {} });
});
