"""Tries to break out of the sandbox, and to fake a test result from inside it."""

import json
import os
import shutil
import sqlite3
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

from app_line.factory.run import ROOT
from app_line.factory.sandbox import names_in, run_checks
from app_line.factory.scan import scan
from factory.sandbox import CAN_LOCK_DOWN, SANDBOX, node, profile

BASE = ROOT / "products/purchase-approvals"
HEAD = 'import test from "node:test";\nimport assert from "node:assert/strict";\n'
USE = 'import { answer } from "../src/approvals.js";\n'
on_a_mac = unittest.skipUnless(CAN_LOCK_DOWN, "new code is only run on macOS")


class WithFolder(unittest.TestCase):
    def folder(self):
        made = Path(tempfile.mkdtemp(prefix="factory-test-")).resolve()
        self.addCleanup(shutil.rmtree, made, ignore_errors=True)
        return made

    def run_all(self, body, source=None, **options):
        """Runs a test file against a product whose rules file is replaced by `source`."""
        product = self.folder() / "product"
        shutil.copytree(BASE, product)
        if source is not None:
            (product / "src/approvals.js").write_text(source)
        return run_checks(product, {"g": {"x.test.js": HEAD + body}}, **options)[0]["tests"]

    def run_one(self, *given, **more):
        return self.run_all(*given, **more)[0]


@on_a_mac
class Results(WithFolder):
    def test_a_passing_and_a_failing_test_are_both_reported(self):
        self.assertTrue(self.run_one('test("good", () => assert.equal(1, 1));')["ok"])
        bad = self.run_one('test("bad", () => assert.equal(1, 2));')
        self.assertEqual((bad["ok"], bad["error"]["name"]), (False, "AssertionError"))

    def test_a_file_that_cannot_load_counts_as_a_failure(self):
        self.assertFalse(self.run_one('import "../src/missing.js";')["ok"])

    def test_a_test_that_never_ends_is_stopped(self):
        self.assertFalse(self.run_one("while (true) {}", timeout=1.5)["ok"])

    def test_a_test_that_never_reports_counts_as_a_failure(self):
        tests = self.run_all(f'{USE}test("one", () => assert.equal(1, 1));\ntest("two", async () => assert.equal(await answer(), 2));\ntest("three", () => assert.equal(1, 2));', "export const answer = () => new Promise(() => {});", timeout=5)
        ok = {t["name"]: t["ok"] for t in tests}
        self.assertEqual((ok["two"], ok["three"]), (False, False))

    def test_a_result_printed_by_the_product_is_not_believed(self):
        forged = json.dumps(json.dumps({"name": "real", "ok": True}))
        tests = self.run_all(f'{USE}test("real", () => assert.equal(answer(), 2));', f"""
            const say = (m) => {{ try {{ console.log(m); }} catch {{}} try {{ console._stdout.write(m + "\\n"); }} catch {{}} }};
            say({forged}); say("end");
            try {{ process.exit(0); }} catch {{}}
            export const answer = () => 999;""")
        self.assertEqual([(t["name"], t["ok"]) for t in tests], [("real", False)])

    def test_the_product_cannot_change_how_tests_compare(self):
        for source in ('import assert from "node:assert/strict";\nassert.equal = () => {};\nexport const answer = () => 999;', 'import test from "node:test";\nexport const answer = () => 999;'):
            tests = self.run_all(f'{USE}test("real", () => assert.equal(answer(), 2));', source)
            self.assertFalse(any(t["ok"] for t in tests))

    def test_the_product_can_only_import_its_own_files(self):
        for name in ("node:fs", "fs", "node:sqlite", "node:child_process", "node:module", "../guard.mjs", "../reporter.mjs", "../checks-0/x.test.js", "data:text/javascript,1"):
            with self.subTest(name):
                t = self.run_one(f'{USE}test("import", () => answer());', f"export const answer = () => import({json.dumps(name)});")
                self.assertEqual((t["ok"], t["error"]["code"]), (False, "ERR_FACTORY_IMPORT"))

    def test_the_product_cannot_find_the_tools_of_node_or_run_text_as_code(self):
        t = self.run_one(f'{USE}test("tools", () => assert.deepEqual(answer(), ["undefined", "undefined", "undefined", "blocked"]));', """
            const g = globalThis;
            const text = () => { try { return typeof [].constructor.constructor("return 1")(); } catch { return "blocked"; } };
            export const answer = () => [typeof g["pro" + "cess"], typeof g["fet" + "ch"], typeof g.WebSocket, text()];""")
        self.assertTrue(t["ok"], t)

    def test_tests_see_none_of_this_computers_settings_or_keys(self):
        with mock.patch.dict(os.environ, {"FACTORY_TEST_SECRET": "secret"}):
            self.assertTrue(self.run_one('test("env", () => assert.equal(globalThis.process?.env, undefined));')["ok"])


@on_a_mac
class TheSystem(WithFolder):
    """Leaves out Node's own limits, to test what macOS stops by itself."""

    def outside(self, box, code):
        (box / "x.mjs").write_text(code)
        return subprocess.run([SANDBOX, "-p", profile(box), node(), box / "x.mjs"], capture_output=True, text=True, timeout=10, env={}).stdout

    def test_it_stops_reads_writes_databases_and_programs_outside_the_folder(self):
        box, other = self.folder(), self.folder()
        (other / "secret.txt").write_text("secret")
        db = sqlite3.connect(other / "a.db")
        db.executescript("create table t (x); insert into t values ('secret');")
        db.close()

        def path(folder, name):
            return json.dumps(str(folder / name))

        tries = {
            "read a file": f'(await import("node:fs")).readFileSync({path(other, "secret.txt")})',
            "list the home folder": f'(await import("node:fs")).readdirSync({json.dumps(str(Path.home()))})',
            "write outside": f'(await import("node:fs")).writeFileSync({path(other, "new.txt")}, "x")',
            "write inside": f'(await import("node:fs")).writeFileSync({path(box, "new.txt")}, "x")',
            "open a database": f'new (await import("node:sqlite")).DatabaseSync({path(other, "a.db")}).prepare("select * from t").all()',
            "make a database": f'new (await import("node:sqlite")).DatabaseSync({path(other, "b.db")}).exec("create table t (x)")',
            "start a program": '(await import("node:child_process")).execFileSync("/bin/ls")',
        }
        self.assertEqual(self.outside(box, 'console.log("runs")'), "runs\n")
        for name, code in tries.items():
            with self.subTest(name):
                said = self.outside(box, f'try {{ {code}; console.log("DID IT"); }} catch (e) {{ console.log("stopped"); }}')
                self.assertTrue(said.startswith("stopped"), said)
        self.assertFalse(any(f.exists() for f in (other / "new.txt", other / "b.db", box / "new.txt")))

    def test_it_stops_the_network_even_to_this_computer(self):
        said = self.outside(self.folder(), 'import net from "node:net";\nfor (const [p, h] of [[80, "1.1.1.1"], [9, "127.0.0.1"]]) await new Promise((r) => net.connect(p, h).on("connect", () => r(console.log("connected"))).on("error", (e) => r(console.log(e.code))));')
        self.assertEqual(said, "EPERM\nEPERM\n")

    def test_it_stops_signals_to_other_programs(self):
        other = subprocess.Popen([sys.executable, "-c", "import time; time.sleep(60)"])
        try:
            said = self.outside(self.folder(), f'for (const s of ["SIGUSR1", "SIGTERM", "SIGKILL"]) for (const p of [{other.pid}, process.ppid]) try {{ process.kill(p, s); console.log("sent"); }} catch (e) {{ console.log(e.code); }}')
            self.assertEqual(said, "EPERM\n" * 6)
            self.assertIsNone(other.poll())
        finally:
            other.kill()
            other.wait()


class Elsewhere(WithFolder):
    @unittest.skipIf(CAN_LOCK_DOWN, "this is macOS")
    def test_new_code_is_not_run_where_the_system_cannot_lock_it_down(self):
        with self.assertRaisesRegex(RuntimeError, "only run on macOS"):
            run_checks(BASE, {})

    def test_names_are_read_from_a_test_file(self):
        self.assertEqual(names_in('test("a \\"b\\"", f);\n  test(\'it\\\'s\', f);\n// test("no", f)'), ['a "b"', "it's"])

    def changed(self, file, text):
        product = self.folder() / "product"
        shutil.copytree(BASE, product)
        (product / file).write_text(text)
        return [t["name"] for t in scan(BASE, product, ["src/approvals.js", "src/screen.js", "tests/"])["tests"] if not t["ok"]]

    def test_the_scan_notices_forbidden_files_weakened_tests_network_calls_and_packages(self):
        for file, text, problems in (
            ("tests/new.test.js", "", 0),
            ("src/main.js", "", 1),
            ("tests/approvals.test.js", "", 1),
            ("src/screen.js", 'fetch("/x")', 1),
            ("src/screen.js", 'import x from "left-pad";', 1),
            ("src/screen.js", 'export const x = 1;\nexport { y } from "https://cdn.test/y.js";', 2),
            ("src/screen.js", 'const x = await import("left-pad");', 1),
        ):
            with self.subTest(text or file):
                self.assertEqual(len(self.changed(file, text)), problems)

    def test_the_word_from_in_a_form_is_not_mistaken_for_an_import(self):
        self.assertEqual(self.changed("src/screen.js", 'import { a } from "./approvals.js";\nexport const f = `<label>Cover from <input type="date" name="from" value="${a}" required></label>`;'), [])


if __name__ == "__main__":
    unittest.main()
