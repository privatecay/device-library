#!/usr/bin/env python3
"""Verify a conn-gateway CONNCAP1 download and print a public-safe summary.

    python3 scripts/read_capture.py captures/session.bin

Format is documented in conn-gateway src/recorder.h. This reader never prints
serial numbers, unique identity numbers, boat names, or network addresses.
"""

from __future__ import annotations

import argparse
import collections
import struct
import sys
from pathlib import Path

FILE_HEADER = struct.Struct("<8sHHI")
RECORD = struct.Struct("<IIBBH8s")
ID_DAMAGED = 0x7FFFFFFF
MAGIC = b"CONNCAP1"


class CaptureError(ValueError):
    pass


def read_header(data: bytes):
    if len(data) < FILE_HEADER.size:
        raise CaptureError("file is shorter than a CONNCAP1 header")
    magic, version, record_size, count = FILE_HEADER.unpack(data[: FILE_HEADER.size])
    if magic != MAGIC or version != 1 or record_size != RECORD.size:
        raise CaptureError(
            f"not a conn-gateway capture (magic={magic!r} version={version} size={record_size})"
        )
    expected = FILE_HEADER.size + count * RECORD.size
    if len(data) < expected:
        raise CaptureError("file is shorter than its header says")
    return count, expected


def iter_records(data: bytes):
    count, _ = read_header(data)
    offset = FILE_HEADER.size
    for _ in range(count):
        time_ms, id_flags, dlc, _, boot, payload = RECORD.unpack(
            data[offset : offset + RECORD.size]
        )
        offset += RECORD.size
        yield {
            "time_ms": time_ms,
            "damaged": id_flags == ID_DAMAGED,
            "id": id_flags & 0x1FFFFFFF,
            "rtr": bool(id_flags & (1 << 29)),
            "extended": bool(id_flags & (1 << 30)),
            "dlc": dlc,
            "boot": boot,
            "data": payload[: min(dlc, 8)],
        }


def verify_path(path: Path) -> dict:
    data = path.read_bytes()
    count, expected = read_header(data)
    records = list(iter_records(data))
    damaged = sum(r["damaged"] for r in records)
    good = [r for r in records if not r["damaged"]]
    boots = collections.Counter(r["boot"] for r in good)
    span = 0.0
    if good:
        span = (good[-1]["time_ms"] - good[0]["time_ms"]) / 1000
    return {
        "path": str(path),
        "bytes": len(data),
        "expectedBytes": expected,
        "recordCount": count,
        "damaged": damaged,
        "frames": len(good),
        "boots": dict(sorted(boots.items())),
        "spanSeconds": round(span, 3),
        "trailingBytes": len(data) - expected,
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("path", type=Path)
    args = parser.parse_args()
    try:
        summary = verify_path(args.path)
    except (OSError, CaptureError) as error:
        sys.exit(str(error))
    print(
        f"{summary['recordCount']} records, {summary['damaged']} damaged, "
        f"{summary['frames']} frames, {summary['spanSeconds']} s"
    )
    for boot, frames in summary["boots"].items():
        print(f"  boot {boot}: {frames} frames")
    if summary["trailingBytes"]:
        print(f"  trailing bytes: {summary['trailingBytes']}")
    if summary["damaged"]:
        sys.exit(1)


if __name__ == "__main__":
    main()
