import * as T from 'three';
import {MeshBVH,ExtendedTriangle} from 'three-mesh-bvh';
const V=T.Vector3,identity=new T.Matrix4(),v=()=>new V();
export const defaults={process:'FDM',nozzle:.4,wall:1.2,gap:.35,angle:45,bedX:256,bedZ:256,bedY:256,percent:100,up:'Y'};
export const category={
 topology:['网格缺陷','#ff5268'],self:['自相交','#ff7644'],collision:['实体穿插','#ff8b32'],
 gap:['间隙不足','#549dfa'],wall:['结构薄壁','#bc89fc'],detail:['浮雕细节','#49b8ff'],tip:['尖端收窄','#ff75ac'],sample:['短距复核','#96a8c5'],overhang:['悬垂面','#ffcf4c'],
 bed:['平台越界','#fa586f'],contact:['零距接触','#9fb1c5'],unknown:['待复核','#9aa9ba']
};
const tag=(i,kind,text,more={})=>({kind,text,ids:[i],...more});
function triFrom(pts,t,i){return new ExtendedTriangle(pts[t[i*3]],pts[t[i*3+1]],pts[t[i*3+2]])}
const vertices=f=>[...f.a.toArray(),...f.b.toArray(),...f.c.toArray()];
function reverse(t){for(let i=0;i<t.length;i+=3){const a=t[i];t[i]=t[i+1];t[i+1]=a}}
function shape(raw,id,M,scale,issues,blocked){
 const pos=raw.positions.slice(),t=raw.indices.slice(),pts=[],bounds=new T.Box3();
 for(let i=0;i<pos.length;i+=3){
  const p=v().fromArray(pos,i).multiplyScalar(scale);p.toArray(pos,i);pts.push(p);bounds.expandByPoint(p);
 }
 const span=bounds.getSize(v()).length(),eps=Math.max(1e-8,span*1e-7),center=bounds.getCenter(v());
 const count=t.length/3,edges=new Map(),faces=new Set(),bads=[],lines=[],metrics={boundary:0,nonmanifold:0,inconsistent:0,degenerate:0,duplicate:0};
 let volume=0;
 function edge(a,b){
  const key=Math.min(a,b)*pts.length+Math.max(a,b);
  let r=edges.get(key);if(!r){r={a,b,n:0,flow:0};edges.set(key,r)}
  r.n++;r.flow+=a<b?1:-1
 }
 for(let i=0;i<count;i++){
  const f=triFrom(pts,t,i),a=t[i*3],b=t[i*3+1],c=t[i*3+2];
  const normal=v().subVectors(f.b,f.a).cross(v().subVectors(f.c,f.a));
  if(normal.lengthSq()<=span**4*1e-28){metrics.degenerate++;lines.push(...vertices(f).slice(0,6),...vertices(f).slice(3));continue}
  const k=[a,b,c].sort((x,y)=>x-y).join('/');
  if(faces.has(k)){metrics.duplicate++;bads.push(...vertices(f))}faces.add(k);
  edge(a,b);edge(b,c);edge(c,a);volume+=v().subVectors(f.a,center).dot(normal)/6
 }
 for(const {a,b,n,flow} of edges.values()){
  if(n===1)metrics.boundary++;
  else if(n>2)metrics.nonmanifold++;
  else if(flow)metrics.inconsistent++;
  else continue;
  lines.push(...pts[a].toArray(),...pts[b].toArray())
 }
 const names=['开放边','非流形边','方向冲突','退化面','重复面'];
 const errors=Object.values(metrics).map((n,i)=>n?names[i]+' '+n:'').filter(Boolean);
 if(!errors.length&&Math.abs(volume)<=eps**3)errors.push('零体积');
 if(errors.length){issues.push(tag(id,'topology',errors.join(' · '),{lines,faces:bads,at:center.toArray(),metrics}));blocked.add(id)}
 if(volume<0)reverse(t);
 const geo=new T.BufferGeometry();geo.setAttribute('position',new T.BufferAttribute(pos,3));geo.setIndex(new T.BufferAttribute(t,1));
 // indirect preserves the face ids used by our diagnostics and markups.
 const bvh=new MeshBVH(geo,{indirect:true,maxLeafSize:8});geo.boundsTree=bvh;
 const rec={id,raw,pts,pos,t,geo,bvh,span,eps,center,bounds,count,volume:Math.abs(volume),solid:null};
 if(!errors.length){
  try{
   const mesh=new M.Mesh64({numProp:3,vertProperties:pos,triVerts:t});
   rec.solid=new M.Manifold(mesh);
   if(rec.solid.status()!=='NoError'||rec.solid.isEmpty())throw Error('无有效实体')
  }catch(e){
   blocked.add(id);issues.push(tag(id,'unknown','实体构建失败，跳过体积与厚度检查',{at:center.toArray()}))
  }
 }
 return rec
}
// Coplanar triangles need positive area of overlap. A shared edge alone is fine.
function samePlaneOverlap(a,b,n,eps){
 for(const f of [a,b]){
  let pts=[f.a,f.b,f.c];
  for(let i=0;i<3;i++){
   let x=v().subVectors(pts[(i+1)%3],pts[i]).cross(n).normalize();
   let u=[x.dot(a.a),x.dot(a.b),x.dot(a.c)],w=[x.dot(b.a),x.dot(b.b),x.dot(b.c)];
   if(Math.min(Math.max(...u),Math.max(...w))-Math.max(Math.min(...u),Math.min(...w))<=eps)return false
  }
 }
 return true
}
function selfTest(s,issues,blocked){
 let {pts,t,bvh,count,id,eps}=s;let hits=0,tests=0,lines=[],faces=[],stop=false;
 for(let i=0;i<count&&!stop;i++){
  const f=triFrom(pts,t,i),n=f.getNormal(v()),box=new T.Box3().setFromPoints([f.a,f.b,f.c]).expandByScalar(eps);
  if(!n.lengthSq())continue;
  bvh.shapecast({
   intersectsBounds:b=>b.intersectsBox(box),
   intersectsTriangle:(g,j)=>{
    if(j<=i)return false;
    if(++tests>2500000){stop=true;return true}
    const m=g.getNormal(v());if(!m.lengthSq())return false;
    const segment=new T.Line3();
    if(Math.abs(n.dot(m))>1-1e-10){
     if(Math.abs(n.dot(v().subVectors(g.a,f.a)))>eps||!samePlaneOverlap(f,g,n,eps))return false;
     if(hits<500)faces.push(...vertices(f),...vertices(g))
    }else{
     let common=0;for(let a=0;a<3;a++)for(let b=0;b<3;b++)if(t[i*3+a]===t[j*3+b])common++;
     if(common>=2||!f.intersectsTriangle(g,segment)||segment.distance()<=eps)return false;
     if(hits<500)lines.push(...segment.start.toArray(),...segment.end.toArray())
    }
    hits++;return false
   }
  })
 }
 if(hits){issues.push(tag(id,'self',hits+' 对相交三角面'+(hits>500?'，展示前 500 对':''),{lines,faces,at:lines.length?lines.slice(0,3):faces.slice(0,3)}));blocked.add(id)}
 if(stop){blocked.add(id);issues.push(tag(id,'unknown','自交检查超过预算，结果不完整',{at:s.center.toArray()}))}
}
// A broad, planar back is only evidence for a *possible* relief. Its plane is
// found independently of the build axis, so standing a plaque up does not
// turn every letter into a wall. Verify material below each hit separately.
function backingPlane(s,limit){
 const {pts,t,eps,bounds}=s, size=bounds.getSize(v());
 const sides=[];
 for(const axis of ['x','y','z']){
  const [w,d]=['x','y','z'].filter(k=>k!==axis).map(k=>size[k]);
  if(size[axis]<limit||Math.min(w,d)<Math.max(2*limit,size[axis]))continue;
  for(const sign of [-1,1]){
   const base=(sign<0?bounds.min:bounds.max)[axis];
   let area=0;
   for(let i=0;i<t.length;i+=3){
    const a=pts[t[i]],b=pts[t[i+1]],c=pts[t[i+2]];
    if(Math.max(Math.abs(a[axis]-base),Math.abs(b[axis]-base),Math.abs(c[axis]-base))>eps*3)continue;
    area+=v().subVectors(b,a).cross(v().subVectors(c,a)).length()*.5
   }
   const cover=area/(w*d);
   if(cover>=.2){
    const dir=v();dir[axis]=sign;
    sides.push({axis,base,dir,cover})
   }
  }
 }
 return sides.sort((a,b)=>b.cover-a.cover)[0]
}
function backingAt(s,plane,p,inward,limit,distance){
 if(!plane||Math.abs(inward[plane.axis])>.85)return null;
 const {axis,base,dir}=plane,{eps,bvh}=s;
 const depth=Math.abs(p[axis]-base);
 if(depth<limit)return null;
 // Move just inside the solid to handle vertical sides of an embossed stroke.
 const ray=new T.Ray(p.clone().addScaledVector(inward,Math.min(eps*6,distance*.25)),dir.clone());
 const end=bvh.raycastFirst(ray,T.DoubleSide,eps,depth+eps*12);
 if(!end||Math.abs(end.point[axis]-base)>eps*4||end.face.normal.dot(dir)<.99)return null;
 // A tall post, freestanding fin or narrow silhouette can also have a flat
 // back. Require a wider foundation in four directions within one wall depth.
 ray.origin.addScaledVector(dir,Math.min(limit,end.distance*.8));
 const across=inward.clone();across[axis]=0;across.normalize();
 const along=v().crossVectors(dir,across);
 for(const direction of [across,along]){
  for(const sign of [1,-1]){
   ray.direction.copy(direction).multiplyScalar(sign);
   if(bvh.raycastFirst(ray,T.DoubleSide,eps,limit*.6))return null
  }
 }
 return depth
}
function thinKind(s,i,p,hit,inward,limit,support){
 const {t,eps,bvh}=s;
 let shared=0;
 for(let j=0;j<3;j++)for(let k=0;k<3;k++)if(t[i*3+j]===t[hit.faceIndex*3+k])shared++;
 const facing=hit.face.normal.dot(inward);
 // Hits on triangles sharing just a corner and very oblique exit hits
 // are weak thickness evidence. Keep them visible in their own review layer.
 if(shared===1||facing<.18)return 'sample';
 if(shared===2)return 'tip';
 if(support!==null)return 'detail';
 if(facing<.998){
  // Follow the intersection of the two face planes towards the apex. A
  // normal difference alone also occurs on curved walls. Require a narrower
  // parallel chord nearby, or a verified short run to the end of the solid.
  const towards=hit.face.normal.clone().addScaledVector(inward,-facing).normalize();
  const run=Math.min(limit*.6,hit.distance*.45*facing/Math.sqrt(1-facing*facing));
  if(run>eps*10){
   const probe=new T.Ray(p.clone().addScaledVector(towards,run).addScaledVector(inward,eps*4),inward.clone());
   const h=bvh.raycastFirst(probe,T.DoubleSide,eps,hit.distance);
   if(h&&h.face.normal.dot(inward)>0&&h.distance+eps*4<hit.distance*.9)return 'tip';
   const along=new T.Ray(p.clone().lerp(hit.point,.5),towards);
   const edge=bvh.raycastFirst(along,T.DoubleSide,eps,limit*.65);
   if(edge&&edge.face.normal.dot(towards)>0)return 'tip'
  }
 }
 return 'wall'
}
function surface(s,c,low,issues,blocked){
 const {id,pts,t,count,bvh,eps}=s;
 const wallLimit=c.process==='FDM'?Math.max(c.nozzle,c.wall):c.wall;
 const over=[],ray=new T.Ray(),normal=v(),centroid=v(),up=c.up.toLowerCase();
 const groups=new Map(),plane=blocked.has(id)?null:backingPlane(s,wallLimit);
 for(let i=0;i<count;i++){
  const f=triFrom(pts,t,i);f.getNormal(normal);if(!normal.lengthSq())continue;
  if(-normal[up]>Math.sin(c.angle*Math.PI/180)+1e-7&&Math.max(f.a[up],f.b[up],f.c[up])>low+eps)over.push(...vertices(f));
  if(blocked.has(id))continue;
  f.getMidpoint(centroid);ray.direction.copy(normal).negate();
  let best,start;
  const samples=count<15000?[centroid,...[f.a,f.b,f.c].map(p=>p.clone().lerp(centroid,.35))]:[centroid];
  for(const p of samples){
   ray.origin.copy(p);
   const h=bvh.raycastFirst(ray,T.DoubleSide,eps*2,wallLimit);
   if(h&&h.distance<wallLimit-eps&&h.face.normal.dot(ray.direction)>1e-6&&(!best||h.distance<best.distance)){best=h;start=p}
  }
  if(!best)continue;
  const distance=best.distance,support=backingAt(s,plane,start,ray.direction,wallLimit,distance);
  const kind=thinKind(s,i,start,best,ray.direction,wallLimit,support);
  let g=groups.get(kind);
  if(!g){
   g={faces:[],min:Infinity,samples:0,belowWall:0,belowNozzle:c.process==='FDM'?0:null};
   groups.set(kind,g)
  }
  g.faces.push(...vertices(f));g.samples++;
  if(distance<c.wall-eps)g.belowWall++;
  if(c.process==='FDM'&&distance<c.nozzle-eps)g.belowNozzle++;
  if(distance<g.min){
   g.min=distance;g.at=start.toArray();g.lines=[...g.at,...best.point.toArray()];
   g.support=support;g.supportAxis=support===null?null:plane.axis.toUpperCase();
  }
 }
 if(over.length)issues.push(tag(id,'overhang',over.length/9+' 面 · 超过 '+c.angle+'°',{faces:over,at:over.slice(0,3)}));
 const labels={wall:'壁厚采样',detail:'细节短距',tip:'尖端短距',sample:'局部短距'};
 for(const [kind,g] of groups){
  issues.push(tag(id,kind,labels[kind]+' '+(g.min<.0005?'<0.001':num(g.min))+' mm',g))
 }
}

export const num=x=>Number(x.toFixed(3)).toLocaleString('zh-CN',{maximumFractionDigits:3});


function distanceOfBoxes(a,b){
 let s=0;for(let k of ['x','y','z'])s+=Math.max(a.min[k]-b.max[k],b.min[k]-a.max[k],0)**2;
 return Math.sqrt(s)
}
function compare(a,b,c,issues){
 const ids=[a.id,b.id],across=a.raw.parent!==b.raw.parent;
 const eps=Math.max(a.eps,b.eps);
 if(a.bounds.intersectsBox(b.bounds)){
  let cut;
  try{
   cut=a.solid.intersect(b.solid);
   if(cut.status()!=='NoError')throw Error('几何求交失败');
   const volume=cut.volume();
   if(!cut.isEmpty()&&volume>Math.max(eps**3,Math.min(a.volume,b.volume)*1e-10)){
    const mesh=cut.getMesh64(),p=mesh.vertProperties,tris=mesh.triVerts;
    const bounds=new T.Box3().setFromArray(p),at=bounds.getCenter(v()).toArray();
    const faces=[];
    for(let k of tris)faces.push(p[k*3],p[k*3+1],p[k*3+2]);
    issues.push({kind:'collision',ids,across,volume,faces,at,span:bounds.getSize(v()).toArray(),text:num(volume)+' mm³'});
    return
   }
  }catch(e){issues.push({kind:'unknown',ids,at:a.center.toArray(),text:'实体求交失败，需单独核查'});return}
  finally{cut?.delete()}
 }
 // Require positive, measurable volume for collision. Near-zero spacing is reported separately.
 let A={},B={};
 const hit=a.bvh.closestPointToGeometry(b.geo,identity,A,B,eps,c.gap+eps);
 if(!hit||hit.distance>=c.gap-eps)return;
 const at=A.point.clone().lerp(B.point,.5).toArray(),gap=hit.distance;
 const kind=gap<=eps?'contact':'gap';
 issues.push({kind,ids,across,gap,at,lines:[...A.point.toArray(),...B.point.toArray()],text:kind==='contact'?'接触 · 无可测重叠体积':num(gap)+' mm'})
}
export function analyze(input,settings,M){
 const c={...defaults,...settings},scale=c.scale*c.percent/100;
 if(!['X','Y','Z'].includes(c.up)||!Number.isFinite(scale)||scale<=0||!input.length)throw Error('请确认模型单位和方向');
 const shapes=[],issues=[],blocked=new Set(),bounds=new T.Box3();
 try{
  for(let i=0;i<input.length;i++){
   const s=shape(input[i],i,M,scale,issues,blocked);shapes.push(s);bounds.union(s.bounds);
   selfTest(s,issues,blocked)
  }
  const axis=c.up.toLowerCase(),low=bounds.min[axis],size=bounds.getSize(v()),horizontal=['x','y','z'].filter(k=>k!==axis);
  const dims=[size[horizontal[0]],size[horizontal[1]],size[axis]];
  const bed=[c.bedX,c.bedZ,c.bedY],outside=dims.map((n,k)=>n>bed[k]+1e-4);
  const plate=bounds.getCenter(v());plate[axis]=low;
  if(outside.some(Boolean))issues.push({kind:'bed',ids:[],text:['宽','深','高'].filter((_,i)=>outside[i]).join('、')+'超限',at:plate.toArray()});
  for(const s of shapes)surface(s,c,low,issues,blocked);
  let pairs=0,missed=0;
  for(let i=0;i<shapes.length;i++)for(let j=0;j<i;j++){
   const a=shapes[j],b=shapes[i];
   if(distanceOfBoxes(a.bounds,b.bounds)>c.gap)continue;
   if(blocked.has(a.id)||blocked.has(b.id)||pairs>=3200){missed++;continue}
   compare(a,b,c,issues);pairs++
  }
  const rank=q=>q.kind==='collision'?(q.across?0:2):q.kind==='topology'||q.kind==='self'?1:q.kind==='gap'?3:q.kind==='wall'?4:q.kind==='detail'?5:q.kind==='tip'?6:q.kind==='sample'?7:q.kind==='overhang'?8:q.kind==='bed'?9:q.kind==='unknown'?10:11;
  issues.sort((a,b)=>rank(a)-rank(b)||(a.kind==='collision'&&a.across?Math.min(...a.span)-Math.min(...b.span):0));
  const counts=Object.fromEntries(Object.keys(category).map(k=>[k,issues.filter(i=>i.kind===k).length]));
  let status=counts.topology||counts.self||counts.collision||counts.bed?'fail':issues.length||missed?'warn':'pass';
  return {status,scale,settings:c,dims,bed,plate:plate.toArray(),axis,horizontal,missed,pairs,checked:shapes.length-blocked.size,
    parts:input.map(({objIndex,name,group,instance})=>({objIndex,name,group,instance})),counts,issues}
 }finally{for(const s of shapes){s.solid?.delete();s.geo.dispose()}}
}

