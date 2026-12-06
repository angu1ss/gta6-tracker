#!/usr/bin/env python3
"""Read-only public HTTP checks from a GitHub Actions runner."""
import json,sys,time,urllib.request,struct,hashlib
BASE="https://angu1ss.github.io/gta6-tracker/"
version=sys.argv[1]
def get(path):
    req=urllib.request.Request(BASE+path,headers={"User-Agent":"GTA6-Tracker-Public-Verification/1.0","Cache-Control":"no-cache"})
    with urllib.request.urlopen(req,timeout=25) as r:
        if r.status!=200: raise ValueError(f"{path}: HTTP {r.status}")
        data=r.read()
        print(f"HTTP {r.status}: {path or '/'} ({len(data)} bytes)",flush=True)
        return data
for attempt in range(12):
    try:
        index=get("").decode("utf-8")
        assert "V"+version in index, "published app version has not updated"
        m=json.loads(get("manifest.webmanifest"))
        assert m["start_url"]==m["scope"]=="./" and m["display"]=="standalone"
        sw=get("sw.js").decode("utf-8")
        assert "gta6-tracker-v"+version in sw and all(x in sw for x in ["install","activate","fetch"])
        for n in (192,512):
            data=get(f"icon-{n}.png")
            assert data[:8]==b"\x89PNG\r\n\x1a\n" and struct.unpack(">II",data[16:24])==(n,n)
        t=json.loads(get("map/gtadb/manifest.json"))
        assert t["maxNativeZoom"]==(6 if tuple(map(int,version.split("."))) >= (5,2) else 5)
        image=get("map/gtadb/0/0,1,1.jpg")
        assert hashlib.sha1(b"blob "+str(len(image)).encode()+b"\0"+image).hexdigest()=="85b6296d8ee332a0f57541eb1789c335c36741e3"
        if tuple(map(int,version.split("."))) >= (5,2):
            p=json.loads(get("map/offline/index.json"))
            assert p["tileCount"]==31022 and p["maxNativeZoom"]==6
            c=p["chunks"][0];data=get("map/offline/"+c["file"])
            assert len(data)==c["bytes"] and hashlib.sha256(data).hexdigest()==c["sha256"]
            g=json.loads(get("map/road-graph.json"));assert g["stats"]["nodes"]>150000
        if tuple(map(int,version.split("."))) >= (5,3):
            refs=json.loads(get("map/reference-landmarks.json"))
            assert refs["sourceBlob"]=="655bad52671a0be5705436d61383ef1b937a57f2" and len(refs["points"])==5648
            assert 'mapReferenceDialog' in index and 'mapTerrainDialog' in index
            assert 'TerrainCore' in get('map-terrain.js').decode('utf-8')
        print("Verified public PWA",version,BASE,flush=True)
        break
    except Exception as e:
        print("Attempt",attempt+1,type(e).__name__,e,flush=True)
        if attempt==11: raise
        time.sleep(15)
