import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import init from 'manifold-3d';
import {printInput} from '../geometry.js';
import {analyze} from '../print-core.js';
const M=await init(); M.setup();
function run(mesh,cfg={}){
 const root=new T.Group();root.add(mesh);
 return analyze(printInput(root,[mesh]),{scale:1,up:'Y',...cfg},M)
}
function extruded(points){
 const shape=new T.Shape(points.map(([x,y])=>new T.Vector2(x,y)));
 return new T.Mesh(new T.ExtrudeGeometry(shape,{depth:12,bevelEnabled:false}))
}
test('flat support confirmed on a shallow ridge, independent of build axis',()=>{
 for(const up of ['X','Y','Z']){
  const r=run(extruded([[-10,0],[10,0],[10,2],[.15,2],[.15,2.34],[-.15,2.34],[-.15,2],[-10,2]]),{up});
  const d=r.issues.find(q=>q.kind==='detail');
  assert.ok(d);assert.equal(d.supportAxis,'Y');assert.ok(d.support>2&&d.support<2.34);
  assert.ok(Math.abs(d.min-.3)<.00001);
  assert.ok(d.belowNozzle>0);assert.equal(d.samples,d.faces.length/9);
  assert.deepEqual(d.at,d.lines.slice(0,3));assert.equal(r.status,'warn')
 }
});
test('nozzle threshold stays distinct from wall threshold',()=>{
 const slab=()=>new T.Mesh(new T.BoxGeometry(12,.7,9));
 const q=run(slab(),{wall:.6,nozzle:.8}).issues.find(q=>q.kind==='wall');
 assert.equal(q.belowWall,0);assert.ok(q.belowNozzle>0);assert.equal(q.support,null);
 const t=run(slab(),{process:'SLA'}).issues.find(q=>q.kind==='wall');
 assert.equal(t.belowNozzle,null);assert.ok(t.belowWall>0);
 assert.equal(run(slab(),{percent:200}).counts.wall,0)
});
test('tapered wedge is kept visible, with localised evidence',()=>{
 const r=run(extruded([[0,0],[10,0],[0,2]]));
 const tip=r.issues.find(q=>q.kind==='tip');
 assert.ok(tip&&tip.min<1.2);assert.ok(tip.lines.length===6);assert.notEqual(r.status,'pass')
});
test('a tall fin without a broad base at the sample remains structural',()=>{
 const r=run(extruded([[-10,0],[10,0],[10,2],[.3,2],[.3,6],[-.3,6],[-.3,2],[-10,2]]));
 assert.ok(r.issues.some(q=>q.kind==='wall'&&Math.abs(q.min-.6)<1e-5))
});
