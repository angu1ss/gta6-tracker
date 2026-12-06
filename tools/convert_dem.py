#!/usr/bin/env python3
"""Convert a local authorized 16-bit grayscale PNG + north-up world file to tracker DEM JSON."""
import argparse, json, math
from pathlib import Path
from PIL import Image

def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("png",type=Path);p.add_argument("world",type=Path);p.add_argument("out",type=Path)
    p.add_argument("--raw-zero",type=float,required=True);p.add_argument("--raw-per-metre",type=float,required=True)
    p.add_argument("--source",required=True);p.add_argument("--nodata",type=int)
    p.add_argument("--max-size",type=int,default=513)
    a=p.parse_args()
    if not math.isfinite(a.raw_zero) or not math.isfinite(a.raw_per_metre) or a.raw_per_metre<=0 or not 2<=a.max_size<=1025:
        p.error("invalid calibration or grid size")
    values=[float(v) for v in a.world.read_text().split()]
    if len(values)!=6 or not all(math.isfinite(v) for v in values):p.error("expected a six-line world file")
    dx,ry,rx,negdy,x0,y0=values
    if dx<=0 or negdy>=0 or abs(rx)>1e-9 or abs(ry)>1e-9:p.error("world file must be north up and not rotated")
    dy=-negdy
    with Image.open(a.png) as im:
        if im.format!="PNG" or im.mode not in {"I","I;16","I;16B","I;16L"}:p.error("expected 16-bit grayscale PNG")
        w,h=im.size
        left=max(0,math.ceil((-16384-x0)/dx));right=min(w-1,math.floor((16384-x0)/dx))
        top=max(0,math.ceil((y0-16384)/dy));bottom=min(h-1,math.floor((y0+16384)/dy))
        if right<=left or bottom<=top:p.error("DEM has no usable overlap with tracker game extent")
        cols=min(a.max_size,right-left+1);rows=min(a.max_size,bottom-top+1);pixels=im.load()
        def sample(x,y):
            ix,iy=math.floor(x),math.floor(y)
            jx,jy=min(right,ix+1),min(bottom,iy+1)
            fx,fy=x-ix,y-iy
            z=0.0
            for px,py,weight in [(ix,iy,(1-fx)*(1-fy)),(jx,iy,fx*(1-fy)),(ix,jy,(1-fx)*fy),(jx,jy,fx*fy)]:
                if weight<1e-10:continue
                raw=pixels[px,py]
                if a.nodata is not None and raw==a.nodata:return None
                if not isinstance(raw,int) or not 0<=raw<=65535:p.error("raw pixel is not an unsigned 16-bit value")
                z+=((raw-a.raw_zero)/a.raw_per_metre)*weight
            if not -2000<=z<=6000:p.error("height outside supported range: check calibration")
            return round(z,3)
        heights=[sample(min(right,left+(right-left)*c/(cols-1)),min(bottom,top+(bottom-top)*r/(rows-1))) for r in range(rows) for c in range(cols)]
        if sum(v is not None for v in heights)<4:p.error("too few valid height samples")
        extent=[max(-16384,x0+left*dx),max(-16384,y0-bottom*dy),min(16384,x0+right*dx),min(16384,y0-top*dy)]
        result={"schema":1,"crs":"game-xy-m","rowOrder":"north-to-south","source":a.source[:180],"width":cols,"height":rows,"extent":extent,"heights":heights}
        data=json.dumps(result,separators=(",",":"),allow_nan=False)
        if len(data.encode())>16*1024*1024:p.error("output exceeds 16 MiB, use smaller --max-size")
        a.out.write_text(data+"\n",encoding="utf-8")
        print(f"Wrote {cols} x {rows}, extent {extent}, {a.out}")
if __name__=="__main__":main()
