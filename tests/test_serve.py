"""The live server: one build at a time, and only from this computer's own page."""

import json
import shutil
import tempfile
import threading
import unittest
import urllib.error
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

from factory.serve import FactoryServer

WORDS = "Check supplier invoices against orders every Friday."


class Serving(unittest.TestCase):
    def open(self, build):
        folder = Path(tempfile.mkdtemp(prefix="factory-serve-"))
        self.addCleanup(shutil.rmtree, folder, ignore_errors=True)
        (folder / "site").mkdir()
        (folder / "site/index.html").write_text("<h1>Factory</h1>")
        (folder / "secret.json").write_text("{}")
        server = FactoryServer(0, build=build, site=folder / "site", live_dir=folder / "live")
        threading.Thread(target=server.serve_forever, daemon=True).start()
        self.addCleanup(server.server_close)
        self.addCleanup(server.shutdown)
        return server

    def ask(self, server, path, body=None, **headers):
        data = None if body is None else json.dumps(body).encode()
        request = urllib.request.Request(server.url + path, data=data, headers={"content-type": "application/json", **headers})
        try:
            with urllib.request.urlopen(request, timeout=5) as answer:
                return answer.status, answer.read().decode(), answer.headers
        except urllib.error.HTTPError as error:
            with error:
                return error.code, error.read().decode(), error.headers

    def test_the_page_can_start_one_build_at_a_time_and_other_sites_cannot_start_any(self):
        finish = threading.Event()
        self.addCleanup(finish.set)

        def build(request, out_dir, emit):
            emit({"t": 0, "type": "request"})
            finish.wait(5)
            emit({"t": 1, "type": "finished", "outcome": "stopped", "reason": ""})

        server = self.open(build)

        def post(words, **headers):
            return self.ask(server, "/api/builds", {"words": words}, **headers)[0]

        self.assertEqual(post("Too short"), 400)
        self.assertEqual(post(WORDS, origin="https://elsewhere.example"), 403)
        self.assertEqual(post(WORDS, host="elsewhere.example"), 403)
        self.assertEqual(post(WORDS, **{"content-type": "text/plain"}), 415)
        self.assertEqual(self.ask(server, "/api/builds", ["words"])[0], 400)
        self.assertEqual(post("x" * 30_000), 400)
        self.assertEqual(post(WORDS, origin=server.url), 201)
        self.assertEqual(post(WORDS), 409)

    def test_only_the_website_is_served(self):
        server = self.open(lambda *given, **more: None)
        status, page, headers = self.ask(server, "/")
        self.assertEqual((status, page, headers["x-frame-options"]), (200, "<h1>Factory</h1>", "DENY"))
        for path in ("/../secret.json", "/..%2fsecret.json", "/live/..%2f..%2fsecret.json", "//etc/hosts", "/%00", "/api/other", "/missing.js"):
            self.assertEqual(self.ask(server, path)[0], 404, path)

    def test_a_live_order_says_when_it_began_and_what_the_factory_already_knew(self):
        knew, go = {"skills": 6, "lessons": [{"from": "earlier", "lesson": "Copy values exactly."}]}, threading.Event()

        def build(request, out_dir, emit):
            go.wait(5)
            out_dir.mkdir(parents=True)
            (out_dir / "record.json").write_text(json.dumps({"knew": knew}))
            emit({"t": 5, "type": "blueprint", "blueprint": {"name": "Plan"}})
            raise RuntimeError("Ran out of time")

        server = self.open(build)
        made = json.loads(self.ask(server, "/api/builds", {"words": WORDS})[1])["id"]
        self.assertEqual(json.loads(self.ask(server, "/api/health")[1])["build"], made)
        with urllib.request.urlopen(f"{server.url}/api/builds/{made}/events", timeout=5) as stream:
            first = json.loads(stream.readline()[6:])
            go.set()
            plan, end = [json.loads(m[6:]) for m in stream.read().decode().strip().split("\n\n")]
        began = datetime.fromisoformat(first["system"]["startedAt"].replace("Z", "+00:00"))
        self.assertLess(abs((datetime.now(timezone.utc) - began).total_seconds()), 5)
        self.assertEqual((plan["system"]["knew"], plan["system"]["events"][-1]["type"]), (knew, "blueprint"))
        self.assertEqual(end["event"]["reason"], "Ran out of time")
        again = self.ask(server, f"/api/builds/{made}/events")[1]
        self.assertIn("Ran out of time", again, "someone who opens the page later still sees how it ended")


if __name__ == "__main__":
    unittest.main()
