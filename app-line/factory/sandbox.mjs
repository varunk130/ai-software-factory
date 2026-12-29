// Runs code that an agent wrote. The operating system stops it from reaching the network, writing files,
// reading anything but its own folder, starting programs or signalling other ones.
import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { copyFileSync, existsSync, mkdtempSync, readdirSync, readFileSync, realpathSync, cpSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";

const here = import.meta.dirname;
const node = realpathSync(process.execPath);
export const canLockDown = process.platform === "darwin" && existsSync("/usr/bin/sandbox-exec");
const LIMIT = 5_000_000;

export const profile = (box) => `(version 1)
(allow default)
(deny network*)
(deny file-write*)
(allow file-write-data (literal "/dev/null"))
(deny file-read*)
(allow file-read-metadata)
(allow file-read* (literal "/") (literal ${JSON.stringify(node)}) (subpath ${JSON.stringify(box)}) (subpath "/usr/lib") (subpath "/System") (subpath "/private/var/db/dyld") (literal "/dev/null") (literal "/dev/random") (literal "/dev/urandom"))
(deny signal)
(allow signal (target self))
(deny process-fork)
(deny process-exec*)
(allow process-exec* (literal ${JSON.stringify(node)}))`;

/**
 * groups: { "House checks": { "house.test.js": "source" } }. Returns the results for each group.
 * recorded: the code is already saved in this repository, so it may be rerun without the macOS sandbox.
 */
export async function runChecks(productDir, groups, { timeout = 20000, recorded = false } = {}) {
  if (!canLockDown && !recorded) throw new Error("New code is only run on macOS, where the system can lock it down. The recordings work everywhere.");
  const box = realpathSync(mkdtempSync(join(tmpdir(), "factory-check-")));
  try {
    cpSync(productDir, box, { recursive: true, filter: (f) => !relative(productDir, f).startsWith("tests") });
    for (const f of ["reporter.mjs", "guard.mjs"]) copyFileSync(join(here, f), join(box, f));
    const jobs = Object.entries(groups).map(async ([name, files], i) => {
      const dir = join(box, `checks-${i}`);
      mkdirSync(dir);
      const tests = [];
      for (const [file, source] of Object.entries(files)) {
        writeFileSync(join(dir, file), source);
        tests.push(...(await runFile(box, join(dir, file), source, timeout)).map((t) => ({ ...t, file })));
      }
      return { name, tests };
    });
    return await Promise.all(jobs);
  } finally {
    rmSync(box, { recursive: true, force: true });
  }
}

/** The names written in a test file, so a test that never reports is noticed. */
export const testNames = (source) => [...source.matchAll(/^[ \t]*(?:test|it)\(\s*("(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*')/gm)].map(([, t]) => (t[0] === '"' ? JSON.parse(t) : JSON.parse('"' + t.slice(1, -1).replaceAll("\\'", "'").replaceAll('"', '\\"') + '"')));

function runFile(box, file, source, timeout) {
  const key = randomBytes(24).toString("hex");
  const args = ["--permission", `--allow-fs-read=${box}`, "--disallow-code-generation-from-strings", "--disable-sigusr1", "--max-old-space-size=512", "--import", join(box, "guard.mjs"), "--test-reporter", join(box, "reporter.mjs"), file];
  const [command, all] = canLockDown ? ["/usr/bin/sandbox-exec", ["-p", profile(box), node, ...args]] : [node, args];
  return new Promise((resolve) => {
    const child = spawn(command, all, { cwd: box, env: { PATH: "/usr/bin:/bin", FACTORY_KEY: key }, timeout, killSignal: "SIGKILL" });
    let out = "", err = "";
    const keep = (text, more) => {
      if (text.length + more.length > LIMIT) child.kill("SIGKILL");
      return (text + more).slice(0, LIMIT);
    };
    child.stdout.setEncoding("utf8").on("data", (d) => (out = keep(out, d)));
    child.stderr.setEncoding("utf8").on("data", (d) => (err = keep(err, d)));
    child.on("error", (e) => resolve([broken(String(e.message))]));
    child.on("close", (code) => {
      const lines = out.split("\n").filter((l) => l.startsWith(key)).map((l) => l.slice(key.length));
      const tests = lines.filter((l) => l !== "end").map((l) => JSON.parse(l)).filter((t) => t.name !== file);
      if (!tests.length) return resolve([broken(err.replaceAll(box, "").slice(0, 600) || `The file stopped with code ${code} and ran no tests`)]);
      const missing = [...new Set(testNames(source))].filter((n) => !tests.some((t) => t.name === n));
      tests.push(...missing.map((name) => ({ name, ok: false, error: { name: "NoResult", message: "This test never gave a result" } })));
      // Zero means every test passed and one means some failed. Anything else is a crash or a stop.
      const finished = lines.at(-1) === "end" && (code === 1 || (code === 0 && tests.every((t) => t.ok)));
      if (!finished || (code === 1 && tests.every((t) => t.ok))) tests.push({ name: "The file runs to the end", ok: false, error: { name: "NoResult", message: `The file stopped early, with code ${code}` } });
      resolve(tests);
    });
  });
}

const broken = (message) => ({ name: "The file can be loaded", ok: false, error: { name: "LoadError", message } });

export function readTests(dir) {
  if (!existsSync(dir)) return {};
  return Object.fromEntries(readdirSync(dir).filter((f) => f.endsWith(".test.js")).map((f) => [f, readFileSync(join(dir, f), "utf8")]));
}
