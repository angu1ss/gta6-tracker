#!/usr/bin/env node
'use strict';
// Run with original pinned GTADB landmarks.json as first argument. No live map-site requests.
const fs=require('node:fs'),crypto=require('node:crypto'),path=require('node:path');
const sha='655bad52671a0be5705436d61383ef1b937a57f2',commit='7c64dae0f7ca1a7487b4ef0655b0efafbc2b98c1';
const bytes=fs.readFileSync(process.argv[2]);
if(crypto.createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex')!==sha)throw Error('wrong source blob');
const src=JSON.parse(bytes),points=[];
for(const [id,p] of Object.entries(src)){
  if(!/^[A-Za-z0-9_-]{1,80}$/.test(id)||typeof p[0]!=='string'||!Array.isArray(p[1])||p[1].length!==2||!p[1].every(v=>Number.isFinite(v)&&Math.abs(v)<=16384))continue;
  points.push({id,name:p[0].trim().slice(0,320),x:Math.round(p[1][0]),y:Math.round(p[1][1]),tags:(Array.isArray(p[6])?p[6]:[]).filter(t=>typeof t==='string'&&t.length<=60).slice(0,30)});
}
const dataset={schema:1,source:'GTADB.ORG and contributors',sourceCommit:commit,sourceBlob:sha,sourceUrl:'https://github.com/rolux/gtadb.org/blob/'+commit+'/map/data/6/landmarks.json',license:'CC BY 4.0',projection:'game X east, Y north, metres; rounded to integer metres',total:Object.keys(src).length,unpositioned:Object.keys(src).length-points.length,unnamed:points.filter(p=>!p.name).length,points};
fs.writeFileSync(path.resolve(__dirname,'../map/reference-landmarks.json'),JSON.stringify(dataset)+'\n');
console.log('Reference catalogue',points.length,'positioned,',dataset.unpositioned,'not positioned,',dataset.unnamed,'unnamed');
