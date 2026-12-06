'use strict';
/* Original local DEM renderer. Only the local, already licensed map overview is loaded. */
const TerrainCore=(()=>{
  const MAX_DIM=1025,within=v=>Number.isFinite(v)&&Math.abs(v)<=16384;
  function validateDEM(d){
    if(!d||d.schema!==1||d.crs!=='game-xy-m'||d.rowOrder!=='north-to-south'||!Number.isInteger(d.width)||!Number.isInteger(d.height)||d.width<2||d.height<2||d.width>MAX_DIM||d.height>MAX_DIM)throw Error('Неверная сетка DEM (2–1025 отсчётов по каждой оси).');
    const e=d.extent;
    if(!Array.isArray(e)||e.length!==4||!e.every(within)||e[2]<=e[0]||e[3]<=e[1])throw Error('Extent должен быть [minX,minY,maxX,maxY] в игровых метрах ±16384.');
    if(!Array.isArray(d.heights)||d.heights.length!==d.width*d.height)throw Error('Число высот не соответствует размерам сетки.');
    let min=Infinity,max=-Infinity,count=0;
    for(const v of d.heights){if(v===null)continue;if(typeof v!=='number'||!Number.isFinite(v)||v< -2000||v>6000)throw Error('Высоты должны быть числами от −2000 до 6000 м или null.');min=Math.min(min,v);max=Math.max(max,v);count++}
    if(count<4)throw Error('Недостаточно числовых высот.');
    return {schema:1,crs:d.crs,rowOrder:d.rowOrder,width:d.width,height:d.height,extent:e.slice(),heights:d.heights,source:typeof d.source==='string'?d.source.slice(0,180):'',min,max,count};
  }
  function sample(d,x,y){
    const [x0,y0,x1,y1]=d.extent;
    if(!Number.isFinite(x)||!Number.isFinite(y)||x<x0||x>x1||y<y0||y>y1)return null;
    const c=(x-x0)/(x1-x0)*(d.width-1),r=(y1-y)/(y1-y0)*(d.height-1),c0=Math.floor(c),r0=Math.floor(r),c1=Math.min(d.width-1,c0+1),r1=Math.min(d.height-1,r0+1);
    const fx=c-c0,fy=r-r0,weights=[[c0,r0,(1-fx)*(1-fy)],[c1,r0,fx*(1-fy)],[c0,r1,(1-fx)*fy],[c1,r1,fx*fy]];
    let sum=0;
    for(const [u,v,w] of weights){if(w<1e-10)continue;const h=d.heights[v*d.width+u];if(h===null)return null;sum+=h*w}
    return sum;
  }
  function mesh(d,maxGrid=129){
    if(!Number.isInteger(maxGrid)||maxGrid<2||maxGrid>255)throw Error('Слишком большая сетка рендера.');
    const [x0,y0,x1,y1]=d.extent,cols=Math.min(maxGrid,d.width),rows=Math.min(maxGrid,d.height),n=cols*rows;
    const scale=Math.max(x1-x0,y1-y0),cx=(x0+x1)/2,cy=(y0+y1)/2,cz=(d.min+d.max)/2,dx=(x1-x0)/(cols-1),dy=(y1-y0)/(rows-1);
    const verts=new Float32Array(n*8),valid=new Uint8Array(n),h=new Float64Array(n),idx=[];
    for(let r=0;r<rows;r++)for(let c=0;c<cols;c++){
      const i=r*cols+c,x=x0+dx*c,y=y1-dy*r,v=sample(d,Math.min(x1,Math.max(x0,x)),Math.min(y1,Math.max(y0,y)));
      if(v!==null){valid[i]=1;h[i]=v}
      verts.set([(x-cx)/scale,((v??cz)-cz)/scale,(cy-y)/scale,(x+16384)/32768,(16384-y)/32768,0,1,0],i*8);
    }
    for(let r=0;r<rows;r++)for(let c=0;c<cols;c++){
      const i=r*cols+c;
      if(valid[i]){
        const l=c>0&&valid[i-1]?h[i-1]:h[i],rr=c+1<cols&&valid[i+1]?h[i+1]:h[i],u=r>0&&valid[i-cols]?h[i-cols]:h[i],b=r+1<rows&&valid[i+cols]?h[i+cols]:h[i];
        const nx=(l-rr)/Math.max(dx*(c>0&&c+1<cols?2:1),1e-9),nz=(u-b)/Math.max(dy*(r>0&&r+1<rows?2:1),1e-9),len=Math.hypot(nx,1,nz);
        verts.set([nx/len,1/len,nz/len],i*8+5);
      }
      if(r+1<rows&&c+1<cols){
        const a=i,b=i+1,c0=i+cols,d0=i+cols+1;
        if(valid[a]&&valid[b]&&valid[c0])idx.push(a,b,c0);
        if(valid[b]&&valid[c0]&&valid[d0])idx.push(b,d0,c0);
      }
    }
    if(!idx.length)throw Error('Нет связной поверхности: DEM содержит слишком много пропусков.');
    return {verts,indices:new Uint16Array(idx),cols,rows,scale,cx,cy,cz,triangles:idx.length/3};
  }
  function marker(d,m,p){
    if(!p)return null;
    const h=sample(d,p.x,p.y);if(h===null)return null;
    return new Float32Array([(p.x-m.cx)/m.scale,(h-m.cz)/m.scale+0.006,(m.cy-p.y)/m.scale,(p.x+16384)/32768,(16384-p.y)/32768,0,1,0]);
  }
  return {validateDEM,sample,mesh,marker};
})();
if(typeof module!=='undefined')module.exports=TerrainCore;
if(typeof document!=='undefined')(()=>{
  const $=id=>document.getElementById(id),dlg=$('mapTerrainDialog'),canvas=$('terrainCanvas'),view=$('terrainView'),status=$('terrainStatus'),info=$('terrainInfo');
  const controls=['terrainYaw','terrainPitch','terrainZoom','terrainExag'];
  let dem=null,mesh=null,gl=null,program=null,buffers=null,tex=null,textureReady=false,focus=null,generation=0,frame=0,drag=null;
  const VERT=`
  attribute vec3 aPosition;attribute vec2 aUV;attribute vec3 aNormal;
  uniform float uYaw,uPitch,uZoom,uAspect,uExag,uDepth;
  varying vec2 vUV;varying float vLight;
  void main(){
    vec3 p=vec3(aPosition.x,aPosition.y*uExag,aPosition.z);
    float c=cos(uYaw),s=sin(uYaw),cp=cos(uPitch),sp=sin(uPitch);
    float x=p.x*c-p.z*s,z=p.x*s+p.z*c;
    float y=p.y*cp-z*sp,depth=p.y*sp+z*cp;
    float f=1.35*uZoom*min(1.0,uAspect);
    gl_Position=vec4(x*f/uAspect,y*f,-depth*uDepth,1.0);
    gl_PointSize=16.0;
    vec3 n=normalize(vec3(aNormal.x*uExag,aNormal.y,aNormal.z*uExag));
    vLight=0.62+0.38*max(0.0,dot(n,normalize(vec3(-0.4,0.8,-0.5))));
    vUV=aUV;
  }`;
  const FRAG=`
  precision mediump float;
  uniform sampler2D uMap;uniform float uPoint,uTexture;
  varying vec2 vUV;varying float vLight;
  void main(){
    if(uPoint>0.5){vec2 p=gl_PointCoord-vec2(0.5);if(dot(p,p)>0.25)discard;gl_FragColor=vec4(1.0,0.78,0.28,1.0);return;}
    vec3 color=mix(vec3(0.27,0.50,0.40),texture2D(uMap,vUV).rgb,uTexture);
    gl_FragColor=vec4(color*vLight,1.0);
  }`;
  function shader(type,source){const s=gl.createShader(type);gl.shaderSource(s,source);gl.compileShader(s);if(!gl.getShaderParameter(s,gl.COMPILE_STATUS)){const e=gl.getShaderInfoLog(s);gl.deleteShader(s);throw Error(e||'Ошибка шейдера')}return s}
  function setup(){
    if(gl&&program&&buffers&&!gl.isContextLost())return;
    gl=canvas.getContext('webgl',{alpha:false,antialias:true,depth:true,preserveDrawingBuffer:false,powerPreference:'low-power'});
    if(!gl||gl.isContextLost())throw Error('WebGL недоступен. Используй обычную 2D-карту.');
    const vs=shader(gl.VERTEX_SHADER,VERT),fs=shader(gl.FRAGMENT_SHADER,FRAG);
    program=gl.createProgram();gl.attachShader(program,vs);gl.attachShader(program,fs);gl.linkProgram(program);gl.deleteShader(vs);gl.deleteShader(fs);
    if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program)||'Ошибка WebGL');
    const attrs={};for(const k of ['aPosition','aUV','aNormal'])attrs[k]=gl.getAttribLocation(program,k);
    const uniforms={};for(const k of ['uYaw','uPitch','uZoom','uAspect','uExag','uDepth','uPoint','uTexture','uMap'])uniforms[k]=gl.getUniformLocation(program,k);
    buffers={verts:gl.createBuffer(),indices:gl.createBuffer(),marker:gl.createBuffer(),attrs,uniforms};
    tex=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,tex);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,1,1,0,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array([75,120,100,255]));gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
    gl.enable(gl.DEPTH_TEST);gl.disable(gl.CULL_FACE);
  }
  function clearBuffers(){
    if(!gl||!buffers||gl.isContextLost())return;
    for(const b of [buffers.verts,buffers.marker]){gl.bindBuffer(gl.ARRAY_BUFFER,b);gl.bufferData(gl.ARRAY_BUFFER,0,gl.STATIC_DRAW)}
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,buffers.indices);gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,0,gl.STATIC_DRAW);buffers.hasMarker=false;
    gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
  }
  function setBuffers(){
    gl.bindBuffer(gl.ARRAY_BUFFER,buffers.verts);gl.bufferData(gl.ARRAY_BUFFER,mesh.verts,gl.STATIC_DRAW);gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,buffers.indices);gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,mesh.indices,gl.STATIC_DRAW);
    const p=TerrainCore.marker(dem,mesh,focus);buffers.hasMarker=!!p;
    if(p){gl.bindBuffer(gl.ARRAY_BUFFER,buffers.marker);gl.bufferData(gl.ARRAY_BUFFER,p,gl.STATIC_DRAW)}
  }
  function attributes(buf){gl.bindBuffer(gl.ARRAY_BUFFER,buf);const a=buffers.attrs;for(const [key,n,off]of [['aPosition',3,0],['aUV',2,12],['aNormal',3,20]])if(a[key]>=0){gl.enableVertexAttribArray(a[key]);gl.vertexAttribPointer(a[key],n,gl.FLOAT,false,32,off)}}
  function render(){
    frame=0;if(!dlg.open||!dem||!mesh||!gl||!program||gl.isContextLost())return;
    const rect=canvas.getBoundingClientRect();if(rect.width<1||rect.height<1)return;
    const dpr=Math.min(devicePixelRatio||1,2),w=Math.max(1,Math.round(rect.width*dpr)),h=Math.max(1,Math.round(rect.height*dpr));
    if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h}
    gl.viewport(0,0,w,h);gl.clearColor(0.055,0.105,0.155,1);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);gl.useProgram(program);
    const u=buffers.uniforms,rad=Math.PI/180,exag=Number($('terrainExag').value);
    gl.uniform1f(u.uYaw,Number($('terrainYaw').value)*rad);gl.uniform1f(u.uPitch,Number($('terrainPitch').value)*rad);gl.uniform1f(u.uZoom,Number($('terrainZoom').value));gl.uniform1f(u.uAspect,w/h);gl.uniform1f(u.uExag,exag);gl.uniform1f(u.uDepth,1/(1+Math.abs(dem.max-dem.min)/mesh.scale*exag));gl.uniform1f(u.uPoint,0);gl.uniform1f(u.uTexture,textureReady?1:0);gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,tex);gl.uniform1i(u.uMap,0);
    attributes(buffers.verts);gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,buffers.indices);gl.drawElements(gl.TRIANGLES,mesh.indices.length,gl.UNSIGNED_SHORT,0);
    if(buffers.hasMarker){gl.disable(gl.DEPTH_TEST);gl.uniform1f(u.uPoint,1);attributes(buffers.marker);gl.drawArrays(gl.POINTS,0,1);gl.enable(gl.DEPTH_TEST)}
    canvas.dataset.rendered=gl.getError()===gl.NO_ERROR?'true':'false';
  }
  function schedule(){if(!frame&&dlg.open)frame=requestAnimationFrame(render)}
  function reset(){['0','55','1','1'].forEach((v,i)=>$(controls[i]).value=v);schedule()}
  function updateInfo(){
    if(!dem||!mesh)return;
    const point=TerrainCore.marker(dem,mesh,focus),sample=focus&&TerrainCore.sample(dem,focus.x,focus.y);
    info.textContent=dem.width+' × '+dem.height+' отсчётов · '+mesh.triangles.toLocaleString('ru-RU')+' треугольников · высоты '+dem.min.toFixed(1)+'…'+dem.max.toFixed(1)+' м'+(dem.source?' · '+dem.source:'')+(point?' · '+focus.name+' ≈ '+sample.toFixed(1)+' м':focus?' · выбранная точка вне покрытия DEM':'')+(textureReady?' · обзорная текстура GTADB':' · без текстуры');
  }
  async function loadTexture(token){
    const imgCanvas=document.createElement('canvas');imgCanvas.width=1024;imgCanvas.height=1024;const c=imgCanvas.getContext('2d');c.fillStyle='#182a3e';c.fillRect(0,0,1024,1024);
    let ok=0;
    const image=(x,y)=>new Promise(resolve=>{const img=new Image();img.onload=()=>{c.drawImage(img,x*256,y*256,256,256);ok++;resolve()};img.onerror=resolve;img.src='./map/gtadb/0/0,'+y+','+x+'.jpg'});
    await Promise.all(Array.from({length:12},(_,i)=>image(i%3,Math.floor(i/3))));
    if(token!==generation||!gl||!mesh||gl.isContextLost())return;
    if(ok===12){gl.bindTexture(gl.TEXTURE_2D,tex);gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,false);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,imgCanvas);textureReady=true}
    updateInfo();schedule();
  }
  async function importFile(file){
    const token=++generation;status.textContent='Читаю локальный файл…';
    dem=null;mesh=null;textureReady=false;clearBuffers();view.classList.add('hidden');canvas.dataset.rendered='false';
    try{
      if(file.size>16*1024*1024)throw Error('Максимальный размер файла — 16 МиБ.');
      const raw=JSON.parse(await file.text());if(token!==generation)return;
      const d=TerrainCore.validateDEM(raw),m=TerrainCore.mesh(d);
      setup();dem=d;mesh=m;focus=window.GTA6TerrainFocus?.()||null;
      setBuffers();reset();view.classList.remove('hidden');
      status.textContent='Рельеф построен из локального DEM. Точность относительно игры не проверена.';
      updateInfo();schedule();loadTexture(token).catch(()=>{});
    }catch(error){if(token===generation){dem=null;mesh=null;clearBuffers();status.textContent='Не удалось открыть DEM: '+error.message;view.classList.add('hidden')}}
  }
  function forget(){generation++;dem=null;mesh=null;focus=null;textureReady=false;clearBuffers();view.classList.add('hidden');$('terrainFile').value='';status.textContent='Файл не выбран.';canvas.dataset.rendered='false'}
  $('mapTerrainOpen').onclick=()=>{$('map3DDialog').close();dlg.showModal();if(dem){focus=window.GTA6TerrainFocus?.()||null;setBuffers();updateInfo();schedule()}};
  $('terrainClose').onclick=()=>dlg.close();$('terrainForget').onclick=forget;$('terrainReset').onclick=reset;
  $('terrainFile').onchange=()=>{const f=$('terrainFile').files?.[0];if(f)importFile(f)};
  for(const id of controls)$(id).oninput=schedule;
  canvas.addEventListener('pointerdown',e=>{drag={id:e.pointerId,x:e.clientX,y:e.clientY,yaw:Number($('terrainYaw').value),pitch:Number($('terrainPitch').value)};canvas.setPointerCapture(e.pointerId)});
  canvas.addEventListener('pointermove',e=>{if(!drag||drag.id!==e.pointerId)return;const yaw=drag.yaw+(e.clientX-drag.x)*.6,pitch=drag.pitch-(e.clientY-drag.y)*.4;$('terrainYaw').value=((yaw+180)%360+360)%360-180;$('terrainPitch').value=Math.min(90,Math.max(15,pitch));schedule()});
  const stop=()=>{drag=null};canvas.addEventListener('pointerup',stop);canvas.addEventListener('pointercancel',stop);
  canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();status.textContent='WebGL-контекст потерян. Повтори загрузку DEM после восстановления.'});
  canvas.addEventListener('webglcontextrestored',()=>{program=null;buffers=null;tex=null;textureReady=false;if(dem&&mesh){try{setup();setBuffers();status.textContent='Контекст WebGL восстановлен.';loadTexture(++generation).catch(()=>{});schedule()}catch(e){status.textContent=e.message}}});
  if('ResizeObserver'in window)new ResizeObserver(schedule).observe(canvas);
})();
