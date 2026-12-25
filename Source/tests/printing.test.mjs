import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as T from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import init from 'manifold-3d';
import {printInput} from '../geometry.js';
import {analyze} from '../print-core.js';
const M=await init();M.setup();
const cube=(dx=10,dy=10,dz=10,x=0,y=0,z=0)=>{
 const m=new T.Mesh(new T.BoxGeometry(dx,dy,dz));m.position.set(x,y,z);return m
};
const run=(list,settings={})=>{
 const scene=new T.Group();scene.add(...list);
 return analyze(printInput(scene,list),{scale:1,...settings},M)
};
const checkClose=(a,b,tol=.001)=>assert(Math.abs(a-b)<tol,a+' not near '+b);
test('clean cube passes geometry + floor exclusion, no false air-tightness verdict',()=>{
 const r=run([cube()]);assert.equal(r.status,'pass');assert.equal(r.issues.length,0)
});
test('positive collision volume, containment and duplicate solids',()=>{
 for(let [m,vol] of [[cube(10,10,10,8),200],[cube(2,2,2),8],[cube(),1000]]){
  const r=run([cube(),m]);assert.equal(r.counts.collision,1);checkClose(r.issues[0].volume,vol);
  assert.equal(r.counts.contact,0)
 }
});
test('touching, insufficient gap and enough clearance are separate',()=>{
 const near=x=>run([cube(),cube(10,10,10,x)]);
 const touch=near(10);assert.equal(touch.counts.contact,1);assert.equal(touch.counts.collision,0);
 let g=near(10.2);assert.equal(g.counts.gap,1);checkClose(g.issues.find(q=>q.kind==='gap').gap,.2);
 assert.equal(near(10.5).issues.length,0)
});
test('overlapping bounds of separated solids do not produce a collision',()=>{
 const a=cube(10,2,1),b=cube(10,2,1,0,0,2.5);
 a.rotation.y=b.rotation.y=Math.PI/4;
 const r=run([a,b]);assert.equal(r.counts.collision,0);assert.equal(r.counts.gap,0)
});
test('open edges, repeated and zero-area faces are localized and block volume tests',()=>{
 const a=cube();a.geometry.setIndex([...a.geometry.index.array.slice(3),0,0,0,4,6,5]);
 const r=run([a]);const q=r.issues.find(i=>i.kind==='topology');
 assert.ok(q.metrics.boundary>0&&q.metrics.degenerate>0&&q.metrics.duplicate>0);assert.ok(q.lines.length>0);
 assert.equal(r.checked,0);assert.equal(r.status,'fail')
});
test('same-mesh crossing and coplanar overlap',()=>{
 for(const points of [[0,0,0,4,0,0,2,4,0,2,2,-2,2,2,2,3,0,0],[0,0,0,4,0,0,2,4,0,1,1,0,5,1,0,3,5,0]]){
  const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(points,3));
  const r=run([new T.Mesh(g)]);assert.equal(r.counts.self,1)
 }
});
test('thin plate, trial percent, nozzle and resin settings',()=>{
 const a=cube(10,.75,10);
 const q=run([a]).issues.find(q=>q.kind==='wall');checkClose(q.min,.75);
 assert.equal(run([cube(10,.75,10)],{wall:.6,nozzle:.8}).counts.wall,1);
 assert.equal(run([cube(10,.75,10)],{process:'SLA',wall:.6,nozzle:.8}).counts.wall,0);
 assert.equal(run([cube()],{percent:10}).counts.wall,1)
});
test('platform and overhang are pose-specific',()=>{
 assert.equal(run([cube(20,5,8)],{bedX:18}).counts.bed,1);
 assert.equal(run([cube(20,5,8)],{bedX:18,up:'X'}).counts.bed,0);
 const r=run([cube(),cube(8,1,8,0,10,0)]);
 assert.equal(r.counts.overhang,1);assert.equal(r.issues.find(q=>q.kind==='overhang').faces.length,18);assert.equal(r.counts.wall,1)
});

test('two independent solids have the same overlap when order is reversed',()=>{
 for(const pair of [[cube(),cube(10,10,10,7,0,0)],[cube(10,10,10,7,0,0),cube()]]){
  const r=run(pair); checkClose(r.issues.find(q=>q.kind==='collision').volume,300);
 }
});
test('animated demonstration model is complete and inspectable',async()=>{
 const bytes=readFileSync(new URL('../../Examples/DockKit.glb',import.meta.url));
 const {scene,animations}=await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),'');
 assert.equal(animations.length,1);
 const meshes=[];scene.traverse(m=>{if(m.isMesh)meshes.push(m)});
 assert.equal(meshes.length,26);
 const mixer=new T.AnimationMixer(scene);mixer.clipAction(animations[0]).play();
 const height=()=>new T.Box3().setFromObject(scene).getSize(new T.Vector3()).y;
 const initial=height();mixer.setTime(1.7);assert.ok(height()>initial);
 const r=analyze(printInput(scene,meshes),{scale:1000},M);
 assert.equal(r.missed,0);assert.equal(r.checked,26);assert.equal(r.counts.unknown,0);
});
