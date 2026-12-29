// Runs parts with test inputs and prints what came back. Expected answers never enter this process.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const load = (file) => import(pathToFileURL(join(root, file)).href);
let text = "";
for await (const chunk of process.stdin) text += chunk;
const answers = [];
for (const job of JSON.parse(text)) {
  try {
    let value;
    if (job.kind === "connector") {
      const data = JSON.parse(readFileSync(join(root, "connectors", job.id, "data.json"), "utf8"));
      value = await (await load(`connectors/${job.id}/tools.mjs`)).tools[job.tool](job.input, data);
    }
    if (job.kind === "guardrail") value = (await load(`guardrails/${job.id}.mjs`)).check(job.tool, job.input);
    if (job.kind === "app") {
      const app = await load("app/app.mjs");
      let state = app.start(job.result);
      value = app.render(job.result, state);
      for (const [, action] of value.matchAll(/data-act="([^"]+)"/g)) value += app.render(job.result, app.act(job.result, state, action.replaceAll("&quot;", '"').replaceAll("&amp;", "&")));
    }
    answers.push({ ok: true, value });
  } catch (error) {
    answers.push({ ok: false, error: String(error.message).slice(0, 300) });
  }
}
process.stdout.write("\u0001" + JSON.stringify(answers));
