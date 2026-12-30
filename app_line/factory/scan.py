"""Fixed checks on the files themselves. No model is involved.

They catch mistakes early and give clear messages. Code written to hide something can get past them,
so the limits are in sandbox.py and guard.mjs.
"""

import re
from pathlib import Path

BANNED = [
    (re.compile(r"\b(?:fetch|XMLHttpRequest|WebSocket|EventSource|sendBeacon)\b\s*\(?"), "calls the network"),
    (re.compile(r"\beval\s*\(|new\s+Function\s*\("), "runs text as code"),
    (re.compile(r"\b(?:localStorage|sessionStorage|indexedDB|document\.cookie)\b"), "stores data in the browser"),
    (re.compile(r"\bprocess\.|child_process|node:(?!test|assert)"), "reaches the computer it runs on"),
    (re.compile(r"<script|<iframe|https?://", re.I), "loads something from outside"),
]


def imports_of(code):
    """Import statements start a line, so the word "from" inside a page's text is not mistaken for one."""
    fixed = re.findall(r"""(?:^|;)\s*(?:import|export)\b(?:[\w\s{},*$]*?\bfrom)?\s*["']([^"']+)["']""", code, re.M)
    return fixed + re.findall(r"""\bimport\s*\(\s*["'`]?([^"'`)]*)""", code)


def files_in(folder):
    folder = Path(folder)
    return sorted(f.relative_to(folder).as_posix() for f in folder.rglob("*") if f.is_file())


def scan(before_dir, after_dir, editable):
    before_dir, after_dir = Path(before_dir), Path(after_dir)
    before, after = files_in(before_dir), files_in(after_dir)

    def allowed(file):
        return any(file.startswith(e) if e.endswith("/") else file == e for e in editable)

    def is_changed(file):
        return file not in before or file not in after or (before_dir / file).read_bytes() != (after_dir / file).read_bytes()

    changed = [f for f in dict.fromkeys([*before, *after]) if is_changed(f)]
    source = {f: (after_dir / f).read_text("utf-8") for f in changed if f.startswith("src/") and f in after}
    banned = [f"{f} {what}" for f, code in source.items() for pattern, what in BANNED if pattern.search(re.sub(r"^\s*//.*$", "", code, flags=re.M))]
    packages = [f"{f} imports {p}" for f, code in source.items() for p in imports_of(code) if not re.fullmatch(r"\./[\w-]+\.js", p)]

    def row(name, problems):
        return {"name": name, "ok": not problems, **({"error": {"name": "Problem", "message": "; ".join(problems)}} if problems else {})}

    return {
        "changed": changed,
        "tests": [
            row("Only files the builder is allowed to edit were changed", [f for f in changed if not allowed(f)]),
            row("Existing tests were left alone", [f for f in before if f.startswith("tests/") and f in changed]),
            row("No network, storage or outside code", banned),
            row("No new packages", packages),
        ],
    }
