'use strict';
/* Road lines: Open GTA 6 Map (CC BY 4.0); approximate, bidirectional; no turn rules. */
const SNAP=180, CELL=256, MAX_LEGS=20;
function makeGraph(data){
  if(data.schema!==1||!Array.isArray(data.nodes)||data.nodes.length%2||data.offsets.length!==data.nodes.length/2+1||data.components.length!==data.nodes.length/2)throw Error('invalid road graph');
  const g={xy:Int32Array.from(data.nodes),off:Uint32Array.from(data.offsets),adj:Uint32Array.from(data.neighbors),comp:Uint32Array.from(data.components),grid:new Map()};
  g.n=g.xy.length/2;
  for(let i=0;i<g.n;i++){
    const k=Math.floor(g.xy[2*i]/CELL)+','+Math.floor(g.xy[2*i+1]/CELL);
    let list=g.grid.get(k);if(!list)g.grid.set(k,list=[]);list.push(i);
  }
  return g;
}
function xy(g,i){return [g.xy[2*i],g.xy[2*i+1]]}
function distance(a,b){return Math.hypot(a[0]-b[0],a[1]-b[1])}
function nearest(g,p){
  let best=-1, d=SNAP+1;
  for(let y=Math.floor((p[1]-SNAP)/CELL);y<=Math.floor((p[1]+SNAP)/CELL);y++)
    for(let x=Math.floor((p[0]-SNAP)/CELL);x<=Math.floor((p[0]+SNAP)/CELL);x++)
      for(const i of g.grid.get(x+','+y)||[]){
        const v=distance(p,xy(g,i));if(v<d){best=i;d=v}
      }
  return best>=0&&d<=SNAP?{i:best,d}:null;
}
class Heap{
  constructor(){this.a=[]}
  push(v){const a=this.a;let i=a.length;a.push(v);while(i){const p=(i-1)>>1;if(a[p][0]<=v[0])break;a[i]=a[p];i=p}a[i]=v}
  pop(){const a=this.a;if(!a.length)return null;const top=a[0],v=a.pop();if(a.length){let i=0;while(2*i+1<a.length){let c=2*i+1;if(c+1<a.length&&a[c+1][0]<a[c][0])c++;if(a[c][0]>=v[0])break;a[i]=a[c];i=c}a[i]=v}return top}
}
function path(g,a,b){
  if(g.comp[a]!==g.comp[b])return null;
  if(a===b)return {points:[xy(g,a)],meters:0};
  const dist=new Float64Array(g.n);dist.fill(Infinity);
  const prev=new Int32Array(g.n);prev.fill(-1);
  const closed=new Uint8Array(g.n),q=new Heap(),target=xy(g,b);
  dist[a]=0;q.push([distance(xy(g,a),target),a]);let visits=0;
  while(q.a.length&&visits<=g.n){
    const [,i]=q.pop();if(closed[i])continue;closed[i]=1;visits++;
    if(i===b){
      const ids=[];for(let j=b;j!==-1;j=prev[j])ids.push(j);
      ids.reverse();return {points:ids.map(j=>xy(g,j)),meters:dist[b]};
    }
    const here=xy(g,i);
    for(let p=g.off[i];p<g.off[i+1];p++){
      const j=g.adj[p];if(closed[j])continue;
      const pos=xy(g,j),cost=dist[i]+distance(here,pos);
      if(cost<dist[j]){dist[j]=cost;prev[j]=i;q.push([cost+distance(pos,target),j])}
    }
  }
  return null;
}
function route(g,points){
  const legs=[];
  for(let i=1;i<points.length&&i<=MAX_LEGS;i++){
    const a=nearest(g,points[i-1]),b=nearest(g,points[i]);
    if(!a||!b){legs.push({ok:false,reason:'off-network'});continue}
    const found=path(g,a.i,b.i);
    if(!found){legs.push({ok:false,reason:'disconnected'});continue}
    legs.push({ok:true,points:found.points,meters:found.meters,connectorMeters:a.d+b.d});
  }
  return {legs,omitted:Math.max(0,points.length-1-MAX_LEGS)};
}
if(typeof module!=='undefined')module.exports={makeGraph,nearest,path,route};
if(typeof self!=='undefined'&&typeof self.postMessage==='function'){
  let graphPromise;
  self.onmessage=async e=>{
    const {id,points}=e.data||{};
    try{
      if(!Array.isArray(points)||points.length<2||points.length>21||points.some(p=>!Array.isArray(p)||p.length!==2||p.some(x=>!Number.isFinite(x)||Math.abs(x)>16384)))throw Error('invalid stops');
      if(!graphPromise)graphPromise=fetch('./map/road-graph.json').then(r=>{if(!r.ok)throw Error('road graph HTTP '+r.status);return r.json()}).then(makeGraph).catch(e=>{graphPromise=null;throw e});
      const g=await graphPromise;self.postMessage({id,...route(g,points)});
    }catch(error){self.postMessage({id,error:String(error.message||error)})}
  };
}
