#!/usr/bin/env python3
"""Download conn-gateway capture sessions over HTTP and verify CONNCAP1 locally.

    python3 scripts/fetch_captures.py --host conn-gateway.local --out captures
    python3 scripts/fetch_captures.py --host conn-gateway.local --out captures --erase-after-verify

Uses curl -4. Does not change the Mac Wi-Fi network. POST /capture/erase runs
only after every listed session is downloaded and verified, and only when
--erase-after-verify is set. Never commit downloaded files.
"""

from __future__ import annotations

import argparse
import json
import subprocess
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from read_capture import CaptureError, verify_path

DEFAULT_HOSTS = ("conn-gateway.local", "192.168.8.1")


def curl(url: str, dest: Path | None = None, method: str = "GET") -> bytes:
    command = ["curl", "-4", "-fsS", "--connect-timeout", "5", "--max-time", "120", "-X", method, url]
    if dest is not None:
        dest.parent.mkdir(parents=True, exist_ok=True)
        command.extend(["-o", str(dest)])
        subprocess.run(command, check=True)
        return dest.read_bytes()
    result = subprocess.run(command, check=True, capture_output=True)
    return result.stdout


def session_ids(payload) -> list[int]:
    if isinstance(payload, list):
        items = payload
    elif isinstance(payload, dict):
        items = payload.get("sessions") or payload.get("captures") or payload.get("items") or []
    else:
        raise CaptureError("capture list is not JSON")
    ids = []
    for item in items:
        if isinstance(item, int):
            ids.append(item)
        elif isinstance(item, dict):
            value = item.get("session", item.get("id", item.get("n")))
            if value is None:
                raise CaptureError(f"session entry missing id: {item!r}")
            ids.append(int(value))
        else:
            raise CaptureError(f"unsupported session entry: {item!r}")
    if not ids:
        raise CaptureError("gateway listed no capture sessions")
    return ids


def download_name(session: int) -> str:
    return f"conn-capture-{session:04d}.bin"


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--host", action="append", dest="hosts",
                        help="gateway host or IPv4 address; repeatable")
    parser.add_argument("--out", type=Path, default=Path("captures"))
    parser.add_argument("--erase-after-verify", action="store_true",
                        help="POST /capture/erase after every listed session is verified")
    args = parser.parse_args()
    hosts = args.hosts or list(DEFAULT_HOSTS)

    last_error = None
    listing = None
    host = None
    for candidate in hosts:
        try:
            listing = json.loads(curl(f"http://{candidate}/captures"))
            host = candidate
            break
        except (subprocess.CalledProcessError, json.JSONDecodeError, OSError) as error:
            last_error = error
    if listing is None or host is None:
        sys.exit(f"could not list captures from {hosts}: {last_error}")

    sessions = session_ids(listing)
    verified = []
    for session in sessions:
        dest = args.out / download_name(session)
        curl(f"http://{host}/captures/{session}.bin", dest)
        summary = verify_path(dest)
        if summary["damaged"] or summary["recordCount"] == 0:
            sys.exit(f"session {session} failed verification: {summary}")
        verified.append(summary)
        print(
            f"verified session {session}: {summary['recordCount']} records, "
            f"{summary['spanSeconds']} s -> {dest}"
        )

    if len(verified) != len(sessions):
        sys.exit("not every listed session was verified; refusing to erase")

    if args.erase_after_verify:
        curl(f"http://{host}/capture/erase", method="POST")
        print("erased gateway captures after local verification")
    else:
        print("left gateway captures in place; pass --erase-after-verify only after every session is saved")


if __name__ == "__main__":
    main()
