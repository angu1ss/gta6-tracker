#!/usr/bin/env python3
"""Build indexed, immutable, local offline tile packs. No compression/changes to JPEGs."""
import hashlib, json, shutil
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]
TILES=ROOT/"map"/"gtadb"
DEST=ROOT/"map"/"offline"
m=json.loads((TILES/"manifest.json").read_text())
if DEST.exists(): shutil.rmtree(DEST)
DEST.mkdir(parents=True)
chunks=[]
for z,(x0,y0,x1,y1) in enumerate(m["ranges"]):
    files=[TILES/str(z)/f"{z},{y},{x}.jpg" for y in range(y0,y1+1) for x in range(x0,x1+1)]
    for start in range(0,len(files),256):
        block=bytearray()
        offsets=[0]
        for f in files[start:start+256]:
            data=f.read_bytes()
            assert data[:2]==b"\xff\xd8" and data[-2:]==b"\xff\xd9", f
            block.extend(data)
            offsets.append(len(block))
        name=f"z{z}-{start//256}.bin"
        (DEST/name).write_bytes(block)
        chunks.append({"z":z,"start":start,"count":len(offsets)-1,"file":name,"bytes":len(block),"sha256":hashlib.sha256(block).hexdigest(),"offsets":offsets})
index={"schema":1,"sourceCommit":m["sourceCommit"],"ranges":m["ranges"],"maxNativeZoom":m["maxNativeZoom"],"tileCount":m["tileCount"],"chunkSize":256,"chunks":chunks}
(DEST/"index.json").write_text(json.dumps(index,separators=(",",":"))+"\n")
assert sum(c["count"] for c in chunks)==m["tileCount"]
print("Offline pack:", len(chunks), "chunks,", round(sum(c["bytes"] for c in chunks)/1048576,2),"MiB")
