'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const cp=require('node:child_process');
const path=require('node:path');
const root=path.resolve(__dirname,'..');
const read=p=>fs.readFileSync(path.join(root,p),'utf8');
const src=read('map.js'),html=read('index.html');
const manifest=JSON.parse(read('map/gtadb/manifest.json'));
const scope=vm.createContext({});
const declarations=src.match(/const GAME_RANGES=.*?;/)[0]+'\n'+src.match(/const BASE=.*?;/)[0]+'\n'+src.match(/const GAME_ROOT=.*?;/)[0]+'\n';
vm.runInContext(declarations+['validTile','tileURL','gameToMap','mapToGame'].map(name=>src.match(new RegExp('function '+name+'\\([^\\n]*?\\)\\{[^\\n]*?\\}'))[0]).join('\n'),scope);
test('all scripts parse, embedded renderer is in sync, game is default',()=>{
  new vm.Script(src);new vm.Script(read('sw.js'));
  assert.ok(html.includes(src.trim()));
  assert.match(html,/<option value="game" selected>/);
  for(const m of html.matchAll(/<script>([\s\S]*?)<\/script>/g))new vm.Script(m[1]);
});
test('projection matches GTADB origin, extent, axes, and round-trips',()=>{
  for(const [x,y,u,v] of [[0,0,512,512],[-16384,16384,0,0],[16384,-16384,1024,1024],[320,-640,522,532]]){
    assert.deepEqual(Array.from(scope.gameToMap(x,y)),[u,v]);
    assert.deepEqual(Array.from(scope.mapToGame(u,v)),[x,y]);
  }
  const geo=JSON.parse(read('coordinates.json'));
  for(const row of Object.values(geo.entries))for(const p of row.positions){
    assert.deepEqual(Array.from(scope.mapToGame(...scope.gameToMap(p.x,p.y))),[Math.round(p.x),Math.round(p.y)]);
  }
});
test('local source, correct filename order, no requests outside tile range',()=>{
  assert.equal(scope.tileURL('game',3,5,6),'./map/gtadb/3/3,5,6.jpg');
  assert.equal(scope.tileURL('night',3,5,6),'https://fbritoferreira.github.io/gta6/tiles/night/3/3,5,6.webp');
  assert.equal(scope.validTile('game',0,3,2),true);
  assert.equal(scope.validTile('game',0,3,3),false);
  assert.equal(scope.validTile('game',5,16,30),false);
});
test('manifest and every advertised tile are present and JPEG',()=>{
  assert.equal(manifest.sourceCommit,'7c64dae0f7ca1a7487b4ef0655b0efafbc2b98c1');
  assert.equal(manifest.tileSize,256);
  assert.equal(manifest.ranges.length,manifest.maxNativeZoom+1);
  let count=0;
  for(let z=0;z<=manifest.maxNativeZoom;z++){
    const [x0,y0,x1,y1]=manifest.ranges[z];
    assert.deepEqual(Array.from(vm.runInContext('GAME_RANGES['+z+']',scope)),manifest.ranges[z]);
    for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++){
      const data=fs.readFileSync(path.join(root,'map','gtadb',String(z),z+','+y+','+x+'.jpg'));
      assert.equal(data.readUInt16BE(0),0xffd8);
      assert.equal(data.readUInt16BE(data.length-2),0xffd9);
      count++;
    }
  }
  assert.equal(count,manifest.tileCount);
});
test('PWA remains relative, cache version upgraded',()=>{
  const m=JSON.parse(read('manifest.webmanifest'));
  assert.equal(m.start_url,'./');assert.equal(m.scope,'./');
  assert.match(read('sw.js'),/gta6-tracker-v5\.1-map2/);
  assert.match(read('sw.js'),/MAX_TILES=320/);
});
