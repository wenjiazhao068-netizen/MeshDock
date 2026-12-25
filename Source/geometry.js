// MeshDock — geometry review. No global scene state or renderer required.
import { Box3, Matrix4, Vector3 } from 'three';

const MAX_TRIANGLES = 180000, MAX_POSITIONS = 500000;
const vector = (x=0, y=0, z=0) => new Vector3(x,y,z);

function parts(root, visible) {
  const list = [];
  let vertices=0, triangles=0, objects=0;
  root.updateMatrixWorld(true);
  root[visible ? 'traverseVisible' : 'traverse'](m => {
    if (!m.isMesh || !m.geometry?.attributes?.position) return;
    const g=m.geometry, n=g.attributes.position.count, count=g.index?.count ?? n;
    const instances=m.isInstancedMesh ? m.count : 1;
    if (!instances || (visible && m.material?.visible===false)) return;
    const from=Math.max(0,g.drawRange.start), to=Math.min(count,from+g.drawRange.count);
    const ranges=[];
    function include(start,end) {
      const stop=start+Math.floor((end-start)/3)*3;
      if (stop<=start) return;
      ranges.push([start,stop]);
      triangles+=instances*(stop-start)/3;
    }
    if (visible && Array.isArray(m.material) && g.groups.length) {
      for (const group of g.groups) {
        if (m.material[group.materialIndex]?.visible !== false)
          include(Math.max(from,group.start), Math.min(to,group.start+group.count));
      }
    } else include(from,to);
    if (!ranges.length) return;
    objects++;
    vertices+=n*instances;
    list.push({m,g,n,ranges,instances});
  });
  return {vertices,triangles,objects,list};
}

// Probe adjacent cells at grid boundaries. Weld within each transformed part.
function weld(part, instance) {
  const {m,n,g,ranges}=part;
  const matrix=new Matrix4();
  if (m.isInstancedMesh) {
    m.getMatrixAt(instance,matrix);
    matrix.premultiply(m.matrixWorld);
  } else matrix.copy(m.matrixWorld);
  const source=new Float64Array(n*3), bounds=new Box3(), p=vector();
  for (let i=0;i<n;i++) {
    m.getVertexPosition(i,p).applyMatrix4(matrix);
    if (!Number.isFinite(p.x+p.y+p.z)) throw Error('网格含无效坐标，无法检查');
    bounds.expandByPoint(p);
    p.toArray(source,i*3);
  }
  const span=bounds.getSize(vector()).length() || 1, eps=span*1e-6;
  const cells=new Map(), next=new Int32Array(n), aliases=new Int32Array(n);
  const points=[];
  const cell=v=>Math.floor(v/16);
  const hash=(x,y,z)=>((x+1)*65536+y+1)*65536+z+1;
  function id(k) {
    const index=g.index ? g.index.getX(k) : k;
    if (!Number.isInteger(index) || index<0 || index>=n) throw Error('网格顶点索引越界');
    if (aliases[index]) return aliases[index]-1;
    p.fromArray(source,index*3);
    const x=(p.x-bounds.min.x)/eps, y=(p.y-bounds.min.y)/eps, z=(p.z-bounds.min.z)/eps;
    for (let a=cell(x-1);a<=cell(x+1);a++)
      for (let b=cell(y-1);b<=cell(y+1);b++)
        for (let c=cell(z-1);c<=cell(z+1);c++) {
          for (let h=cells.get(hash(a,b,c));h;h=next[h-1]) {
            if (points[h-1].distanceToSquared(p)<=eps*eps) {
              aliases[index]=h;
              return h-1;
            }
          }
        }
    const num=points.push(p.clone()), key=hash(cell(x),cell(y),cell(z));
    aliases[index]=num;
    next[num-1]=cells.get(key)||0;
    cells.set(key,num);
    return num-1;
  }
  const tris=[];
  for (const [begin,end] of ranges) for (let k=begin;k<end;k+=3) tris.push(id(k),id(k+1),id(k+2));
  return {points,tris,span};
}

function topology(mesh, drawing) {
  const {points,tris,span}=mesh;
  const edges=new Map(), faces=new Set(), n=points.length;
  const u=vector(), v=vector();
  let duplicate=0, degenerate=0;
  function edge(a,b,normal) {
    if (a>b) [a,b]=[b,a];
    const key=a*n+b;
    if (!drawing) edges.set(key,(edges.get(key)||0)+1);
    else {
      const rec=edges.get(key);
      if (!rec) edges.set(key,{a,b,n1:normal,n2:null,sharp:false});
      else if (rec.n2) rec.sharp=true;
      else { rec.n2=normal; rec.sharp=rec.n1.dot(normal)<0.965926; }
    }
  }
  for (let i=0;i<tris.length;i+=3) {
    const a=tris[i], b=tris[i+1], c=tris[i+2];
    u.subVectors(points[b],points[a]).cross(v.subVectors(points[c],points[a]));
    if (u.lengthSq()<=Math.pow(span,4)*1e-28) { degenerate++; continue; }
    if (!drawing) {
      const x=Math.min(a,b,c), z=Math.max(a,b,c);
      const key=x+','+(a+b+c-x-z)+','+z;
      if (faces.has(key)) duplicate++;
      else faces.add(key);
    }
    const normal=drawing ? u.clone().normalize() : null;
    edge(a,b,normal); edge(b,c,normal); edge(c,a,normal);
  }
  if (drawing) return {...mesh,edges};
  let boundary=0, nonmanifold=0;
  for (const count of edges.values()) {
    if (count===1) boundary++;
    if (count>2) nonmanifold++;
  }
  return {vertices:n,edges:edges.size,boundary,nonmanifold,degenerate,duplicate};
}

// Includes hidden parts. Oversize files only get raw position/triangle counts.
// These tests do not certify a print, wall thickness or absence of self-intersections.
export function inspect(root) {
  const {vertices,triangles,objects,list}=parts(root,false);
  const skipped=triangles>MAX_TRIANGLES || vertices>MAX_POSITIONS;
  const result={vertices:0, triangles, edges:0, boundary:0, nonmanifold:0,
                degenerate:0, duplicate:0, objects, skipped};
  if (skipped) return {...result,vertices};
  for (const item of list) for (let k=0;k<item.instances;k++) {
    const t=topology(weld(item,k),false);
    for (const field of Object.keys(t)) result[field]+=t[field];
  }
  return result;
}

// Orthographic hidden-line approximation. Rasterize depth for all parts first,
// then sample only boundaries, silhouettes and creases (>15 degrees) into SVG.
// This avoids painter's-order errors when a part partly obscures another.
function linework(meshes, center, camera, up, fixedScale) {
  const right=vector().crossVectors(up,camera).normalize();
  const vertical=vector().crossVectors(camera,right).normalize();
  const bounds=new Box3(), tmp=vector();
  const planes=meshes.map(mesh=>mesh.points.map(p=>{
    tmp.subVectors(p,center);
    const q=vector(tmp.dot(right),-tmp.dot(vertical),tmp.dot(camera));
    bounds.expandByPoint(q);
    return q;
  }));
  const size=bounds.getSize(vector()), mid=bounds.getCenter(vector());
  const scale=fixedScale || Math.min(447/(size.x||1e-30),224/(size.y||1e-30));
  const W=940, H=478, depth=new Float64Array(W*H).fill(-Infinity);
  let rasterBudget=5e7, sampleBudget=8e6;
  const tooHeavy=()=>{throw Error('视图重叠过多，请隔离部件再生成工程图');};
  for (let k=0;k<meshes.length;k++) {
    const plane=planes[k], {tris}=meshes[k];
    for (const p of plane) {
      p.sub(mid).multiplyScalar(scale*2);
      p.x+=W/2; p.y+=H/2;
    }
    for (let i=0;i<tris.length;i+=3) {
      const a=plane[tris[i]], b=plane[tris[i+1]], c=plane[tris[i+2]];
      const xx=b.x-a.x, xy=b.y-a.y, yx=c.x-a.x, yy=c.y-a.y;
      const det=xx*yy-xy*yx;
      if (Math.abs(det)<1e-7) continue;
      const minX=Math.ceil(Math.min(a.x,b.x,c.x)), maxX=Math.floor(Math.max(a.x,b.x,c.x));
      const minY=Math.ceil(Math.min(a.y,b.y,c.y)), maxY=Math.floor(Math.max(a.y,b.y,c.y));
      rasterBudget-=(maxX-minX+1)*(maxY-minY+1);
      if (rasterBudget<0) tooHeavy();
      for (let y=minY;y<=maxY;y++) for (let x=minX;x<=maxX;x++) {
        const u=((x-a.x)*yy-(y-a.y)*yx)/det, v=((y-a.y)*xx-(x-a.x)*xy)/det;
        if (u>=-1e-7 && v>=-1e-7 && u+v<=1+1e-7) {
          const z=a.z+(b.z-a.z)*u+(c.z-a.z)*v;
          if (depth[y*W+x]<z) depth[y*W+x]=z;
        }
      }
    }
  }
  const paths=['',''];
  let segments=0;
  for (let k=0;k<meshes.length;k++) {
    const plane=planes[k];
    for (const edge of meshes[k].edges.values()) {
      const {n1,n2}=edge;
      const outline=!n2 || (n1.dot(camera)*n2.dot(camera)<=1e-9);
      if (!outline && !edge.sharp) continue;
      const p=plane[edge.a], q=plane[edge.b], x=q.x-p.x,y=q.y-p.y,z=q.z-p.z;
      const length=Math.hypot(x,y);
      if (length<0.4) continue;
      const steps=Math.ceil(length);
      sampleBudget-=steps;
      if (sampleBudget<0) tooHeavy();
      const coord=t=>fmt((p.x-W/2+t*x)/2)+' '+fmt((p.y-H/2+t*y)/2);
      let start=-1;
      for (let j=0;j<=steps;j++) {
        const t=(j+.5)/steps, ix=Math.round(p.x+x*t), iy=Math.round(p.y+y*t);
        const visible=j<steps && p.z+z*t+1.25>=depth[iy*W+ix];
        if (visible && start<0) start=j/steps;
        if (!visible && start>=0) {
          if (++segments>55000) tooHeavy();
          paths[outline?1:0]+='M'+coord(start)+'L'+coord(j/steps);
          start=-1;
        }
      }
    }
  }
  return {paths,w:size.x*scale,h:size.y*scale};
}

const fmt=n=>String(Math.round(n*100)/100);
const escapeXml=s=>String(s).replace(/[\u0000-\u001f\ufffe\uffff]/g,' ')
   .replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'})[ch]);
const label=(str,max)=>{const chars=Array.from(String(str));return escapeXml(chars.length>max ? chars.slice(0,max-1).join('')+'…' : chars.join(''));};
function text(x,y,value,size=14,color='#324860',weight=500,anchor='start') {
  return '<text x="'+x+'" y="'+y+'" text-anchor="'+anchor+'" fill="'+color+
         '" font-size="'+size+'" font-weight="'+weight+'">'+value+'</text>';
}
function dimension(length,offset,num,vertical) {
  if (length<1e-4) return '';
  const x=length/2, y=offset+20, angle=vertical?'rotate(-90)':'';
  const color='#007b80';
  const value=num>0 && num<.01 ? num.toPrecision(3) : fmt(num);
  // Tick marks instead of arrowheads keep very short dimensions legible.
  const d='M'+(-x)+' '+y+'H'+x+'M'+(-x)+' '+(offset+5)+'V'+(y+6)+
    'M'+x+' '+(offset+5)+'V'+(y+6)+'M'+(-x-4)+' '+(y+4)+'l8 -8M'+(x-4)+' '+(y+4)+'l8 -8';
  return '<g transform="'+angle+'"><path d="'+d+'" stroke="'+color+'" stroke-width="1" fill="none"/>'+
          '<g style="paint-order:stroke" stroke="#faf9f4" stroke-width="5">'+text(0,y+5,value,14,color,600,'middle')+'</g></g>';
}

export function drawing(root,{name='模型',scale=1,unit='mm'}={}) {
  if (!Number.isFinite(scale) || scale<=0) throw Error('请先确认尺寸换算比例');
  const {vertices,triangles,list}=parts(root,true);
  if (!triangles) throw Error('没有可见网格，无法生成工程图');
  if (triangles>80000 || vertices>250000) throw Error('工程图限 8 万个可见三角面、25 万个输入点，请先隔离部件');
  const meshes=[],bounds=new Box3();
  for (const item of list) for(let i=0;i<item.instances;i++) {
    const mesh=topology(weld(item,i),true);
    if (!mesh.edges.size) continue;
    for (const p of mesh.points) bounds.expandByPoint(p);
    meshes.push(mesh);
  }
  const center=bounds.getCenter(vector()),size=bounds.getSize(vector());
  if (!meshes.length || !Number.isFinite(size.length()*scale)) throw Error('没有有效的可见三角面');
  const ratio=Math.min(447/Math.max(size.x,size.z),224/Math.max(size.y,size.z));
  const dimensions=size.clone().multiplyScalar(scale);
  const deep='#173752',teal='#007b80';
  let svg='<svg xmlns="http://www.w3.org/2000/svg" width="100%" height="100%" viewBox="0 0 1200 848" role="img" aria-label="模型工程示意图" font-family="Segoe UI,Microsoft YaHei,sans-serif">'+
    '<rect width="1200" height="848" fill="#faf9f4"/>'+
    '<path d="M22 22H1178V826H22ZM22 732H1178M430 732V826M930 732V826" fill="none" stroke="#79909e" stroke-width="1.4"/>'+
    '<path d="M600 22V732M22 377H1178" fill="none" stroke="#c9d4d5" stroke-dasharray="6 5"/>';
  const views=[
    ['正视图',vector(0,0,1),vector(0,1,0),dimensions.x,dimensions.y],
    ['右视图',vector(1,0,0),vector(0,1,0),dimensions.z,dimensions.y],
    ['俯视图',vector(0,1,0),vector(0,0,-1),dimensions.x,dimensions.z],
    ['等轴测',vector(1,1,1).normalize(),vector(0,1,0)]
  ];
  for (let i=0;i<4;i++) {
    const [title,dir,up,width,height]=views[i];
    const x=i%2 ? 600 : 22, y=i<2 ? 22 : 377;
    const {paths,w,h}=linework(meshes,center,dir,up,i===3?null:ratio);
    svg+=text(x+22,y+32,'0'+(i+1),14,teal,700)+text(x+51,y+32,title,15,deep,600)+
      '<g transform="translate('+(x+276)+' '+(y+179)+')">'+
      '<g fill="none" stroke-linejoin="round" stroke-linecap="round" stroke="'+deep+'">'+
      '<path stroke-width="1.2" d="'+paths[0]+'"/><path stroke-width="1.85" d="'+paths[1]+'"/></g>';
    if (i<3) svg+=dimension(w,h/2,width,false)+dimension(h,w/2,height,true);
    svg+='</g>';
  }
  svg+=text(44,766,'模型名称',13,teal,600)+text(44,801,label(name,18),20,deep,600)+
    text(453,766,'可见部分外形尺寸　·　单位 '+label(unit,8),15,deep,600)+
    text(453,800,'正交投影与近似消隐，供复核使用，非加工依据。',14)+
    text(955,776,'MeshDock',28,deep,700)+text(956,801,'工程示意图     /     01',14,teal,600);
  return svg+'</svg>';
}

// Copy the current pose, including hidden parts. A stable traversal index links issues
// back to the original Three object without mutating or serializing the scene.
export function printInput(root,meshes){
 const set=parts(root,false);
 if(set.triangles>180000||set.vertices>500000)throw Error('模型超出精查范围（18 万面或 50 万个顶点），请导出分件再检查。');
 if(set.list.reduce((a,p)=>a+p.instances,0)>350)throw Error('超过 350 个网格实例，请先分件检查。');
 const parents=new Map(),input=[];
 for(const item of set.list)for(let k=0;k<item.instances;k++){
  const {m}=item, objIndex=meshes.indexOf(m);
  if(!parents.has(m.parent))parents.set(m.parent,parents.size);
  const {points,tris}=weld(item,k);
  const positions=new Float64Array(points.length*3);
  points.forEach((p,i)=>p.toArray(positions,i*3));
  input.push({objIndex,instance:k,name:(m.name||'部件 '+(objIndex+1))+(item.instances>1?' #'+(k+1):''),group:m.parent?.name||'',parent:parents.get(m.parent),positions,indices:new Uint32Array(tris)})
 }
 return input
}
