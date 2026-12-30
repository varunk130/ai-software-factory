"""Can scenarios written from the customer's words catch a specification that is wrong?

python3 -m app_line.experiments.wrong_rule.run 5
"""

import json
import sys
from datetime import date

from app_line.factory.run import ROOT
from app_line.factory.stations import write_customer_tests
from factory.build import at_once

from . import score
from .score import HERE


def main():
    spec = json.loads((HERE / "spec.json").read_text("utf-8"))
    words = (HERE / "request.md").read_text("utf-8").split("\n", 1)[1].strip()
    request = {"customer": "Northwind Logistics", "from": "through their account manager", "words": words}
    promises = (ROOT / "products/purchase-approvals/PROMISES.md").read_text("utf-8")
    # The function list only. The behavior column is left out because it gives away the rules.
    functions = {"stateShape": spec["stateChanges"], "functions": [{"signature": i["signature"]} for i in spec["interface"]]}

    def write(n):
        output, usage = write_customer_tests(request, {"interface": functions}, cwd=HERE, left=1, promises=promises, rules_file="src/approvals.js", rules_code=(HERE / "before.js").read_text("utf-8"))
        (HERE / f"try-{n}.test.js").write_text(output["file"], "utf-8")
        return {"try": n, "usd": usage["usd"], "model": usage["model"]}

    tries = int(sys.argv[1]) if len(sys.argv) > 1 else 5
    calls = at_once([lambda n=n: write(n) for n in range(1, tries + 1)])
    (HERE / "calls.json").write_text(json.dumps({"date": date.today().isoformat(), "calls": calls}, indent=1) + "\n", "utf-8")
    score.main()


if __name__ == "__main__":
    main()
