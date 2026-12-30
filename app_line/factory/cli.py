"""Runs one request in the terminal.

python3 -m app_line.factory.cli <request id> [--accept-recommended]
python3 -m app_line.factory.cli --idea "what someone needs" [--accept-recommended]
"""

import argparse
import json
import re
import time

from .run import ROOT, run_request


def own_idea(words):
    """Turns text someone typed into a request for a brand-new product."""
    clean = words.strip()[:3000]
    if len(clean) < 20:
        raise SystemExit("Describe the idea in a sentence or two")
    title = re.split(r"[.\n]", clean)[0]
    if len(title) > 60:
        title = re.sub(r"[\s,]+\S*$", "", title[:60]) + "..."
    return {"id": f"idea-{time.time_ns() // 1_000_000:x}", "kind": "new", "base": "products/blank", "title": title, "customer": "Your idea", "from": "typed on this computer", "words": clean}


def describe(e):
    kind, gap = e["type"], "\n         "
    if kind == "agent-start":
        return f"{e['agent']} started"
    if kind == "agent-done":
        return f"{e['agent']} finished in {e['seconds']}s, ${e['usd']:.2f} ({e['model']})"
    if kind == "request-check":
        return f"Request check: {e['check']['verdict']}. {e['check']['reason']}"
    if kind == "spec":
        spec = e["spec"]
        return gap.join([f"Specification: {spec['product']}, {len(spec['rules'])} rules", *(f"{r['id']} {r['rule']}" for r in spec["rules"]), *(f"? {d['question']} {d['recommended']}" for d in spec["decisions"])])
    if kind == "checks-locked":
        return "Checks locked: " + ", ".join(f"{g['name']} {len(g['tests'])}" for g in e["today"])
    if kind == "built":
        return "Built: " + ", ".join(e["changed"])
    if kind == "checked":
        lines = []
        for g in e["results"]:
            lines.append(f"{g['name']} {sum(t['ok'] for t in g['tests'])}/{len(g['tests'])}")
            lines += [f"  failed: {t['name']} ({((t.get('error') or {}).get('message') or '').partition(chr(10))[0]})" for t in g["tests"] if not t["ok"]]
        return gap.join(lines)
    if kind == "settled":
        return gap.join(["Referee:", *(f"{r['fault']} is wrong: {r['check']}{gap}  {r['why']}" + (f"{gap}  new rule: {r['newRule']}" if r["newRule"] else "") for r in e["rulings"])])
    if kind == "reviewed":
        return gap.join(["Review:", *(f"{p['severity']}, {'proven' if p['proven'] else 'not proven'}: {p['title']}" for p in e["problems"])]) if e["problems"] else "Review: no problems found"
    if kind == "released":
        return f"Released {e['release']['product']} {e['release']['version']}"
    if kind == "decision":
        return f"Decision ({e['owner']}): {e['choice']}, by {e['by']}"
    if kind == "finished":
        return f"{e['outcome']}: {e['reason']}"
    return None


def show(event):
    line = describe(event)
    if line:
        seconds = event["t"] // 1000
        print(f"{seconds // 60:02}:{seconds % 60:02}  {line}", flush=True)


def ask(q):
    print(f"\n{q['question']}")
    for i, o in enumerate(q["options"], 1):
        print(f"  {i}. {o['label']}{' (suggested)' if o['id'] == q['recommended'] else ''}")
    while True:
        answer = input("Your choice: ").strip()
        if answer.isdecimal() and 1 <= int(answer) <= len(q["options"]):
            return {"choice": q["options"][int(answer) - 1]["id"], "by": "person"}


def main():
    parser = argparse.ArgumentParser(prog="python3 -m app_line.factory.cli", description="Takes one request through the first version of the factory.")
    what = parser.add_mutually_exclusive_group(required=True)
    what.add_argument("request", nargs="?", choices=sorted(f.stem for f in (ROOT / "requests").glob("*.json")))
    what.add_argument("--idea", help="what someone needs, in a sentence or two")
    parser.add_argument("--accept-recommended", action="store_true", help="take every suggested choice without asking")
    given = parser.parse_args()
    request = own_idea(given.idea) if given.idea else json.loads((ROOT / "requests" / f"{given.request}.json").read_text("utf-8"))
    out = ROOT / "live-runs" / request["id"]
    decide = (lambda q: {"choice": q["recommended"], "by": "recording"}) if given.accept_recommended else ask
    result = run_request(request, decide=decide, out_dir=out, emit=show)
    print(f"\nSaved to {out.relative_to(ROOT.parent)}. Model use: ${result['spent']:.2f} at list price.")


if __name__ == "__main__":
    main()
