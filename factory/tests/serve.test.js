import test, { after, before } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { request as http } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createFactoryServer } from "../serve.mjs";

const port = 43119, base = `http://127.0.0.1:${port}`;
const liveDir = mkdtempSync(join(tmpdir(), "live-"));
let server, decided;
before(() => {
  // Stands in for the real line, so no model is called.
  const run = async (request, { emit, decide }) => {
    emit({ t: 1, type: "waiting", station: "choose", options: [] });
    decided = await decide({ station: "choose", options: [{ id: "specify", label: "Go" }] });
    emit({ t: 2, type: "finished", station: null, outcome: "stopped", reason: "test" });
  };
  server = createFactoryServer({ port, run, site: join(import.meta.dirname, "../../demo/public"), liveDir });
  return new Promise((ok) => server.listen(port, "127.0.0.1", ok));
});
after(() => server.close());
const post = (path, body, headers = {}) => fetch(base + path, { method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(body) });
const words = "An app that books our six meeting rooms";

test("another website can't start a build or use another host name", async () => {
  assert.equal((await post("/api/runs", { words }, { origin: "https://evil.test" })).status, 403);
  assert.equal((await fetch(base + "/api/runs", { method: "POST", headers: { "content-type": "text/plain" }, body: "{}" })).status, 415);
  const status = await new Promise((ok) => http({ port, path: "/api/health", headers: { host: "evil.test" } }, (r) => ok(r.statusCode)).end());
  assert.equal(status, 403);
});
test("files outside the site are never served", async () => {
  for (const p of ["/..%2f..%2fpackage.json", "/%2e%2e/%2e%2e/package.json", "/live/builds/..%2f..%2f..%2fpackage.json"]) assert.equal((await fetch(base + p)).status, 404, p);
});
test("a job starts, waits for a person and finishes", async () => {
  assert.equal((await post("/api/runs", { words: "short" })).status, 400);
  const { id } = await (await post("/api/runs", { words })).json();
  assert.equal((await post("/api/runs", { words })).status, 409);
  assert.equal((await post(`/api/runs/${id}/decide`, { station: "tell", choice: "send" })).status, 409);
  assert.equal((await post(`/api/runs/${id}/decide`, { station: "choose", choice: "skip everything" })).status, 400);
  assert.equal((await post(`/api/runs/${id}/decide`, { station: "choose", choice: "specify" })).status, 200);
  assert.deepEqual([decided.choice, decided.by], ["specify", "person"]);
  const events = await (await fetch(`${base}/api/runs/${id}/events`)).text();
  assert.match(events, /"outcome":"stopped"/);
});

test("the factory can't be framed, and an opened build can't act on this address", async () => {
  assert.match((await fetch(base + "/shim/test.js")).headers.get("content-security-policy"), /frame-ancestors 'none'/);
  mkdirSync(join(liveDir, ".web/builds/idea-x/1"), { recursive: true });
  writeFileSync(join(liveDir, ".web/builds/idea-x/1/index.html"), "<script>1</script>");
  assert.match((await fetch(base + "/live/builds/idea-x/1/index.html")).headers.get("content-security-policy"), /^sandbox; default-src 'none'/);
  assert.equal((await post("/api/runs", { words }, { origin: "null" })).status, 403);
  assert.equal((await post("/api/runs", { words }, { origin: "http://localhost:5173" })).status, 403);
});
