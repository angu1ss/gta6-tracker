'use strict';
(()=>{
const el=id=>document.getElementById(id);
const dlg=el('mapOfflineDialog'),status=el('mapOfflineStatus'),progress=el('mapOfflineProgress'),level=el('mapOfflineLevel'),size=el('mapOfflineSize');
const source='7c64dae0f7ca1a7487b4ef0655b0efafbc2b98c1',root=new URL('./',location.href);
const indexURL=new URL('map/offline/index.json',root).href,graphURL=new URL('map/road-graph.json',root).href;
const cacheName='gta6-tracker-offline-gtadb-7c64dae:'+root.href;
let index=null,active=null;
const mib=n=>(n/1048576).toFixed(1)+' МиБ';
function chunkURL(c){return new URL('map/offline/'+c.file,root).href}
function chosen(){return index?.chunks.filter(c=>c.z<=Number(level.value))||[]}
function setButtons(running,available){el('mapOfflineDownload').disabled=running||!available;el('mapOfflinePause').disabled=!running;el('mapOfflineClear').disabled=running||!available;level.disabled=running}
async function loadIndex(){
  if(!('caches'in window)||!window.isSecureContext||!crypto.subtle)throw Error('Для офлайн-пакета нужен HTTPS и Cache Storage.');
  const c=await caches.open(cacheName);
  let r;
  try{r=await fetch(indexURL,{cache:'no-cache'});if(!r.ok)throw Error('HTTP '+r.status)}catch(e){r=await c.match(indexURL);if(!r)throw e}
  const parsed=await r.json();
  if(parsed.schema!==1||parsed.sourceCommit!==source||!Array.isArray(parsed.chunks)||parsed.maxNativeZoom<3)throw Error('Пакет ещё не опубликован.');
  if(parsed.chunks.some(c=>!/^z[0-6]-\d+\.bin$/.test(c.file)||!Number.isInteger(c.bytes)||c.bytes<4||c.bytes>16*1048576||!/^[a-f0-9]{64}$/.test(c.sha256)))throw Error('Некорректный индекс пакета.');
  index=parsed;
  for(const opt of level.options)opt.disabled=Number(opt.value)>index.maxNativeZoom;
  if(Number(level.value)>index.maxNativeZoom)level.value=index.maxNativeZoom>=5?'5':'3';
  return c;
}
async function inspect(){
  setButtons(!!active,!!index);
  try{
    const c=await loadIndex(),items=chosen(),keys=new Set((await c.keys()).map(r=>r.url)),done=items.filter(x=>keys.has(chunkURL(x))),total=items.reduce((n,x)=>n+x.bytes,0),bytes=done.reduce((n,x)=>n+x.bytes,0);
    const graph=keys.has(graphURL);
    progress.max=total||1;progress.value=bytes;
    size.textContent='Карта: '+mib(total)+' · '+items.length+' блоков. Дорожный граф скачивается дополнительно.';
    if(!active)status.textContent=done.length===items.length&&graph?'Пакет полностью сохранён. Можно отключить сеть.':'Сохранено '+done.length+'/'+items.length+' блоков · '+mib(bytes)+(graph?' · граф сохранён':' · граф не загружен');
    setButtons(!!active,true);
    return {c,items,keys,total,bytes};
  }catch(e){if(!active)status.textContent='Офлайн-пакет недоступен: '+e.message;setButtons(!!active,false);return null}
}
function hex(buffer){return [...new Uint8Array(buffer)].map(v=>v.toString(16).padStart(2,'0')).join('')}
async function download(){
  if(active)return;const initial=await inspect();if(!initial)return;
  const controller=new AbortController();active=controller;setButtons(true,true);
  const {c,items,keys,total}=initial;let bytes=initial.bytes,completed=items.filter(x=>keys.has(chunkURL(x))).length,fail=null;
  progress.max=total||1;progress.value=bytes;
  try{
    // Cached index is available even for a partially downloaded package.
    await c.put(indexURL,new Response(JSON.stringify(index),{headers:{'Content-Type':'application/json'}}));
    const remaining=items.filter(x=>!keys.has(chunkURL(x)));
    let cursor=0;
    async function lane(){
      while(!controller.signal.aborted&&cursor<remaining.length){
        const chunk=remaining[cursor++],url=chunkURL(chunk);
        try{
          const r=await fetch(url,{signal:controller.signal,cache:'no-store'});if(!r.ok)throw Error('HTTP '+r.status);
          const data=await r.arrayBuffer();
          if(data.byteLength!==chunk.bytes||hex(await crypto.subtle.digest('SHA-256',data))!==chunk.sha256)throw Error('Контрольная сумма блока не совпала.');
          if(controller.signal.aborted)return;
          await c.put(url,new Response(data,{headers:{'Content-Type':'application/octet-stream'}}));
          completed++;bytes+=chunk.bytes;progress.value=bytes;status.textContent='Загружено '+completed+'/'+items.length+' · '+mib(bytes)+' из '+mib(total);
        }catch(e){if(!controller.signal.aborted){fail=e;controller.abort()}return}
      }
    }
    await Promise.all([lane(),lane(),lane()]);
    if(fail)throw fail;
    if(controller.signal.aborted){status.textContent='Пауза. Загруженные блоки сохранены.';return}
    if(!keys.has(graphURL)){
      status.textContent='Сохраняю дорожный граф…';
      const r=await fetch(graphURL,{signal:controller.signal,cache:'no-cache'});if(!r.ok)throw Error('Граф HTTP '+r.status);
      const buf=await r.arrayBuffer(),g=JSON.parse(new TextDecoder().decode(buf));
      if(g.schema!==1||g.sourceBlob!=='65335c8a20244e2fb1b3f9ea6fe6744b51f4b0b0')throw Error('Некорректный дорожный граф.');
      await c.put(graphURL,new Response(buf,{headers:{'Content-Type':'application/json'}}));
    }
    status.textContent='Пакет полностью сохранён.';
    try{await navigator.storage?.persist?.()}catch{}
  }catch(e){status.textContent=controller.signal.aborted&&!fail?'Пауза. Загруженные блоки сохранены.':'Загрузка прервана: '+e.message+'. Можно продолжить.'}
  finally{const message=status.textContent;active=null;await inspect();if(!message.startsWith('Пакет полностью'))status.textContent=message}
}
el('mapOfflineOpen').onclick=()=>{dlg.showModal();inspect()};
el('mapOfflineClose').onclick=()=>dlg.close();
el('mapOfflineDownload').onclick=download;
el('mapOfflinePause').onclick=()=>active?.abort();
el('mapOfflineClear').onclick=async()=>{if(active||!confirm('Удалить только скачанные блоки карты и граф? Игровой прогресс останется.'))return;await caches.delete(cacheName);await inspect()};
level.onchange=()=>inspect();
el('map3DOpen').onclick=()=>el('map3DDialog').showModal();
el('map3DClose').onclick=()=>el('map3DDialog').close();
})();
