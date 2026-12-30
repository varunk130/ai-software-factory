"""Scores the saved scenarios. No model is used, so anyone can repeat it.

A scenario caught the bug if it fails on the broken build and passes once only that bug is fixed.
"""

import json
import re
from pathlib import Path

from app_line.factory.sandbox import run_checks
from factory.build import at_once

HERE = Path(__file__).parent


def check(build, source):
    return run_checks(HERE / build, {"t": {"t.test.js": source}}, recorded=True)[0]["tests"]


def score(file):
    source = file.read_text("utf-8")
    broken, fixed = at_once([lambda: check("build", source), lambda: check("fixed", source)])
    failed = [t["name"] for t in broken if not t["ok"]]
    passes_now = {t["name"] for t in fixed if t["ok"]}
    by = [n for n in failed if n in passes_now]
    return {"try": int(re.search(r"\d+", file.name)[0]), "tests": len(broken), "caught": bool(by), "by": by, "otherFailures": [n for n in failed if n not in passes_now]}


def main():
    calls = json.loads((HERE / "calls.json").read_text("utf-8"))
    rules = check("build", (HERE / "rules.test.js").read_text("utf-8"))
    tries = at_once([lambda f=f: score(f) for f in sorted(HERE.glob("try-*.test.js"))])
    passed = sum(t["ok"] for t in rules)
    result = {"date": calls["date"], "model": calls["calls"][0]["model"], "ruleTests": {"passed": passed, "total": len(rules)}, "tries": tries}
    (HERE / "results.json").write_text(json.dumps(result, indent=1, ensure_ascii=False) + "\n", "utf-8")
    print(f"Tests written from the rules: {passed} of {len(rules)} pass on the broken build")
    for t in tries:
        other = f", {len(t['otherFailures'])} other failures" if t["otherFailures"] else ""
        print(f"Try {t['try']}: {'caught it' if t['caught'] else 'missed it'}, {len(t['by'])} of {t['tests']} scenarios{other}")


if __name__ == "__main__":
    main()
