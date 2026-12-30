"""Runs the first version's whole line with stand-in agents, so the order and the decisions are tested without a model."""

import itertools
import shutil
import tempfile
import unittest
from pathlib import Path

from app_line.factory.run import ROOT, run_request
from factory.sandbox import CAN_LOCK_DOWN

BASE = "products/purchase-approvals"


def spec(rule):
    return {
        "product": "Purchase approvals", "title": "t", "problem": "p", "rules": [{"id": "R1", "rule": rule}], "screens": [], "leftOut": ["Email"], "interface": {},
        "decisions": [{"question": "How many?", "options": ["One", "Two"], "recommended": "One", "why": ""}],
    }


def a_test(name, value):
    return f'import test from "node:test";\nimport assert from "node:assert/strict";\nimport {{ ANSWER }} from "../src/approvals.js";\ntest("{name}", () => assert.equal(ANSWER, {value}));\n'


def problem(name, value, severity="critical"):
    return {"severity": severity, "title": name, "whatGoesWrong": "w", "proof": a_test(name, value)}


def usage(usd=0.01):
    return {"usd": usd, "model": "stand-in", "seconds": 0, "turns": 1}


class StandIns:
    """`answers` is what the builder writes on each attempt. The hidden tests want 2."""

    def __init__(self, answers=(2,), verdict="build", problems=((),), fault="build", rule_tests=(2,), build_cost=0.01, source=None):
        self.log, self.left = [], []
        self.verdict, self.build_cost, self.source = verdict, build_cost, source
        self.answers, self.problems, self.faults, self.rule_tests = (itertools.chain(x[:-1], itertools.repeat(x[-1])) for x in (answers, problems, fault if isinstance(fault, tuple) else (fault,), rule_tests))

    def check_request(self, r, **o):
        return {"verdict": self.verdict, "need": "n", "reason": "r", "saferOption": "s", "reply": ""}, usage()

    def write_spec(self, r, answers=None, changes=None, **o):
        self.log.append(("spec", answers))
        return spec("Two" if answers else "Changed" if changes else "One"), usage()

    def write_rule_tests(self, s, **o):
        wanted = next(self.rule_tests)
        return {"file": wanted if isinstance(wanted, str) else a_test("[R1] the rule holds", wanted)}, usage()

    def write_customer_tests(self, r, s, **o):
        return {"file": a_test("[Customer] it helps", 2)}, usage()

    def build(self, r, s, cwd, feedback, left, **o):
        self.log.append(("build", feedback))
        self.left.append(left)
        value = next(self.answers)
        code = (ROOT / BASE / "src/approvals.js").read_text("utf-8")
        (cwd / "src/approvals.js").write_text(self.source or f"{code}export const ANSWER = {value};\n", "utf-8")
        (cwd / "tests/new.test.js").write_text(a_test("mine", value), "utf-8")
        return "done", usage(self.build_cost)

    def settle(self, r, s, failed, **o):
        fault = next(self.faults)
        return {"rulings": [{"check": f["name"], "fault": fault, "why": "w", "newRule": "R1" if fault == "rule" else ""} for f in failed]}, usage()

    def review_build(self, r, s, **o):
        return {"summary": "s", "problems": list(next(self.problems))}, usage()

    def write_launch(self, r, record, **o):
        return {"message": {"subject": "", "body": ""}, "sales": {"headline": "", "points": [], "question": "", "answer": ""}, "claims": [{"claim": "x", "rules": ["R1"], "leftOut": []}]}, usage()


@unittest.skipUnless(CAN_LOCK_DOWN, "building only runs on macOS")
class WholeLine(unittest.TestCase):
    def go(self, agents, choose=None, **options):
        self.out = Path(tempfile.mkdtemp(prefix="line-")).resolve()
        self.addCleanup(shutil.rmtree, self.out, ignore_errors=True)
        # Each job gets its own workbench, so tests can run side by side.
        name = f"test-{self.out.name}"
        self.addCleanup(shutil.rmtree, ROOT / ".work" / name, ignore_errors=True)
        asked, choose = [], choose or {}

        def decide(q):
            asked.append(q["station"])
            special = choose.get(q["station"], lambda q: {})(q)
            return {"choice": q["recommended"], "by": "person", **special}

        request = {"id": name, "kind": "change", "base": BASE, "title": "t", "customer": "c", "from": "f", "words": "w"}
        self.result, self.asked = run_request(request, decide=decide, out_dir=self.out, agents=agents, **options), asked
        return self.result["outcome"]

    def of(self, kind):
        return [e for e in self.result["events"] if e["type"] == kind]

    def test_a_good_build_goes_from_request_to_customer_message_and_a_person_decides_four_times(self):
        self.assertEqual(self.go(StandIns()), "released")
        self.assertEqual(self.asked, ["choose", "specify", "approve", "tell"])
        release = self.of("released")[0]["release"]
        self.assertEqual(release["rulesProven"], ["R1"])
        # The released files are the ones that were approved.
        self.assertEqual(release["build"], self.of("built")[-1]["fingerprint"])
        self.assertEqual((self.out / "product/src/approvals.js").read_text(), (self.out / "attempt-1/src/approvals.js").read_text())
        self.assertIn("+export const ANSWER = 2;", self.of("built")[0]["patch"]["src/approvals.js"])

    def test_different_answers_rewrite_the_rules_and_the_person_approves_the_new_version(self):
        agents, first = StandIns(), iter([{"answers": ["Two"]}])
        self.go(agents, {"specify": lambda q: next(first, {})})
        self.assertEqual(self.asked, ["choose", "specify", "specify", "approve", "tell"])
        self.assertEqual([a for kind, a in agents.log if kind == "spec"][1], [{"question": "How many?", "answer": "Two"}])
        last = self.of("spec")[-1]
        self.assertEqual(last["spec"]["decisions"][0]["recommended"], "Two")
        self.assertLessEqual(last["t"], self.of("checks-locked")[0]["t"])

    def test_a_refused_request_never_reaches_a_builder(self):
        agents = StandIns(verdict="refuse")
        self.assertEqual(self.go(agents), "declined")
        self.assertEqual(agents.log, [])

    def test_a_failed_check_goes_back_as_behavior_without_the_tests_code(self):
        agents = StandIns(answers=(1, 2))
        self.assertEqual(self.go(agents), "released")
        self.assertEqual(self.of("released")[0]["release"]["attempts"], 2)
        feedback = [f for kind, f in agents.log if kind == "build"][1]
        self.assertIn("the rule holds", feedback)
        self.assertNotRegex(feedback, "assert|import|ANSWER")

    def test_three_failed_attempts_hold_the_release(self):
        self.assertEqual(self.go(StandIns(answers=(1,))), "held")
        self.assertEqual((len(self.of("built")), len(self.of("released"))), (3, 0))

    def test_a_proven_review_problem_sends_the_build_back(self):
        self.go(StandIns(problems=((problem("proven", 3),), ())))
        self.assertGreater(len(self.of("built")), 1)

    def test_an_unproven_review_problem_does_not(self):
        self.assertEqual(self.go(StandIns(problems=((problem("unproven", 2),),))), "released")
        self.assertEqual(len(self.of("built")), 1)

    def test_a_rule_changed_after_the_referees_ruling_is_approved_again_before_it_counts(self):
        self.assertEqual(self.go(StandIns(fault="rule", rule_tests=(9, 2))), "released")
        self.assertEqual(self.asked, ["choose", "specify", "check", "specify", "approve", "tell"])
        self.assertEqual(self.of("spec")[-1]["spec"]["rules"][0]["rule"], "Changed")
        self.assertEqual(len(self.of("checks-locked")), 2)

    def test_a_build_that_is_edited_while_approval_is_waiting_is_not_released(self):
        def edit(q):
            (self.out / "attempt-1/src/approvals.js").write_text("export const ANSWER = 3;\n")
            return {}

        self.assertEqual(self.go(StandIns(), {"approve": edit}), "stopped")
        self.assertEqual(self.of("released"), [])
        self.assertFalse((self.out / "product").exists())

    def test_a_function_that_never_answers_holds_the_release(self):
        two = 'import test from "node:test";\nimport assert from "node:assert/strict";\nimport * as product from "../src/approvals.js";\ntest("[R1] one", () => assert.equal(product.ANSWER, 2));\ntest("[R1] two", async () => assert.equal(await product.later(), 9));\n'
        hangs = "export const later = () => new Promise(() => {});\nexport const ANSWER = 2;\n"
        self.assertEqual(self.go(StandIns(rule_tests=(two,), source=hangs), timeout=3), "held")
        self.assertEqual(self.of("released"), [])

    def test_only_a_person_can_set_a_hidden_check_aside(self):
        self.assertEqual(self.go(StandIns(answers=(1,), fault="check"), {"check": lambda q: {"by": "recording"}}), "stopped")
        self.assertEqual(self.go(StandIns(answers=(1,), fault="check")), "released")
        self.assertEqual(len(self.of("released")[0]["release"]["checksSetAside"]), 2)

    def test_a_build_made_before_the_last_rule_change_cannot_be_released(self):
        self.assertEqual(self.go(StandIns(answers=(1,), fault=("build", "build", "rule")), {"approve": lambda q: {"choice": "accept"}}), "held")
        self.assertNotIn("approve", self.asked)

    def test_small_proven_problems_are_kept_in_the_release_record(self):
        self.assertEqual(self.go(StandIns(problems=((problem("small", 3, "minor"),),))), "released")
        self.assertEqual([p["title"] for p in self.of("released")[0]["release"]["openProblems"]], ["small"])

    def test_each_call_is_told_what_is_left_and_the_job_stops_once_the_limit_is_passed(self):
        agents = StandIns(build_cost=0.5)
        self.assertEqual(self.go(agents, max_spend=0.3), "stopped")
        self.assertTrue(0 < agents.left[0] < 0.3)
        self.assertEqual(self.of("built"), [])


if __name__ == "__main__":
    unittest.main()
