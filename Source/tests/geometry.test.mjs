import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {inspect,drawing} from '../geometry.js';

const box=()=>new THREE.Mesh(new THREE.BoxGeometry(2,3,4));
const expected={vertices:8,triangles:12,edges:18,boundary:0,nonmanifold:0,degenerate:0,duplicate:0,objects:1,skipped:false};

test('UV seams on a cube weld locally, indexed or non-indexed',()=>{
  const b=box();
  assert.deepEqual(inspect(b),expected);
  b.geometry=b.geometry.toNonIndexed();
  b.geometry.attributes.position.setX(0,1.0000005);
  assert.deepEqual(inspect(b),expected);
});
test('coincident parts stay separate, hidden parts are inspected, non-meshes ignored',()=>{
  const root=new THREE.Group(), group=new THREE.Group(), b=box();
  group.visible=false;
  group.add(b);
  root.add(box(),group,new THREE.LineSegments(new THREE.EdgesGeometry(b.geometry)));
  assert.deepEqual(inspect(root),{...expected,vertices:16,triangles:24,edges:36,objects:2});
  assert.equal(drawing(root),drawing(box()));
});
test('duplicates, winding-independent incidence, degeneracy',()=>{
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute([0,0,0, 1,0,0, 0,1,0, 0,0,1],3));
  g.setIndex([0,1,2, 0,2,1, 0,1,3, 1,1,3]);
  assert.deepEqual(inspect(new THREE.Mesh(g)),{...expected,vertices:4,triangles:4,edges:5,duplicate:1,nonmanifold:1,degenerate:1,boundary:2});
});
test('instances, millimeters and nested transforms',()=>{
  const group=new THREE.Group(), inst=new THREE.InstancedMesh(box().geometry,new THREE.MeshBasicMaterial(),2);
  inst.setMatrixAt(1,new THREE.Matrix4().makeTranslation(3,0,0));
  group.scale.set(2,2,2); group.add(inst);
  const svg=drawing(group,{scale:1000,name:'<img onload=""/>',unit:'mm'});
  for (const value of [10000,6000,8000]) assert.match(svg,new RegExp('>'+value+'<'));
  for (const label of ['正视图','右视图','俯视图','等轴测','MeshDock']) assert.ok(svg.includes(label));
  assert.match(svg,/&lt;img/);
  assert.doesNotMatch(svg,/<img|Infinity|NaN|undefined/);
  assert.equal(inspect(inst).triangles,24);
});
test('guard limits avoid expanded geometry and SVG',()=>{
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute([0,0,0,1,0,0,0,1,0],3));
  g.setIndex(new THREE.Uint32BufferAttribute(new Uint32Array(540003),1));
  const m=new THREE.Mesh(g);
  assert.equal(inspect(m).skipped,true);
  assert.throws(()=>drawing(m),/可见三角面/);
  m.visible=false;
  assert.throws(()=>drawing(m),/可见网格/);
});
test('flat mesh, raw boundaries and invalid index',()=>{
  const m=new THREE.Mesh(new THREE.PlaneGeometry());
  assert.equal(inspect(m).boundary,4);
  assert.doesNotMatch(drawing(m),/NaN|Infinity/);
  m.geometry.index.setX(0,10000);
  assert.throws(()=>inspect(m),/索引越界/);
});
