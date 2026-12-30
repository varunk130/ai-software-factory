"""The first version's order of work. Nothing can be skipped, and an approval covers one exact thing."""

import unittest

from app_line.factory.line import Line, LineStopped
from app_line.factory.run import check_claims

SPEC = {"rules": [{"id": "R1", "rule": "one"}]}
CHANGED = {"rules": [{"id": "R1", "rule": "two"}]}
CHECKS = {"a": "tests"}


def up_to(step, **limits):
    line = Line(**limits)
    steps = {
        "accepted": lambda: line.accept("build", "specify"),
        "approved": lambda: line.approve_spec(SPEC),
        "locked": lambda: line.lock_checks(SPEC, CHECKS),
        "built": lambda: line.start_attempt(SPEC),
        "checked": lambda: line.record_checks(CHECKS, "build-1", 0),
        "signed": lambda: line.approve_release("build-1"),
        "released": lambda: line.release("build-1"),
    }
    for name, go in steps.items():
        go()
        if name == step:
            return line
    raise KeyError(step)


class TheLine(unittest.TestCase):
    def stops(self, rule, act, *given, **more):
        with self.assertRaises(LineStopped) as stopped:
            act(*given, **more)
        self.assertEqual(stopped.exception.rule, rule)

    def test_the_whole_line_runs_in_order(self):
        up_to("released").tell()

    def test_nothing_is_specified_before_a_person_accepts_the_request(self):
        self.stops("order", Line().approve_spec, SPEC)

    def test_a_refused_request_cannot_be_specified_as_it_was_asked(self):
        self.stops("refused", Line().accept, "refuse", "specify")
        Line().accept("refuse", "safer")

    def test_nothing_is_built_before_the_checks_are_locked(self):
        self.stops("order", up_to("approved").start_attempt, SPEC)

    def test_changing_the_specification_after_approval_stops_the_line(self):
        self.stops("stale approval", up_to("approved").lock_checks, CHANGED, CHECKS)
        self.stops("stale approval", up_to("locked").start_attempt, CHANGED)

    def test_swapping_the_hidden_checks_stops_the_line(self):
        self.stops("checks changed", up_to("built").record_checks, {"a": "easier tests"}, "build-1", 0)

    def test_the_builder_gets_three_attempts(self):
        line = up_to("locked")
        for _ in range(3):
            line.start_attempt(SPEC)
        self.stops("attempts", line.start_attempt, SPEC)

    def test_a_build_that_was_not_checked_cannot_be_approved(self):
        self.stops("order", up_to("built").approve_release, "build-1")
        self.stops("stale approval", up_to("checked").approve_release, "build-2")

    def test_open_problems_need_a_person_to_accept_them(self):
        line = up_to("built")
        line.record_checks(CHECKS, "build-1", 2)
        self.stops("open problems", line.approve_release, "build-1")
        line.approve_release("build-1", accept_open_problems=True)

    def test_a_new_attempt_cancels_the_old_approval(self):
        line = up_to("signed")
        line.start_attempt(SPEC)
        self.stops("stale approval", line.release, "build-1")

    def test_the_customer_hears_nothing_before_a_release(self):
        self.stops("order", up_to("signed").tell)

    def test_the_line_stops_at_the_spending_limit(self):
        line = Line(max_spend=1)
        line.spend(0.9)
        self.stops("spending", line.spend, 0.2)

    def test_a_new_rule_needs_new_checks(self):
        line = up_to("built")
        line.approve_spec(CHANGED)
        self.stops("order", line.start_attempt, CHANGED)
        line.lock_checks(CHANGED, CHECKS)
        self.assertEqual(line.start_attempt(CHANGED), 2)

    def test_a_check_cannot_be_set_aside_without_a_named_person(self):
        self.stops("set aside", up_to("built").set_aside, ["one"])
        line = up_to("built")
        line.set_aside(["one"], "person")
        self.assertEqual(line.aside, ["one"])

    def test_a_claim_needs_a_passing_rule_or_an_approved_entry_in_what_was_left_out(self):
        record = {"rulesProven": ["R1"], "leftOut": ["Email alerts"]}
        for rules, left_out, ok in ((["R1"], [], True), ([], ["Email alerts"], True), ([], [], False), (["R2"], [], False), (["R1", "R2"], [], False), ([], ["Text alerts"], False)):
            with self.subTest(rules=rules, left_out=left_out):
                self.assertEqual(check_claims([{"claim": "x", "rules": rules, "leftOut": left_out}], record)[0]["ok"], ok)


if __name__ == "__main__":
    unittest.main()
