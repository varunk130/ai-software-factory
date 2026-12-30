"""Reruns every part test and rescores every recorded run. Uses no model."""

from .build import SYSTEMS, load
from .checks import part_cases, score_result
from .team import try_parts


def verify():
    """Returns True when every result matches the recording."""
    right = wrong = 0

    def mark(ok, what):
        nonlocal right, wrong
        if ok:
            right += 1
        else:
            wrong += 1
            print(f"Different: {what}")

    for file in sorted(SYSTEMS.glob("*/record.json")):
        folder, system, record = file.parent, file.parent.name, load(file)
        blueprint = record["blueprint"]
        cases = part_cases(load(folder / "tests.json"), blueprint)
        answers = try_parts(folder / "plugin", [c["job"] for c in cases], recorded=True)
        for case, answer in zip(cases, answers, strict=True):
            mark(case["score"](answer)["ok"], f"{system}, {case['says']}")
        for event in (e for e in record["events"] if e["type"] == "run"):
            run = load(folder / event["file"])
            again = score_result(blueprint, run["result"], run["checks"])
            for now, then in zip(again, run["checks"], strict=True):
                mark(now["ok"] == then["ok"] and now["got"] == then["got"], f"{system}, {event['scenario']}: {now['says']}")
            mark(sum(c["ok"] for c in again) == event["passed"], f"{system}, {event['scenario']}: the score on record")
    print(f"{wrong} of {right + wrong} results are different" if wrong else f"All {right} results match the recordings")
    return right > 0 and not wrong
