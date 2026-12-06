#!/usr/bin/env python3
"""Vendor a complete, pinned GTADB Day tile pyramid. No live map-site requests."""
import argparse
import json
import shutil
import subprocess
import tempfile
from pathlib import Path

COMMIT = "7c64dae0f7ca1a7487b4ef0655b0efafbc2b98c1"
RANGES = [[0,0,2,3],[1,1,5,6],[2,2,10,12],[4,4,20,25],[8,8,41,51],[17,17,83,103],[34,34,167,206]]
REPO = Path(__file__).resolve().parents[1]
DEST = REPO / "map" / "gtadb"
MIB = 1024 * 1024

def jpeg_dimensions(data):
    if data[:2] != b"\xff\xd8" or data[-2:] != b"\xff\xd9":
        raise ValueError("not a complete JPEG")
    pos = 2
    sof = {0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf}
    while pos < len(data):
        if data[pos] != 0xff:
            raise ValueError("bad JPEG marker")
        while pos < len(data) and data[pos] == 0xff:
            pos += 1
        marker = data[pos]
        pos += 1
        if marker in sof:
            return (int.from_bytes(data[pos+5:pos+7], "big"), int.from_bytes(data[pos+3:pos+5], "big"))
        if marker in {0xd9, 0xda}:
            break
        if marker == 0x01 or 0xd0 <= marker <= 0xd7:
            continue
        length = int.from_bytes(data[pos:pos+2], "big")
        if length < 2 or pos + length > len(data):
            raise ValueError("bad JPEG segment")
        pos += length
    raise ValueError("JPEG dimensions unavailable")

def expected(max_zoom):
    for z, (x0, y0, x1, y1) in enumerate(RANGES[:max_zoom+1]):
        for y in range(y0, y1+1):
            for x in range(x0, x1+1):
                yield Path(str(z)) / f"{z},{y},{x}.jpg"

def import_tiles(checkout, max_zoom, max_bytes):
    actual = subprocess.check_output(["git", "-C", str(checkout), "rev-parse", "HEAD"], text=True).strip()
    if actual != COMMIT:
        raise SystemExit(f"Wrong source commit: {actual}; expected {COMMIT}")
    source = checkout / "maps" / "tiles" / "6" / "day"
    DEST.parent.mkdir(parents=True, exist_ok=True)
    total = 0
    count = 0
    with tempfile.TemporaryDirectory(prefix=".gtadb-stage-", dir=DEST.parent) as tmp:
        staged = Path(tmp) / "pack"
        staged.mkdir()
        for rel in expected(max_zoom):
            data = (source / rel).read_bytes()
            if jpeg_dimensions(data) != (256, 256):
                raise ValueError(f"{rel}: incorrect tile dimensions")
            total += len(data)
            if total > max_bytes:
                raise ValueError("Tile budget exceeded; lower --max-zoom or review the budget.")
            out = staged / rel
            out.parent.mkdir(parents=True, exist_ok=True)
            out.write_bytes(data)
            count += 1
        info = {
            "schema": 1, "source": "https://github.com/rolux/gtadb.org",
            "sourceCommit": COMMIT, "tileSet": "day", "tileSize": 256,
            "maxNativeZoom": max_zoom, "tileCount": count, "ranges": RANGES[:max_zoom+1],
            "extent": [-16384, -16384, 16384, 16384],
            "license": "CC BY 4.0 as declared by upstream; game artwork © Rockstar Games / Take-Two",
            "format": "jpg", "changes": "Unmodified JPEG tiles; relocated to map/gtadb.",
        }
        (staged / "manifest.json").write_text(json.dumps(info, ensure_ascii=False, indent=2)+"\n", encoding="utf-8")
        backup = Path(tmp) / "previous"
        if DEST.exists():
            DEST.rename(backup)
        try:
            staged.rename(DEST)
        except Exception:
            if backup.exists():
                backup.rename(DEST)
            raise
    print(f"Imported {count} tiles, {total/MIB:.1f} MiB, zoom 0–{max_zoom}, from {COMMIT}")

if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("checkout", type=Path)
    p.add_argument("--max-zoom", type=int, choices=range(7), default=5)
    p.add_argument("--max-mib", type=int, default=600)
    a = p.parse_args()
    if a.max_mib <= 0:
        p.error("--max-mib must be positive")
    import_tiles(a.checkout.resolve(), a.max_zoom, a.max_mib*MIB)
