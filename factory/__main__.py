"""The command line. Run `python3 -m factory --help` to see what it can do."""

import argparse
import json
import os
import shutil
import subprocess
import sys

from .build import SYSTEMS, build_system, load
from .export import ROOT, prepare
from .serve import FactoryServer
from .team import run_team
from .verify import verify

REQUESTS = ROOT / "factory/requests"


def start(port, rebuild=True):
    if rebuild:
        npm = shutil.which("npm")
        if not npm:
            sys.exit("Node.js isn't installed. See https://nodejs.org")
        if not (ROOT / "demo/node_modules").exists():
            subprocess.run([npm, "--prefix", "demo", "ci", "--no-fund", "--no-audit"], cwd=ROOT, check=True)
        subprocess.run([npm, "--prefix", "demo", "run", "build"], cwd=ROOT, check=True)
    server = FactoryServer(port)
    print(f"The factory is open at {server.url}", flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nClosed")


def describe(e):
    """One line for each thing worth telling the person who is waiting."""
    kind = e["type"]
    if kind == "request":
        return "Request received"
    if kind == "making":
        return f"{e['maker']} starts {e['part']}"
    if kind == "made":
        return f"{e['maker']} finished {e['part']} (${e['usd']:.2f}, {e['seconds']}s)"
    if kind == "sent-back":
        return "\n    ".join([f"Sent back: {e['part']}", *e["problems"]])
    if kind == "blueprint":
        return f"Blueprint: {e['blueprint']['name']}"
    if kind == "tests":
        return f"{e['count']} tests written"
    if kind == "part-tests":
        return f"Part tests: {sum(r['ok'] for r in e['results'])} of {len(e['results'])}"
    if kind == "run":
        return f"Team test {e['scenario']}: {e['passed']} of {e['total']} (${e['usd']:.2f}, {e['seconds']}s) {e.get('error', '')}".rstrip()
    if kind == "repair":
        return f"Repair: {e['cause']} -> {e['change']}"
    if kind == "reused":
        return f"Reused {e['from']}"
    if kind == "finished":
        return f"{e['outcome']}. {e['reason']}".rstrip()
    return None


def build(name, again):
    if (SYSTEMS / name).exists() and not again:
        sys.exit(f"systems/{name} already holds a recorded build. Add --again to replace it.")

    def emit(event):
        line = describe(event)
        if line:
            print(f"{event['t'] // 1000:4}s  {line}", flush=True)

    record = build_system(load(REQUESTS / f"{name}.json"), emit=emit)
    print(f"${record['usd']:.2f}, {round(record['seconds'])} seconds")
    return record["outcome"] == "released"


def run(name, ask):
    folder = SYSTEMS / name
    out = run_team(folder / "plugin", name, load(folder / "record.json")["blueprint"], ask, on_move=lambda m: print(f"{m['t'] / 1000:.1f}s  {m['agent']}  {m['type']}  {m.get('tool', '')}".rstrip(), flush=True))
    print(json.dumps(out["result"], indent=2, ensure_ascii=False))


def main():
    parser = argparse.ArgumentParser(prog="python3 -m factory", description="Describe a piece of business work. Get a tested team of AI agents that does it.")
    todo = parser.add_subparsers(dest="command", required=True, metavar="command")
    opens = todo.add_parser("start", help="open the demo and take live orders")
    opens.add_argument("--port", type=int, default=int(os.environ.get("PORT", 4310)))
    opens.add_argument("--no-build", action="store_true", help="use the screens that are already built")
    makes = todo.add_parser("build", help="build one of the saved requests")
    makes.add_argument("request", choices=sorted(f.stem for f in REQUESTS.glob("*.json")))
    makes.add_argument("--again", action="store_true", help="replace the recorded build")
    asks = todo.add_parser("run", help="give a finished team a new job")
    asks.add_argument("team", choices=sorted(f.parent.name for f in SYSTEMS.glob("*/record.json")))
    asks.add_argument("job", help="what you need, in plain words")
    todo.add_parser("verify", help="repeat every part test and rescore every recorded job, without a model")
    todo.add_parser("prepare", help="copy the finished teams into the website")
    given = parser.parse_args()
    if given.command == "start":
        return start(given.port, not given.no_build)
    if given.command == "build":
        return sys.exit(0 if build(given.request, given.again) else 1)
    if given.command == "run":
        return run(given.team, given.job)
    if given.command == "prepare":
        return prepare()
    from app_line.factory.verify import verify as verify_first_version

    results = [verify(), verify_first_version()]
    sys.exit(0 if all(results) else 1)


if __name__ == "__main__":
    main()
