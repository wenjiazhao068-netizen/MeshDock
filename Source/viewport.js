import * as T from 'three';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
const V=T.Vector3,dir={home:[.97,.70,1.68],iso:[1,1,1],front:[0,0,1],right:[1,0,0],top:[0,1,.000001],back:[0,0,-1],left:[-1,0,0],bottom:[0,-1,.000001]};
const list=x=>Array.isArray(x)?x:[x];
const $=x=>document.getElementById(x);
const selected=(o,set)=>{for(;o;o=o.parent)if(set.has(o))return true;return false}
export const visible=o=>!o?true:o.visible&&visible(o.parent);
export function createViewport(){
const renderer=new T.WebGLRenderer({canvas:$('canvas'),alpha:true,antialias:true,preserveDrawingBuffer:true});
renderer.setPixelRatio(Math.min(devicePixelRatio,1.8));renderer.autoClear=false;renderer.outputColorSpace=T.SRGBColorSpace;
const scene=new T.Scene(),cam=new T.OrthographicCamera(-1,1,1,-1,.01,100),orbit=new OrbitControls(cam,$('canvas'));
orbit.enableDamping=false;orbit.minZoom=.18;orbit.maxZoom=90;orbit.zoomToCursor=true;
let w=1,h=1,root,bbox,items=[],center=new V(),extent=1,selectedSet=new Set(),dirty=true,mode='material',layout='one',current='home',box,grid,shadow;
const mark=()=>dirty=true;
orbit.addEventListener('change',()=>{dirty=true;current=''});
const quads=['front','right','top','iso'].map(()=>cam.clone());
scene.add(new T.HemisphereLight(0xfff5e8,0xb9c8e2,1.84));
for(const [x,y,z,e,c] of [[-3,5,4,2.08,0xfff4e2],[3,2,-4,2.28,0xffecc8],[4,1,2,.8,0xe7efff]]){
 const light=new T.DirectionalLight(c,e);light.position.set(x,y,z);scene.add(light)
}
const surface=new T.PlaneGeometry(2,2);surface.rotateX(-Math.PI/2);
grid=new T.Mesh(surface,new T.ShaderMaterial({transparent:true,depthWrite:false,side:T.DoubleSide,vertexShader:`varying vec2 p;void main(){p=position.xz*7.;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,fragmentShader:`varying vec2 p;
float lines(vec2 v){vec2 s=abs(fract(v-.5)-.5)/fwidth(v);return 1.-min(1.,min(s.x,s.y));}
void main(){float fade=1.-smoothstep(.28,3.65,length(p));float blend=lines(p*10.)*.11+lines(p*2.)*.08;vec2 axis=1.-min(vec2(1.),abs(p)/fwidth(p));
vec3 col=mix(vec3(.52,.64,.72),vec3(.44,.64,.89),axis.x);col=mix(col,vec3(.98,.51,.45),axis.y);gl_FragColor=vec4(col,fade*(blend+.23*max(axis.x,axis.y)));}`}));
grid.renderOrder=-3;
shadow=new T.Mesh(surface,new T.ShaderMaterial({transparent:true,depthWrite:false,vertexShader:`varying vec2 p;void main(){p=position.xz;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,fragmentShader:`varying vec2 p;void main(){float a=length(max(abs(p)-.42,0.));gl_FragColor=vec4(.01,.025,.04,.5*(1.-smoothstep(.0,.4,a)));}`}));
shadow.renderOrder=-2;
box=new T.Box3Helper(new T.Box3(),0x65ffdb);box.visible=false;scene.add(grid,shadow,box);
function clear(){
 if(!root)return;
 scene.remove(root);let dispose=new Set();
 root.traverse(o=>{if(o.geometry)dispose.add(o.geometry);for(let m of list(o.material||[]))if(m)dispose.add(m)});
 for(let i of items)for(let m of list(i.original))dispose.add(m);
 for(const d of dispose){if(d.isMaterial)for(let k of Object.values(d))if(k?.isTexture)k.dispose();d.dispose?.()}
 items=[];root=null
}
function load(model){
 clear();root=model.root;bbox=model.bbox;center=bbox.getCenter(new V());let size=bbox.getSize(new V());
 extent=Math.max(size.x,size.y,size.z);
 grid.position.set(center.x,bbox.min.y-extent*.003,center.z);grid.scale.setScalar(7*extent);
 shadow.position.copy(grid.position);shadow.scale.set(Math.max(size.x,.1*extent),1,Math.max(size.z,.1*extent));
 scene.add(root);items=model.mesh.map(o=>({o,original:o.material,overlay:null,temp:null}));selectedSet.clear();box.visible=false;
 layout='one';mode='material';orbit.enabled=true;resize();setView('home');paint('material')
}
function paint(next=mode,picks=selectedSet){
 mode=next;selectedSet=picks;
 for(const it of items){
  let {o,original,overlay,temp}=it;
  if(temp)temp.dispose();it.temp=null;
  if(overlay)overlay.visible=false;
  let choose=selected(o,selectedSet),mat=original;
  if(mode!=='material'||choose){
   let color=choose?0x50d9bb:mode==='white'?0xc4cbd1:mode==='solid'?0x96b2c5:0x83e9d5;
   mat=mode==='wire'?new T.MeshBasicMaterial({color,wireframe:true,side:T.DoubleSide}):
    new T.MeshStandardMaterial({color,side:T.DoubleSide,roughness:.75,flatShading:mode!=='white',transparent:mode==='points',opacity:mode==='points'?.19:1});
   if(mode==='points'){
    if(!it.overlay){it.overlay=new T.Points(o.geometry,new T.PointsMaterial({color:0x92ffe1,size:3,sizeAttenuation:false}));it.overlay.name='__dots';o.add(it.overlay)}
    it.overlay.visible=true;
   }
   it.temp=mat
  }
  o.material=mat;
 }
 selectionBox();mark()
}
function selectionBox(){
 box.visible=false;if(!selectedSet.size)return;box.box.makeEmpty();
 for(let o of selectedSet)if(visible(o))box.box.expandByObject(o,true);
 box.visible=!box.box.isEmpty();
}
function lens(c,W,H,focus=bbox,v='iso',other=false){
 const d=focus.getSize(new V()),ratio=W/H;
 const target=focus.getCenter(new V());c.up.set(0,1,0);
 c.position.copy(target).addScaledVector(new V(...(Array.isArray(v)?v:dir[v])).normalize(),extent*4);c.lookAt(target);
 const inv=c.quaternion.clone().invert(),lim=new V();
 for(let x of [-.5,.5])for(let y of [-.5,.5])for(let z of [-.5,.5]){
   const p=new V(x,y,z).multiply(d).applyQuaternion(inv);
   lim.x=Math.max(lim.x,Math.abs(p.x));lim.y=Math.max(lim.y,Math.abs(p.y))
 }
 let hh=Math.max(lim.x/ratio,lim.y,extent*.001)*(other?1.35:1.32);
 if(!other)hh=Math.max(hh,lim.y/Math.max(.36,1-175/H));
 c.left=-hh*ratio;c.right=hh*ratio;c.top=hh;c.bottom=-hh;c.near=extent*.0005;c.far=extent*20;c.zoom=1;c.updateProjectionMatrix();c.updateMatrixWorld(true);
 return target
}
function setView(v='home',focus=false){
 if(!root)return;
 let b=focus&&box.visible?box.box:bbox;
 let t=lens(cam,w,h,b,v);orbit.target.copy(t);orbit.update();current=focus?'':v;mark();
}
function pose(refit){
 if(!root)return;
 if(refit){bbox=new T.Box3().setFromObject(root,true);if(current)setView(current)}
 if(layout==='quad')fitQuad();
 mark()
}
function fitQuad(){
 quads.forEach((c,i)=>lens(c,w/2,(h-66)/2,bbox,['front','right','top','iso'][i],true))
}
function resize(){
 const el=$('stage');w=el.clientWidth||1;h=el.clientHeight||1;
 el.classList.toggle('small',w<904);el.classList.toggle('compact',w<758);
 renderer.setSize(w,h,false);
 if(root){
  cam.left=-cam.top*w/h;cam.right=-cam.left;cam.updateProjectionMatrix();
  if(current)setView(current);
  quads.forEach((c,i)=>lens(c,w/2,(h-66)/2,bbox,['front','right','top','iso'][i],true))
 }
 mark()
}
new ResizeObserver(resize).observe($('stage'));
function axes(){
 const axis=[['X',0,'#f48680','right','left'],['Y',1,'#92db8f','top','bottom'],['Z',2,'#7ab4ff','front','back']];
 const inv=cam.quaternion.clone().invert(),p=[];
 for(const [s,i,c,pos,neg] of axis)for(const k of [-1,1]){
  let a=new V().setComponent(i,k).applyQuaternion(inv),x=44+30*a.x,y=44-30*a.y;
  p.push({z:a.z,t:`<path d="M44 44 L${x} ${y}" stroke="${c}" opacity="${k>0?.83:.37}" stroke-width="1.7"/><circle data-dir="${k>0?pos:neg}" r="${k>0?9:4}" cx="${x}" cy="${y}" fill="${c}"/>${k>0?`<text x="${x}" y="${y+4}" text-anchor="middle">${s}</text>`:''}`})
 }
 $('gizmo').innerHTML='<svg width="88" height="88">'+p.sort((a,b)=>a.z-b.z).map(i=>i.t).join('')+'</svg>';
 $('pct').textContent=Math.round(cam.zoom*100)+'%';
 document.querySelectorAll('button[data-view]').forEach(b=>b.classList.toggle('sel',b.dataset.view===current));
}
function render(force=false){
 if(!dirty&&!force)return false;dirty=false;
 renderer.setScissorTest(false);renderer.setViewport(0,0,w,h);renderer.clear();if(!root)return false;
 root.updateMatrixWorld();selectionBox();shadow.visible=grid.visible&&layout!=='quad'&&mode!=='wire'&&mode!=='points';
 if(layout==='quad'){
  let W=w/2,H=(h-66)/2;renderer.setScissorTest(true);const g=grid.visible;grid.visible=false;
  quads.forEach((c,i)=>{renderer.setViewport(i%2*W,i<2?H:0,W,H);renderer.setScissor(i%2*W,i<2?H:0,W,H);renderer.render(scene,c)});
  renderer.setScissorTest(false);grid.visible=g
 }else if(layout!=='sheet'){renderer.render(scene,cam);axes()}
 return true
}
const ray=new T.Raycaster();
function hit(x,y){
 if(!root)return;ray.setFromCamera({x:x*2-1,y:1-2*y},cam);
 return ray.intersectObjects(items.map(i=>i.o).filter(visible),false)[0]
}
function position(o,p){
 let v=new V().fromArray(p);o.localToWorld(v);v.project(cam);return [(v.x+1)/2,(1-v.y)/2]
}
function zoom(s){if(s)current="";cam.zoom=T.MathUtils.clamp(s?cam.zoom*s:1,.18,90);cam.updateProjectionMatrix();mark()}
function setLayout(l){layout=l;orbit.enabled=l==='one';if(l==='quad')fitQuad();mark()}
const diagnostics=new T.Group();scene.add(diagnostics);
function inspectFrom(at,span,heading){
 const f=at?new T.Box3().setFromCenterAndSize(new V(...at),new V(span,span,span)):bbox;
 const t=lens(cam,w,h,f,heading);
 orbit.target.copy(t);orbit.update();current='';mark()
}
function ghost(keep){
 for(let i=0;i<items.length;i++){
  const it=items[i];if(!it.temp||mode!=='white')continue;
  const opacity=!keep?1:keep.has(i)?.46:.055;
  it.temp.transparent=opacity<1;it.temp.opacity=opacity;it.temp.depthWrite=opacity===1;
  it.temp.side=opacity===1?T.DoubleSide:T.FrontSide;it.temp.needsUpdate=true
 }
 mark()
}
return {cam,orbit,mark,diagnostics,inspectFrom,ghost,pose,load,paint,render,hit,position,setView,zoom,setLayout,grid,resize,
 snapshot(){return {position:cam.position.toArray(),target:orbit.target.toArray(),zoom:cam.zoom,top:cam.top,aspect:w/h}},
 restore(v){cam.position.fromArray(v.position);orbit.target.fromArray(v.target);cam.zoom=v.zoom;cam.top=v.top;cam.bottom=-cam.top;cam.right=cam.top*w/h;cam.left=-cam.right;cam.updateProjectionMatrix();orbit.update();current='';mark()}}
}
