"""Takes one request down the line and records everything that happens."""

import json
import re
import shutil
import subprocess
import threading
import time
from datetime import datetime, timezone
from pathlib import Path

from factory.build import at_once
from factory.claude import AgentError
from factory.sandbox import CAN_LOCK_DOWN

from . import stations
from .line import Line, LineStopped, fingerprint, folder_fingerprint
from .sandbox import read_tests, run_checks
from .scan import files_in, scan

ROOT = Path(__file__).parent.parent
BLOCKING = {"critical", "major"}
STOPPED = "The product manager stopped it at the specification"
NOT_A_FINDING = {"TypeError", "ReferenceError", "SyntaxError", "LoadError"}


def option(name, label):
    return {"id": name, "label": label}


class Finished(Exception):
    """Ends the job early, with an outcome and a reason."""

    def __init__(self, outcome, reason):
        super().__init__(reason)
        self.outcome = outcome


class Job:
    """decide(question) returns {choice, by, answers?}. emit(event) is called as things happen.
    agents holds the functions that call a model, and is replaced in tests."""

    def __init__(self, request, decide, out_dir, emit=lambda event: None, agents=stations, timeout=20, **limits):
        self.request, self.decide, self.out, self.emit, self.agents, self.timeout = request, decide, Path(out_dir), emit, agents, timeout
        self.line, self.lock, self.began = Line(**limits), threading.RLock(), time.monotonic()
        self.events = []
        self.record = {"id": request["id"], "request": request, "startedAt": datetime.now(timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z"), "outcome": "running", "events": self.events}
        self.base = ROOT / request["base"]
        self.product = json.loads(self.read(self.base, "factory.json"))
        self.rules_file = self.product["rules"]
        self.promises = self.read(self.base, "PROMISES.md")
        self.rules_code = self.read(self.base, self.rules_file)
        self.spec = self.checks = self.context = None

    @staticmethod
    def read(folder, file):
        return (Path(folder) / file).read_text("utf-8")

    # Keeping the record

    def send(self, type, station, **data):
        with self.lock:
            event = {"t": round((time.monotonic() - self.began) * 1000), "type": type, "station": station, **data}
            self.events.append(event)
            self.emit(event)

    def save(self):
        whole = {**self.record, "spent": self.line.spent, "seconds": round(time.monotonic() - self.began, 3)}
        (self.out / "record.json").write_text(json.dumps(whole, indent=1, ensure_ascii=False), "utf-8")

    def work(self, station, name, act, *args, cwd=None, **given):
        """Every call is told how much of the job's budget is left."""
        self.send("agent-start", station, agent=name)
        try:
            output, usage = act(*args, cwd=cwd or self.out, left=self.line.left, **given)
        except AgentError as error:
            if error.usage:
                self.send("agent-done", station, agent=name, **error.usage, failed=True)
                self.spend(error.usage)
            raise
        if self.request["kind"] == "change" and isinstance(output, dict) and output.get("product"):
            output["product"] = self.product["name"]
        self.send("agent-done", station, agent=name, **usage)
        self.spend(usage)
        return output

    def spend(self, usage):
        with self.lock:
            self.line.spend(usage.get("usd") or 0)

    def ask(self, station, owner, question, options, recommended, **more):
        asked = {"owner": owner, "question": question, "options": options, "recommended": recommended, **more}
        self.send("waiting", station, **asked)
        self.save()
        answer = self.decide({"station": station, **asked})
        self.send("decision", station, owner=owner, **answer)
        return answer

    def finish(self, outcome, reason):
        self.record["outcome"] = outcome
        self.send("finished", None, outcome=outcome, reason=reason)
        self.save()
        return {**self.record, "spent": self.line.spent}

    # The stations

    def go(self):
        shutil.rmtree(self.out, ignore_errors=True)
        (self.out / "checks").mkdir(parents=True)
        try:
            self.specify(self.choose())
            self.lock_checks()
            release = self.release(*self.build_and_check())
            self.line.tell()
            return self.finish("released", self.tell(release))
        except Finished as end:
            return self.finish(end.outcome, str(end))
        except LineStopped as stop:
            return self.finish("stopped", str(stop))
        except Exception as error:
            self.finish("failed", str(error))
            raise

    def choose(self):
        check = self.work("choose", "Request check", self.agents.check_request, self.request, promises=self.promises, product=self.product["name"])
        self.send("request-check", "choose", check=check)
        if check["verdict"] == "refuse":
            go = self.ask("choose", "product", "Decline this request?", [option("decline", "Decline and send the reply"), option("safer", "Offer the safer option and build it")], "decline")
        else:
            go = self.ask("choose", "product", "Send this to specification?", [option("specify", "Write the specification"), option("decline", "Not now")], "specify")
        if go["choice"] == "decline":
            raise Finished("declined", check["reason"])
        self.line.accept(check["verdict"], go["choice"])
        return check["saferOption"] if go["choice"] == "safer" else check["need"]

    def specify(self, need):
        self.context = {"need": need, "promises": self.promises, "rules_file": self.rules_file, "rules_code": self.rules_code, "screen_code": self.read(self.base, "src/screen.js")}
        self.spec = self.work("specify", "Specification writer", self.agents.write_spec, self.request, **self.context)
        self.send("spec", "specify", spec=self.spec)
        self.agree()

    def agree(self, rewritten=False):
        """Approval always covers the version the person just saw. New answers mean new rules, so they are shown again."""
        while True:
            answer = self.ask("specify", "product", "Approve the rewritten specification?" if rewritten else "Approve this specification?", [option("approve", "Approve the specification"), option("stop", "Stop here")], "approve")
            if answer["choice"] == "stop":
                raise Finished("stopped", STOPPED)
            given, decisions = answer.get("answers") or [], self.spec["decisions"]
            picked = [given[i] if i < len(given) and given[i] in d["options"] else d["recommended"] for i, d in enumerate(decisions)]
            if picked == [d["recommended"] for d in decisions]:
                return self.line.approve_spec(self.spec)
            decisions = [d if p == d["recommended"] else {**d, "recommended": p, "chosen": True} for d, p in zip(decisions, picked, strict=True)]
            self.rewrite(decisions, answers=[{"question": d["question"], "answer": d["recommended"]} for d in decisions])
            rewritten = True

    def rewrite(self, decisions, **why):
        after = self.work("specify", "Specification writer", self.agents.write_spec, self.request, **self.context, previous=self.spec, **why)
        self.spec = {**after, "decisions": decisions}
        self.send("spec", "specify", spec=self.spec, revised=True)

    def lock_checks(self, customer_file=None):
        """The two writers work apart from each other."""
        code = {"rules_file": self.rules_file, "rules_code": self.rules_code}
        jobs = [lambda: self.work("lock", "Rule tester", self.agents.write_rule_tests, self.spec, **code)]
        if customer_file is None:
            jobs.append(lambda: self.work("lock", "Customer tester", self.agents.write_customer_tests, self.request, self.spec, promises=self.promises, **code))
        rules, *customer = at_once(jobs)
        files = {"rules.test.js": rules["file"], "customer.test.js": customer[0]["file"] if customer else customer_file}
        self.checks = {"Rule tests": {"rules.test.js": files["rules.test.js"]}, "Customer scenarios": {"customer.test.js": files["customer.test.js"]}}
        for name, source in files.items():
            (self.out / "checks" / name).write_text(source, "utf-8")
        self.line.lock_checks(self.spec, self.checks)
        self.send("checks-locked", "lock", fingerprint=fingerprint(self.checks), files=files, today=run_checks(self.base, self.checks))

    def build_and_check(self):
        """Builds, checks, and sends failures back until nothing is open or the attempts run out."""
        house = {"House checks": {"house.test.js": self.read(ROOT, "factory/house/house.test.js")}}
        existing = read_tests(self.base / "tests")
        bench = ROOT / ".work" / self.request["id"]
        shutil.rmtree(bench, ignore_errors=True)
        shutil.copytree(self.base, bench)
        proofs, known = {}, []  # Proven review problems become checks for the next attempt.
        feedback, still_open, small, rule_changed = "", [], [], False

        while self.line.attempts < self.line.max_attempts:
            n = self.line.start_attempt(self.spec)
            note = self.work("build", f"Builder, attempt {n}", self.agents.build, self.request, self.spec, cwd=bench, rules_file=self.rules_file, feedback=feedback, existing_tests=list(existing), on_activity=lambda a, n=n: self.send("activity", "build", attempt=n, **a))
            folder = self.out / f"attempt-{n}"
            shutil.copytree(bench, folder)
            built_as = folder_fingerprint(folder)
            looked = scan(self.base, folder, self.product["editable"])
            self.send("built", "build", attempt=n, note=note, changed=looked["changed"], patch=patch(self.base, folder), fingerprint=built_as)

            ran = self.checks
            results = [{"name": "File checks", "tests": looked["tests"]}, *run_checks(folder, {
                **house, "Existing tests": existing, "Builder's own tests": read_tests(folder / "tests"), **ran, **({"Earlier review problems": proofs} if proofs else {}),
            }, timeout=self.timeout)]
            failures = [{"group": g["name"], **t} for g in results for t in g["tests"] if not t["ok"] and t["name"] not in self.line.aside]
            self.send("checked", "check", attempt=n, results=results, aside=self.line.aside)

            failures, why, rule_changed = self.settle(n, folder, failures)
            still_open = [{"from": f["group"], "title": f["name"], "detail": why.get(f["name"]) or (f.get("error") or {}).get("message")} for f in failures]
            small = []
            if not failures:
                still_open, small = self.review(n, folder, proofs, known)
            if folder_fingerprint(folder) != built_as:
                raise LineStopped("stale approval", "The files changed while they were being checked")
            # A build tested before a rule changed hasn't been tested with the new checks, so it doesn't count as checked.
            if not rule_changed:
                self.line.record_checks(ran, built_as, len(still_open))
            if not still_open:
                break
            # The builder hears what went wrong, never how it was tested.
            told = [f"- {o['title']}{': ' + o['detail'] if o['from'] == 'Independent review' or why.get(o['title']) else ''}" for o in still_open]
            feedback = ("The approved specification above has changed since your last attempt. Read it again.\n" if rule_changed else "") + "\n".join(told)

        if rule_changed:
            raise Finished("held", "A rule changed after the last attempt, so no build has been tested with the new checks")
        return folder, looked["changed"], still_open, small

    def settle(self, n, folder, failures):
        """A failed hidden check may mean the build, a rule or the check itself is wrong."""
        hidden = [f for f in failures if f["group"] in self.checks and (f.get("error") or {}).get("name") != "LoadError"]
        if not hidden:
            return failures, {}, False
        rulings = self.work(
            "check", "Referee", self.agents.settle, self.request, self.spec, promises=self.promises, code=self.read(folder, self.rules_file),
            failed=[{"name": f["name"], "result": (f.get("error") or {}).get("message")} for f in hidden], tests={**self.checks["Rule tests"], **self.checks["Customer scenarios"]},
        )["rulings"]
        rulings = [r for r in rulings if any(f["name"] == r["check"] for f in hidden)]
        self.send("settled", "check", attempt=n, rulings=rulings)
        why = {r["check"]: r["why"] for r in rulings}
        disputed = [r for r in rulings if r["fault"] != "build"]
        if not disputed:
            return failures, why, False
        by_rule = [r for r in disputed if r["fault"] == "rule"]
        answer = self.ask(
            "check", "product", "A check says an approved rule is wrong. What should change?" if by_rule else "A check asks for something the approved rules don't. What should change?",
            [option("follow", "Follow the referee"), option("builder", "Keep the check and send it to the builder")], "follow", disputed=disputed,
        )
        if answer["choice"] != "follow":
            return failures, why, False
        aside = [r["check"] for r in disputed if r["fault"] == "check"]
        if aside:
            self.line.set_aside(aside, answer.get("by"))
        failures = [f for f in failures if f["name"] not in aside]
        if by_rule:
            self.rewrite(self.spec["decisions"], changes=[r["newRule"] for r in by_rule])
            self.agree(rewritten=True)
            self.lock_checks(self.checks["Customer scenarios"]["customer.test.js"])
        return failures, why, bool(by_rule)

    def review(self, n, folder, proofs, known):
        """A second model looks for problems. Only the ones its own test can show count."""

        def source(where):
            return "\n\n".join(f"// {f}\n{self.read(where, f)}" for f in ("src/screen.js", self.rules_file) if (where / f).exists())

        review = self.work("check", "Independent reviewer", self.agents.review_build, self.request, self.spec, promises=self.promises, rules_file=self.rules_file, before=source(self.base), after=source(folder), earlier=list(known))

        def prove(i, p):
            tests = run_checks(folder, {"proof": {"proof.test.js": p["proof"]}})[0]["tests"]
            shown = [t for t in tests if not t["ok"] and (t.get("error") or {}).get("name") not in NOT_A_FINDING]
            return {**p, "proven": bool(shown), "result": tests, "file": f"review-{n}-{i + 1}.test.js"}

        problems = at_once([lambda i=i, p=p: prove(i, p) for i, p in enumerate(review["problems"])])
        self.send("reviewed", "check", attempt=n, summary=review["summary"], problems=problems)
        holding = [p for p in problems if p["proven"] and p["severity"] in BLOCKING]
        for p in holding:
            proofs[p["file"]] = p["proof"]
            (self.out / "checks" / p["file"]).write_text(p["proof"], "utf-8")
            known.append({"title": p["title"], "whatGoesWrong": p["whatGoesWrong"]})
        small = [p for p in problems if p["proven"] and p["severity"] not in BLOCKING]
        return tuple([{"from": "Independent review", "title": p["title"], "detail": p["whatGoesWrong"]} for p in kind] for kind in (holding, small))

    def release(self, folder, changed, still_open, small):
        if still_open:
            verdict = self.ask("approve", "engineering", "Problems are still open. What should happen?", [option("hold", "Hold the release"), option("accept", "Accept the open problems and release")], "hold", open=still_open)
        else:
            verdict = self.ask("approve", "engineering", "Release this build?", [option("approve", "Approve the release"), option("hold", "Hold the release")], "approve", open=still_open)
        if verdict["choice"] == "hold":
            raise Finished("held", "The build used its attempts and still has open problems" if still_open else "The engineering lead held the release")
        # The files are read again here and once more after copying. Any edit since the checks stops the release.
        build = folder_fingerprint(folder)
        self.line.approve_release(build, accept_open_problems=verdict["choice"] == "accept")
        released = self.out / "product"
        shutil.copytree(folder, released)
        try:
            self.line.release(folder_fingerprint(released))
        except LineStopped:
            shutil.rmtree(released)
            raise
        new = self.request["kind"] == "new"
        version = "1.0.0" if new else bump(self.product["version"])
        last = next(e for e in reversed(self.events) if e["type"] == "checked")
        proven = dict.fromkeys(rule for g in last["results"] for t in g["tests"] if t["ok"] for rule in re.findall(r"\bR\d+\b", t["name"]))
        release = {
            "product": self.spec["product"], "version": version, "previous": None if new else self.product["version"], "build": build, "changed": changed, "attempts": self.line.attempts,
            "rulesProven": list(proven), "openProblems": [*still_open, *small], "checksSetAside": self.line.aside, "approvedBy": verdict.get("by"), "steps": [self.request["customer"], "One in four customers", "Everyone"],
        }
        # The released product is a starting point for the next change.
        (released / "factory.json").write_text(json.dumps({**self.product, "name": self.spec["product"], "version": version}, indent=2, ensure_ascii=False) + "\n", "utf-8")
        (self.out / "release.json").write_text(json.dumps(release, indent=1, ensure_ascii=False), "utf-8")
        self.send("released", "release", release=release)
        return release

    def tell(self, release):
        """Drafts the customer message and the sales note, checks every claim, and asks the go-to-market lead."""
        record = {
            "product": release["product"], "version": release["version"], "rules": self.spec["rules"], "screens": self.spec["screens"],
            "leftOut": self.spec["leftOut"], "rulesProven": release["rulesProven"], "openProblems": release["openProblems"],
        }
        launch = self.work("tell", "Launch writer", self.agents.write_launch, self.request, record)
        claims = check_claims(launch["claims"], record)
        self.send("launch", "tell", launch={**launch, "claims": claims})
        sent = self.ask("tell", "gtm", "Send this to the customer?", [option("send", "Approve the message"), option("hold", "Hold it")], "send" if all(c["ok"] for c in claims) else "hold")
        return "Released, and the customer message was approved" if sent["choice"] == "send" else "Released. The customer message is on hold"


def run_request(request, **options):
    if not CAN_LOCK_DOWN:
        raise RuntimeError("Building new code needs macOS, where the system can lock it down. The recordings work everywhere.")
    return Job(request, **options).go()


def check_claims(claims, record):
    """What the product does needs a passing rule. What it doesn't do needs an entry in the
    approved list of things left out, or a known problem from the release record."""
    sources = {"rules": record["rulesProven"], "leftOut": record["leftOut"], "knownProblems": [p["title"] for p in record.get("openProblems", [])]}

    def backed(claim):
        cited = [(x, known) for kind, known in sources.items() for x in claim.get(kind) or []]
        return bool(cited) and all(x in known for x, known in cited)

    return [{**c, "ok": backed(c)} for c in claims]


def bump(version):
    major, minor, *_ = version.split(".")
    return f"{major}.{int(minor) + 1}.0"


def patch(before, after):
    changes = {}
    for file in dict.fromkeys([*files_in(before), *files_in(after)]):
        a, b = Path(before) / file, Path(after) / file
        if a.exists() and b.exists() and a.read_bytes() == b.read_bytes():
            continue
        sides = [str(p) if p.exists() else "/dev/null" for p in (a, b)]
        shown = subprocess.run(["git", "diff", "--no-index", "--no-color", "-U3", "--", *sides], capture_output=True, encoding="utf-8").stdout
        changes[file] = "\n".join(line for line in shown.split("\n") if not re.match(r"diff|index|---|\+\+\+|new file|deleted file", line))
    return changes
