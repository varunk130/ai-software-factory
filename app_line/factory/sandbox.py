"""Runs the tests for a small web app that an agent wrote. The product and its tests are JavaScript.

The macOS sandbox in factory/sandbox.py is the barrier. Node.js adds its own limits, and guard.mjs
takes away what a product has no use for.
"""

import json
import re
import secrets
import shutil
import subprocess
import tempfile
import threading
from pathlib import Path

from factory.build import at_once
from factory.sandbox import CAN_LOCK_DOWN, CLEAN, command

HERE = Path(__file__).parent
LIMIT = 5_000_000


def run_checks(product_dir, groups, timeout=20, recorded=False):
    """groups: {"House checks": {"house.test.js": "source"}}. Returns the results for each group.

    recorded: the code is already saved in this repository, so it may be rerun without the macOS sandbox.
    """
    if not CAN_LOCK_DOWN and not recorded:
        raise RuntimeError("New code is only run on macOS, where the system can lock it down. The recordings work everywhere.")
    base = Path(tempfile.mkdtemp(prefix="factory-check-")).resolve()
    box = base / "box"
    try:
        tests_dir = Path(product_dir) / "tests"
        shutil.copytree(product_dir, box, ignore=lambda folder, names: ["tests"] if Path(folder) == Path(product_dir) and tests_dir.exists() else [])
        for file in ("reporter.mjs", "guard.mjs"):
            shutil.copyfile(HERE / file, box / file)

        def check(i, name, files):
            folder = box / f"checks-{i}"
            folder.mkdir()
            tests = []
            for file, source in files.items():
                (folder / file).write_text(source, "utf-8")
                tests += [{**t, "file": file} for t in _run_file(box, folder / file, source, timeout)]
            return {"name": name, "tests": tests}

        return at_once([lambda i=i, name=name, files=files: check(i, name, files) for i, (name, files) in enumerate(groups.items())])
    finally:
        shutil.rmtree(base, ignore_errors=True)


def names_in(source):
    """The names written in a test file, so a test that never reports is noticed."""
    found = re.findall(r"""^[ \t]*(?:test|it)\(\s*("(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*')""", source, re.M)
    return [json.loads(t if t[0] == '"' else '"' + t[1:-1].replace("\\'", "'").replace('"', '\\"') + '"') for t in found]


def _broken(message):
    return {"name": "The file can be loaded", "ok": False, "error": {"name": "LoadError", "message": message}}


def _run_limited(args, cwd, env, timeout):
    """Runs a program, and stops it when it takes too long or prints too much."""
    child = subprocess.Popen(args, cwd=cwd, env=env, stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=subprocess.PIPE)
    kept = {"out": b"", "err": b""}

    def keep(name, pipe):
        while more := pipe.read1(65536):
            if len(kept[name]) + len(more) > LIMIT:
                child.kill()
            kept[name] = (kept[name] + more)[:LIMIT]

    readers = [threading.Thread(target=keep, args=pair) for pair in (("out", child.stdout), ("err", child.stderr))]
    clock = threading.Timer(timeout, child.kill)
    for each in [*readers, clock]:
        each.start()
    child.wait()
    clock.cancel()
    for reader in readers:
        reader.join()
    child.stdout.close()
    child.stderr.close()
    return child.returncode, kept["out"].decode("utf-8", "replace"), kept["err"].decode("utf-8", "replace")


def _run_file(box, file, source, timeout):
    key = secrets.token_hex(24)
    args = ["--permission", f"--allow-fs-read={box}", "--disallow-code-generation-from-strings", "--disable-sigusr1", "--max-old-space-size=512", "--import", str(box / "guard.mjs"), "--test-reporter", str(box / "reporter.mjs"), str(file)]
    code, out, err = _run_limited(command(box, args), box, {**CLEAN, "FACTORY_KEY": key}, timeout)
    lines = [line[len(key):] for line in out.split("\n") if line.startswith(key)]
    tests = [t for t in (json.loads(line) for line in lines if line != "end") if t["name"] != str(file)]
    if not tests:
        return [_broken(err.replace(str(box), "")[:600] or f"The file stopped with code {code} and ran no tests")]
    seen = {t["name"] for t in tests}
    tests += [{"name": name, "ok": False, "error": {"name": "NoResult", "message": "This test never gave a result"}} for name in dict.fromkeys(names_in(source)) if name not in seen]
    # Zero means every test passed and one means some failed. Anything else is a crash or a stop.
    passed = all(t["ok"] for t in tests)
    finished = lines[-1] == "end" and (code == 1 or (code == 0 and passed))
    if not finished or (code == 1 and passed):
        tests.append({"name": "The file runs to the end", "ok": False, "error": {"name": "NoResult", "message": f"The file stopped early, with code {code}"}})
    return tests


def read_tests(folder):
    return {f.name: f.read_text("utf-8") for f in sorted(Path(folder).glob("*.test.js"))}
