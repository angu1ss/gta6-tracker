'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {makeGraph,route,snapPair}=require('../route-worker.js');
const root=path.resolve(__dirname,'..');
const read=p=>JSON.parse(fs.readFileSync(path.join(root,p),'utf8'));
test('reference catalogue preserves only positioned game coordinates and stable IDs',()=>{
  const r=read('map/reference-landmarks.json');
  assert.equal(r.sourceBlob,'655bad52671a0be5705436d61383ef1b937a57f2');assert.equal(r.license,'CC BY 4.0');
  assert.equal(r.total,5742);assert.equal(r.points.length,5648);assert.equal(r.unpositioned,94);
  assert.equal(r.points.filter(p=>!p.name).length,498);
  assert.equal(new Set(r.points.map(p=>p.id)).size,r.points.length);
  for(const p of r.points){assert.ok(/^[A-Za-z0-9_-]{1,80}$/.test(p.id));assert.ok([p.x,p.y].every(v=>Number.isInteger(v)&&Math.abs(v)<=16384));assert.deepEqual(Object.keys(p),['id','name','x','y','tags'])}
  assert.ok(r.points.some(p=>p.id==='L5102'&&/Zekes Gadgets/.test(p.name)));
});
test('alternate road snap only follows connected existing edges and respects limits',()=>{
  const g=makeGraph({schema:1,nodes:[0,0,10,0,25,0,100,0,200,0,1000,0,1010,0],offsets:[0,1,2,3,5,6,7,8],neighbors:[1,0,3,2,4,3,6,5],components:[0,0,1,1,1,2,2]});
  const p=snapPair(g,[0,0],[200,0]);assert.ok(p.adjusted);assert.equal(p.a.i,2);
  const a=route(g,[[0,0],[200,0]]).legs[0];assert.ok(a.ok&&a.adjusted);assert.equal(a.meters,175);assert.equal(a.connectorMeters,25);
  assert.equal(route(g,[[0,0],[1000,0]]).legs[0].reason,'disconnected');
  assert.equal(route(g,[[0,0],[5000,0]]).legs[0].reason,'off-network');
  assert.equal(route(g,[[25,0],[200,0]]).legs[0].adjusted,false);
  const far=makeGraph({schema:1,nodes:[0,0,1,0,90,0,200,0],offsets:[0,1,2,3,4],neighbors:[1,0,3,2],components:[0,0,1,1]});
  assert.equal(route(far,[[0,0],[200,0]]).legs[0].reason,'disconnected');
});
test('real Hamlet route may resolve a nearby disconnected snap without creating edges',()=>{
  const g=makeGraph(read('map/road-graph.json'));
  const r=route(g,[[-2324,-3397],[-2596,-3170]]).legs[0];
  if(r.ok){assert.ok(r.connectorMeters<=360);assert.ok(r.points.length>=1)}else assert.equal(r.reason,'disconnected');
});
