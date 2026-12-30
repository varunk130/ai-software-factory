"""The factory: one request in, a tested team of agents out.

Fixed steps run as code. Agents only do the thinking inside each step.
"""

import json
import shutil
import threading
import time
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from pathlib import Path

from . import makers as real_makers
from .checks import blueprint_problems, part_cases, score_result, world_problems
from .claude import AgentError, tidy
from .makers import without_header
from .plugin import write_plugin
from .team import run_team, try_parts

LIMITS = {"usd": 12, "partTries": 3, "repairs": 2}
SYSTEMS = Path(__file__).parent.parent / "systems"


class Stopped(Exception):
    """The build can't go on. The message is the reason a person reads."""


def save(file, value):
    file.write_text(json.dumps(value, indent=1, ensure_ascii=False) + "\n", "utf-8")


def load(file):
    return json.loads(Path(file).read_text("utf-8"))


def at_once(jobs):
    """Runs jobs side by side and waits for all of them. The first failure is raised at the end."""
    jobs = list(jobs)
    if not jobs:
        return []
    with ThreadPoolExecutor(len(jobs)) as pool:
        running = [pool.submit(job) for job in jobs]
    return [r.result() for r in running]


def memory(folder=SYSTEMS, but=None):
    """Skills from earlier systems that the architect may reuse, and lessons every maker reads."""
    library, lessons = [], []
    for file in sorted(Path(folder).glob("*/record.json")):
        system = file.parent.name
        if system == but:
            continue
        record = load(file)
        if record["outcome"] != "released":
            continue
        for s in record["blueprint"]["skills"]:
            if not s["reuse"]:
                page = (file.parent / "plugin/skills" / s["id"] / "SKILL.md").read_text("utf-8")
                library.append({"ref": f"{system}/{s['id']}", "name": s["name"], "does": s["does"], "body": without_header(page)})
        lessons += [{"from": system, "lesson": lesson} for lesson in record["lessons"]]
    return library, lessons


class Build:
    """One order on its way through the stations. Everything that happens is written down."""

    def __init__(self, request, out_dir=None, emit=lambda event: None, limits=None, source=SYSTEMS, makers=real_makers, run=run_team, attempt=try_parts):
        self.request, self.id = request, request["id"]
        self.out = Path(out_dir or SYSTEMS / self.id)
        self.emit, self.limits, self.makers, self.run, self.attempt = emit, limits or LIMITS, makers, run, attempt
        self.library, self.lessons = memory(source, self.id)
        self.began, self.lock = time.monotonic(), threading.RLock()
        self.record = {
            "id": self.id, "request": request, "startedAt": datetime.now(timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z"),
            "outcome": "building", "usd": 0, "seconds": 0, "blueprint": None,
            "knew": {"skills": len(self.library), "lessons": self.lessons}, "lessons": [], "events": [],
        }
        self.plugin = self.out / "plugin"
        self.made = {"connectors": {}, "skills": {}, "agents": {}, "guardrails": {}, "app": None, "lead": None}
        self.blueprint = self.world = self.cases = None
        self.wrong_tests = set()

    # Keeping the record

    def clock(self):
        return round((time.monotonic() - self.began) * 1000)

    def note(self, type, **data):
        with self.lock:
            now = self.clock()
            self.record["seconds"] = tidy(now / 1000)
            event = {"t": now, "type": type, **data}
            self.record["events"].append(event)
            # Saved first, because whoever is listening may read the file straight away.
            save(self.out / "record.json", self.record)
            self.emit(event)

    def spend(self, usage):
        with self.lock:
            self.record["usd"] += usage.get("usd") or 0

    def left(self):
        usd = self.limits["usd"] - self.record["usd"]
        if usd <= 0:
            raise Stopped(f"Stopped at the ${self.limits['usd']} limit")
        return usd

    def work(self, maker, part, job):
        """One maker doing one job."""
        self.note("making", maker=maker, part=part)
        try:
            output, usage = job()
        except AgentError as error:
            self.spend(error.usage)
            raise
        self.spend(usage)
        self.note("made", maker=maker, part=part, usd=usage["usd"], seconds=usage["seconds"], model=usage["model"])
        return output

    def finish(self, outcome, reason=""):
        self.record["outcome"] = outcome
        self.note("finished", outcome=outcome, reason=reason)
        return self.record

    # The stations

    def go(self):
        shutil.rmtree(self.out, ignore_errors=True)
        self.out.mkdir(parents=True)
        try:
            self.note("request", request=self.request)
            self.plan()
            self.write_tests()
            self.make_parts()
            self.test_parts()
            self.practice()
            passed = self.exam()
        except Exception as error:  # Whatever goes wrong, the record says so and nothing ships.
            return self.finish("stopped", str(error) or type(error).__name__)
        return self.finish("released") if passed else self.finish("failed-exam", "It passed practice and failed the final exam, so it doesn't ship")

    def until_sound(self, part, draw, find_problems, give_up):
        problems = None
        for _ in range(self.limits["partTries"]):
            answer = draw(problems)
            problems = find_problems(answer)
            if not problems:
                return answer
            self.note("sent-back", part=part, problems=problems)
        raise Stopped(give_up)

    def plan(self):
        shelf = [{k: s[k] for k in ("ref", "name", "does")} for s in self.library]
        self.blueprint = self.until_sound(
            "blueprint",
            lambda problems: self.work("architect", "blueprint", lambda: self.makers.draw_blueprint(self.request, library=shelf, lessons=self.lessons, problems=problems, left=self.left())),
            lambda b: blueprint_problems(b, self.library),
            "The blueprint never held together",
        )
        self.record["blueprint"] = self.blueprint
        self.note("blueprint", blueprint=self.blueprint)

    def write_tests(self):
        self.world = w = self.until_sound(
            "tests",
            lambda problems: self.work("tester", "tests", lambda: self.makers.write_world(self.request, self.blueprint, lessons=self.lessons, problems=problems, left=self.left())),
            lambda world: world_problems(world, self.blueprint),
            "The tests never held together",
        )
        save(self.out / "tests.json", w)
        count = len(w["toolCases"]) + len(w["guardCases"]) + sum(len(s["checks"]) for s in w["scenarios"])
        self.note("tests", count=count, scenarios=[{k: s[k] for k in ("id", "name", "ask")} for s in w["scenarios"]])
        self.cases = part_cases(w, self.blueprint)

    def data_for(self, connector):
        return json.loads(next(d for d in self.world["data"] if d["connector"] == connector)["json"])

    def ready(self, kind, part, content):
        self.note("part", kind=kind, id=part, content=content)

    def make_parts(self):
        """Every part has its own maker, and they all work at the same time."""
        b, made, makers = self.blueprint, self.made, self.makers

        def connector(c):
            data = self.data_for(c["id"])
            code = self.work("connector-maker", c["id"], lambda: makers.make_connector(c, data, left=self.left()))["code"]
            made["connectors"][c["id"]] = {"data": data, "code": code}
            self.ready("connector", c["id"], code)

        def skill(s):
            known = next((x for x in self.library if x["ref"] == s["reuse"]), None)
            if known:
                made["skills"][s["id"]] = {"description": f"{s['does']}.", "body": known["body"]}
                self.note("reused", id=s["id"], **{"from": s["reuse"]})
            else:
                made["skills"][s["id"]] = self.work("skill-maker", s["id"], lambda: makers.make_skill(self.request, b, s, lessons=self.lessons, left=self.left()))
            self.ready("skill", s["id"], made["skills"][s["id"]]["body"])

        def agent(a):
            made["agents"][a["id"]] = self.work("agent-maker", a["id"], lambda: makers.make_agent(self.request, b, a, lessons=self.lessons, left=self.left()))
            self.ready("agent", a["id"], made["agents"][a["id"]]["body"])

        def guardrail(g):
            made["guardrails"][g["id"]] = self.work("guardrail-maker", g["id"], lambda: makers.make_guardrail(self.request, b, g, left=self.left()))
            self.ready("guardrail", g["id"], made["guardrails"][g["id"]]["code"])

        def lead():
            made["lead"] = self.work("agent-maker", "lead", lambda: makers.make_agent(self.request, b, "lead", lessons=self.lessons, left=self.left()))
            self.ready("agent", "lead", made["lead"]["body"])

        def app():
            made["app"] = self.work("app-maker", "app", lambda: makers.make_app(self.request, b, left=self.left()))
            self.ready("app", "app", made["app"]["code"])

        kinds = [(connector, b["connectors"]), (skill, b["skills"]), (agent, b["agents"]), (guardrail, b["guardrails"])]
        at_once([*(lambda make=make, part=part: make(part) for make, parts in kinds for part in parts), lead, app])

    def run_part_tests(self, label):
        write_plugin(self.plugin, self.id, self.blueprint, self.made)
        answers = self.attempt(self.plugin, [c["job"] for c in self.cases])
        results = [{"kind": c["kind"], "id": c["id"], "says": c["says"], **c["score"](a)} for c, a in zip(self.cases, answers, strict=True)]
        self.note("part-tests", round=label, results=results)
        return [r for r in results if not r["ok"]]

    def test_parts(self):
        """Tests each part by itself. A part that fails goes back to its maker."""
        for i in range(1, self.limits["partTries"] + 1):
            failed = self.run_part_tests(i)
            if not failed:
                return
            if i < self.limits["partTries"]:
                parts = dict.fromkeys((f["kind"], f["id"]) for f in failed)
                at_once([lambda kind=kind, part=part: self.remake(kind, part, failed) for kind, part in parts])
        raise Stopped("A part kept failing its tests")

    def remake(self, kind, part, failed):
        wrong = [{"test": f["says"], "whatHappened": f["got"]} for f in failed if (f["kind"], f["id"]) == (kind, part)]
        self.note("sent-back", part=part, problems=[f"{w['test']}: {w['whatHappened']}" for w in wrong])
        b, made, makers = self.blueprint, self.made, self.makers
        if kind == "connector":
            about = next(c for c in b["connectors"] if c["id"] == part)
            made["connectors"][part]["code"] = self.work("connector-maker", part, lambda: makers.make_connector(about, self.data_for(part), problems=wrong, before=made["connectors"][part]["code"], left=self.left()))["code"]
            code = made["connectors"][part]["code"]
        elif kind == "guardrail":
            about = next(g for g in b["guardrails"] if g["id"] == part)
            made["guardrails"][part] = self.work("guardrail-maker", part, lambda: makers.make_guardrail(self.request, b, about, problems=wrong, before=made["guardrails"][part]["code"], left=self.left()))
            code = made["guardrails"][part]["code"]
        else:
            made["app"] = self.work("app-maker", "app", lambda: makers.make_app(self.request, b, problems=wrong, before=made["app"], left=self.left()))
            code = made["app"]["code"]
        self.ready(kind, part, code)

    def trial(self, scenario, version):
        """The whole team does one job, and code scores the result."""
        self.note("run-start", scenario=scenario["id"], version=version)
        try:
            out = self.run(self.plugin, self.id, self.blueprint, scenario["ask"], budget=min(2.5, self.left()), on_move=lambda m: self.emit({"t": self.clock(), "type": "move", "scenario": scenario["id"], "move": m}))
            self.spend(out)
        except Exception as error:
            usage = getattr(error, "usage", {})
            self.spend(usage)
            out = {"result": {"headline": "", "items": [], "actions": []}, "moves": getattr(error, "moves", []), "usd": usage.get("usd", 0), "seconds": usage.get("seconds", 0), "error": str(error)}
        checks = score_result(self.blueprint, out["result"], [c for c in scenario["checks"] if (scenario["id"], c["says"]) not in self.wrong_tests])
        file = f"runs/{scenario['id']}-v{version}.json"
        (self.out / "runs").mkdir(exist_ok=True)
        save(self.out / file, {"scenario": scenario["id"], "ask": scenario["ask"], "version": version, **out, "checks": checks})
        failure = {"error": out["error"]} if out.get("error") else {}
        self.note("run", scenario=scenario["id"], version=version, file=file, passed=sum(c["ok"] for c in checks), total=len(checks), usd=out["usd"], seconds=out["seconds"], **failure)
        return {"scenario": scenario, **out, "checks": checks}

    def practice(self):
        """Two scenarios are practice. The third is a final exam the fixer never sees."""
        version = 1
        while True:
            runs = at_once([lambda s=s: self.trial(s, version) for s in self.world["scenarios"][:2]])
            keep = ("says", "item", "field", "op", "value", "got")
            failed = [{"scenario": r["scenario"]["name"], **{k: c[k] for k in keep}} for r in runs for c in r["checks"] if not c["ok"]]
            if not failed and not any(r.get("error") for r in runs):
                return
            if version > self.limits["repairs"]:
                raise Stopped("The team still failed after two repairs")
            self.repair(version, runs, failed)
            version += 1

    def repair(self, version, runs, failed):
        made = self.made
        files = {"agents/lead": made["lead"]["body"]}
        files |= {f"agents/{k}": v["body"] for k, v in made["agents"].items()}
        files |= {f"skills/{k}": v["body"] for k, v in made["skills"].items()}
        files |= {f"guardrails/{k}": v["code"] for k, v in made["guardrails"].items()}
        work = [{
            "scenario": r["scenario"]["name"], "ask": r["scenario"]["ask"], **({"error": r["error"]} if r.get("error") else {}),
            "moves": [{k: v for k, v in m.items() if k != "t"} for m in r["moves"]], "result": r["result"],
        } for r in runs]
        fix = self.work("fixer", "team", lambda: self.makers.find_cause(self.request, self.blueprint, parts=files, work=work, failed=failed, lessons=self.lessons, left=self.left()))
        # A repair that names a record would only be memorizing the test.
        names = {c["item"] for s in self.world["scenarios"] for c in s["checks"] if len(c["item"]) > 3}
        repairs = [r for r in fix["repairs"] if r["part"] in files and not any(n in r["content"] and n not in files[r["part"]] for n in names)]
        for r in repairs:
            kind, part = r["part"].split("/", 1)
            if r["part"] == "agents/lead":
                made["lead"]["body"] = r["content"]
            else:
                made[kind][part]["code" if kind == "guardrails" else "body"] = r["content"]
        for w in fix["wrongTests"]:
            hit = next((r["scenario"]["id"] for r in runs for c in r["checks"] if c["says"] == w["says"] and not c["ok"]), None)
            if hit:
                self.wrong_tests.add((hit, w["says"]))
        if fix["lesson"] and not any(n in fix["lesson"] for n in names):
            self.record["lessons"].append(fix["lesson"])
        self.note("repair", version=version + 1, cause=fix["cause"], change=fix["change"], lesson=fix["lesson"], repairs=[{"part": r["part"], "before": files[r["part"]], "after": r["content"]} for r in repairs], wrongTests=fix["wrongTests"], failed=failed)
        if not repairs and not fix["wrongTests"]:
            raise Stopped("No general repair was found")
        if self.run_part_tests(f"repair {version}"):
            raise Stopped("The repair broke a part")

    def exam(self):
        final = self.trial(self.world["scenarios"][2], "final")
        return not final.get("error") and all(c["ok"] for c in final["checks"])


def build_system(request, **options):
    """Builds one system and returns its record. The outcome says whether it ships."""
    return Build(request, **options).go()
