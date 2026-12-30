"""Opens the demo on this computer and lets it start real builds."""

import json
import queue
import re
import threading
import time
from datetime import datetime, timezone
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import unquote, urlsplit

from .build import build_system
from .export import ROOT, export_system
from .sandbox import CAN_LOCK_DOWN

TYPES = {".html": "text/html; charset=utf-8", ".js": "text/javascript", ".mjs": "text/plain; charset=utf-8", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".woff2": "font/woff2", ".zip": "application/zip"}
HEADERS = {"content-security-policy": "frame-ancestors 'none'; object-src 'none'; base-uri 'none'", "x-frame-options": "DENY", "x-content-type-options": "nosniff", "referrer-policy": "no-referrer", "cache-control": "no-store"}
LONGEST = 20_000


class Job:
    """One live build, and every browser tab that is watching it."""

    def __init__(self, job_id, words):
        self.id, self.began = job_id, time.monotonic()
        self.request = {"id": job_id, "team": "Your order", "customer": "", "from": "You", "words": words}
        self.system = {
            "id": job_id, "request": self.request, "startedAt": datetime.now(timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z"),
            "outcome": "building", "usd": 0, "seconds": 0, "blueprint": None, "knew": {"skills": 0, "lessons": []}, "lessons": [], "events": [],
        }
        self.lock, self.watchers = threading.RLock(), []

    def start(self, build, live_dir):
        out = live_dir / self.id

        def emit(event):
            with self.lock:
                self.system["events"].append(event)
                if event["type"] == "blueprint":
                    self.system["blueprint"] = event["blueprint"]
                saved = (out / "record.json").exists()
                # Runs and files have to be ready before the page asks for them.
                if event["type"] in ("run", "finished") and saved:
                    export_system(out, live_dir / ".web", self.id)
                if event["type"] == "finished":
                    self.system["outcome"] = event["outcome"]
                # What the factory already knew is in the saved record by the time the plan is ready.
                planned = event["type"] == "blueprint" and saved
                if planned:
                    self.system["knew"] = json.loads((out / "record.json").read_text("utf-8"))["knew"]
                message = json.dumps({"system": self.system} if planned else {"event": event})
                for watcher in self.watchers:
                    watcher.put(message)
                    if event["type"] == "finished":
                        watcher.put(None)

        def run():
            try:
                build(self.request, out_dir=out, emit=emit)
            except Exception as error:
                if self.system["outcome"] == "building":
                    emit({"t": round((time.monotonic() - self.began) * 1000), "type": "finished", "outcome": "stopped", "reason": str(error)})

        threading.Thread(target=run, daemon=True).start()

    def watch(self):
        """A queue that starts with everything so far. None means the build is over."""
        watcher = queue.Queue()
        with self.lock:
            watcher.put(json.dumps({"system": self.system}))
            if self.system["outcome"] == "building":
                self.watchers.append(watcher)
            else:
                watcher.put(json.dumps({"event": self.system["events"][-1]}))
                watcher.put(None)
        return watcher


class Refused(Exception):
    def __init__(self, status, message):
        super().__init__(message)
        self.status = status


class Handler(BaseHTTPRequestHandler):
    server: "FactoryServer"

    def log_message(self, *args):
        pass

    def do_GET(self):
        self.answer(self.get)

    def do_POST(self):
        self.answer(self.post)

    def answer(self, act):
        try:
            # Read first, so a refusal can still be delivered.
            self.body = self.read_body()
            # Other websites open in the same browser must not be able to start builds.
            if self.headers.get("host") not in self.server.hosts:
                raise Refused(403, "This address is not allowed")
            act(unquote(urlsplit(self.path).path))
        except Refused as error:
            self.json(error.status, {"error": str(error)})
        except (BrokenPipeError, ConnectionResetError):
            pass

    def read_body(self):
        try:
            length = int(self.headers.get("content-length") or 0)
        except ValueError:
            raise Refused(400, "The length of the request is not a number") from None
        if not 0 <= length <= LONGEST:
            raise Refused(400, "That is too long")
        return self.rfile.read(length)

    def get(self, path):
        server = self.server
        if path == "/api/health":
            return self.json(200, {"factory": CAN_LOCK_DOWN, "build": server.latest.id if server.latest else None})
        events = re.fullmatch(r"/api/builds/(yours-[a-z0-9]+)/events", path)
        if events and events[1] in server.jobs:
            return self.follow(server.jobs[events[1]])
        if path.startswith("/live/"):
            return self.file(server.live_dir / ".web", path.removeprefix("/live/"))
        if path.startswith("/api/"):
            raise Refused(404, "Not found")
        self.file(server.site, path[1:] or "index.html")

    def post(self, path):
        origin = self.headers.get("origin")
        if origin and origin.removeprefix("http://") not in self.server.hosts:
            raise Refused(403, "Requests from other sites are not allowed")
        if self.headers.get_content_type() != "application/json":
            raise Refused(415, "Send JSON")
        if path != "/api/builds":
            raise Refused(404, "Not found")
        try:
            sent = json.loads(self.body)
        except ValueError:
            raise Refused(400, "Send JSON") from None
        words = str(sent.get("words") or "").strip() if isinstance(sent, dict) else ""
        self.json(201, {"id": self.server.order(words)})

    def follow(self, job):
        self.send_response(200)
        self.send_header("content-type", "text/event-stream")
        self.send_header("cache-control", "no-store")
        self.end_headers()
        watcher = job.watch()
        try:
            while (message := watcher.get()) is not None:
                self.wfile.write(f"data: {message}\n\n".encode())
        finally:
            with job.lock:
                if watcher in job.watchers:
                    job.watchers.remove(watcher)

    def file(self, folder, path):
        folder = folder.resolve()
        full = (folder / path).resolve() if "\0" not in path else folder
        if not full.is_relative_to(folder) or not full.is_file():
            raise Refused(404, "Not found")
        self.send(200, TYPES.get(full.suffix, "application/octet-stream"), full.read_bytes(), HEADERS)

    def json(self, status, value):
        self.send(status, "application/json", json.dumps(value).encode(), {"cache-control": "no-store"})

    def send(self, status, kind, content, headers):
        self.send_response(status)
        for name, value in {"content-type": kind, "content-length": str(len(content)), **headers}.items():
            self.send_header(name, value)
        self.end_headers()
        self.wfile.write(content)


class FactoryServer(ThreadingHTTPServer):
    daemon_threads = True

    def __init__(self, port=4310, build=build_system, site=ROOT / "demo/dist", live_dir=ROOT / "live-runs/systems"):
        """`build` can be replaced in tests, so no model is needed."""
        super().__init__(("127.0.0.1", port), Handler)
        port = self.server_address[1]
        self.hosts = {f"127.0.0.1:{port}", f"localhost:{port}"}
        self.url = f"http://127.0.0.1:{port}"
        self.build, self.site, self.live_dir = build, Path(site), Path(live_dir)
        self.jobs, self.latest, self.lock = {}, None, threading.Lock()

    def order(self, words):
        with self.lock:
            if self.latest and self.latest.system["outcome"] == "building":
                raise Refused(409, "A build is already running. Wait for it to finish.")
            if not 30 <= len(words) <= 2000:
                raise Refused(400, "Describe the work in 30 to 2,000 characters")
            job = Job(f"yours-{time.time_ns() // 1_000_000:x}", words)
            self.jobs[job.id] = self.latest = job
            job.start(self.build, self.live_dir)
            return job.id
