#!/usr/bin/env python3
"""Build an approximate bidirectional routing graph from a pinned Open GTA 6 Map road snapshot."""
import hashlib,json,math,sys
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]
SHA="65335c8a20244e2fb1b3f9ea6fe6744b51f4b0b0"
src=Path(sys.argv[1]).read_bytes()
assert hashlib.sha1(b"blob "+str(len(src)).encode()+b"\0"+src).hexdigest()==SHA, "wrong upstream blob"
raw=json.loads(src)
nodes=[]; ids={}; adj=[]
def vertex(u,v):
    # Source map units -> 4 game metre grid. Crossing lines are NOT automatically joined.
    p=(round((u-512)*8)*4,round((512-v)*8)*4)
    if p not in ids:
        ids[p]=len(nodes);nodes.append(p);adj.append(set())
    return ids[p]
for f in raw["features"]:
    if f["geometry"]["type"]!="LineString": continue
    if f["properties"]["kind"] not in ("street","minor","main","highway"): continue
    last=None
    for u,v in f["geometry"]["coordinates"]:
        if not (math.isfinite(u) and math.isfinite(v) and 0<=u<=1024 and 0<=v<=1024):
            raise ValueError("invalid upstream coordinate")
        i=vertex(u,v)
        if last is not None and last!=i: adj[last].add(i);adj[i].add(last)
        last=i
offsets=[0];neighbors=[]
for ns in adj:
    neighbors.extend(sorted(ns));offsets.append(len(neighbors))
components=[-1]*len(nodes); sizes=[]
for i in range(len(nodes)):
    if components[i]!=-1: continue
    cid=len(sizes);queue=[i];components[i]=cid
    for v in queue:
        for j in adj[v]:
            if components[j]==-1: components[j]=cid;queue.append(j)
    sizes.append(len(queue))
out={"schema":1,"source":"https://github.com/fbritoferreira/gta6","sourceCommit":"1e347d159fd62836c20570d41040883e3fcb62a9","sourceBlob":SHA,"gridM":4,"nodes":[x for p in nodes for x in p],"offsets":offsets,"neighbors":neighbors,"components":components,"stats":{"nodes":len(nodes),"edges":len(neighbors)//2,"components":len(sizes),"largestComponent":max(sizes)}}
dest=ROOT/"map"/"road-graph.json";dest.parent.mkdir(exist_ok=True)
dest.write_text(json.dumps(out,separators=(",",":"))+"\n")
print("Road graph:",out["stats"],"bytes:",dest.stat().st_size)
