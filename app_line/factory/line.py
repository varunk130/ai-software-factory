"""The order of work, enforced in code.

An agent can't skip a station, and an approval counts only for the exact thing the person saw.
"""

import hashlib
import json
from pathlib import Path

from .scan import files_in


class LineStopped(Exception):
    def __init__(self, rule, message):
        super().__init__(message)
        self.rule = rule


def fingerprint(value):
    text = value if isinstance(value, str) else json.dumps(value, ensure_ascii=False, separators=(",", ":"))
    return hashlib.sha256(text.encode()).hexdigest()[:16]


def folder_fingerprint(folder):
    return fingerprint("\n".join(f"{f}\n{(Path(folder) / f).read_text('utf-8')}" for f in files_in(folder)))


def need(ok, rule, message):
    if not ok:
        raise LineStopped(rule, message)


class Line:
    """Holds what has been approved and locked so far. Every method checks before it records."""

    def __init__(self, max_attempts=3, max_spend=6):
        self.max_attempts, self.max_spend = max_attempts, max_spend
        self.accepted, self.attempts, self.spent, self.aside = False, 0, 0, []
        self.spec_approval = self.checks = self.checked = self.approval = self.released = None

    @property
    def left(self):
        return max(0, self.max_spend - self.spent)

    def spend(self, usd):
        self.spent += usd
        need(self.spent <= self.max_spend, "spending", f"The limit of ${self.max_spend} for one request was reached")

    def accept(self, verdict, choice):
        need(verdict != "refuse" or choice != "specify", "refused", "A refused request can't go on unless a person picks the safer option")
        self.accepted = True

    def approve_spec(self, spec):
        need(self.accepted, "order", "Nobody has accepted this request")
        self.spec_approval = fingerprint(spec)
        self.checks = None  # Checks written for older rules no longer count.

    def lock_checks(self, spec, checks):
        need(self.spec_approval == fingerprint(spec), "stale approval", "The specification changed after it was approved")
        self.checks = fingerprint(checks)

    def start_attempt(self, spec):
        need(self.checks, "order", "The checks have to be locked before anything is built")
        need(self.spec_approval == fingerprint(spec), "stale approval", "The specification changed after it was approved")
        need(self.attempts < self.max_attempts, "attempts", f"The builder has used all {self.max_attempts} attempts")
        self.attempts += 1
        self.checked = self.approval = None
        return self.attempts

    def set_aside(self, names, by=None):
        """Only a person can set a hidden check aside, and it stays on the record."""
        need(self.checks, "order", "There are no locked checks")
        need(by == "person", "set aside", "The referee blames a check. Only a person can set a check aside, and nobody was there to decide")
        self.aside = [*self.aside, *names]

    def record_checks(self, checks, build, open_problems):
        """`checks` are the ones that ran on this build, which must be the ones locked now."""
        need(self.checks == fingerprint(checks), "checks changed", "This build was not tested with the checks that are locked now")
        self.checked = {"build": build, "open": open_problems}

    def approve_release(self, build, accept_open_problems=False):
        need(self.checked, "order", "This build has not been checked")
        need(self.checked["build"] == build, "stale approval", "The build changed after it was checked")
        need(not self.checked["open"] or accept_open_problems, "open problems", f"{self.checked['open']} problems are open. A person has to accept them by name")
        self.approval = build

    def release(self, build):
        need(self.approval and self.approval == build, "stale approval", "The files are not the ones that were approved, so nothing was released")
        self.released = build

    def tell(self):
        need(self.released, "order", "Nothing has been released")
