"""The macOS sandbox for code that an agent wrote.

The operating system stops that code from reaching the network, writing files, reading anything
but its own folder, starting programs or signalling other ones.
"""

import json
import os
import shutil
import sys
from pathlib import Path

SANDBOX = "/usr/bin/sandbox-exec"
CAN_LOCK_DOWN = sys.platform == "darwin" and os.path.exists(SANDBOX)
CLEAN = {"PATH": "/usr/bin:/bin"}


def node():
    """The parts an agent writes are JavaScript, so they run in Node.js."""
    found = shutil.which("node")
    if not found:
        raise RuntimeError("Node.js isn't installed. See https://nodejs.org")
    return os.path.realpath(found)


def profile(box):
    program, folder = json.dumps(node(), ensure_ascii=False), json.dumps(str(Path(box).resolve()), ensure_ascii=False)
    return f"""(version 1)
(allow default)
(deny network*)
(deny file-write*)
(allow file-write-data (literal "/dev/null"))
(deny file-read*)
(allow file-read-metadata)
(allow file-read* (literal "/") (literal {program}) (subpath {folder}) (subpath "/usr/lib") (subpath "/System") (subpath "/private/var/db/dyld") (literal "/dev/null") (literal "/dev/random") (literal "/dev/urandom"))
(deny signal)
(allow signal (target self))
(deny process-fork)
(deny process-exec*)
(allow process-exec* (literal {program}))"""


def command(box, args):
    """The full command for running Node.js inside the sandbox, where there is one."""
    return [SANDBOX, "-p", profile(box), node(), *args] if CAN_LOCK_DOWN else [node(), *args]
