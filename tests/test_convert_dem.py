import json, subprocess, sys, tempfile
from pathlib import Path
from PIL import Image
root=Path(__file__).resolve().parents[1]
with tempfile.TemporaryDirectory() as tmp:
    p=Path(tmp)
    im=Image.new("I;16",(3,3))
    for y in range(3):
        for x in range(3):
            im.putpixel((x,y),1000+100*(y*3+x))
    im.save(p/"test.png")
    (p/"test.pgw").write_text("100\n0\n0\n-100\n-100\n100\n")
    args=[sys.executable,str(root/"tools/convert_dem.py"),str(p/"test.png"),str(p/"test.pgw"),str(p/"test.json"),"--raw-zero","1000","--raw-per-metre","10","--source","SYNTHETIC TEST"]
    subprocess.run(args,check=True)
    data=json.loads((p/"test.json").read_text())
    assert data["extent"]==[-100,-100,100,100]
    assert data["heights"]==[0,10,20,30,40,50,60,70,80]
    assert data["rowOrder"]=="north-to-south"
    (p/"test.pgw").write_text("100\n1\n0\n-100\n-100\n100\n")
    assert subprocess.run(args,capture_output=True).returncode!=0
print("DEM converter: 16-bit input, affine XY, metre calibration, invalid rotation verified")
