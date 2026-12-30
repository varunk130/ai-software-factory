"""Turns finished systems into files the website can load."""

import json
import shutil
import zipfile
from pathlib import Path

ROOT = Path(__file__).parent.parent
ORDER = ["renewal-desk", "launch-crew", "partner-desk", "invoice-check"]


def compact(file, value):
    file.write_text(json.dumps(value, ensure_ascii=False, separators=(",", ":")), "utf-8")


def export_system(source, out_dir, system):
    """Writes the record, the runs, every file and a plugin to download."""
    source, target = Path(source), Path(out_dir) / system
    shutil.rmtree(target, ignore_errors=True)
    target.mkdir(parents=True)
    compact(target / "record.json", json.loads((source / "record.json").read_text("utf-8")))
    if (source / "runs").exists():
        shutil.copytree(source / "runs", target / "runs")
    plugin = source / "plugin"
    if not plugin.exists():
        return
    files = {f.relative_to(plugin).as_posix(): f.read_text("utf-8") for f in sorted(plugin.rglob("*")) if f.is_file()}
    compact(target / "files.json", files)
    with zipfile.ZipFile(target / f"{system}.zip", "w") as bundle:
        for name, text in files.items():
            # A fixed date, so the same plugin always gives the same file.
            entry = zipfile.ZipInfo(f"{system}/{name}", (2026, 1, 1, 0, 0, 0))
            entry.external_attr = 0o644 << 16
            bundle.writestr(entry, text)


def prepare(public=ROOT / "demo/public"):
    """Copies every released system, and the app from the first version, into the website."""
    for old in ("systems", "apps"):
        shutil.rmtree(public / old, ignore_errors=True)
    (public / "systems").mkdir(parents=True)
    released = [f.parent.name for f in sorted((ROOT / "systems").glob("*/record.json")) if json.loads(f.read_text("utf-8"))["outcome"] == "released"]
    released.sort(key=lambda system: ORDER.index(system) if system in ORDER else len(ORDER))
    for system in released:
        export_system(ROOT / "systems" / system, public / "systems", system)
    compact(public / "systems/index.json", released)
    shutil.copytree(ROOT / "app_line/runs/helix-ai-spend/product", public / "apps/tool-budget", ignore=shutil.ignore_patterns("tests"))
    print(f"Prepared {len(released)} systems")
