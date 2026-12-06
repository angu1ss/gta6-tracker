/* Leonida v5.3 — high-detail 2D map, offline package, approximate road routing. */
(()=>{'use strict';
const G=JSON.parse($('mapGeometry').textContent), LAND=new Path2D(G.land), ROADS=new Path2D(G.roads), canvas=$('mapCanvas'), ctx=canvas.getContext('2d');
const TYPES={shops:['Магазины','#67d9b4','М'],weapons:['Оружие','#f3c76e','О'],cards:['Карточки','#b5a4ff','К'],secrets:['Секреты','#ed9cc7','С'],vehicles:['Транспорт','#7dc0fb','Т'],manual:['Личные метки','#e9eef8','Л']};
const BASE='https://fbritoferreira.github.io/gta6/tiles', TILES=new Map(), MAX_TILES=180;
const GAME_ROOT='./map/gtadb', GAME_COMMIT='7c64dae0f7ca1a7487b4ef0655b0efafbc2b98c1';
const GAME_RANGES=[[0,0,2,3],[1,1,5,6],[2,2,10,12],[4,4,20,25],[8,8,41,51],[17,17,83,103],[34,34,167,206]];
const THEMES=['game','night','day','offline'];
const THEME_LABELS={game:'Игровая 2D (GTADB)',night:'Open Map · ночь',day:'Open Map · день',offline:'Локальная схема'};
const BASE_PREF='gta6-tracker-map-base-v1';
let gameMaxZoom=0, manifestPending=false, manifestLoaded=false;
function validTile(theme,z,y,x){const r=theme==='game'?GAME_RANGES[z]:[0,0,4*2**z-1,4*2**z-1];return !!r&&x>=r[0]&&y>=r[1]&&x<=r[2]&&y<=r[3]}
function tileURL(theme,z,y,x){return theme==='game'?GAME_ROOT+'/'+z+'/'+z+','+y+','+x+'.jpg':BASE+'/'+theme+'/'+z+'/'+z+','+y+','+x+'.webp'}
function readGameManifest(force=false){
  if(manifestPending||(!force&&manifestLoaded))return;
  manifestPending=true;
  fetch(GAME_ROOT+'/manifest.json',{cache:'no-cache'}).then(r=>{if(!r.ok)throw Error('map manifest '+r.status);return r.json()}).then(m=>{
    if(m.sourceCommit!==GAME_COMMIT||m.tileSize!==256||!Number.isInteger(m.maxNativeZoom)||m.maxNativeZoom<0||m.maxNativeZoom>6)throw Error('invalid map manifest');
    gameMaxZoom=m.maxNativeZoom;manifestLoaded=true;clearTileErrors();schedule();
  }).catch(()=>{}).finally(()=>{manifestPending=false});
}
function clearTileErrors(){for(const [k,v]of TILES)if(v.state==='error')TILES.delete(k)}
function updateBaseUI(){const theme=$('mapBase').value,b=$('mapTileToggle');b.textContent='Карта: '+({game:'игровая',night:'ночь',day:'день',offline:'схема'}[theme]);b.setAttribute('aria-label','Переключить подложку. Сейчас: '+THEME_LABELS[theme]);b.removeAttribute('aria-pressed')}
function initBase(){try{const v=localStorage.getItem(BASE_PREF);if(THEMES.includes(v))$('mapBase').value=v}catch{}updateBaseUI()}

const S={cx:408,cy:489,scale:1,w:0,h:0,dpr:1,ready:false,mode:'',start:null,selected:null,cluster:null,page:0,tab:'mapped',rows:[],visible:[],pins:[],route:[],routeOmitted:0,hits:[],pinDraft:null,frame:0};
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));

// Reference data is separate from the progression catalogue. Nothing is imported automatically.
const REF_SOURCE='https://github.com/rolux/gtadb.org/blob/7c64dae0f7ca1a7487b4ef0655b0efafbc2b98c1/map/data/6/landmarks.json';
const REF_BLOB='655bad52671a0be5705436d61383ef1b937a57f2';
const R={data:null,promise:null,rows:[],target:null,page:0,near:false,origin:null,focus:null};
const refTitle=p=>p.name||'Без названия · '+p.id;
const refWords=x=>String(x||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/&/g,' and ').replace(/[^a-zа-яё0-9]+/g,' ').trim();
const refNorm=x=>refWords(x).replace(/ /g,'');
function refValid(p){return p&&typeof p.id==='string'&&/^[A-Za-z0-9_-]{1,80}$/.test(p.id)&&typeof p.name==='string'&&coordOk([p.x,p.y])&&Array.isArray(p.tags)}
async function loadReference(){
  if(R.data)return R.data;
  if(!R.promise)R.promise=fetch('./map/reference-landmarks.json').then(r=>{if(!r.ok)throw Error('HTTP '+r.status);return r.json()}).then(data=>{
    if(data.schema!==1||data.sourceBlob!==REF_BLOB||!Array.isArray(data.points)||data.points.length>10000||!data.points.every(refValid))throw Error('Некорректный справочник');
    R.data=data;return data;
  }).finally(()=>{R.promise=null});
  return R.promise;
}
function refCandidates(row,points){
  const names=new Set([row.c.name,row.p?.sourceName,...(row.c.lookup||[]),...row.all.map(p=>p.sourceName)].filter(Boolean).map(refNorm).filter(n=>n.length>=4));
  const area=refWords(row.c.area||row.p?.area||'');
  return points.filter(p=>p.name&&names.has(refNorm(p.name.split(',')[0]))).map(p=>{
    const location=refWords(p.name.split(',').slice(1).join(' '));
    const areaMatch=!!area&&(' '+location+' ').includes(' '+area+' ');
    const d=row.p?dist(row.p,p):null;
    return {p,areaMatch,d,score:(areaMatch?100:0)+(d===null?0:Math.max(0,100-d/4))};
  }).sort((a,b)=>b.score-a.score||(a.d??0)-(b.d??0)||a.p.id.localeCompare(b.p.id));
}
function refResults(){
  if(!R.data)return;
  const query=refWords($('mapRefQuery').value),tokens=query.split(' ').filter(Boolean);
  const target=R.target;
  const p0=R.origin;
  let rows;
  if(target&&!query&&!R.near)rows=refCandidates(target,R.data.points);
  else{
    rows=R.data.points.filter(p=>tokens.every(t=>refWords([p.id,p.name,...p.tags].join(' ')).includes(t))).map(p=>({p,d:p0?dist(p0,p):null,areaMatch:false}));
    if(R.near)rows=rows.filter(v=>v.d<=2000).sort((a,b)=>a.d-b.d||a.p.id.localeCompare(b.p.id));
    else if(query)rows.sort((a,b)=>Number(refNorm(b.p.name.split(',')[0])===refNorm(query))-Number(refNorm(a.p.name.split(',')[0])===refNorm(query))||(a.d??0)-(b.d??0));
    else rows.sort((a,b)=>(a.d??0)-(b.d??0));
  }
  R.rows=rows;R.page=0;renderReference();
}
function renderReference(){
  const target=R.target,rows=R.rows,size=24,pages=Math.max(1,Math.ceil(rows.length/size));
  R.page=clamp(R.page,0,pages-1);
  $('mapRefCount').textContent=rows.length+' из '+R.data.points.length+' объектов с координатами'+(R.near?' · радиус 2 км':'')+(target?' · сверка '+target.c.name:'');
  $('mapRefPage').textContent=(R.page+1)+' / '+pages;
  $('mapRefPrev').disabled=R.page===0;$('mapRefNext').disabled=R.page>=pages-1;
  const out=$('mapRefList');out.replaceChildren();
  if(!rows.length)out.append(node('p',target?'Нет точных совпадений по имени. Попробуй ручной поиск; ничего не изменено.':'Нет объектов по фильтру.','muted'));
  for(const v of rows.slice(R.page*size,(R.page+1)*size)){
    const p=v.p,item=node('div',null,'map-item');
    item.append(node('strong',refTitle(p)),node('span',p.id+' · '+geoCoordText(p)+(v.d!==null?' · '+lengthText(v.d):'')+(v.areaMatch?' · район совпадает':''),'mini'));
    if(p.tags.length)item.append(node('span',p.tags.join(' · '),'mini'));
    if(target)item.append(node('p','Кандидат из справочника; не подтверждение места в игре.','mini'));
    const actions=node('div',null,'map-row');
    actions.append(btn('На карте',()=>focusReference(p)),btn('Копировать X/Y',()=>copyText(p.x+', '+p.y)));
    if(target)actions.append(btn('Добавить кандидат',()=>addReferenceCandidate(target,p)));
    item.append(actions);out.append(item);
  }
}
async function openReference(target=null){
  R.target=target;R.near=false;R.page=0;
  const [x,y]=mapToGame(S.cx,S.cy);R.origin=target?.p?{x:target.p.x,y:target.p.y}:{x,y};
  $('mapRefHeading').textContent=target?'Сверка: '+target.c.name:'Справочник Леониды';
  $('mapRefQuery').value='';$('mapRefNear').setAttribute('aria-pressed','false');
  $('mapRefList').replaceChildren();$('mapRefCount').textContent='Загрузка справочника…';
  $('mapRefPrev').disabled=true;$('mapRefNext').disabled=true;
  $('mapRefX').value=x;$('mapRefY').value=y;
  const dlg=$('mapReferenceDialog');if(!dlg.open)dlg.showModal();
  try{await loadReference();if(dlg.open)refResults()}catch(e){$('mapRefCount').textContent='Справочник недоступен: '+e.message}
}
function focusReference(p){
  if(!coordOk([p.x,p.y]))return;
  R.focus=p;S.selected=null;S.cluster=null;
  $('mapReferenceDialog').close();setView(p,12);renderSelected();renderReferenceBadge();schedule();
  if(window.innerWidth<650)$('mapViewportBox').scrollIntoView({block:'start',behavior:'auto'});
}
function clearReference(){R.focus=null;renderReferenceBadge();schedule()}
function renderReferenceBadge(){
  const el=$('mapReferenceBadge');el.replaceChildren();el.classList.toggle('hidden',!R.focus);
  const p=R.focus;if(!p)return;
  el.append(node('strong',refTitle(p)),node('p',geoCoordText(p)+(p.id?' · GTADB · '+p.id:' · введённая координата'),'mini'));
  const actions=node('div',null,'map-row');
  actions.append(btn('Отсюда',()=>{S.start={x:p.x,y:p.y};$('mapRouteMode').value='near';refreshMap()}),btn('Личная метка',()=>{
    S.pinDraft={x:p.x,y:p.y};$('mapPinForm').reset();$('mapPinCoords').textContent=geoCoordText(p);$('mapPinName').value=p.name||'';
    $('mapPinNote').value=p.id?'Ориентир GTADB: '+p.id:'Личная координата';$('mapPinRegion').value=$('mapRegion').value==='all'?'14':$('mapRegion').value;
    $('mapPinDialog').showModal();$('mapPinName').focus();
  }),btn('Скрыть',clearReference));
  if(p.id)actions.append(link('Источник ↗',REF_SOURCE));
  el.append(actions);
}
function drawReference(){
  const p=R.focus;if(!p)return;
  const [x,y]=project(p.x,p.y);if(x< -25||y< -25||x>S.w+25||y>S.h+25)return;
  ctx.save();ctx.translate(x,y);ctx.rotate(Math.PI/4);ctx.fillStyle='#192837';ctx.strokeStyle='#ffdc85';ctx.lineWidth=3;ctx.fillRect(-10,-10,20,20);ctx.strokeRect(-10,-10,20,20);ctx.restore();
}
function addReferenceCandidate(target,p){
  const row=S.rows.find(r=>r.type===target.type&&r.c.id===target.c.id);if(!row||!refValid(p))return;
  const key='gtadb-'+p.id;
  if(geoPositions(row.type,row.c).some(v=>v.key===key)){toast('Этот кандидат уже есть');return}
  const old=db.geo.imports[row.c.id]||[],total=Object.values(db.geo.imports).reduce((n,a)=>n+a.length,0);
  if(old.length>=12||total>=4000){toast('Лимит кандидатов: 12 для объекта, 4000 всего');return}
  if(!confirm('Добавить '+refTitle(p)+' как альтернативу для '+row.c.name+'? Основная точка не меняется.'))return;
  const candidate=geoCleanPoint({key,x:p.x,y:p.y,source:'gtadb',sourceId:p.id,sourceName:refTitle(p),area:p.name.split(',').slice(1).join(',').trim(),quality:'review',note:'GTADB · справочная позиция; источник может быть связан с исходным каталогом. Не подтверждено в игре.',url:REF_SOURCE});
  db.geo.imports[row.c.id]=[...old,candidate];save();$('mapReferenceDialog').close();
  $('mapAlternatives').checked=true;clearReference();refreshMap();focusItem(row.type,row.c.id,key,true);toast('Кандидат добавлен; основная точка не менялась');
}
window.GTA6TerrainFocus=()=>{
  const selected=S.selected,row=selected&&S.rows.find(r=>r.type===selected.type&&r.c.id===selected.id);
  const p=R.focus||row&&selectedPoint(row.type,row.c,selected.key);
  return p&&coordOk([p.x,p.y])?{x:p.x,y:p.y,name:R.focus?refTitle(R.focus):row.c.name}:null;
};
$('mapReferenceOpen').onclick=()=>openReference();
$('mapRefClose').onclick=()=>$('mapReferenceDialog').close();
$('mapRefQuery').oninput=()=>refResults();
$('mapRefNear').onclick=()=>{R.near=!R.near;$('mapRefNear').setAttribute('aria-pressed',String(R.near));refResults()};
$('mapRefPrev').onclick=()=>{R.page--;renderReference()};
$('mapRefNext').onclick=()=>{R.page++;renderReference()};
$('mapRefJump').onclick=()=>{
  const xi=$('mapRefX'),yi=$('mapRefY'),x=Number(xi.value),y=Number(yi.value);
  if(!xi.value.trim()||!yi.value.trim()||!coordOk([x,y])){toast('Введи X и Y от −16384 до 16384');return}
  focusReference({name:'Введённая координата',x,y,id:'',tags:[]});
};

let roadWorker=null,roadSignature='',roadJob=0,roadPending=false,roadResult=null;
function routePoints(){return [...(S.start?[[S.start.x,S.start.y]]:[]),...S.route.map(v=>[v.p.x,v.p.y])]}
function updateRoadState(){
  const points=routePoints(),key=JSON.stringify(points.slice(0,21))+'|'+$('mapRouteMode').value;
  if(key!==roadSignature){
    roadSignature=key;roadResult=null;roadJob++;
    if(roadPending){roadWorker?.terminate();roadWorker=null;roadPending=false}
    $('mapRoadStatus').textContent='Маршрут по дорогам ещё не рассчитан.';
  }
  $('mapRoadRoute').disabled=points.length<2||$('mapRouteMode').value==='off'||roadPending;
  $('mapRoadClear').disabled=!roadResult&&!roadPending;
}
function resetRoad(){
  roadJob++;roadResult=null;
  if(roadPending){roadWorker?.terminate();roadWorker=null;roadPending=false}
  $('mapRoadStatus').textContent='Маршрут по дорогам ещё не рассчитан.';
  updateRoadState();schedule();
}
function calculateRoad(){
  const points=routePoints(),id=++roadJob;
  if(points.length<2)return;
  roadPending=true;roadResult=null;updateRoadState();schedule();
  $('mapRoadStatus').textContent='Загрузка графа и расчёт маршрута…';
  try{
    if(!roadWorker)roadWorker=new Worker('./route-worker.js');
    roadWorker.onerror=()=>{
      if(id!==roadJob)return;
      roadWorker.terminate();roadWorker=null;roadPending=false;updateRoadState();
      $('mapRoadStatus').textContent='Не удалось запустить расчёт. Проверь сеть или офлайн-пакет.';schedule();
    };
    roadWorker.onmessage=e=>{
      const result=e.data;
      if(result.id!==roadJob)return;
      roadPending=false;
      if(result.error){roadResult=null;$('mapRoadStatus').textContent='Граф недоступен. Проверь сеть или офлайн-пакет.';updateRoadState();schedule();return}
      roadResult=result;
      const ok=result.legs.filter(l=>l.ok),unresolved=result.legs.length-ok.length,extra=Math.max(0,points.length-21),adjusted=ok.filter(l=>l.adjusted).length;
      const meters=ok.reduce((n,l)=>n+l.meters,0),connectors=ok.reduce((n,l)=>n+l.connectorMeters,0);
      $('mapRoadStatus').textContent=ok.length+' из '+(points.length-1)+' участков по дорогам · '+lengthText(meters)+' по сети'+(connectors?' + '+lengthText(connectors)+' до точек':'')+(unresolved?' · '+unresolved+' без связного пути':'')+(adjusted?' · '+adjusted+' с альтернативной привязкой':'')+(extra?' · '+extra+' сверх лимита 20':'')+'. Оценка по фанатской сети.';
      updateRoadState();schedule();
    };
    roadWorker.postMessage({id,points:points.slice(0,21)});
  }catch(e){roadPending=false;updateRoadState();$('mapRoadStatus').textContent='Расчёт недоступен в этом браузере.'}
}

function gameToMap(x,y){return [(x+16384)/32,(16384-y)/32]}
function mapToGame(u,v){return [Math.round((u-512)*32),Math.round((512-v)*32)]}
function project(x,y){const [u,v]=gameToMap(x,y);return [(u-S.cx)*S.scale+S.w/2,(v-S.cy)*S.scale+S.h/2]}
function unproject(x,y){return mapToGame(S.cx+(x-S.w/2)/S.scale,S.cy+(y-S.h/2)/S.scale)}
function dist(a,b){return Math.hypot(a.x-b.x,a.y-b.y)}
function lengthText(m){return m>=1000?(m/1000).toFixed(m>=10000?1:2)+' км':Math.round(m)+' м'}
function mapPrefGoal(type){return type==='shops'?$('mapShopGoal').value:type==='vehicles'?$('mapVehicleGoal').value:'done'}
function routeRef(type,c){return plQueued(type,c.id)||plRef(type,c,mapPrefGoal(type))}
function selectedPoint(type,c,key){const a=geoPositions(type,c);return key?a.find(p=>p.key===key)||null:geoSelected(type,c,a)}
function mapRows(){return geoRecords().map(({type,c})=>{const all=geoPositions(type,c).filter(p=>geoPointValid(p));const p=geoSelected(type,c,all);const q=routeRef(type,c);return {type,c,q,all,p:geoPointValid(p)?p:null,done:plDone(q,c),region:plRegion(q,c),locked:plLocked(q,c)}})}
function layers(){return new Set([...document.querySelectorAll('#mapLayerList input:checked')].map(e=>e.value))}
function filterRows(rows){const active=layers(),query=normalize($('mapSearch').value),region=$('mapRegion').value,st=$('mapStatus').value;return rows.filter(r=>active.has(r.type)&&(region==='all'||String(r.region)===region)&&(st==='all'||r.done===(st==='done'))&&(!$('mapQueueOnly').checked||plQueued(r.type,r.c.id))&&(!$('mapAvailable').checked||!r.locked)&&(!query||normalize([r.c.name,r.c.id,r.c.area,r.c.hint,r.c.note,PL_REGION[r.region],TYPES[r.type][0]].join(' ')).includes(query)))}
function pointsFor(r){const p=r.p;return [...(p?[{r,p,alt:false}]:[]),...($('mapAlternatives').checked?r.all.filter(a=>a.key!==p?.key).map(p=>({r,p,alt:true})):[])]}
function updateData(){S.rows=mapRows();S.visible=filterRows(S.rows);S.pins=S.visible.flatMap(pointsFor);const n=S.rows.filter(r=>r.p).length;$('mapCoverage').textContent=`${n} / ${S.rows.length}`;for(const type of Object.keys(TYPES)){const a=S.rows.filter(r=>r.type===type);$('mapCount-'+type).textContent=`${a.filter(r=>r.p).length}/${a.length}`}computeRoute()}
function computeRoute(){let r=[],omitted=0;const mode=$('mapRouteMode').value;if(mode==='queue'){for(const q of db.planner.queue){const row=S.rows.find(x=>x.type===q.type&&x.c.id===q.id);if(!row||plDone(q,row.c))continue;if(!row.p){omitted++;continue}r.push({r:row,p:row.p})}}else if(mode==='near'&&S.start){let a=S.visible.filter(x=>x.p&&!x.done).map(r=>({r,p:r.p}));let at=S.start;for(let i=0;i<20&&a.length;i++){a.sort((x,y)=>dist(x.p,at)-dist(y.p,at));const next=a.shift();r.push(next);at=next.p}omitted=S.visible.filter(x=>!x.done&&!x.p).length}S.route=r;S.routeOmitted=omitted;updateRoadState();let d=0,prev=S.start;for(const {p}of r){if(prev)d+=dist(prev,p);prev=p}$('mapRouteSummary').textContent=mode==='off'?'Маршрут скрыт.':mode==='near'&&!S.start?'Нажми «Задать старт» или «Отсюда» в карточке.':`${r.length} остановок · ${lengthText(d)} по прямой${omitted?' · без основной точки: '+omitted:''}`+(mode==='queue'?' · все незакрытые задачи очереди':'');const el=$('mapRouteList');el.replaceChildren();if(!r.length)el.append(node('p','Нет целей с основной точкой.','mini'));r.forEach((v,i)=>{const a=node('div',null,'map-route-entry');a.append(node('span',`${i+1}. ${v.r.c.name}`),btn('↗',()=>focusItem(v.r.type,v.r.c.id,v.p.key,true)));el.append(a)});$('mapRouteFit').disabled=!r.length;$('mapClearStart').disabled=!S.start}
function resize(){if(currentPanel!=='map')return;const w=Math.round(canvas.clientWidth),h=Math.round(canvas.clientHeight);if(w<1||h<1)return;const dpr=Math.min(window.devicePixelRatio||1,2);if(S.w!==w||S.h!==h||S.dpr!==dpr){S.w=w;S.h=h;S.dpr=dpr;canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr);if(!S.ready){S.ready=true;fitWorld()}}schedule()}
function schedule(){if(!S.frame&&currentPanel==='map')S.frame=requestAnimationFrame(()=>{S.frame=0;draw()})}
function fitBounds(ps){if(!ps.length){toast('Нет точек для масштаба');return}const uv=ps.map(p=>gameToMap(p.x,p.y)),xs=uv.map(a=>a[0]),ys=uv.map(a=>a[1]);let loX=Math.min(...xs),hiX=Math.max(...xs),loY=Math.min(...ys),hiY=Math.max(...ys);S.cx=(loX+hiX)/2;S.cy=(loY+hiY)/2;S.scale=clamp(Math.min((S.w-58)/Math.max(hiX-loX,12),(S.h-58)/Math.max(hiY-loY,12)),.35,24);schedule()}
function fitWorld(){const game=$('mapBase').value==='game';S.cx=game?404:410;S.cy=game?484:490;S.scale=clamp(Math.min(Math.max(100,S.w-35)/(game?536:425),Math.max(100,S.h-35)/(game?696:605)),.25,4);schedule()}
function zoom(f,x=S.w/2,y=S.h/2){const u=S.cx+(x-S.w/2)/S.scale,v=S.cy+(y-S.h/2)/S.scale;S.scale=clamp(S.scale*f,.25,128);S.cx=clamp(u-(x-S.w/2)/S.scale,0,1024);S.cy=clamp(v-(y-S.h/2)/S.scale,0,1024);schedule()}
function setView(p,scale=10){const [u,v]=gameToMap(p.x,p.y);S.cx=u;S.cy=v;S.scale=clamp(Math.max(S.scale,scale),.25,128);schedule()}
function tileGet(theme,z,y,x){
  const key=theme+'/'+z+'/'+y+'/'+x;let e=TILES.get(key);
  if(e&&e.state==='error'&&Date.now()-e.failedAt>30000){TILES.delete(key);e=null}
  if(e){TILES.delete(key);TILES.set(key,e);return e}
  const img=new Image();e={img,state:'loading'};TILES.set(key,e);
  while(TILES.size>MAX_TILES){const k=TILES.keys().next().value;TILES.delete(k)}
  img.onload=()=>{e.state='ok';schedule()};img.onerror=()=>{e.state='error';e.failedAt=Date.now();schedule()};
  img.src=tileURL(theme,z,y,x);return e;
}
function drawTile(theme,z,y,x,span){
  const e=tileGet(theme,z,y,x),dx=x*span,dy=y*span;
  if(e.state==='ok'){ctx.drawImage(e.img,dx,dy,span+.02,span+.02);return 'ok'}
  // Parent imagery uses the identical projection; no jump or invented detail.
  for(let p=z-1;p>=0;p--){
    const f=2**(z-p),px=Math.floor(x/f),py=Math.floor(y/f);
    if(!validTile(theme,p,py,px))continue;
    const a=tileGet(theme,p,py,px);
    if(a.state!=='ok')continue;
    const sw=a.img.naturalWidth/f,sh=a.img.naturalHeight/f;
    ctx.drawImage(a.img,(x%f)*sw,(y%f)*sh,sw,sh,dx,dy,span+.02,span+.02);
    return 'parent';
  }
  return e.state;
}
function drawBase(){
  const theme=$('mapBase').value,d=S.dpr,isGame=theme==='game';
  if(isGame)readGameManifest();
  ctx.setTransform(d,0,0,d,0,0);ctx.fillStyle=isGame?'rgb(47,144,176)':'#182a3e';ctx.fillRect(0,0,S.w,S.h);
  ctx.save();ctx.translate(S.w/2-S.cx*S.scale,S.h/2-S.cy*S.scale);ctx.scale(S.scale,S.scale);
  // Embedded schematic remains a visibly identified fallback when imagery is unavailable.
  ctx.fillStyle='#354c48';ctx.fill(LAND,'evenodd');ctx.strokeStyle='#73928a';ctx.lineWidth=.55/S.scale;ctx.stroke(LAND);
  ctx.strokeStyle='#829084';ctx.lineWidth=.85/S.scale;ctx.lineCap='round';ctx.lineJoin='round';ctx.stroke(ROADS);
  let total=0,ok=0,parent=0,failed=0,z=0;
  if(theme!=='offline'){
    z=clamp(isGame?Math.ceil(Math.log2(S.scale)):Math.floor(Math.log2(S.scale)),0,isGame?gameMaxZoom:5);
    const span=256/2**z,r=isGame?GAME_RANGES[z]:[0,0,4*2**z-1,4*2**z-1];
    const minX=Math.max(Math.floor((S.cx-S.w/2/S.scale)/span),r[0]),maxX=Math.min(Math.floor((S.cx+S.w/2/S.scale)/span),r[2]);
    const minY=Math.max(Math.floor((S.cy-S.h/2/S.scale)/span),r[1]),maxY=Math.min(Math.floor((S.cy+S.h/2/S.scale)/span),r[3]);
    for(let y=minY;y<=maxY;y++)for(let x=minX;x<=maxX;x++){total++;const result=drawTile(theme,z,y,x,span);if(result==='ok')ok++;else if(result==='parent')parent++;else if(result==='error')failed++}
  }
  ctx.restore();
  const status=theme==='offline'?'Локальная упрощённая карта':THEME_LABELS[theme]+(isGame?(gameMaxZoom===0?' · обзорный пакет (z0)':' · пакет z0–'+gameMaxZoom):'')+' · '+(total===0?'за пределами тайлов':ok===total?'z'+z+' · загружено':ok+'/'+total+' тайлов'+(parent?' · '+parent+' с обзорного уровня':'')+(failed?' · часть недоступна':'')+(ok+parent<total?' · схема под ними':''));
  if($('mapTileState').textContent!==status)$('mapTileState').textContent=status;
  if(theme==='offline'||ok+parent<total){
    ctx.font='600 11px system-ui';ctx.textAlign='center';ctx.textBaseline='middle';
    for(const [n,u,v]of G.labels){const x=(u-S.cx)*S.scale+S.w/2,y=(v-S.cy)*S.scale+S.h/2;if(x>=0&&x<=S.w&&y>=0&&y<=S.h){ctx.strokeStyle='#172630';ctx.lineWidth=3;ctx.strokeText(n,x,y);ctx.fillStyle='#d2e0d9';ctx.fillText(n,x,y)}}
  }
}
function drawRoute(){
  if(!$('mapShowRoute').checked||$('mapRouteMode').value==='off')return;
  const points=routePoints();
  function line(ps,color,dash,width=2){
    if(ps.length<2)return;
    ctx.save();ctx.strokeStyle=color;ctx.lineWidth=width;ctx.lineJoin='round';ctx.lineCap='round';ctx.setLineDash(dash);ctx.beginPath();
    ps.forEach((p,i)=>{const [x,y]=project(p[0],p[1]);i?ctx.lineTo(x,y):ctx.moveTo(x,y)});ctx.stroke();ctx.restore();
  }
  for(let i=1;i<points.length;i++){
    const r=roadResult?.legs[i-1];
    if(r?.ok&&r.points?.length){
      line([points[i-1],r.points[0]],'#f6cb83',[4,4]);
      line(r.points,'#1c3039',[],6);line(r.points,'#7de3d5',[],3);
      line([r.points[r.points.length-1],points[i]],'#f6cb83',[4,4]);
    }else line([points[i-1],points[i]],roadResult?'#f6cb83':'#f0f3ff',[6,5]);
  }
  if(S.start){const [x,y]=project(S.start.x,S.start.y);ctx.fillStyle='#fff';ctx.strokeStyle='#25364b';ctx.lineWidth=2;ctx.beginPath();ctx.rect(x-6,y-6,12,12);ctx.fill();ctx.stroke()}
}
function draw(){if(currentPanel!=='map'||!S.w)return;drawBase();drawRoute();drawReference();const groups=new Map(),selected=S.selected,drawPins=[...S.pins];
if($('mapShowRoute').checked&&$('mapRouteMode').value!=='off')for(const v of S.route){if(!drawPins.some(p=>p.r.type===v.r.type&&p.r.c.id===v.r.c.id&&p.p.key===v.p.key))drawPins.push({...v,alt:false})}
if(selected){const r=S.rows.find(x=>x.type===selected.type&&x.c.id===selected.id),p=r&&selectedPoint(r.type,r.c,selected.key);if(p&&!drawPins.some(v=>v.r.type===r.type&&v.r.c.id===r.c.id&&v.p.key===p.key))drawPins.push({r,p,alt:p.key!==r.p?.key})}
for(const pin of drawPins){const [x,y]=project(pin.p.x,pin.p.y);if(x< -22||y< -22||x>S.w+22||y>S.h+22)continue;const focus=selected&&pin.r.type===selected.type&&pin.r.c.id===selected.id&&pin.p.key===selected.key;const k=focus?'selected':`${Math.floor(x/48)},${Math.floor(y/48)}`;const a=groups.get(k)||[];a.push({...pin,x,y,focus});groups.set(k,a)}S.hits=[];let grouped=[...groups.values()];grouped.sort((a,b)=>Number(a[0].focus)-Number(b[0].focus));for(const a of grouped){let x=a.reduce((s,p)=>s+p.x,0)/a.length,y=a.reduce((s,p)=>s+p.y,0)/a.length,rad=a.length>1?clamp(10+Math.log2(a.length)*1.5,13,20):a[0].focus?13:9.5;const one=a[0],colors=new Set(a.map(p=>p.r.type));let color=a.length>1&&colors.size>1?'#e1e9fa':TYPES[one.r.type][1];ctx.beginPath();ctx.arc(x,y,rad,0,Math.PI*2);ctx.fillStyle=a.every(p=>p.r.done)?'#2a685e':a.every(p=>p.alt)?'#423625':'#162131';ctx.fill();ctx.strokeStyle=a.every(p=>p.alt)?'#ffc875':color;ctx.lineWidth=one.focus?3:2;if(a.every(p=>p.alt))ctx.setLineDash([3,2]);ctx.stroke();ctx.setLineDash([]);ctx.font=`${a.length>1?11:10}px system-ui`;ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillStyle='#fff';ctx.fillText(a.length>1?String(a.length):one.r.done?'✓':one.alt?'?':TYPES[one.r.type][2],x,y+.5);S.hits.push({x,y,rad,a})}
if($('mapShowRoute').checked&&$('mapRouteMode').value!=='off'){S.route.forEach((v,i)=>{const [x,y]=project(v.p.x,v.p.y);if(x<0||y<0||x>S.w||y>S.h)return;ctx.fillStyle='#e7eaf5';ctx.strokeStyle='#20293a';ctx.lineWidth=1;ctx.beginPath();ctx.roundRect?ctx.roundRect(x+8,y-18,22,17,5):ctx.rect(x+8,y-18,22,17);ctx.fill();ctx.stroke();ctx.font='bold 10px system-ui';ctx.fillStyle='#172131';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText(String(i+1),x+19,y-9)})}const m=32/S.scale*90,base=10**Math.floor(Math.log10(m)),step=[1,2,5,10].map(v=>v*base).reduce((a,b)=>Math.abs(a-m)<Math.abs(b-m)?a:b);$('mapScaleBar').style.width=`${step/32*S.scale}px`;$('mapScaleLabel').textContent=lengthText(step);if($('mapViewport').checked)renderList()}
function focusItem(type,id,key=null,center=true){clearReference();const r=S.rows.find(r=>r.type===type&&r.c.id===id);if(!r)return;const p=selectedPoint(type,r.c,key)||r.p;if(p){S.selected={type,id,key:p.key};S.cluster=null;if(center)setView(p);if(p.key!==r.p?.key)$('mapAlternatives').checked=true;updateData()}else{S.selected={type,id,key:null};S.cluster=null}renderSelected();renderList();schedule();if(window.innerWidth<650&&!$('mapViewportBox').closest('.is-full'))$('mapViewportBox').scrollIntoView({block:'start',behavior:'auto'})}
function showCluster(a){S.cluster=a.map(v=>({type:v.r.type,id:v.r.c.id,key:v.p.key}));S.selected=null;renderSelected();if(S.scale<36){fitBounds(a.map(v=>v.p));S.scale=clamp(Math.max(S.scale,Math.min(36,S.scale*1.35)),.35,36);schedule()}}
function renderPeek(){const e=$('mapPeek');e.replaceChildren();let selected=S.selected,r=selected&&S.rows.find(r=>r.type===selected.type&&r.c.id===selected.id);e.classList.toggle('hidden',!r&&!S.cluster?.length);if(!r&&!S.cluster?.length)return;const title=node('div',null,'map-peek-head');title.append(node('b',r?r.c.name:`${S.cluster.length} меток рядом`),btn('×',()=>{S.selected=null;S.cluster=null;renderSelected();schedule()}));e.append(title);if(r)e.append(node('span',`${TYPES[r.type][0]} · ${r.done?'Выполнено':'Осталось'}`,'mini'));const actions=node('div',null,'map-row');if(r)actions.append(checkboxAction(r.done?'✓ Выполнено':'Отметить',r.done,()=>{plSetDone(r.q,!r.done);refreshMap()}));actions.append(btn(r?'Подробности ↓':'Список группы ↓',()=>{full(false);requestAnimationFrame(()=>$('mapSelected').scrollIntoView({block:'start'}))}));e.append(actions)}
function checkboxAction(label,checked,fn){const b=btn(label,fn,checked?'primary':'');b.setAttribute('aria-pressed',String(checked));return b}
function renderSelected(){renderPeek();const root=$('mapSelected');root.replaceChildren();if(S.cluster?.length){root.append(node('h3',`${S.cluster.length} меток рядом`),node('p','Выбери нужный объект. Совпадающие координаты могут быть альтернативами.','muted'));const list=node('div');for(const v of S.cluster){const r=S.rows.find(r=>r.c.id===v.id&&r.type===v.type);if(!r)continue;const p=selectedPoint(v.type,r.c,v.key);if(!p)continue;const e=node('div',null,'map-item');e.append(btn(r.c.name+(p.key!==r.p?.key?' · кандидат':''),()=>focusItem(v.type,v.id,v.key,false)));list.append(e)}root.append(list);return}const s=S.selected,r=s&&S.rows.find(r=>r.type===s.type&&r.c.id===s.id);if(!r){root.append(node('h3','Выбери метку'),node('p','Нажми на точку, увеличь группу или выбери цель в списке.','muted'));return}const p=selectedPoint(r.type,r.c,s.key)||r.p,alt=!!p&&p.key!==r.p?.key,title=node('div',null,'map-selected-title');title.append(dot(r.type),node('h3',r.c.name),btn('×',()=>{S.selected=null;renderSelected();schedule()}));root.append(title,node('p',[TYPES[r.type][0],r.c.area||PL_REGION[r.region],r.done?'Выполнено':'Осталось',r.locked?'Есть ограничение':''].filter(Boolean).join(' · '),'map-selected-meta'));if(p){root.append(node('p',geoCoordText(p)+' · '+(alt?'Кандидат, не основная':GEO_Q[p.quality]),'map-selected-meta'));const src=node('p',null,'mini');src.append(document.createTextNode(geoSourceLabel(p)+' '));if(safeUrl(p.url))src.append(link('Источник ↗',p.url));root.append(src);if(p.note)root.append(node('p',p.note,'map-selected-note'))}else root.append(node('p','Основной координаты нет. Объект не размещён автоматически.','warn'));const hint=r.c.hint||r.c.note||r.c.description||r.c.req;if(hint)root.append(node('p',String(hint).slice(0,1400),'map-selected-note'));const risk=plRisk(r.q,r.c);if(risk)root.append(node('p',risk,'warn'));const actions=node('div',null,'map-selected-actions');const doneAction=(goal,label)=>{const q=plRef(r.type,r.c,goal),done=plDone(q,r.c);actions.append(checkboxAction((done?'✓ ':'')+label,done,()=>{plSetDone(q,!done);refreshMap()}))};if(r.type==='shops'){doneAction('visit','Посещено');doneAction('j','Джейсон');doneAction('l','Люсия')}else if(r.type==='vehicles'){doneAction('found','Найдено');doneAction('owned','В гараже')}else doneAction('done',r.type==='manual'?'Выполнено':'Отметить');const old=plQueued(r.type,r.c.id);actions.append(btn(old?'Убрать из очереди':'＋ В очередь',()=>{if(old){db.planner.queue=db.planner.queue.filter(q=>q.type!==r.type||q.id!==r.c.id);save()}else plAdd(plRef(r.type,r.c,mapPrefGoal(r.type)));refreshMap()}));if(p){actions.append(btn('Отсюда',()=>{S.start={x:p.x,y:p.y};$('mapRouteMode').value='near';refreshMap()}),btn('Копировать X/Y',()=>copyText(`${p.x}, ${p.y}`)))}if(alt)actions.append(btn('Сделать основной',()=>{if(!confirm('Выбрать эту позицию? Фактическое место в игре ещё не проверено.'))return;if(p.key==='old-manual'||p.quality==='manual')db.geo.overrides[r.c.id]={point:{...geoCleanPoint(p),quality:'manual'}};else db.geo.overrides[r.c.id]={selected:p.key};save();refreshMap()}));actions.append(btn('Координаты',()=>geoOpen(r.type,r.c)),btn('Сверить с GTADB',()=>openReference(r)),btn('В каталог',()=>plOpen(r.q)));actions.append(btn(p?'Перенести метку':'Поставить на карте',()=>{setMode('attach',r);$('mapViewportBox').scrollIntoView({block:'center'})}));const ext=plLink(r.q,r.c);if(safeUrl(ext.url))actions.append(link(ext.label+' ↗',ext.url));if(p){const [u,v]=gameToMap(p.x,p.y);actions.append(link('Точка на внешней карте ↗',`https://fbritoferreira.github.io/gta6/?view=4/${u.toFixed(3)}/${v.toFixed(3)}`))}if(r.type==='manual')actions.append(btn('Удалить личную метку',()=>{if(!confirm('Удалить свою точку и связанную задачу?'))return;db.planner.manual=db.planner.manual.filter(m=>m.id!==r.c.id);db.planner.queue=db.planner.queue.filter(q=>q.id!==r.c.id);delete db.geo.overrides[r.c.id];delete db.geo.imports[r.c.id];S.selected=null;save();refreshMap()}));root.append(actions);if(r.all.length>1){const details=node('details');details.append(node('summary',`Все позиции (${r.all.length})`));for(const a of r.all){const div=node('div',null,'map-item');div.append(node('p',geoCoordText(a)+' · '+(a.key===r.p?.key?'основная':geoSourceLabel(a)),'mini'),btn('Показать',()=>focusItem(r.type,r.c.id,a.key,true)));details.append(div)}root.append(details)}}
function dot(type){const d=node('span',null,'map-dot');d.style.background=TYPES[type][1];return d}
function renderList(){const mapped=S.tab==='mapped';let a=S.visible.filter(r=>mapped?pointsFor(r).length:!r.p);if(mapped&&$('mapViewport').checked)a=a.filter(r=>pointsFor(r).some(v=>{const [x,y]=project(v.p.x,v.p.y);return x>=0&&y>=0&&x<=S.w&&y<=S.h}));if(S.start&&$('mapRouteMode').value==='near')a.sort((a,b)=>(a.p?dist(a.p,S.start):Infinity)-(b.p?dist(b.p,S.start):Infinity));else a.sort((a,b)=>a.region-b.region||a.c.name.localeCompare(b.c.name,'en'));const size=18,pages=Math.max(1,Math.ceil(a.length/size));S.page=clamp(S.page,0,pages-1);$('mapListMapped').setAttribute('aria-pressed',String(mapped));$('mapListMissing').setAttribute('aria-pressed',String(!mapped));$('mapResultCount').textContent=`${a.length} объектов`;$('mapPageLabel').textContent=`${S.page+1} / ${pages}`;$('mapListPrev').disabled=S.page===0;$('mapListNext').disabled=S.page>=pages-1;const list=$('mapList');list.replaceChildren();if(!a.length)list.append(node('p','Нет объектов по фильтру.','muted'));for(const r of a.slice(S.page*size,(S.page+1)*size)){const el=node('div',null,'map-item'),name=node('div',null,'map-item-title');name.append(dot(r.type),node('strong',r.c.name));if(r.done)name.append(node('span','✓','map-pin-done'));el.append(name,node('span',`${r.c.area||PL_REGION[r.region]||'—'} · ${r.p?geoCoordText(r.p):r.all.length?r.all.length+' кандид.':'нет точки'}`,'mini'));const buttons=node('div',null,'map-row');if(r.p||$('mapAlternatives').checked&&r.all.length)buttons.append(btn('На карте',()=>focusItem(r.type,r.c.id,r.p?.key||r.all[0]?.key,true)));else buttons.append(btn('Уточнить',()=>geoOpen(r.type,r.c)));buttons.append(btn('Карточка',()=>focusItem(r.type,r.c.id,r.p?.key||null,false)));el.append(buttons);list.append(el)}}
function refreshMap(){if(currentPanel!=='map')return;$('mapStorageWarning')?.classList.toggle('hidden',$('storageWarning').classList.contains('hidden'));updateData();renderSelected();renderList();resize();schedule()}
function setMode(mode,row=null){S.mode=S.mode===mode?'':mode;S.attach=row;const text={pin:'Нажми на карту, чтобы создать свою метку',start:'Нажми на карту, чтобы задать старт',attach:'Выбери место для '+(row?.c.name||'объекта')}[S.mode]||'';$('mapModeHint').textContent=text;$('mapModeHint').classList.toggle('hidden',!text);$('mapAddPin').setAttribute('aria-pressed',String(S.mode==='pin'));$('mapStart').setAttribute('aria-pressed',String(S.mode==='start'));canvas.style.cursor=S.mode?'crosshair':''}
function mapClick(x,y){const [gx,gy]=unproject(x,y);if(S.mode){if(!coordOk([gx,gy])){toast('Точка за пределами игровой системы');return}const p={x:gx,y:gy},mode=S.mode,r=S.attach;setMode('');if(mode==='start'){S.start=p;$('mapRouteMode').value='near';refreshMap()}else if(mode==='attach'&&r){if(!confirm(`Сохранить личную точку для ${r.c.name}?`))return;db.geo.overrides[r.c.id]={point:{key:'manual',...p,source:'manual',sourceName:r.c.name,area:r.c.area||'',quality:'manual',note:'Поставлено на карте',url:''}};save();refreshMap();focusItem(r.type,r.c.id,'manual',false)}else if(mode==='pin'){S.pinDraft=p;$('mapPinCoords').textContent=geoCoordText(p);$('mapPinForm').reset();$('mapPinRegion').value=$('mapRegion').value==='all'?'14':$('mapRegion').value;$('mapPinDialog').showModal();$('mapPinName').focus()}return}const h=[...S.hits].reverse().find(h=>Math.hypot(h.x-x,h.y-y)<=h.rad+6);if(h){h.a.length>1?showCluster(h.a):focusItem(h.a[0].r.type,h.a[0].r.c.id,h.a[0].p.key,false)}else{S.selected=null;S.cluster=null;renderSelected();schedule()}}
const pointers=new Map();let moved=false,origin=null,gesture=null;
const local=e=>{const b=canvas.getBoundingClientRect();return {x:e.clientX-b.left,y:e.clientY-b.top}};
canvas.addEventListener('pointerdown',e=>{if(e.button!==0&&e.pointerType==='mouse')return;canvas.setPointerCapture(e.pointerId);const p=local(e);pointers.set(e.pointerId,p);if(pointers.size===1){moved=false;origin=p;gesture=null}else{moved=true;const [a,b]=[...pointers.values()];gesture={d:Math.max(1,Math.hypot(a.x-b.x,a.y-b.y)),x:(a.x+b.x)/2,y:(a.y+b.y)/2}}});
canvas.addEventListener('pointermove',e=>{const p=local(e),[gx,gy]=unproject(p.x,p.y);$('mapCursor').textContent=`X ${gx} · Y ${gy}`;if(!pointers.has(e.pointerId))return;const prev=pointers.get(e.pointerId);pointers.set(e.pointerId,p);if(pointers.size>=2){const [a,b]=[...pointers.values()],g={d:Math.max(1,Math.hypot(a.x-b.x,a.y-b.y)),x:(a.x+b.x)/2,y:(a.y+b.y)/2};if(gesture){S.cx-= (g.x-gesture.x)/S.scale;S.cy-= (g.y-gesture.y)/S.scale;zoom(g.d/gesture.d,g.x,g.y)}gesture=g;moved=true}else{if(!moved&&origin&&Math.hypot(p.x-origin.x,p.y-origin.y)>5)moved=true;if(moved){S.cx=clamp(S.cx-(p.x-prev.x)/S.scale,0,1024);S.cy=clamp(S.cy-(p.y-prev.y)/S.scale,0,1024);schedule()}}});
canvas.addEventListener('pointerup',e=>{const p=local(e),tap=pointers.size===1&&!moved;pointers.delete(e.pointerId);gesture=null;if(tap)mapClick(p.x,p.y)});canvas.addEventListener('pointercancel',e=>{pointers.delete(e.pointerId);moved=true;gesture=null});canvas.addEventListener('wheel',e=>{e.preventDefault();const p=local(e);zoom(Math.exp(clamp(-e.deltaY*.002,-.5,.5)),p.x,p.y)},{passive:false});canvas.addEventListener('keydown',e=>{let dx=0,dy=0;if(e.key==='ArrowLeft')dx=-55;if(e.key==='ArrowRight')dx=55;if(e.key==='ArrowUp')dy=-55;if(e.key==='ArrowDown')dy=55;if(dx||dy){e.preventDefault();S.cx=clamp(S.cx+dx/S.scale,0,1024);S.cy=clamp(S.cy+dy/S.scale,0,1024);schedule()}else if(['+','=','-'].includes(e.key)){e.preventDefault();zoom(e.key==='-'?1/1.5:1.5)}});
for(const [type,[label,color]]of Object.entries(TYPES)){const el=node('label',null,'map-layer'),input=node('input');input.type='checkbox';input.value=type;input.checked=true;input.addEventListener('change',()=>{S.page=0;refreshMap()});el.append(input,dot(type),node('span',label),node('small','—'));el.lastChild.id='mapCount-'+type;$('mapLayerList').append(el)}
PL_REGION.forEach((name,i)=>{addOption($('mapRegion'),String(i),name);addOption($('mapPinRegion'),String(i),name)});
for(const id of ['mapSearch','mapRegion','mapStatus','mapAlternatives','mapQueueOnly','mapAvailable','mapShopGoal','mapVehicleGoal','mapRouteMode','mapViewport'])$(id).addEventListener(id==='mapSearch'?'input':'change',()=>{S.page=0;refreshMap()});initBase();$('mapBase').onchange=()=>{try{localStorage.setItem(BASE_PREF,$('mapBase').value)}catch{}updateBaseUI();clearTileErrors();if($('mapBase').value==='game')readGameManifest(true);schedule()};$('mapTileToggle').onclick=()=>{$('mapBase').value=THEMES[(THEMES.indexOf($('mapBase').value)+1)%THEMES.length];$('mapBase').dispatchEvent(new Event('change'))};window.addEventListener('online',()=>{clearTileErrors();if($('mapBase').value==='game')readGameManifest(true);schedule()});$('mapRoadRoute').onclick=calculateRoad;$('mapRoadClear').onclick=resetRoad;$('mapShowRoute').onchange=schedule;$('mapAllLayers').onclick=()=>{document.querySelectorAll('#mapLayerList input').forEach(e=>e.checked=true);S.page=0;refreshMap()};$('mapNoLayers').onclick=()=>{document.querySelectorAll('#mapLayerList input').forEach(e=>e.checked=false);S.page=0;refreshMap()};$('mapFit').onclick=fitWorld;$('mapFitFiltered').onclick=()=>fitBounds(S.pins.map(x=>x.p));$('mapRouteFit').onclick=()=>fitBounds([...S.route.map(x=>x.p),...(S.start?[S.start]:[])]);$('mapZoomIn').onclick=()=>zoom(1.6);$('mapZoomOut').onclick=()=>zoom(1/1.6);$('mapAddPin').onclick=()=>setMode('pin');$('mapStart').onclick=()=>setMode('start');$('mapClearStart').onclick=()=>{S.start=null;refreshMap()};$('mapListMapped').onclick=()=>{S.tab='mapped';S.page=0;renderList()};$('mapListMissing').onclick=()=>{S.tab='missing';S.page=0;renderList()};$('mapListPrev').onclick=()=>{S.page--;renderList()};$('mapListNext').onclick=()=>{S.page++;renderList()};$('mapBackup').onclick=()=>$('export').click();$('mapRestore').onclick=()=>$('import').click();$('mapPinCancel').onclick=()=>$('mapPinDialog').close();$('mapPinForm').onsubmit=e=>{e.preventDefault();const p=S.pinDraft,name=$('mapPinName').value.trim();if(!name||!p||!coordOk([p.x,p.y]))return;if(db.planner.manual.length>=1000){toast('Лимит личных задач: 1000');return}const c={id:'manual-'+Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,8),name,region:Number($('mapPinRegion').value),note:$('mapPinNote').value.trim(),url:'',cost:null,done:false};db.planner.manual.push(c);db.geo.overrides[c.id]={point:{key:'manual',...p,source:'manual',sourceName:c.name,area:PL_REGION[c.region],quality:'manual',note:'Личная метка',url:''}};if($('mapPinQueue').checked)db.planner.queue.push(plRef('manual',c));save();$('mapPinDialog').close();$('mapSearch').value='';$('mapRegion').value='all';$('mapStatus').value='all';$('mapQueueOnly').checked=false;document.querySelector('#mapLayerList input[value=manual]').checked=true;refreshMap();focusItem('manual',c.id,'manual',false);toast('Личная метка сохранена')};
function full(yes){const el=$('mapViewportBox').closest('.map-stage');el.classList.toggle('is-full',yes);document.body.classList.toggle('map-full-open',yes);$('mapFull').textContent=yes?'Свернуть':'Развернуть';requestAnimationFrame(resize)}$('mapFull').onclick=()=>full(!$('mapViewportBox').closest('.map-stage').classList.contains('is-full'));document.addEventListener('keydown',e=>{if(e.key==='Escape'&&currentPanel==='map'){if(S.mode)setMode('');else full(false)}});
const prevShow=showPanel;showPanel=function(panel,scroll=true){$('mapPanel').classList.toggle('hidden',panel!=='map');if(panel!=='map'){if(S.mode)setMode('');full(false);prevShow(panel,scroll);return}currentPanel='map';for(const id of ['plannerPanel','shopPanel','collectionPanel','secretPanel','vehiclePanel','geoPanel'])$(id).classList.add('hidden');document.querySelectorAll('[data-panel]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.panel==='map')));resizeOffsets();refreshMap();if(scroll)window.scrollTo(0,0);requestAnimationFrame(resize)};
function openFrom(type,c){$('mapSearch').value=c.name;$('mapRegion').value='all';$('mapStatus').value='all';$('mapQueueOnly').checked=false;$('mapAvailable').checked=false;document.querySelector(`#mapLayerList input[value=${type}]`).checked=true;S.page=0;showPanel('map');const p=geoSelected(type,c);if(!p&&geoPositions(type,c).length){$('mapAlternatives').checked=true;refreshMap()}focusItem(type,c.id,p?.key||null,true);if(!p)toast('Основная точка ещё не выбрана')}
const mapBtn=(type,c)=>btn('◉ На карте',()=>openFrom(type,c),'map-quick');
const oldGQ=geoQuick;geoQuick=function(type,c){const e=node('div',null,'map-row');e.append(oldGQ(type,c),mapBtn(type,c));return e};
const oldGA=geoActionRow;geoActionRow=function(type,c,a,p){const e=oldGA(type,c,a,p);e.append(mapBtn(type,c));return e};
const oldRP=renderPlanner;renderPlanner=function(){oldRP();if(currentPanel==='planner'){const old=$('mapPlanShortcut');if(old)old.remove();const b=btn('◉ Показать очередь на карте',()=>{$('mapSearch').value='';$('mapRegion').value='all';$('mapStatus').value='todo';$('mapQueueOnly').checked=true;$('mapRouteMode').value='queue';document.querySelectorAll('#mapLayerList input').forEach(e=>e.checked=true);showPanel('map');if(S.route.length)fitBounds(S.route.map(r=>r.p))},'map-quick');b.id='mapPlanShortcut';$('geoPlanSummary')?.after(b)}};
const nav=btn('Карта',()=>showPanel('map'));nav.dataset.panel='map';nav.setAttribute('aria-pressed','false');document.querySelector('.app-nav .wrap').append(nav);
const oldSave=save;save=function(){oldSave();if(currentPanel==='map'){$('mapStorageWarning')?.classList.toggle('hidden',$('storageWarning').classList.contains('hidden'))}};
const oldApply=applyPrefs;applyPrefs=function(){oldApply();if(currentPanel==='map')requestAnimationFrame(refreshMap)};
new ResizeObserver(resize).observe($('mapViewportBox'));window.addEventListener('resize',resize);
$('mapFiltersJump').onclick=()=>{$('mapSearch').scrollIntoView({block:'center'});$('mapSearch').focus()};
if(currentPanel==='planner')renderPlanner();
})();
