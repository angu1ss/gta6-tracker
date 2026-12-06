'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {validateDEM,sample,mesh,marker}=require('../map-terrain.js');
const fixture={schema:1,crs:'game-xy-m',rowOrder:'north-to-south',width:3,height:3,extent:[-100,-100,100,100],heights:[0,10,20,30,40,50,60,70,80]};
test('DEM validation rejects malformed CRS, bounds, dimensions and heights',()=>{
  for(const p of [{crs:'EPSG:4326'},{extent:[0,0,0,1]},{extent:[-17000,0,1,1]},{width:1026},{heights:[1]},{heights:[0,0,0,0,0,0,0,0,Infinity]},{heights:Array(9).fill(null)}])assert.throws(()=>validateDEM({...fixture,...p}));
  assert.equal(validateDEM(fixture).max,80);
});
test('north-to-south orientation and bilinear sample align to game XY',()=>{
  const d=validateDEM(fixture);
  assert.equal(sample(d,-100,100),0);assert.equal(sample(d,100,-100),80);assert.equal(sample(d,0,0),40);assert.equal(sample(d,-50,50),20);assert.equal(sample(d,101,0),null);
});
test('mesh uses real nonflat height values and correct map texture coordinates',()=>{
  const d=validateDEM(fixture),m=mesh(d);assert.equal(m.triangles,8);assert.equal(m.verts.length,9*8);
  assert.ok(m.verts[1]<m.verts[8*8+1]);
  assert.ok(Math.abs(m.verts[3]-((-100+16384)/32768))<1e-6);
  assert.ok(Math.abs(m.verts[4]-((16384-100)/32768))<1e-6);
  assert.equal(marker(d,m,{x:200,y:0}),null);assert.ok(marker(d,m,{x:0,y:0}));
});
test('null is missing, not zero; triangles with missing sampled vertices are omitted',()=>{
  const d=validateDEM({...fixture,heights:[0,null,20,30,40,50,60,70,80]});
  assert.equal(sample(d,0,100),null);assert.equal(sample(d,-100,100),0);assert.equal(sample(d,-50,100),null);
  const m=mesh(d);assert.ok(m.triangles>0&&m.triangles<8);
});
test('large imported grid is resampled into a bounded mobile mesh',()=>{
  const d=validateDEM({...fixture,width:256,height:256,heights:Array(256*256).fill(10)}),m=mesh(d);
  assert.equal(m.cols,129);assert.equal(m.rows,129);assert.equal(m.triangles,32768);assert.ok(m.indices.every(i=>i<129*129));
});
