'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {makeGraph,nearest,path:findPath,route}=require('../route-worker.js');
const root=path.resolve(__dirname,'..');
const read=p=>JSON.parse(fs.readFileSync(path.join(root,p),'utf8'));
test('routing follows bends and refuses disconnected/off-network points',()=>{
  const g=makeGraph({schema:1,nodes:[0,0,100,0,100,100,2000,2000],offsets:[0,1,3,4,4],neighbors:[1,0,2,1],components:[0,0,0,1]});
  assert.equal(findPath(g,0,2).meters,200);
  assert.deepEqual(findPath(g,0,2).points,[[0,0],[100,0],[100,100]]);
  assert.equal(route(g,[[0,0],[2000,2000]]).legs[0].reason,'disconnected');
  assert.equal(route(g,[[0,0],[10000,10000]]).legs[0].reason,'off-network');
  assert.equal(nearest(g,[10,20]).i,0);
});
test('real road graph is coherent, source pinned',()=>{
  const g0=read('map/road-graph.json'),g=makeGraph(g0);
  assert.equal(g0.sourceBlob,'65335c8a20244e2fb1b3f9ea6fe6744b51f4b0b0');
  assert.ok(g.n>150000);assert.equal(g.off[g.n],g.adj.length);
  assert.ok(g0.stats.largestComponent/g.n>0.6);
  for(let i=0;i<g.n;i++){assert.ok(g.off[i]<=g.off[i+1]);for(let k=g.off[i];k<g.off[i+1];k++){assert.ok(g.adj[k]<g.n);assert.equal(g.comp[i],g.comp[g.adj[k]])}}
  const i=Array.from(g.comp).findIndex((c,i)=>g.off[i+1]>g.off[i]);assert.ok(i>=0);
  const j=g.adj[g.off[i]],p=findPath(g,i,j);assert.ok(p&&p.meters>0);
});
test('all offline chunks exactly reconstruct the source JPEGs and hash',()=>{
  const m=read('map/gtadb/manifest.json'),p=read('map/offline/index.json');
  assert.equal(p.sourceCommit,m.sourceCommit);assert.equal(p.tileCount,m.tileCount);assert.equal(p.maxNativeZoom,m.maxNativeZoom);
  let count=0;const covered=new Set();
  for(const c of p.chunks){
    const bytes=fs.readFileSync(path.join(root,'map/offline',c.file));
    assert.equal(bytes.length,c.bytes);assert.equal(crypto.createHash('sha256').update(bytes).digest('hex'),c.sha256);
    assert.equal(c.offsets.length,c.count+1);assert.equal(c.offsets[0],0);assert.equal(c.offsets[c.count],bytes.length);
    const [x0,y0,x1,y1]=p.ranges[c.z],w=x1-x0+1;
    for(let i=0;i<c.count;i++){
      const pos=c.start+i,x=x0+pos%w,y=y0+Math.floor(pos/w),key=c.z+'/'+c.z+','+y+','+x+'.jpg';
      assert.ok(y<=y1&&!covered.has(key));covered.add(key);
      assert.ok(bytes.subarray(c.offsets[i],c.offsets[i+1]).equals(fs.readFileSync(path.join(root,'map/gtadb',key))));
      count++;
    }
  }
  assert.equal(count,m.tileCount);
});
