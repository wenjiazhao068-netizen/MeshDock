import * as T from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {FBXLoader} from 'three/addons/loaders/FBXLoader.js';
import {STLLoader} from 'three/addons/loaders/STLLoader.js';
import {OBJLoader} from 'three/addons/loaders/OBJLoader.js';
import {MTLLoader} from 'three/addons/loaders/MTLLoader.js';
import {PLYLoader} from 'three/addons/loaders/PLYLoader.js';
import {ThreeMFLoader} from 'three/addons/loaders/3MFLoader.js';
import {MeshoptDecoder} from 'three/addons/libs/meshopt_decoder.module.js';
export const bytes=s=>Uint8Array.fromBase64?Uint8Array.fromBase64(s):Uint8Array.from(atob(s),c=>c.charCodeAt(0));
export function to64(buf){let s='',a=new Uint8Array(buf);for(let i=0;i<a.length;i+=24576)s+=btoa(String.fromCharCode(...a.subarray(i,i+24576)));return s}
export async function parse(file){
 const ext=file.name.split('.').pop().toLowerCase(),raw=bytes(file.base64),bin=raw.buffer,txt=()=>new TextDecoder().decode(bin);
 const m=new T.LoadingManager(),urls=[],extras=new Map(file.extras.map(o=>[o.name.toLowerCase(),o.base64]));
 let root,clips=[];
 m.setURLModifier(url=>{
  if(/^(blob:|data:)/i.test(url))return url;
  const key=decodeURIComponent(url).replace(/^\.\//,'').toLowerCase();
  if(!extras.has(key))throw Error('缺少本地资源 '+key+'，建议使用内嵌贴图的 GLB。');
  const u=URL.createObjectURL(new Blob([bytes(extras.get(key))]));urls.push(u);return u
 });
 try{
 if(['glb','gltf','sculta'].includes(ext)){
  const g=await new GLTFLoader(m).setMeshoptDecoder(MeshoptDecoder).parseAsync(bin,'');root=g.scene;clips=g.animations;
 }else if(ext==='3mf'){
  root=new ThreeMFLoader(m).parse(bin);
  const u=root.userData.unit;
  const factor={micron:.001,millimeter:1,centimeter:10,inch:25.4,foot:304.8,meter:1000}[u];
  if(!factor)throw Error('无法识别 3MF 单位');
  root.scale.setScalar(factor);
 }
 else if(ext==='fbx'){root=new FBXLoader(m).parse(bin,'');clips=root.animations}
 else if(ext==='obj'){
  const loader=new OBJLoader(m);
  if(extras.size){const defs=new TextDecoder().decode(bytes([...extras.values()][0]));const mat=new MTLLoader(m).parse(defs.replace(/^\s*(?:map_\w+|bump|disp|norm|refl)\s.*$/gmi,''),'');mat.preload();loader.setMaterials(mat)}
  root=loader.parse(txt())
 }else if(ext==='ply'||ext==='stl'){
  const geo=ext==='stl'?new STLLoader(m).parse(bin):new PLYLoader(m).parse(bin);
  const attr=!!geo.attributes.color;
  if(ext==='ply'&&!geo.index)throw Error('此 PLY 没有面数据，请打开三角网格模型。');
  root=new T.Mesh(geo,new T.MeshStandardMaterial({vertexColors:attr,color:attr?0xffffff:0xa2b9c9,roughness:.72,side:T.DoubleSide}));root.name=file.name.split('.')[0];
 }else throw Error('文件格式暂不支持');
 const mesh=[];root.traverse(o=>{if(o.isMesh&&o.geometry?.attributes?.position?.count){mesh.push(o);if(!o.geometry.attributes.normal)o.geometry.computeVertexNormals()}});
 if(!mesh.length)throw Error('未找到可查看的网格。');
 root.updateMatrixWorld(true);const bbox=new T.Box3().setFromObject(root,true);
 if(!Number.isFinite(bbox.getSize(new T.Vector3()).length())||bbox.isEmpty()||!bbox.getSize(new T.Vector3()).length())throw Error('网格尺寸无效。');
 return {root,clips,mesh,bbox}
 }finally{urls.forEach(u=>URL.revokeObjectURL(u))}
}
