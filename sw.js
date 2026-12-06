'use strict';
const SCOPE=self.registration.scope;
const CACHE='gta6-tracker-v5.1-map2:'+SCOPE;
const TILE_CACHE='gta6-tracker-map-gtadb-7c64dae:'+SCOPE;
const ROOT=new URL('./map/gtadb/',SCOPE).href;
const MANIFEST=ROOT+'manifest.json';
const ASSETS=['./','./index.html','./manifest.webmanifest','./icon-192.png','./icon-512.png','./coordinates.json'];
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
  await Promise.all(keys.filter(k=>k.startsWith('gta6-tracker-')&&k.endsWith(':'+SCOPE)&&k!==CACHE&&k!==TILE_CACHE).map(k=>caches.delete(k)));
  await self.clients.claim();
})()));
async function networkFirst(req,key=req){
  const c=await caches.open(CACHE);
  try{const r=await fetch(req);if(r.ok)try{await c.put(key,r.clone())}catch{}return r}
  catch(err){const hit=await c.match(key);if(hit)return hit;throw err}
}
let tileWrites=Promise.resolve();
async function tileResponse(req){
  const shell=await caches.open(CACHE),overview=await shell.match(req);if(overview)return overview;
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
  if(u.href.startsWith(ROOT)&&/^\d+\/\d+,\d+,\d+\.jpg$/.test(u.href.slice(ROOT.length))){e.respondWith(tileResponse(req));return}
  e.respondWith(caches.open(CACHE).then(async c=>await c.match(req)||fetch(req)));
});
