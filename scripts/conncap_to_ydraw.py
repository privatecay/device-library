#!/usr/bin/env python3
"""Convert a verified CONNCAP1 download to YDWG RAW text.

    python3 scripts/conncap_to_ydraw.py captures/session.bin captures/session.ydraw

The output header omits boat names, hostnames, and addresses. Keep both files
in the gitignored captures/ directory.
"""

from __future__ import annotations

import argparse
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from read_capture import CaptureError, iter_records, read_header


def format_time(time_ms: int) -> str:
    day_ms = 24 * 60 * 60 * 1000
    tod = time_ms % day_ms
    hours, rem = divmod(tod, 3_600_000)
    minutes, rem = divmod(rem, 60_000)
    seconds, millis = divmod(rem, 1000)
    return f"{hours:02d}:{minutes:02d}:{seconds:02d}.{millis:03d}"


def convert(src: Path, dest: Path) -> int:
    data = src.read_bytes()
    count, _ = read_header(data)
    lines = ["# conn-gateway CONNCAP1 converted to YDWG RAW"]
    written = 0
    for record in iter_records(data):
        if record["damaged"] or record["rtr"] or not record["extended"]:
            continue
        payload = " ".join(f"{byte:02X}" for byte in record["data"])
        lines.append(f"{format_time(record['time_ms'])} R {record['id']:08X} {payload}".rstrip())
        written += 1
    dest.parent.mkdir(parents=True, exist_ok=True)
    dest.write_text("\n".join(lines) + "\n", encoding="utf8")
    return written if written <= count else written


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path)
    parser.add_argument("destination", type=Path)
    args = parser.parse_args()
    try:
        frames = convert(args.source, args.destination)
    except (OSError, CaptureError) as error:
        sys.exit(str(error))
    print(f"wrote {frames} frames to {args.destination}")


if __name__ == "__main__":
    main()
