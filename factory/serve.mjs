// Opens the demo on this computer and lets it start real builds.
import { createServer } from "node:http";
import { existsSync, readFileSync, realpathSync } from "node:fs";
import { extname, join, sep } from "node:path";
import { exportSystem } from "../demo/scripts/export.mjs";
import { canLockDown } from "../app-line/factory/sandbox.mjs";
import { buildSystem } from "./build.mjs";

const root = join(import.meta.dirname, "..");
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".mjs": "text/plain; charset=utf-8", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".woff2": "font/woff2", ".zip": "application/zip" };
const HEADERS = { "content-security-policy": "frame-ancestors 'none'; object-src 'none'; base-uri 'none'", "x-frame-options": "DENY", "x-content-type-options": "nosniff", "referrer-policy": "no-referrer", "cache-control": "no-store" };

/** `build` can be replaced in tests, so no model is needed. */
export function createFactory({ port = 4310, build = buildSystem, site = join(root, "demo/dist"), liveDir = join(root, "live-runs/systems") } = {}) {
  const jobs = new Map();
  const web = join(liveDir, ".web");
  const hosts = new Set([`127.0.0.1:${port}`, `localhost:${port}`]);
  const latest = () => [...jobs.values()].at(-1);

  function start(words) {
    const id = "yours-" + Date.now().toString(36);
    const request = { id, team: "Your order", customer: "", from: "You", words };
    const began = Date.now(), job = { system: { id, request, startedAt: new Date(began).toISOString(), outcome: "building", usd: 0, seconds: 0, blueprint: null, knew: { skills: 0, lessons: [] }, lessons: [], events: [] }, listeners: new Set() };
    jobs.set(id, job);
    const outDir = join(liveDir, id);
    const emit = (event) => {
      job.system.events.push(event);
      if (event.type === "blueprint") job.system.blueprint = event.blueprint;
      if (event.type === "finished") job.system.outcome = event.outcome;
      // Runs and files have to be ready before the page asks for them.
      if (["run", "finished"].includes(event.type) && existsSync(join(outDir, "record.json"))) exportSystem(outDir, web, id);
      // What the factory already knew is in the saved record by the time the plan is ready.
      const plan = event.type === "blueprint" && existsSync(join(outDir, "record.json"));
      if (plan) job.system.knew = JSON.parse(readFileSync(join(outDir, "record.json"), "utf8")).knew;
      for (const l of job.listeners) l.write(`data: ${JSON.stringify(plan ? { system: job.system } : { event })}\n\n`);
      if (event.type === "finished") job.listeners.forEach((l) => l.end());
    };
    build(request, { outDir, emit }).catch((e) => job.system.outcome === "building" && emit({ t: Date.now() - began, type: "finished", outcome: "stopped", reason: e.message }));
    return id;
  }

  return createServer(async (req, res) => {
    const json = (status, value) => res.writeHead(status, { "content-type": "application/json", "cache-control": "no-store" }).end(JSON.stringify(value));
    try {
      // Other websites open in the same browser must not be able to start builds.
      if (!hosts.has(req.headers.host)) return json(403, { error: "This address is not allowed" });
      if (req.method === "POST") {
        const { origin } = req.headers;
        if (origin && !hosts.has(origin.replace(/^http:\/\//, ""))) return json(403, { error: "Requests from other sites are not allowed" });
        if (!/^application\/json\b/.test(req.headers["content-type"] ?? "")) return json(415, { error: "Send JSON" });
      }
      const path = decodeURIComponent(new URL(req.url, "http://x").pathname);
      if (path === "/api/health") return json(200, { factory: canLockDown, build: latest()?.system.id });
      if (path === "/api/builds" && req.method === "POST") {
        if (latest()?.system.outcome === "building") return json(409, { error: "A build is already running. Wait for it to finish." });
        const words = String((await body(req)).words ?? "").trim();
        if (words.length < 30 || words.length > 2000) return json(400, { error: "Describe the work in 30 to 2,000 characters" });
        return json(201, { id: start(words) });
      }
      const [, id] = path.match(/^\/api\/builds\/(yours-[a-z0-9]+)\/events$/) ?? [];
      if (id && jobs.has(id)) {
        const job = jobs.get(id);
        res.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-store" });
        res.write(`data: ${JSON.stringify({ system: job.system })}\n\n`);
        if (job.system.outcome !== "building") return res.end(`data: ${JSON.stringify({ event: job.system.events.at(-1) })}\n\n`);
        job.listeners.add(res);
        return res.on("close", () => job.listeners.delete(res));
      }
      if (req.method === "GET" && path.startsWith("/live/")) return file(res, web, path.slice("/live/".length));
      if (req.method === "GET" && !path.startsWith("/api/")) return file(res, site, path === "/" ? "index.html" : path.slice(1));
      json(404, { error: "Not found" });
    } catch (error) {
      json(400, { error: error.message });
    }
  });
}

function file(res, dir, path) {
  const full = join(dir, path);
  if (!existsSync(full) || !extname(full) || !realpathSync(full).startsWith(realpathSync(dir) + sep)) return res.writeHead(404).end("Not found");
  res.writeHead(200, { "content-type": TYPES[extname(full)] ?? "application/octet-stream", ...HEADERS }).end(readFileSync(full));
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
  createFactory({ port }).listen(port, "127.0.0.1", () => console.log(`The factory is open at http://127.0.0.1:${port}`));
}
