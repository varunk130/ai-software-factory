// Runs the factory behind the demo's own screens, on this computer only.
import { createServer } from "node:http";
import { existsSync, readFileSync, realpathSync } from "node:fs";
import { extname, join, sep } from "node:path";
import { exportRun } from "../demo/scripts/export.mjs";
import { ownIdea } from "./idea.mjs";
import { runRequest } from "./run.mjs";
import { canLockDown } from "./sandbox.mjs";

const root = join(import.meta.dirname, "..");
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".woff2": "font/woff2" };

// The factory's own pages can't be put inside another page. Built files are only read as text, and if someone
// opens one directly it can't run or use this address.
const PAGE = { "content-security-policy": "frame-ancestors 'none'; object-src 'none'; base-uri 'none'", "x-frame-options": "DENY" };
const BUILT = { "content-security-policy": "sandbox; default-src 'none'; frame-ancestors 'none'" };

/** `run` can be replaced in tests, so no model is needed. */
export function createFactoryServer({ port = 4310, run = runRequest, site = join(root, "demo/dist"), liveDir = join(root, "live-runs") } = {}) {
  const jobs = new Map();
  const web = join(liveDir, ".web");
  const hosts = new Set([`127.0.0.1:${port}`, `localhost:${port}`]);

  const server = createServer(async (req, res) => {
    const json = (status, body) => res.writeHead(status, { "content-type": "application/json", "cache-control": "no-store" }).end(JSON.stringify(body));
    try {
      // Other websites open in the same browser must not be able to start builds or approve them.
      if (!hosts.has(req.headers.host)) return json(403, { error: "This address is not allowed" });
      const origin = req.headers.origin;
      if (req.method === "POST") {
        if (origin && !hosts.has(origin.replace(/^http:\/\//, ""))) return json(403, { error: "Requests from other sites are not allowed" });
        if (!/^application\/json\b/.test(req.headers["content-type"] ?? "")) return json(415, { error: "Send JSON" });
      }
      const path = decodeURIComponent(new URL(req.url, "http://x").pathname);
      if (path === "/api/health") return json(200, { factory: canLockDown });
      if (path === "/api/runs" && req.method === "POST") {
        if ([...jobs.values()].some((j) => j.run.outcome === "running")) return json(409, { error: "A job is already running. Finish or stop that one first." });
        const request = ownIdea((await body(req)).words);
        start(request);
        return json(201, { id: request.id });
      }
      const [, id, what] = path.match(/^\/api\/runs\/(idea-[a-z0-9]+)\/(events|decide)$/) ?? [];
      if (id) {
        const job = jobs.get(id);
        if (!job) return json(404, { error: "This job isn't running here" });
        if (what === "events") return listen(job, res);
        if (req.method === "POST") {
          const answer = await body(req);
          const { waiting } = job;
          if (!waiting || waiting.station !== answer.station) return json(409, { error: "Nothing is waiting there" });
          if (!waiting.options.some((o) => o.id === answer.choice)) return json(400, { error: "That isn't one of the choices" });
          const answers = Array.isArray(answer.answers) ? answer.answers.map((a) => String(a).slice(0, 300)) : undefined;
          job.waiting = null;
          waiting.resolve({ choice: answer.choice, answers, by: "person" });
          return json(200, { ok: true });
        }
      }
      if (path.startsWith("/live/builds/")) return file(res, join(web, "builds"), path.slice("/live/builds/".length), BUILT);
      if (path.startsWith("/live/shim/") || path.startsWith("/shim/")) return file(res, join(root, "demo/public/shim"), path.split("/shim/")[1]);
      if (req.method === "GET" && !path.startsWith("/api/")) return file(res, site, path === "/" ? "index.html" : path.slice(1));
      json(404, { error: "Not found" });
    } catch (error) {
      json(400, { error: error.message });
    }
  });

  function start(request) {
    const job = { run: { id: request.id, request, startedAt: new Date().toISOString(), outcome: "running", spent: 0, seconds: 0, events: [] }, listeners: new Set(), waiting: null };
    jobs.set(request.id, job);
    const outDir = join(liveDir, request.id);
    const emit = (event) => {
      const { run } = job;
      run.events.push(event);
      run.seconds = event.t / 1000;
      if (event.type === "agent-done") run.spent += event.usd;
      if (event.type === "finished") run.outcome = event.outcome;
      // The product and its tests have to be on disk before the screens ask for them.
      if (["waiting", "finished"].includes(event.type) && existsSync(join(outDir, "record.json"))) exportRun(outDir, web, request.id);
      for (const l of job.listeners) l.write(`data: ${JSON.stringify({ event })}\n\n`);
      if (event.type === "finished") job.listeners.forEach((l) => l.end());
    };
    run(request, { outDir, emit, decide: (q) => new Promise((resolve) => (job.waiting = { ...q, resolve })) }).catch((e) => {
      if (job.run.outcome === "running") emit({ t: job.run.seconds * 1000, type: "finished", station: null, outcome: "failed", reason: e.message });
    });
  }

  function listen(job, res) {
    res.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-store" });
    res.write(`data: ${JSON.stringify({ run: job.run })}\n\n`);
    if (job.run.outcome !== "running") return res.end();
    job.listeners.add(res);
    res.on("close", () => job.listeners.delete(res));
  }

  return server;
}

function file(res, dir, path, headers = PAGE) {
  const full = join(dir, path);
  if (!existsSync(full) || !extname(full) || !realpathSync(full).startsWith(realpathSync(dir) + sep)) return res.writeHead(404).end("Not found");
  res.writeHead(200, { "content-type": TYPES[extname(full)] ?? "application/octet-stream", "cache-control": "no-store", "x-content-type-options": "nosniff", "referrer-policy": "no-referrer", ...headers }).end(readFileSync(full));
}

async function body(req) {
  let text = "";
  for await (const chunk of req) {
    text += chunk;
    if (text.length > 20000) throw new Error("That is too long");
  }
  return JSON.parse(text);
}

if (import.meta.main) {
  const port = Number(process.env.PORT ?? 4310);
  if (!existsSync(join(root, "demo/dist/index.html"))) {
    console.error("Build the screens first: npm run build");
    process.exit(1);
  }
  createFactoryServer({ port }).listen(port, "127.0.0.1", () => console.log(`The factory is open at http://127.0.0.1:${port}`));
}
