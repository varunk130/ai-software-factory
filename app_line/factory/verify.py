"""Reruns every recorded check against every recorded build and compares the results. No model is used."""

import json

from factory.build import at_once

from .line import folder_fingerprint
from .run import ROOT
from .sandbox import read_tests, run_checks


def _flat(groups):
    return {(g["name"], t["name"]): t["ok"] for g in groups if g["name"] != "File checks" for t in g["tests"]}


def _check_job(folder):
    """Returns the lines to print, how many results differ and how many there are."""
    record = json.loads((folder / "record.json").read_text("utf-8"))
    house = (ROOT / "factory/house/house.test.js").read_text("utf-8")
    existing = read_tests(ROOT / record["request"]["base"] / "tests")
    # A rule can change during a job, so each attempt is checked with the tests that were locked at the time.
    locked, proofs, lines, wrong, total = {}, {}, [], 0, 0
    for e in record["events"]:
        if e["type"] == "checks-locked":
            locked = e["files"]
        if e["type"] == "built" and folder_fingerprint(folder / f"attempt-{e['attempt']}") != e["fingerprint"]:
            lines.append(f"{folder.name}, attempt {e['attempt']}: the files are not the ones that were recorded")
            wrong += 1
        if e["type"] == "checked":
            build = folder / f"attempt-{e['attempt']}"
            now = _flat(run_checks(build, {
                "House checks": {"house.test.js": house},
                "Existing tests": existing,
                "Builder's own tests": read_tests(build / "tests"),
                "Rule tests": {"rules.test.js": locked["rules.test.js"]},
                "Customer scenarios": {"customer.test.js": locked["customer.test.js"]},
                **({"Earlier review problems": dict(proofs)} if proofs else {}),
            }, recorded=True))
            then = _flat(e["results"])
            tests = dict.fromkeys([*then, *now])
            different = [t for t in tests if then.get(t) != now.get(t)]
            total += len(tests)
            wrong += len(different)
            lines.append(f"{folder.name}, attempt {e['attempt']}: {len(tests) - len(different)} of {len(tests)} match the recording")
            lines += [f"  different: {', '.join(t)}" for t in different]
        if e["type"] == "reviewed":
            proofs |= {p["file"]: p["proof"] for p in e["problems"] if p["proven"] and p["severity"] != "minor"}
    return lines, wrong, total


def verify():
    """Returns True when every result matches the recording."""
    jobs = [f.parent for f in sorted((ROOT / "runs").glob("*/record.json"))]
    done = at_once([lambda job=job: _check_job(job) for job in jobs])
    for lines, _, _ in done:
        print("\n".join(lines), end="\n" if lines else "")
    wrong, total = sum(d[1] for d in done), sum(d[2] for d in done)
    print(f"{wrong} results are different" if wrong else f"All {total} results match")
    return total > 0 and not wrong
