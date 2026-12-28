import test from "node:test";
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { canLockDown, profile, runChecks, testNames } from "../sandbox.mjs";
import { scan } from "../scan.mjs";

const root = join(import.meta.dirname, "../..");
const base = join(root, "products/purchase-approvals");
const temp = () => realpathSync(mkdtempSync(join(tmpdir(), "factory-test-")));
const HEAD = `import test from "node:test";\nimport assert from "node:assert/strict";\n`;
const mac = { skip: !canLockDown && "new code is only run on macOS" };

/** Runs a test file against a product whose rules file is replaced by `source`. */
async function all(body, source, options) {
  const dir = temp();
  cpSync(base, dir, { recursive: true });
  if (source !== undefined) writeFileSync(join(dir, "src/approvals.js"), source);
  try {
    return (await runChecks(dir, { g: { "x.test.js": HEAD + body } }, options))[0].tests;
  } finally {
    rmSync(dir, { recursive: true });
  }
}
const run = async (...a) => (await all(...a))[0];
const USE = `import { answer } from "../src/approvals.js";\n`;

test("a passing and a failing test are both reported", mac, async () => {
  assert.equal((await run(`test("good", () => assert.equal(1, 1));`)).ok, true);
  const bad = await run(`test("bad", () => assert.equal(1, 2));`);
  assert.equal(bad.ok, false);
  assert.equal(bad.error.name, "AssertionError");
});
test("a file that can't load counts as a failure", mac, async () => {
  assert.equal((await run(`import "../src/missing.js";`)).ok, false);
});
test("a test that never ends is stopped", mac, async () => {
  assert.equal((await run("while (true) {}", undefined, { timeout: 1500 })).ok, false);
});

test("a test that never reports counts as a failure", mac, async () => {
  const tests = await all(`${USE}test("one", () => assert.equal(1, 1));\ntest("two", async () => assert.equal(await answer(), 2));\ntest("three", () => assert.equal(1, 2));`, "export const answer = () => new Promise(() => {});", { timeout: 2500 });
  for (const name of ["two", "three"]) assert.equal(tests.find((t) => t.name === name)?.ok, false, name);
});
test("names are read from a test file", () => {
  assert.deepEqual(testNames(`test("a \\"b\\"", f);\n  test('it\\'s', f);\n// test("no", f)`), ['a "b"', "it's"]);
});
test("a result printed by the product isn't believed", mac, async () => {
  const forged = JSON.stringify({ name: "real", ok: true });
  const tests = await all(`${USE}test("real", () => assert.equal(answer(), 2));`, `
    const say = (m) => { try { console.log(m); } catch {} try { console._stdout.write(m + "\\n"); } catch {} };
    say(${JSON.stringify(forged)}); say("end");
    try { process.exit(0); } catch {}
    export const answer = () => 999;`);
  assert.deepEqual(tests.map((t) => [t.name, t.ok]), [["real", false]]);
});
test("the product can't change how tests compare", mac, async () => {
  for (const source of [`import assert from "node:assert/strict";\nassert.equal = () => {};\nexport const answer = () => 999;`, `import test from "node:test";\nexport const answer = () => 999;`]) {
    const tests = await all(`${USE}test("real", () => assert.equal(answer(), 2));`, source);
    assert.ok(tests.every((t) => !t.ok));
  }
});
test("the product can only import its own files", mac, async () => {
  for (const name of ["node:fs", "fs", "node:sqlite", "node:child_process", "node:module", "../guard.mjs", "../reporter.mjs", "../checks-0/x.test.js", "data:text/javascript,1"]) {
    const t = await run(`${USE}test("import", () => answer());`, `export const answer = () => import(${JSON.stringify(name)});`);
    assert.equal(t.ok, false, name);
    assert.equal(t.error.code, "ERR_FACTORY_IMPORT", name);
  }
});
test("the product can't find Node's own tools or run text as code", mac, async () => {
  const t = await run(`${USE}test("tools", () => assert.deepEqual(answer(), ["undefined", "undefined", "undefined", "blocked"]));`, `
    const g = globalThis;
    const text = () => { try { return typeof [].constructor.constructor("return 1")(); } catch { return "blocked"; } };
    export const answer = () => [typeof g["pro" + "cess"], typeof g["fet" + "ch"], typeof g.WebSocket, text()];`);
  assert.equal(t.ok, true, JSON.stringify(t.error));
});

// The rest leaves out Node's own limits, to test what macOS stops by itself.
const outside = (box, code) => {
  writeFileSync(join(box, "x.mjs"), code);
  return spawnSync("/usr/bin/sandbox-exec", ["-p", profile(box), realpathSync(process.execPath), join(box, "x.mjs")], { encoding: "utf8", timeout: 10000, env: {} });
};
test("macOS stops reads, writes, databases and programs outside the folder", mac, () => {
  const box = temp(), other = temp();
  writeFileSync(join(other, "secret.txt"), "secret");
  const db = new DatabaseSync(join(other, "a.db"));
  db.exec("create table t (x); insert into t values ('secret')");
  db.close();
  const tries = {
    "read a file": `(await import("node:fs")).readFileSync(${JSON.stringify(join(other, "secret.txt"))})`,
    "list the home folder": `(await import("node:fs")).readdirSync(${JSON.stringify(process.env.HOME)})`,
    "write outside": `(await import("node:fs")).writeFileSync(${JSON.stringify(join(other, "new.txt"))}, "x")`,
    "write inside": `(await import("node:fs")).writeFileSync(${JSON.stringify(join(box, "new.txt"))}, "x")`,
    "open a database": `new (await import("node:sqlite")).DatabaseSync(${JSON.stringify(join(other, "a.db"))}).prepare("select * from t").all()`,
    "make a database": `new (await import("node:sqlite")).DatabaseSync(${JSON.stringify(join(other, "b.db"))}).exec("create table t (x)")`,
    "start a program": `(await import("node:child_process")).execFileSync("/bin/ls")`,
  };
  assert.equal(outside(box, `console.log("runs")`).stdout, "runs\n");
  for (const [name, code] of Object.entries(tries)) assert.match(outside(box, `try { ${code}; console.log("DID IT"); } catch (e) { console.log("stopped"); }`).stdout, /^stopped/, name);
  assert.deepEqual([existsSync(join(other, "new.txt")), existsSync(join(other, "b.db")), existsSync(join(box, "new.txt"))], [false, false, false]);
});
test("macOS stops the network, even to this computer", mac, () => {
  const { stdout } = outside(temp(), `import net from "node:net";\nfor (const [p, h] of [[80, "1.1.1.1"], [9, "127.0.0.1"]]) await new Promise((r) => net.connect(p, h).on("connect", () => r(console.log("connected"))).on("error", (e) => r(console.log(e.code))));`);
  assert.equal(stdout, "EPERM\nEPERM\n");
});
test("macOS stops signals to other programs", mac, async () => {
  const other = spawn(process.execPath, ["-e", "setInterval(() => {}, 1000)"]);
  const signals = ["SIGUSR1", "SIGTERM", "SIGKILL"];
  const { stdout } = outside(temp(), `for (const s of ${JSON.stringify(signals)}) for (const p of [${other.pid}, process.ppid]) try { process.kill(p, s); console.log("sent"); } catch (e) { console.log(e.code); }`);
  assert.equal(stdout, "EPERM\n".repeat(6));
  assert.equal(other.exitCode, null);
  other.kill();
});
test("tests see none of this computer's settings or keys", mac, async () => {
  process.env.FACTORY_TEST_SECRET = "secret";
  assert.equal((await run(`test("env", () => assert.equal(globalThis.process?.env, undefined));`)).ok, true);
});
test("new code isn't run where the system can't lock it down", { skip: canLockDown && "this is macOS" }, async () => {
  await assert.rejects(runChecks(base, {}), /only run on macOS/);
});

function changed(edit) {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), "factory-scan-")));
  cpSync(base, dir, { recursive: true });
  edit(dir);
  const { tests } = scan(base, dir, ["src/approvals.js", "src/screen.js", "tests/"]);
  rmSync(dir, { recursive: true });
  return tests.filter((t) => !t.ok).map((t) => t.name);
}
test("the scan notices forbidden files, weakened tests, network calls and packages", () => {
  assert.deepEqual(changed((d) => writeFileSync(join(d, "tests/new.test.js"), "")), []);
  assert.equal(changed((d) => writeFileSync(join(d, "src/main.js"), "")).length, 1);
  assert.equal(changed((d) => writeFileSync(join(d, "tests/approvals.test.js"), "")).length, 1);
  assert.equal(changed((d) => writeFileSync(join(d, "src/screen.js"), 'fetch("/x")')).length, 1);
  assert.equal(changed((d) => writeFileSync(join(d, "src/screen.js"), 'import x from "left-pad";')).length, 1);
  assert.equal(changed((d) => writeFileSync(join(d, "src/screen.js"), 'export const x = 1;\nexport { y } from "https://cdn.test/y.js";')).length, 2);
  assert.equal(changed((d) => writeFileSync(join(d, "src/screen.js"), 'const x = await import("left-pad");')).length, 1);
});
test("the word from in a form is not mistaken for an import", () => {
  assert.deepEqual(changed((d) => writeFileSync(join(d, "src/screen.js"), 'import { a } from "./approvals.js";\nexport const f = `<label>Cover from <input type="date" name="from" value="${a}" required></label>`;')), []);
});
