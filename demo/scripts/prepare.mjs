// Copies finished systems into files the website can load.
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { exportSystem } from "./export.mjs";

const root = join(import.meta.dirname, "../..");
const out = join(import.meta.dirname, "../public");
for (const d of ["systems", "apps", "builds", "runs", "shim"]) rmSync(join(out, d), { recursive: true, force: true });
mkdirSync(join(out, "systems"), { recursive: true });

const order = ["renewal-desk", "launch-crew", "partner-desk", "invoice-check"];
const ids = (existsSync(join(root, "systems")) ? readdirSync(join(root, "systems")) : []).filter((id) => existsSync(join(root, "systems", id, "record.json")) && JSON.parse(readFileSync(join(root, "systems", id, "record.json"), "utf8")).outcome === "released").sort((a, b) => order.indexOf(a) - order.indexOf(b));
for (const id of ids) exportSystem(join(root, "systems", id), join(out, "systems"), id);
writeFileSync(join(out, "systems/index.json"), JSON.stringify(ids));
cpSync(join(root, "app-line/runs/helix-ai-spend/product"), join(out, "apps/tool-budget"), { recursive: true, filter: (f) => !f.endsWith("/tests") });
console.log(`Prepared ${ids.length} systems`);
