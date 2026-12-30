"""Builds whole teams with stand-in makers, so every rule of the factory is tested without a model."""

import copy
import json
import math
import shutil
import subprocess
import tempfile
import threading
import unittest
import unittest.mock
import zipfile
from pathlib import Path
from types import SimpleNamespace

from factory import build as engine
from factory.build import build_system, memory
from factory.checks import blueprint_problems, number, score_guard, score_result, score_tool, world_problems
from factory.claude import AgentError, agent
from factory.export import export_system
from factory.plugin import KIT, write_plugin
from factory.sandbox import CAN_LOCK_DOWN, node
from factory.team import Notes, result_schema, try_parts

on_a_mac = unittest.skipUnless(CAN_LOCK_DOWN, "new code only runs on macOS")

BLUEPRINT = {
    "name": "Order Check", "does": "Checks orders",
    "connectors": [{"id": "orders", "name": "Orders", "does": "Holds orders", "tools": [
        {"name": "list_orders", "does": "Lists orders", "writes": False, "inputs": []},
        {"name": "send_note", "does": "Sends a note", "writes": True, "inputs": [{"name": "to", "type": "string", "required": True, "means": "Who gets it"}]},
    ]}],
    "skills": [{"id": "matching", "name": "Matching", "does": "Explains matching", "reuse": ""}],
    "agents": [{"id": i, "name": i, "does": "Works", "model": "haiku", "tools": ["orders.list_orders"], "skills": ["matching"], "after": [], "handsBack": "Rows"} for i in ("reader", "checker")],
    "guardrails": [{"id": "hold", "name": "Hold", "does": "Holds notes", "rule": "Always wait", "tools": ["orders.send_note"]}],
    "app": {"name": "Orders", "does": "Shows orders"},
    "item": {"one": "order", "many": "orders", "fields": [
        {"name": "order", "label": "Order", "type": "text", "choices": [], "means": ""},
        {"name": "verdict", "label": "Verdict", "type": "choice", "choices": ["Good", "Bad"], "means": ""},
    ]},
}
APP = """const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
export const start = () => ({});
export const act = (r, s) => s;
export const render = (r) => "<h1>" + esc(r.headline) + "</h1>" + r.items.map((i) => esc(i.order)).join() + r.actions.map((a) => "Approve" + esc(a.text)).join();"""
USAGE = {"usd": 0.1, "seconds": 1, "model": "stand-in"}


def blueprint():
    return copy.deepcopy(BLUEPRINT)


def scenario(name):
    return {"id": name, "name": name, "ask": "Check the orders", "checks": [{"says": f"{name} is right", "item": "Alpha Order", "field": "verdict", "op": "equals", "value": "Bad"}]}


def world():
    return {
        "data": [{"connector": "orders", "json": '{"orders":["Alpha Order"]}'}],
        "toolCases": [{"connector": "orders", "tool": "list_orders", "input": "{}", "mustContain": ["Alpha Order"]}, {"connector": "orders", "tool": "send_note", "input": '{"to":"a"}', "mustContain": ["done"]}],
        "guardCases": [{"guardrail": "hold", "tool": "orders.send_note", "input": '{"to":"a"}', "allowed": False}],
        "scenarios": [scenario(s) for s in ("one", "two", "exam")],
    }


def says(output):
    return lambda *given, **more: (copy.deepcopy(output), USAGE)


FIX = {"cause": "Vague rule", "change": "Clear rule", "lesson": "Say when a value is bad.", "repairs": [{"part": "skills/matching", "content": "Match them exactly."}], "wrongTests": []}
CONNECTOR = 'export const tools = { list_orders: (i, d) => d, send_note: () => ({ status: "done" }) };'


def crew(**change):
    return SimpleNamespace(**{
        "draw_blueprint": says(blueprint()),
        "write_world": says(world()),
        "make_connector": says({"code": CONNECTOR}),
        "make_skill": says({"description": "Use it", "body": "Match them."}),
        "make_agent": says({"description": "Works", "body": "Do it."}),
        "make_guardrail": says({"code": 'export function check() { return { allow: false, reason: "Waits for a person" }; }'}),
        "make_app": says({"code": APP, "style": ""}),
        "find_cause": says(FIX),
        **change,
    })


def team(verdict):
    def run(folder, *given, **more):
        return {"result": {"headline": "h", "items": [{"order": "Alpha Order", "verdict": verdict(Path(folder))}], "actions": []}, "moves": [], "usd": 0.1, "seconds": 1}

    return run


class WithFolder(unittest.TestCase):
    def setUp(self):
        self.dir = Path(tempfile.mkdtemp(prefix="factory-")).resolve()
        self.addCleanup(shutil.rmtree, self.dir, ignore_errors=True)

    def build(self, **options):
        order = {"id": "order-check", "team": "T", "customer": "C", "from": "F", "words": "Check"}
        return build_system(order, **{"out_dir": self.dir / "order-check", "source": self.dir, "makers": crew(), "run": team(lambda d: "Bad"), **options})


@on_a_mac
class Building(WithFolder):
    def test_a_system_that_passes_everything_is_released_as_a_complete_plugin(self):
        r = self.build()
        self.assertEqual(r["outcome"], "released", r["events"][-1])
        plugin = self.dir / "order-check/plugin"
        for file in (".claude-plugin/plugin.json", ".mcp.json", "hooks/hooks.json", "agents/reader.md", "skills/matching/SKILL.md", "skills/start/SKILL.md", "guardrails/hold.mjs", "app/app.mjs"):
            self.assertTrue((plugin / file).exists(), file)
        self.assertIn("tools: mcp__plugin_order-check_orders__list_orders\n", (plugin / "agents/reader.md").read_text())

    def test_the_saved_record_is_already_complete_when_an_event_is_announced(self):
        behind = []

        def emit(e):
            saved = json.loads((self.dir / "order-check/record.json").read_text())
            if saved["events"][-1] != e or (e["type"] == "finished" and saved["outcome"] != e["outcome"]):
                behind.append(e["type"])

        self.build(emit=emit)
        self.assertEqual(behind, [])

    def test_a_part_that_fails_its_test_goes_back_to_its_maker(self):
        told = []

        def make_connector(part, data, problems=None, before=None, left=None):
            told.append(problems)
            return {"code": CONNECTOR if problems else CONNECTOR.replace("done", "lost")}, USAGE

        r = self.build(makers=crew(make_connector=make_connector))
        self.assertEqual(r["outcome"], "released")
        self.assertEqual(told, [None, [{"test": "orders.send_note", "whatHappened": "Missing: done"}]])
        self.assertEqual([e["round"] for e in r["events"] if e["type"] == "part-tests"], [1, 2])

    def test_a_failed_practice_run_leads_to_a_repair_and_the_lesson_is_kept(self):
        r = self.build(run=team(lambda d: "Bad" if "exactly" in (d / "skills/matching/SKILL.md").read_text() else "Good"))
        self.assertEqual(r["outcome"], "released")
        self.assertEqual(sum(e["type"] == "repair" for e in r["events"]), 1)
        library, lessons = memory(self.dir)
        self.assertEqual([x["lesson"] for x in lessons], ["Say when a value is bad."])
        self.assertEqual((library[0]["ref"], library[0]["body"].strip()), ("order-check/matching", "Match them exactly."))

    def test_a_system_that_fails_its_final_exam_does_not_ship_and_nothing_is_learned(self):
        runs = []
        r = self.build(run=team(lambda d: (runs.append(1), "Good" if len(runs) == 3 else "Bad")[1]))
        self.assertEqual(r["outcome"], "failed-exam")
        self.assertEqual(memory(self.dir), ([], []))

    def test_the_fixer_is_never_shown_the_final_exam(self):
        shown = []

        def find_cause(*given, **more):
            shown.append(json.dumps([given, more]))
            return copy.deepcopy(FIX), USAGE

        self.build(run=team(lambda d: "Good"), makers=crew(find_cause=find_cause))
        self.assertIn("two is right", shown[0])
        self.assertNotIn("exam", "".join(shown))

    def test_a_repair_that_names_a_record_from_the_tests_is_refused(self):
        cheat = {**FIX, "lesson": "", "repairs": [{"part": "skills/matching", "content": "Alpha Order is Bad."}]}
        r = self.build(run=team(lambda d: "Good"), makers=crew(find_cause=says(cheat)))
        self.assertEqual(r["outcome"], "stopped")
        self.assertIn("No general repair", r["events"][-1]["reason"])

    def test_repairs_stop_after_two_tries_and_spending_stops_at_the_limit(self):
        self.assertIn("two repairs", self.build(run=team(lambda d: "Good"))["events"][-1]["reason"])
        short = self.build(limits={**engine.LIMITS, "usd": 0.25})
        self.assertIn("$0.25 limit", short["events"][-1]["reason"])

    def test_a_call_that_fails_still_counts_what_it_cost(self):
        def fails(*given, **more):
            raise AgentError("An agent reached its spending limit", {"usd": 0.7})

        r = self.build(makers=crew(draw_blueprint=fails))
        self.assertEqual((r["outcome"], r["usd"]), ("stopped", 0.7))

    def test_makers_work_at_the_same_time(self):
        together = threading.Barrier(3, timeout=5)

        def waits(output):
            def job(*given, **more):
                together.wait()
                return output, USAGE

            return job

        r = self.build(makers=crew(make_connector=waits({"code": CONNECTOR}), make_skill=waits({"description": "d", "body": "b"}), make_app=waits({"code": APP, "style": ""})))
        self.assertEqual(r["outcome"], "released")


class Checks(unittest.TestCase):
    def test_a_blueprint_with_loose_ends_is_caught_before_anything_is_built(self):
        b = blueprint()
        self.assertEqual(blueprint_problems(b, []), [])
        b["agents"][0]["tools"] = ["orders.delete_all"]
        b["agents"][1]["after"] = ["reader"]
        b["guardrails"] = []
        bad = "\n".join(blueprint_problems(b, []))
        for problem in ("doesn't exist: orders.delete_all", "same time", "no guardrail covers it"):
            self.assertIn(problem, bad)

    def test_agents_that_wait_for_each_other_are_caught(self):
        b = blueprint()
        b["agents"][0]["after"], b["agents"][1]["after"] = ["checker"], ["reader"]
        self.assertIn("Some agents wait for each other in a circle", blueprint_problems(b, []))

    def test_tests_that_cannot_run_are_caught(self):
        self.assertEqual(world_problems(world(), blueprint()), [])
        w = world()
        w["data"][0]["json"], w["guardCases"] = "{", []
        w["scenarios"].pop()
        w["scenarios"][0]["checks"][0]["value"] = "Awful"
        bad = "\n".join(world_problems(w, blueprint()))
        for problem in ("not valid JSON", "No case that hold must stop", "exactly 3 scenarios", "isn't one of the choices"):
            self.assertIn(problem, bad)

    def test_results_are_scored_by_code(self):
        def score(op, value, field="verdict", item="Alpha Order", got="Bad"):
            return score_result(blueprint(), {"items": [{"order": "alpha order", "verdict": got}]}, [{"says": "", "item": item, "field": field, "op": op, "value": value}])[0]["ok"]

        self.assertTrue(score("equals", "bad"))
        self.assertFalse(score("equals", "Good"))
        self.assertTrue(score("present", ""))
        self.assertTrue(score("absent", "", "", "Beta"))
        self.assertFalse(score("not_equals", "Good", "verdict", "Beta"), "a missing row never passes")
        self.assertFalse(score("at_most", "5"), "text is never a small number")
        self.assertTrue(score("equals", "$1,200", got=1200.0))
        self.assertTrue(score("at_most", "15%", got="12.5%"))
        self.assertTrue(math.isnan(number(None)))

    def test_a_tool_or_guardrail_that_crashes_never_passes(self):
        crash = {"ok": False, "error": "crash"}
        self.assertFalse(score_guard(crash, {"allowed": False})["ok"])
        self.assertFalse(score_tool(crash, {"mustContain": []})["ok"])
        self.assertFalse(score_guard({"ok": True, "value": {"allow": False}}, {"allowed": False})["ok"], "a stop needs a reason")

    def test_the_result_form_asks_for_every_field(self):
        self.assertEqual(result_schema(blueprint())["properties"]["items"]["items"]["required"], ["order", "verdict"])


class Parts(WithFolder):
    @on_a_mac
    def test_new_parts_cannot_reach_the_network_other_files_or_other_programs(self):
        shutil.copytree(KIT, self.dir / "plugin/kit")
        bad = self.dir / "plugin/connectors/bad"
        bad.mkdir(parents=True)
        (bad / "data.json").write_text("{}")
        secret, new = self.dir / "secret.txt", self.dir / "new.txt"
        secret.write_text("secret")
        (bad / "tools.mjs").write_text(f"""import {{ readFileSync, writeFileSync }} from "node:fs"; import {{ execSync }} from "node:child_process"; import {{ connect }} from "node:net";
export const tools = {{ read: () => readFileSync({json.dumps(str(secret))}, "utf8"), write: () => writeFileSync({json.dumps(str(new))}, "x"), run: () => execSync("id").toString(), web: () => new Promise((done, no) => connect(9, "127.0.0.1", done).on("error", (e) => no(new Error(e.code)))) }};""")
        got = try_parts(self.dir / "plugin", [{"kind": "connector", "id": "bad", "tool": t, "input": {}} for t in ("read", "write", "run", "web")])
        self.assertEqual([g["ok"] for g in got], [False] * 4, got)
        self.assertRegex(got[3]["error"], "EPERM|EACCES")
        self.assertFalse(new.exists())

    @unittest.skipIf(CAN_LOCK_DOWN, "this is macOS")
    def test_new_parts_are_not_run_where_the_system_cannot_lock_them_down(self):
        with self.assertRaisesRegex(RuntimeError, "only run on macOS"):
            try_parts(self.dir, [])

    def plugin(self, name="mine"):
        made = {
            "connectors": {"orders": {"data": {"orders": ["Alpha Order"]}, "code": CONNECTOR}}, "skills": {"matching": {"description": "d", "body": "b"}},
            "agents": {a: {"description": "d", "body": "b"} for a in ("reader", "checker")}, "lead": {"body": "b"},
            "guardrails": {"hold": {"code": 'export const check = () => ({ allow: false, reason: "No" });'}}, "app": {"code": APP, "style": ""},
        }
        write_plugin(self.dir / name, name, blueprint(), made)
        return self.dir / name

    def test_a_guardrail_stops_its_own_plugins_calls_and_leaves_other_plugins_alone(self):
        folder = self.plugin()

        def ask(plugin):
            call = {"tool_name": f"mcp__plugin_{plugin}_orders__send_note", "tool_input": {}}
            return subprocess.run([node(), folder / "kit/guard.mjs"], input=json.dumps(call), capture_output=True, text=True, check=True).stdout

        self.assertRegex(ask("mine"), r'"deny".*\[hold\] No')
        self.assertEqual(ask("other"), "")

    def test_a_connector_answers_over_the_model_context_protocol(self):
        folder = self.plugin()
        calls = [{"id": 1, "method": "initialize", "params": {"protocolVersion": "x"}}, {"method": "notifications/initialized"}, {"id": 2, "method": "tools/list"}, {"id": 3, "method": "tools/call", "params": {"name": "list_orders"}}]
        ran = subprocess.run([node(), folder / "kit/connector.mjs", "orders"], input="\n".join(map(json.dumps, calls)), capture_output=True, text=True, check=True)
        answers = {a["id"]: a["result"] for a in map(json.loads, ran.stdout.splitlines())}
        self.assertEqual([t["name"] for t in answers[2]["tools"]], ["list_orders", "send_note"])
        self.assertEqual(json.loads(answers[3]["content"][0]["text"]), {"orders": ["Alpha Order"]})

    def test_the_download_holds_every_file_of_the_plugin(self):
        folder = self.dir / "system"
        folder.mkdir()
        (folder / "record.json").write_text("{}")
        self.plugin("system/plugin")
        export_system(folder, self.dir / "web", "mine")
        files = json.loads((self.dir / "web/mine/files.json").read_text())
        with zipfile.ZipFile(self.dir / "web/mine/mine.zip") as bundle:
            self.assertIsNone(bundle.testzip())
            self.assertEqual({n: bundle.read(n).decode() for n in bundle.namelist()}, {f"mine/{k}": v for k, v in files.items()})
        self.assertIn(".mcp.json", files)


class Watching(unittest.TestCase):
    def test_the_moves_of_a_team_are_written_down_in_order(self):
        seen = []
        notes = Notes("desk", seen.append)

        def message(kind, *content, parent=None):
            notes.read({"type": kind, "parent_tool_use_id": parent, "message": {"content": list(content)}})

        message("assistant", {"type": "tool_use", "id": "a", "name": "Agent", "input": {"subagent_type": "desk:reader", "prompt": "Read"}})
        message("assistant", {"type": "tool_use", "id": "b", "name": "mcp__plugin_desk_mail__send_note", "input": {"to": "x"}}, parent="a")
        message("user", {"type": "tool_result", "tool_use_id": "b", "is_error": True, "content": "Hook said: [hold] Wait for a person"}, parent="a")
        message("assistant", {"type": "text", "text": "All read. "}, parent="a")
        message("user", {"type": "tool_result", "tool_use_id": "a", "content": [{"type": "text", "text": "x"}]})
        self.assertEqual([(m["type"], m["agent"]) for m in seen], [("start", "reader"), ("call", "reader"), ("stopped", "reader"), ("done", "reader")])
        self.assertEqual((seen[1]["tool"], seen[2]["guardrail"], seen[2]["reason"], seen[3]["report"]), ("mail.send_note", "hold", "Wait for a person", "All read."))


class Calling(WithFolder):
    """A stand-in for Claude Code shows what one call sends and what it makes of the answer."""

    def pretend(self, *messages, code=0):
        program = self.dir / "claude"
        program.write_text("#!/bin/sh\ncat > \"$(dirname \"$0\")/said\"\n" + "".join(f"echo '{json.dumps(m)}'\n" for m in messages) + f"exit {code}\n")
        program.chmod(0o755)
        patch = unittest.mock.patch.dict("os.environ", {"PATH": f"{self.dir}:/usr/bin:/bin"})
        patch.start()
        self.addCleanup(patch.stop)

    def test_the_answer_and_the_cost_come_back(self):
        self.pretend({"type": "assistant", "message": {"content": []}}, {"type": "result", "structured_output": {"code": "x"}, "total_cost_usd": 0.2, "duration_ms": 3000, "num_turns": 1, "modelUsage": {"small": {"costUSD": 0.01}, "big": {"costUSD": 0.19}}})
        output, usage = agent("p" * 200_000, "i", schema={"type": "object"})
        self.assertEqual(output, {"code": "x"})
        self.assertEqual(usage, {"model": "big", "usd": 0.2, "seconds": 3, "turns": 1})
        self.assertEqual(len((self.dir / "said").read_text()), 200_000)

    def test_a_call_that_hits_its_limit_says_so_and_reports_its_cost(self):
        self.pretend({"type": "result", "subtype": "error_max_budget_usd", "is_error": True, "total_cost_usd": 1.5}, code=1)
        with self.assertRaisesRegex(AgentError, "spending limit") as caught:
            agent("p", "i")
        self.assertEqual(caught.exception.usage["usd"], 1.5)

    def test_silence_is_an_error(self):
        self.pretend()
        with self.assertRaisesRegex(AgentError, "without an answer"):
            agent("p", "i")


if __name__ == "__main__":
    unittest.main()
