'use strict';
const SCOPE=self.registration.scope;
const CACHE='gta6-tracker-v5.3-map4:'+SCOPE;
const TILE_CACHE='gta6-tracker-map-gtadb-7c64dae:'+SCOPE;
const ROOT=new URL('./map/gtadb/',SCOPE).href;
const MANIFEST=ROOT+'manifest.json';
const PACK_CACHE='gta6-tracker-offline-gtadb-7c64dae:'+SCOPE;
const PACK_ROOT=new URL('./map/offline/',SCOPE).href;
const PACK_INDEX=PACK_ROOT+'index.json';
const GRAPH=new URL('./map/road-graph.json',SCOPE).href;
let packIndexPromise=null;
const packBlobs=new Map();
const ASSETS=['./','./index.html','./manifest.webmanifest','./icon-192.png','./icon-512.png','./coordinates.json','./map-offline.js','./route-worker.js','./map/reference-landmarks.json','./map-terrain.js'];
const OVERVIEW=Array.from({length:12},(_,i)=>'./map/gtadb/0/0,'+Math.floor(i/3)+','+(i%3)+'.jpg');
const MAX_TILES=320;
self.addEventListener('install',e=>e.waitUntil((async()=>{
  const c=await caches.open(CACHE);
  await c.addAll(ASSETS);
  // Missing optional map assets must never prevent PWA installation.
  await Promise.allSettled([...OVERVIEW,'./map/gtadb/manifest.json'].map(url=>c.add(url)));
  await self.skipWaiting();
})()));
self.addEventListener('activate',e=>e.waitUntil((async()=>{
  const keys=await caches.keys();
  await Promise.all(keys.filter(k=>k.startsWith('gta6-tracker-')&&k.endsWith(':'+SCOPE)&&k!==CACHE&&k!==TILE_CACHE&&k!==PACK_CACHE).map(k=>caches.delete(k)));
  await self.clients.claim();
})()));
async function networkFirst(req,key=req){
  const c=await caches.open(CACHE);
  try{const r=await fetch(req);if(r.ok)try{await c.put(key,r.clone())}catch{}return r}
  catch(err){const hit=await c.match(key);if(hit)return hit;throw err}
}
async function offlineTile(req){
  const u=new URL(req.url),m=u.href.slice(ROOT.length).match(/^(\d+)\/(\d+),(\d+),(\d+)\.jpg$/);
  if(!m||m[1]!==m[2])return null;
  const z=Number(m[1]),y=Number(m[3]),x=Number(m[4]),c=await caches.open(PACK_CACHE);
  const ir=await c.match(PACK_INDEX);
  if(!ir){packIndexPromise=null;packBlobs.clear();return null}
  if(!packIndexPromise)packIndexPromise=ir.json().catch(()=>null);
  const index=await packIndexPromise,r=index?.ranges?.[z];
  if(!r||x<r[0]||y<r[1]||x>r[2]||y>r[3])return null;
  const pos=(y-r[1])*(r[2]-r[0]+1)+x-r[0];
  const start=Math.floor(pos/index.chunkSize)*index.chunkSize;
  const chunk=index.chunks.find(c=>c.z===z&&c.start===start);if(!chunk)return null;
  const key=PACK_ROOT+chunk.file,hit=await c.match(key);
  if(!hit){packBlobs.delete(key);return null}
  let blob=packBlobs.get(key);
  if(!blob){blob=await hit.blob();if(blob.size!==chunk.bytes)return null;packBlobs.set(key,blob)}
  else{packBlobs.delete(key);packBlobs.set(key,blob)}
  while(packBlobs.size>3)packBlobs.delete(packBlobs.keys().next().value);
  const i=pos-chunk.start;
  if(i<0||i>=chunk.count)return null;
  return new Response(blob.slice(chunk.offsets[i],chunk.offsets[i+1]),{headers:{'Content-Type':'image/jpeg','Cache-Control':'no-store'}});
}
let tileWrites=Promise.resolve();
async function tileResponse(req){
  const shell=await caches.open(CACHE),overview=await shell.match(req);if(overview)return overview;
  try{const packed=await offlineTile(req);if(packed)return packed}catch{}
  const c=await caches.open(TILE_CACHE),hit=await c.match(req);if(hit)return hit;
  const r=await fetch(req);
  if(r.ok&&/^image\/jpeg\b/i.test(r.headers.get('Content-Type')||'')){
    const copy=r.clone();
    tileWrites=tileWrites.catch(()=>{}).then(async()=>{await c.put(req,copy);const keys=await c.keys();for(const key of keys.slice(0,Math.max(0,keys.length-MAX_TILES)))await c.delete(key)});
    try{await tileWrites}catch{}
  }
  return r;
}
self.addEventListener('fetch',e=>{
  const req=e.request,u=new URL(req.url);
  if(req.method!=='GET'||u.origin!==self.location.origin||!u.href.startsWith(SCOPE))return;
  if(req.mode==='navigate'){e.respondWith(networkFirst(req,'./index.html'));return}
  if(u.href===MANIFEST){e.respondWith(networkFirst(req));return}
  if(u.href===PACK_INDEX){e.respondWith(networkFirst(req));return}
  if(u.href===GRAPH){e.respondWith((async()=>{const p=await caches.open(PACK_CACHE),h=await p.match(req);if(h)return h;return networkFirst(req)})());return}
  if(u.href.startsWith(PACK_ROOT)){e.respondWith((async()=>{const p=await caches.open(PACK_CACHE);return await p.match(req)||fetch(req)})());return}
  if(u.href.startsWith(ROOT)&&/^\d+\/\d+,\d+,\d+\.jpg$/.test(u.href.slice(ROOT.length))){e.respondWith(tileResponse(req));return}
  e.respondWith(caches.open(CACHE).then(async c=>await c.match(req)||fetch(req)));
});
