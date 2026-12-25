import * as T from 'three';
import {category} from './print-core.js';
import {createPrintPanel} from './print-ui.js';
import {brand,icon} from './icons.js';
import {parse,to64} from './loaders.js';
import {createViewport,visible} from './viewport.js';
import {inspect,drawing} from './geometry.js';
const $=id=>document.getElementById(id),all=s=>[...document.querySelectorAll(s)];
const q=new URLSearchParams(location.search).has('qa'),web=window.chrome.webview;
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
const fmt=n=>n.toLocaleString('en-US',{maximumFractionDigits:2}),sleep=t=>new Promise(r=>setTimeout(r,t));
const vec=()=>new T.Vector3(),dialog=$('dialog');
const title=f=>f.name.replace(/\.[^.]+$/,'');
let current,meta,stats,matList,parts=[],picks=new Set(),fold=new Set(),tab='structure',mode='material',layout='one',tool='',scale=1,unit='mm',print=false,anim=null,playing=false,t=0,svg='',ready=false,serial=0,live=new Map(),toastTimer,loading=false;
const nameOf=o=>o.name||('网格 '+(parts.indexOf(o)+1));
$('brand').innerHTML=brand+'MeshDock';all('[data-i]').forEach(el=>el.insertAdjacentHTML('afterbegin',icon(el.dataset.i)));
function toast(msg,duration=3400){clearTimeout(toastTimer);$('toast').hidden=false;$('toast').textContent=msg;toastTimer=setTimeout(()=>$('toast').hidden=true,duration)}
function fail(e){toast(e instanceof SyntaxError?'文件结构无效，请检查格式及完整性。':(e?.message||String(e)),6200)}
function ask(op,args={},files){
 return new Promise((resolve,reject)=>{
 const id=++serial;live.set(id,{resolve,reject});
 if(files)web.postMessageWithAdditionalObjects({id,op,...args},files);else web.postMessage({id,op,...args})
 })
}
web.addEventListener('message',e=>{
 const {id,ok,data,error,event,path}=e.data;
 if(event==='incoming'){if(loading||dialog.open||tool||path.toLowerCase().endsWith('.sculta'))toast('收件夹有新文件，请从模型库打开。',7000);else load(path).catch(fail);return}
 const p=live.get(id);live.delete(id);if(p)ok?p.resolve(data):p.reject(Error(error))
});
window.onunhandledrejection=e=>fail(e.reason);
const view=createViewport();
let lastShade='material', reviewVisibility=null;
const printer=createPrintPanel({view,esc,modal,refresh:renderSide,reportError:fail,saveJSON,
 state:()=>({qa:q,model:current,unit,scale,frame:t,playing,mode,stats}),
 white:()=>{setLayout('one');showAll();picks.clear();setMode('white');view.resize()},
 makeNote:(issue,r,label)=>{
   const o=current.mesh[r.parts[issue.ids[0]].objIndex],p=vec().fromArray(issue.at).divideScalar(r.scale);
   const n={id:crypto.randomUUID(),time:new Date().toISOString(),hash:meta.hash,file:meta.name,kind:'问题',
    text:'打印复核 · '+category[issue.kind][0]+' · '+label+' · '+issue.text+(issue.support!=null?' · 沿 '+issue.supportAxis+' 轴至背面 '+issue.support.toFixed(2)+' mm':'')+'（试算 '+r.settings.percent+'%）',part:label,object:parts.indexOf(o),objectName:o.name,face:null,
    local:o.worldToLocal(p.clone()).toArray(),world:p.toArray(),frame:t,mode,camera:view.snapshot(),hidden:[],region:null,
    targets:issue.ids.map(id=>parts.indexOf(current.mesh[r.parts[id].objIndex])),done:false,
    diagnostic:{version:'0.3.1',min:issue.min,support:issue.support,supportAxis:issue.supportAxis,samples:issue.samples,belowNozzle:issue.belowNozzle,belowWall:issue.belowWall,witness:issue.samples?issue.lines:undefined,kind:issue.kind,settings:r.settings,volume:issue.volume,span:issue.span,gap:issue.gap,anchor:issue.at}
   };editNote(n)
 }
});
function printMode(on,trialAxis=null){
 if(on&&!printer.active){lastShade=mode;reviewVisibility=parts.map(o=>o.visible)}
 print=on;togglePlay(false);
 if(on)printer.start(true,trialAxis);else{
  printer.exit(false);if(reviewVisibility)parts.forEach((o,k)=>o.visible=reviewVisibility[k]??true);
  reviewVisibility=null;setMode(lastShade);renderSide()
 }
 $('side').scrollTop=0
}
function bind(id,fn){$(id).onclick=()=>{try{Promise.resolve(fn()).catch(fail)}catch(e){fail(e)}}}
function sel(id,on){$(id).classList.toggle('sel',!!on)}
function setMode(next){
 if(!current)return;
 if(layout==='sheet')setLayout('one');
 mode=next;view.paint(mode,picks);if(printer.active&&printer.result)printer.show();all('[data-mode]').forEach(b=>b.classList.toggle('sel',b.dataset.mode===mode))
}
function togglePlay(on){const paused=playing&&!on;playing=!!on;if(paused&&anim)frame(t);if(paused&&printer.active)queueMicrotask(()=>{if(printer.active&&!playing&&!printer.result)printer.invalidate()});$('play').innerHTML=icon(on?'pause':'play')}
function frame(value){
 if(!anim)return;let old=t;t=Math.min(1,Math.max(0,value));
 anim.mixer.setTime(t*anim.duration);
 current.root.updateMatrixWorld(true);
 if(!playing||t===0||t===1){current.bbox=new T.Box3().setFromObject(current.root,true);view.pose(true);
  const el=$('side').querySelector('.dimbox');if(el)el.parentElement.outerHTML=dimensions()}
 $('timeline').value=t*1000;$('frame').textContent=(t*anim.duration).toFixed(1)+' s';
 view.mark();if(old!==t)printer.invalidate()
}
function animation(){
 togglePlay(false);t=0;anim=null;
 const {root,clips}=current;
 if(clips?.[0]?.duration>0){
  const mixer=new T.AnimationMixer(root),action=mixer.clipAction(clips[0]);
  action.setLoop(T.LoopOnce,1);action.clampWhenFinished=true;action.play();
  anim={mixer,action,duration:clips[0].duration,sign:1};$('animName').textContent='动画'
 }
 $('anim').hidden=!anim;frame(0)
}
function setLayout(next){
 if(!current)return;
 togglePlay(false);setTool('');
 if(next!=='one'&&printer.active)printMode(false);
 if(next==='sheet'){
  try{svg=drawing(current.root,{name:title(meta),scale,unit})}catch(e){fail(e);return}
  $('sheet').innerHTML=svg
 }
 layout=next;view.setLayout(layout);$('stage').dataset.view=layout;$('sheet').hidden=layout!=='sheet';
 $('labels').className=layout;$('labels').innerHTML=layout==='quad'?['正视','右视','俯视','等轴测'].map((s,i)=>`<span style="left:calc(${i%2*50}% + 18px);top:${i<2?'76px':'calc(50% + 46px)'}">${s}</span>`).join(''):'';
 sel('draw',layout==='sheet');sel('quad',layout==='quad')
}
function walk(o){return parts.filter(m=>m.parent===o)}
function meshes(o){return current.mesh.filter(m=>{for(let n=m;n;n=n.parent)if(n===o)return true;return false})}
async function load(path){
 if(!path||loading)return;
 loading=true;$('busy').hidden=false;
 try{
  let file=await ask('load',{path}),model=await parse(file);
  const info=inspect(model.root);
  if(!info.triangles)throw Error('文件没有可用的三角面。');
  let nodes=[];model.root.traverse(o=>{if(o.isMesh||o!==model.root&&o.children.length)nodes.push(o)});
  const materials=[...new Set(model.mesh.flatMap(m=>Array.isArray(m.material)?m.material:[m.material]))];
  printer.exit();print=false;reviewVisibility=null;view.load(model);current=model;clearTimeout(toastTimer);$('toast').hidden=true;meta=file;stats=info;matList=materials;parts=nodes;
  if(!['glb','sculta'].includes(file.name.split('.').pop().toLowerCase()))delete meta.base64;
  delete meta.extras;
  unit=file.unit?'mm':'原单位';scale=file.unit==='m'?1000:1;
  picks.clear();fold=new Set(parts.filter(o=>!o.isMesh&&o.parent!==current.root));tab='structure';
  $('name').textContent=title(file);$('desc').textContent=file.name;$('filecard').title=path;
  setLayout('one');animation();setMode('material');renderSide();makePins();
  $('side').scrollTop=0;ready=true;view.render(true);pins()
 }finally{loading=false;$('busy').hidden=true}
}
const line=(a,b,c='')=>`<div class="line"><span>${a}</span><b class="${c}">${b}</b></div>`;
const block=(a,b,c='')=>`<div class="block"><div class="hrow">${a}${c}</div>${b}</div>`;
function tree(o,depth=0){
 let i=parts.indexOf(o),children=walk(o),isOpen=!fold.has(o);
 let s=`<div class="row ${picks.has(o)?'sel':''} ${!visible(o)?'dim':''}" data-id="${i}" style="padding-left:${Math.min(68,4+depth*15)}px">
 ${children.length?`<button class="twist" data-act="fold">${icon(isOpen?'down':'chevron',13)}</button>`:'<span style="width:14px"></span>'}
 ${icon(children.length?'stack':'box',15)}<span class="ell" title="${esc(o.name)}">${esc(nameOf(o))}</span>${children.length?`<span class="count">${meshes(o).length}</span>`:''}
 <button class="solo" data-act="solo" title="单独显示">${icon('focus')}</button><button data-act="eye" title="显示或隐藏">${icon(visible(o)?'eye':'off')}</button></div>`;
 return s+(isOpen?children.map(m=>tree(m,depth+1)).join(''):'')
}
function dimensions(){
 let b=current.bbox;
 if(picks.size){b=new T.Box3();for(let o of picks)b.expandByObject(o,true)}
 const size=b.getSize(vec()).multiplyScalar(scale).toArray();
 return block(picks.size?'已选外形尺寸':'外形尺寸',`<div class="dimbox">${size.map((v,i)=>`<div title="${fmt(v)} ${unit}"><span style="color:${['#fa8b84','#94d78f','#81b7ff'][i]}">${'XYZ'[i]}</span>${fmt(v)}</div>`).join('')}</div>`,`<small>${unit}</small>`)
}
function checks(){
 let form=`<div class="group"><button data-branch="game" class="${!print?'sel':'border'}">游戏资产</button><button data-branch="print" class="${print?'sel':'border'}">3D 打印</button></div>`;
 if(print)return '<div class="block p-switch">'+form+'</div>'+printer.ui();
 let vals=[['焊接顶点',stats.vertices],['三角面',stats.triangles],['边',stats.edges],['边界边',stats.boundary],['非流形边',stats.nonmanifold],['退化面',stats.degenerate],['重复面',stats.duplicate]];
 let issue=stats.skipped?'<p class="hint">超出精查阈值，显示原始统计。</p>':vals.map(([k,v],i)=>line(k,fmt(v),i<3?'':v?'warn':'ok')).join('');
 let branch=print?'<p class="hint">按部件检查边的相邻面数量。请另行核实单位、壁厚、自交、装配间隙与切片。封闭性指标不能证明可打印。</p>':
 line('缺少 UV 的网格',current.mesh.filter(o=>!o.geometry.attributes.uv).length)+line('材质数量',matList.length)+line('嵌入动画',current.clips.length)+line('颜色贴图',matList.filter(m=>m.map).length)+'<p class="hint">请在目标引擎复核轴心、碰撞、贴图及性能。</p>';
 return block('检查用途',form)+block('原始坐标单位',`<div class="line"><select id="sourceunit">${[['原单位',0],['毫米',1],['厘米',10],['米',1000],['英寸',25.4]].map(([k,v])=>`<option value="${v}" ${(unit==='原单位'?0:scale)===v?'selected':''}>${k}</option>`).join('')}</select><span>${meta.unit?'载入时按 '+meta.unit:'请确认单位'}</span></div>`)+dimensions()+block('全模型网格',issue,'<small>逐部件统计</small>')+block(print?'打印复核':'游戏复核',branch)
}
function structure(){
 const treeHTML=parts.filter(o=>o===current.root||o.parent===current.root&&!parts.includes(current.root)).map(o=>tree(o)).join('');
 const mats=matList.slice(0,60).map((m,i)=>{let c='#'+(m.color?.getHexString()||'888888');return `<div class="line mat"><span class="swatch" style="background:${c}"></span><span class="ell" title="${esc(m.name)}">${esc(m.name||'材质 '+(i+1))}</span><small>${m.map?'贴图':c.toUpperCase()}</small></div>`}).join('');
 return block('部件层级',`<div class="tree">${treeHTML}</div>`,'<button data-act="show">全部显示</button>')+dimensions()+block('材质',mats,`<small>${matList.length} 种</small>`)+block('文件版本',`<div class="sub break">${esc(meta.name)}<br>${meta.hash.slice(0,16)}</div>`)
}
function renderSide(){
 if(!current)return;const scroll=$('side').scrollTop;
 all('[data-tab]').forEach(b=>b.classList.toggle('sel',b.dataset.tab===tab));
 $('count').textContent=meta.notes.filter(n=>!n.done).length||'';
 $('stats').innerHTML=[[stats.skipped?'原始顶点':'顶点',stats.vertices],['边',stats.skipped?null:stats.edges],['三角面',stats.triangles],['网格',stats.objects],['材质',matList.length]].map(([k,v])=>`<span>${k}<b>${v===null?'—':fmt(v)}</b></span>`).join('');
 $('side').innerHTML=tab==='structure'?structure():tab==='inspect'?checks():notesUI();
 $('side').scrollTop=scroll
}
function showAll(){parts.forEach(o=>o.visible=true)}
function select(os){picks=new Set(os);view.paint(mode,picks);renderSide()}
function changeTab(n){if(n!=='inspect'&&print)printMode(false);tab=n;renderSide();$('side').scrollTop=0}
function paintVisibility(){view.paint(mode,picks);renderSide();if(layout==='sheet')setLayout('sheet')}
$('side').onchange=e=>{if(e.target.id==='sourceunit'){scale=+e.target.value||1;unit=+e.target.value?'mm':'原单位';printer.invalidate();paintVisibility()}};
$('side').onclick=e=>{
 let row=e.target.closest('[data-id]'),btn=e.target.closest('button'),act=btn?.dataset.act;
 if(btn?.dataset.pt){printer.act(btn);return}
 if(row){
 const o=parts[+row.dataset.id];
 if(act==='eye'){if(visible(o))o.visible=false;else for(let a=o;a;a=a.parent)a.visible=true}
 else if(act==='solo'){for(let m of parts)m.visible=true;let keep=new Set(meshes(o));for(let m of current.mesh)if(!keep.has(m))m.visible=false}
 else if(act==='fold'){if(fold.has(o))fold.delete(o);else fold.add(o)}
 else select(picks.has(o)?[]:[o]);
 paintVisibility()
 }else if(act==='show'){showAll();select([]);paintVisibility()}
 else if(btn?.dataset.branch){printMode(btn.dataset.branch==='print')}
 else if(act)noteAction(act,+btn.dataset.index)
};


function modal(heading,body){
 if(dialog.open)dialog.close();
 dialog.innerHTML=`<div class="hrow"><h2>${esc(heading)}</h2><button id="dismiss" title="关闭">${icon('close',20)}</button></div>${body}`;
 $('dismiss').onclick=()=>dialog.close();dialog.showModal()
}
function notesUI(){
 return block('模型批注',`<div class="group"><button class="border" data-act="pin">${icon('pin',15)}点选</button><button class="border" data-act="area">${icon('area',15)}框选</button></div>
 <div class="sub">仅显示当前文件版本的批注</div>`,`<button data-act="save">导出 JSON</button>`)+
 (meta.notes.length?meta.notes.map((n,i)=>block(`<span>${i+1} · ${esc(n.part)}</span>`,`<div class="small">${n.region?'区域':'点位'}　${esc(n.kind)}　${esc(n.time?.slice(0,10))}</div><div class="note">${esc(n.text)}</div><div class="group"><button class="border" data-act="jump" data-index="${i}">定位</button><button data-act="edit" data-index="${i}">编辑</button><button data-act="done" data-index="${i}">${n.done?'重新打开':'标记解决'}</button></div>`,n.done?'<small>已解决</small>':'<small class="ok">待处理</small>')).join(''):`<div class="empty">${icon('note',31)}选择点位或框出区域<br>记录需要复核的位置和视角</div>`)+block('本地记录',`<div class="sub break">${esc(meta.name)}<br>${meta.hash.slice(0,16)}</div><button class="smallbtn" data-act="folder">打开批注目录</button>`)
}
function makePins(){
 $('pins').innerHTML=meta.notes.map((n,i)=>n.done?'':`<button data-pin="${i}" title="${esc(n.text)}">${i+1}</button>`).join('');view.mark()
}
function pins(){
 printer.project();measureUI();
 for(let b of all('[data-pin]')){
  let n=meta.notes[+b.dataset.pin],o=parts[n.object];
  if(!o||!visible(o)||n.hash!==meta.hash){b.hidden=true;continue}
  let [x,y]=view.position(o,n.local);b.hidden=x<0||y<0||x>1||y>1;b.style.left=x*100+'%';b.style.top=y*100+'%'
 }
}
async function saveNotes(notes){
 const f=meta;await ask('save',{hash:f.hash,notes});f.notes=notes;
 if(meta===f){makePins();renderSide()}
}
function editNote(n,index=-1){
 togglePlay(false);
 modal(index<0?'添加批注':'编辑批注',`<div class="sub">${esc(meta.name)}　/　${esc(n.part)}　/　${n.diagnostic?'打印检查':'面 '+(n.face+1)}</div><div class="group">${['问题','修改建议','确认意见'].map(k=>`<button class="${n.kind===k?'sel':'border'}" data-kind="${k}">${k}</button>`).join('')}</div>
 <textarea id="text" maxlength="2000" placeholder="描述这里的问题或你希望的改动…" aria-label="批注内容">${esc(n.text)}</textarea><div class="actions"><button id="cancel">取消</button><button class="primary" id="record">保存批注</button></div>`);
 let kind=n.kind;
 all('[data-kind]').forEach(b=>b.onclick=()=>{kind=b.dataset.kind;all('[data-kind]').forEach(a=>a.className=a===b?'sel':'border')});
 $('cancel').onclick=()=>dialog.close();
 bind('record',async()=>{
  const text=$('text').value.trim();if(!text){$('text').focus();return}
  const notes=meta.notes.slice();notes[index<0?notes.length:index]={...n,text,kind,updated:new Date().toISOString()};
  $('record').disabled=true;
  try{await saveNotes(notes);dialog.close();changeTab('notes');toast('批注已保存在本机')}catch(e){$('record').disabled=false;$('text').setCustomValidity(e.message);$('text').reportValidity()}
 });$('text').focus()
}
function noteAction(act,i){
 if(act==='folder')return ask('folder',{which:'reviews'});
 if(act==='save')return saveJSON();
 if(act==='pin'||act==='area'){if(layout!=='one')setLayout('one');setTool(tool===act?'':act);return}
 const n=meta.notes[i];if(!n)return;
 if(act==='edit')editNote(n,i);
 if(act==='done')return saveNotes(meta.notes.map((a,j)=>i===j?{...a,done:!a.done}:a));
 if(act==='jump'){
  if(n.hash!==meta.hash||!parts[n.object]||parts[n.object].name!==n.objectName){toast('模型版本或部件不匹配，请复核批注位置。');return}
  setLayout('one');showAll();parts.forEach((o,k)=>o.visible=!n.hidden.includes(k));if(anim?.action)anim.action.reset().play();frame(n.frame);setMode(n.mode);select([]);view.restore(n.camera);changeTab('notes');
  if(n.region){let r=n.region.slice();for(let k of [0,2])r[k]=.5+(r[k]-.5)*n.camera.aspect/view.snapshot().aspect;showRegion(r,true)}
  toast(`批注 ${i+1}　${n.text.slice(0,45)}`)
 }
}
function setTool(next){
 measurePoints=[];$('measure').innerHTML='';sel('ruler',next==='ruler');
 tool=next;view.orbit.enabled=!tool&&layout==='one';$('canvas').style.cursor=tool?'crosshair':'grab';
 sel('pin',tool==='pin');sel('area',tool==='area');$('selectbox').hidden=true;
 $('hint').hidden=!tool;$('hint').textContent=(tool==='pin'?'单击模型表面添加批注':tool==='ruler'?'选择两个表面点测距，按 Shift 吸附到面顶点':'在模型上拖出选区')+'　 ·　Esc 取消';
 if(tool)togglePlay(false)
}
let start=null,timer;
function showRegion(r,temp=false){
 clearTimeout(timer);let b=$('selectbox');b.hidden=false;
 Object.assign(b.style,{left:r[0]*100+'%',top:r[1]*100+'%',width:(r[2]-r[0])*100+'%',height:(r[3]-r[1])*100+'%'});
 if(temp)timer=setTimeout(()=>b.hidden=true,2700)
}
function pointer(e){const r=$('canvas').getBoundingClientRect();return [(e.clientX-r.left)/r.width,(e.clientY-r.top)/r.height].map(v=>Math.min(1,Math.max(0,v)))}
function rect(a,b){return [Math.min(a[0],b[0]),Math.min(a[1],b[1]),Math.max(a[0],b[0]),Math.max(a[1],b[1])]}
$('canvas').addEventListener('pointerdown',e=>{if(!current||layout!=='one'||e.button!==0)return;start=pointer(e);if(tool&&e.isTrusted)$('canvas').setPointerCapture(e.pointerId)});
$('canvas').addEventListener('pointermove',e=>{if(start&&tool==='area')showRegion(rect(start,pointer(e)))});
$('canvas').addEventListener('pointercancel',()=>{start=null;$('selectbox').hidden=true});
$('canvas').addEventListener('pointerup',e=>{
 if(!start||layout!=='one')return;
 let p=pointer(e),r=rect(start,p);start=null;
 if(tool!=='area'&&(r[2]-r[0]>.005||r[3]-r[1]>.006))return;
 let h=view.hit(...p),region=null,targets=new Set();
 if(tool==='area'){
  region=r;h=view.hit((r[0]+r[2])/2,(r[1]+r[3])/2);
  for(let i=0;i<7;i++)for(let j=0;j<7;j++){let pick=view.hit(r[0]+(i+.5)*(r[2]-r[0])/7,r[1]+(j+.5)*(r[3]-r[1])/7);if(pick){h=h||pick;targets.add(parts.indexOf(pick.object))}}
  $('selectbox').hidden=true
 }
 if(!tool){
  if(printer.active)return;
  if(h&&['points','wire'].includes(mode))toast('面 '+(h.faceIndex+1)+'　·　顶点编号 '+[h.face.a,h.face.b,h.face.c].map(n=>n+1).join(' / ')+'　·　'+nameOf(h.object));
  select(!h||picks.has(h.object)?[]:[h.object]);if(h&&tab!=='structure')changeTab('structure');return}
 if(!h){toast('没有选中模型表面，请重新选择');return}
 if(tool==='ruler'){pickDistance(h,e.shiftKey);return}
 let o=h.object;targets.add(parts.indexOf(o));
 let n={id:crypto.randomUUID(),time:new Date().toISOString(),hash:meta.hash,file:meta.name,kind:'问题',text:'',part:nameOf(o),object:parts.indexOf(o),objectName:o.name,face:h.faceIndex,local:o.worldToLocal(h.point.clone()).toArray(),world:h.point.toArray(),frame:t,mode,camera:view.snapshot(),hidden:parts.map((o,i)=>o.visible?-1:i).filter(i=>i>=0),region,targets:[...targets],done:false};
 setTool('');editNote(n)
});
$('pins').onclick=e=>{if(e.target.dataset.pin)noteAction('jump',+e.target.dataset.pin)};
async function saveFile(name,base64){
 if(q)return ask('export',{name:name==='print.json'?'print.json':'qa.'+name.split('.').pop(),base64:base64.replace(/^data:[^,]*,/,'')});
 const where=await ask('export',{name,base64});if(where)toast('已导出到 '+where,5200)
}
const text64=s=>to64(new TextEncoder().encode(s));
const base=()=>meta.name.replace(/\.[^.]+$/,'');
function saveJSON(){return saveFile(base()+'-review.json',text64(JSON.stringify({format:'MeshDock-1',file:meta.name,hash:meta.hash,unit,scale,stats,print:printer.serialize(),notes:meta.notes},null,2)))}
function saveImage(){
 if(!current)return;
 view.render(true);pins();const c=$('canvas'),a=document.createElement('canvas');a.width=c.width;a.height=c.height;
 let ctx=a.getContext('2d');ctx.fillStyle='#23303c';ctx.fillRect(0,0,a.width,a.height);ctx.drawImage(c,0,0);
 if(layout==='one'){
   let k=c.width/c.clientWidth;
   ctx.save();ctx.scale(k,k);
   for(let b of all('[data-pin]')){if(b.hidden)continue;let x=parseFloat(b.style.left)*c.clientWidth/100,y=parseFloat(b.style.top)*c.clientHeight/100;ctx.beginPath();ctx.arc(x,y,12,0,Math.PI*2);ctx.fillStyle='#6de3c4';ctx.fill();ctx.strokeStyle='#e5fff7';ctx.lineWidth=2;ctx.stroke();ctx.fillStyle='#112b25';ctx.textAlign='center';ctx.font='bold 12px Segoe UI';ctx.fillText(b.textContent,x,y+4)}
   if(measurePoints.length===2&&tool==='ruler'){
    let [[x,y],[u,v]]=measurePoints.map(a=>view.position(a.o,a.local)).map(([x,y])=>[x*c.clientWidth,y*c.clientHeight]);
    ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(u,v);ctx.strokeStyle='#84ffe1';ctx.lineWidth=2;ctx.stroke();ctx.fillStyle='#102c2a';ctx.fillRect((x+u)/2-59,(y+v)/2-30,118,28);ctx.textAlign='center';ctx.fillStyle='#94ffe1';ctx.font='bold 13px Segoe UI';ctx.fillText($('measure').textContent,(x+u)/2,(y+v)/2-12)
   }
   ctx.restore()
  }
 return saveFile(base()+'.png',a.toDataURL('image/png'))
}
function exportMenu(){
 if(!current)return;let el=$('menu');
 const options=[['camera','视口截图 · PNG',saveImage],['sheet','工程示意图 · SVG',()=>saveFile(base()+'.svg',text64(drawing(current.root,{name:title(meta),scale,unit})))],['note','检查和批注 · JSON',saveJSON]];
 if(layout==='sheet')options.shift();
 if(meta.base64)options.push(['box','原始网格副本 · GLB',()=>saveFile(base()+'-copy.glb',meta.base64)]);
 el.innerHTML=options.map(([i,s],j)=>`<button data-save="${j}">${icon(i)}${s}</button>`).join('');
 el.hidden=!el.hidden;el.style.right=(innerWidth-$('export').getBoundingClientRect().right)+'px';
 all('[data-save]').forEach(b=>b.onclick=async()=>{el.hidden=true;await options[+b.dataset.save][2]()})
}


async function openModel(){const p=await ask('open');if(p)await load(p)}
async function library(){
 const {files}=await ask('init');
 modal('模型库',`<p class="small">最近打开、工作流收件夹和本地示例</p>${files.map((f,i)=>`<button class="libitem ${f.path===meta?.path?'sel':''}" data-file="${i}" title="${esc(f.path)}"><div class="fileicon">${esc(f.name.split('.').pop().toUpperCase())}</div><div class="filename"><strong>${esc(title(f))}</strong><div>${esc(f.name)}　·　${fmt(f.size/1024)} KB</div></div>${icon(f.path===meta?.path?'check':'chevron')}</button>`).join('')}
 <div class="actions"><button id="folder" data-i="files">打开收件夹</button><button class="primary" id="browse">从电脑打开</button></div>`);
 all('[data-file]').forEach(b=>b.onclick=()=>{dialog.close();load(files[b.dataset.file].path).catch(fail)});
 bind('folder',()=>ask('folder',{which:'inbox'}));bind('browse',()=>{dialog.close();return openModel()})
}
function guide(){
 modal('使用 MeshDock',`<p><strong>打开模型</strong>　拖入文件或点击右上角。支持 GLB、glTF 与同目录资源、OBJ 与同名 MTL 基础色、STL、带面的 PLY、FBX、3MF，以及本机 Sculta 可独立求值的源文件。合计上限 96 MiB。</p>
 <p><strong>查看</strong>　左键旋转，右键平移，滚轮缩放。点击部件选择，F 聚焦，H 复位，G 切换网格。按住鼠标拖动底部滑块检查动画。尺寸来自模型包围盒。动画请暂停后再复核。</p>
 <p><strong>反馈</strong>　按 M 测量两点直线距离，按住 Shift 点选可吸附到所选三角面的最近顶点。按 N 点选批注或 B 框选，Esc 取消。在批注页定位问题，导出 JSON 交给 Codex。框选按视图采样可见表面，不会修改几何。</p>
 <p><strong>打印检查</strong>　检查 → 3D 打印，按本机工艺设置参数。橙色突出有体积的穿插，点击结果可聚焦并转为批注。拖动模型后可在暂停时重新检查。结果只针对当前姿势、原始全部网格与指定的试算比例，仍需切片。</p><p><strong>薄壁与细节</strong>　紫色标记疑似结构薄壁，蓝色标记有宽底支撑的细节，粉色标记收窄尖端，灰蓝色标记需要复核的局部短距。数字按网格分组。每类显示最短采样位置和受影响面数，不能用局部短距推断整体厚度。背面支撑仅在轴向大平面上估计。切片时请另行核对方向、笔画与连接。</p><p><strong>本地工作流</strong>　把新版本放进收件夹。查看和记录均在本机完成。需要改模、贴图或提交审核时回到 Codex 讨论。工程图仅供复核。</p>
 <div class="actions"><button class="border" id="docs">打开本机资料库</button><button class="primary" id="got">知道了</button></div>`);
 bind('docs',()=>ask('folder',{which:'docs'}));bind('got',()=>dialog.close())
}
bind('inbox',()=>ask('folder',{which:'inbox'}));bind('guide',guide);bind('library',library);bind('swap',library);
bind('work',()=>{setLayout('one');changeTab('structure')});bind('open',openModel);bind('export',exportMenu);
bind('quad',()=>setLayout(layout==='quad'?'one':'quad'));bind('draw',()=>setLayout(layout==='sheet'?'one':'sheet'));
bind('sidebar',()=>{let s=document.querySelector('aside');s.hidden=!s.hidden;view.resize()});
bind('fit',()=>view.setView('home',true));bind('reset',()=>{setLayout('one');view.setView('home')});
bind('grid',()=>{view.grid.visible=!view.grid.visible;sel('grid',view.grid.visible);view.mark()});
bind('in',()=>view.zoom(1.2));bind('out',()=>view.zoom(1/1.2));bind('pct',()=>view.zoom(0));
bind('ruler',()=>setTool(tool==='ruler'?'':'ruler'));bind('shot',saveImage);bind('pin',()=>noteAction('pin'));bind('area',()=>noteAction('area'));
bind('play',()=>{if(tool)setTool('');if(!playing){anim.sign=t>=.999?-1:1;if(anim.action&&t>=.999){anim.action.reset().play();frame(0)}}togglePlay(!playing);if(printer.active)printer.invalidate()});
$('timeline').oninput=e=>{togglePlay(false);if(anim.action)anim.action.reset().play();frame(e.target.value/1000)};
$('gizmo').onclick=e=>{if(e.target.dataset.dir)view.setView(e.target.dataset.dir)};
all('[data-tab]').forEach(b=>b.onclick=()=>changeTab(b.dataset.tab));
all('[data-mode]').forEach(b=>b.onclick=()=>setMode(b.dataset.mode));
all('button[data-view]').forEach(b=>b.onclick=()=>view.setView(b.dataset.view));
document.addEventListener('pointerdown',e=>{if(!e.target.closest('#menu,#export'))$('menu').hidden=true});
window.onkeydown=e=>{
 if(dialog.open||!current)return;
 const key=e.key.toLowerCase();if(key==='escape'){setTool('');$('menu').hidden=true;select([]);if(layout!=='one')setLayout('one');return}
 if(e.ctrlKey&&key==='o'){e.preventDefault();openModel();return}
 const id=({h:'reset',f:'fit',g:'grid',m:'ruler',b:'area',n:'pin'})[key];if(id&&!e.ctrlKey)$(id).click()
};
window.ondragover=e=>{e.preventDefault();if(!dialog.open)$('drop').hidden=false};
window.ondragleave=e=>{if(!e.relatedTarget)$('drop').hidden=true};
window.ondrop=async e=>{
 e.preventDefault();$('drop').hidden=true;if(dialog.open)return;
 let file=[...e.dataTransfer.files].find(f=>/\.(glb|gltf|3mf|obj|stl|fbx|ply|sculta)$/i.test(f.name));
 if(!file)return toast('请拖入支持的本地模型，查看使用指南了解格式。');
 await load(await ask('drop',{},[file]))
};
let prev=0;
function tick(now){
 if(playing&&anim){
 let next=t+Math.min(.06,(now-prev)/1000)*anim.sign/anim.duration;
 if(next>=1||next<=0){togglePlay(false)}
 frame(next)
 }
 prev=now;if(view.render())pins();requestAnimationFrame(tick)
}
requestAnimationFrame(tick);
async function boot(){
 const lib=await ask('init'),example=lib.files.find(f=>f.name==='DockKit.glb')?.path;
 if(q)return qa(lib);
 let path=lib.last||lib.files[0]?.path||example;
 if(path){try{await load(path);if(new URLSearchParams(location.search).get('print')==='1'){changeTab('inspect');printMode(true,new URLSearchParams(location.search).get('up'))}}catch(e){fail(e);if(example&&example!==path)await load(example)}}
 else{$('busy').hidden=true;await library()}
}
boot().catch(e=>{if(q)web.postMessage({op:'finish',report:JSON.stringify({error:String(e),stack:e.stack})});else{fail(e);$('busy').hidden=true}});
async function qa(lib){
 const report=[],log=(test,result)=>report.push({test,result}),path=name=>lib.files.find(f=>f.name===name)?.path;
 const capture=async name=>{view.render(true);pins();await sleep(360);await ask('capture',{name:name+'.png'})};
 try{
  await load(path('DockKit.glb'));log('structure',stats);await capture('home');await saveImage();
  changeTab('inspect');document.querySelector('[data-branch="print"]').click();
  const waitPrint=async()=>{
    for(let i=0;i<130&&!printer.result;i++){await sleep(90);if(!printer.message.includes('分析')&&!printer.result)break}
    if(!printer.result)throw Error('打印检测未完成 '+printer.message)
  };
  await waitPrint();
  log('print',printer.result.counts);await capture('print-home');
  await saveFile('print.json',text64(JSON.stringify(printer.serialize(),null,2)));
  document.querySelector('[data-branch="game"]').click();changeTab('structure');view.setView('home');
  log('print-cleared',view.diagnostics.children.length===0&&$('printOverlay').hidden);
  const closed=current.bbox.getSize(vec()).y;frame(.96);
  log('animated',!!anim && current.bbox.getSize(vec()).y>closed);
  setMode('white');frame(.96);await capture('white');setLayout('quad');await capture('quad');
  setLayout('sheet');await capture('sheet');log('svg',svg.length);
  await ask('export',{name:'qa.svg',base64:text64(svg)});
  await ask('export',{name:'qa.glb',base64:meta.base64});
  
  setLayout('one');setMode('solid');frame(0);await capture('solid');setMode('material');view.render(true);
  const hit=view.hit(.5,.5);log('hit',hit?.object?.name||null);
  const part=parts.find(o=>o.name==='Cover');if(part){
   const btn=document.querySelector('[data-id="'+parts.indexOf(part)+'"] [data-act="solo"]');
   if(btn){btn.click();log('isolated',current.mesh.filter(visible).length);document.querySelector('[data-act="show"]').click();log('showAll',current.mesh.filter(visible).length)}
  }
  if(hit){
   const ev=(type,x,y)=>{const r=$('canvas').getBoundingClientRect();$('canvas').dispatchEvent(new PointerEvent(type,{clientX:r.left+r.width*x,clientY:r.top+r.height*y,button:0,pointerId:1,bubbles:true}))};
   setTool('ruler');ev('pointerdown',.46,.5);ev('pointerup',.46,.5);ev('pointerdown',.54,.5);ev('pointerup',.54,.5);measureUI();log('measure',$('measure').textContent);
   setTool('pin');ev('pointerdown',.5,.5);ev('pointerup',.5,.5);log('pin',!!$('text'));dialog.close();
   setTool('area');ev('pointerdown',.4,.33);ev('pointermove',.6,.6);ev('pointerup',.6,.6);
   if($('text')){$('text').value='复核上盖与底座间隙';$('record').click();await sleep(400);await load(path('DockKit.glb'));noteAction('jump',meta.notes.length-1);log('restored',meta.notes.at(-1)?.text);await capture('notes');log('pinPosition',document.querySelector('[data-pin]')?.style.cssText);
   await saveJSON();await load(path('qa.stl'));log('otherNotes',meta.notes.length);await load(path('DockKit.glb'));await saveNotes([])}
  }
  for(const name of ['qa.obj','qa.fbx','qa.ply','qa.3mf','qa.stl','qa.gltf','broken.glb']){
   try{
    if(!path(name))throw Error('找不到样本');
    await load(path(name));view.render(true);log(name,{tris:stats.triangles,size:current.bbox.getSize(vec()).multiplyScalar(scale).toArray().map(v=>+v.toFixed(2)),notes:meta.notes.length});
    if(name==='qa.stl'){setMode('points');view.render(true);log('points',true)}
   }catch(e){log(name,{retained:meta?.name,error:String(e),stack:e.stack?.slice(0,200)})}
  }
  const expected=await ask('qaInbox');
  for(let i=0;i<36&&(meta?.path!==expected||loading);i++)await sleep(150);
  log('inbox',meta?.path===expected&&stats.triangles===312);
  log('inboxNotesAfterClear',meta.notes.length);
  await library();await capture('library');dialog.close()
 }catch(e){log('fatal',{error:String(e),stack:e.stack})}
 web.postMessage({op:'finish',report:JSON.stringify(report,null,2)})
}


let measurePoints=[];
function pickDistance(h,snap){
 if(measurePoints.length>=2)measurePoints=[];
 const o=h.object;
 let point=h.point.clone();
 if(snap&&h.face&&!o.isInstancedMesh){
  point=[h.face.a,h.face.b,h.face.c].map(i=>o.localToWorld(o.getVertexPosition(i,vec()))).sort((x,y)=>x.distanceToSquared(h.point)-y.distanceToSquared(h.point))[0]
 }
 measurePoints.push({o,local:o.worldToLocal(point).toArray()});
 $('hint').textContent=measurePoints.length===1?'选择第二点　·　Shift 吸附顶点　·　Esc 退出':'再次点选以重新测量　·　Esc 退出';
 view.mark()
}
function measureUI(){
 const el=$('measure');
 if(!measurePoints.length||tool!=='ruler')return;
 const pp=measurePoints.map(({o,local})=>o.localToWorld(vec().fromArray(local)));
 const coords=pp.map(v=>{let n=v.clone().project(view.cam);return [(n.x+1)*el.clientWidth*.5,(1-n.y)*el.clientHeight*.5]});
 let lines='';
 if(coords.length===2){
  let [[x,y],[u,v]]=coords;
  lines=`<path d="M${x} ${y} L${u} ${v}" stroke="#84ffe1" stroke-width="2"/><g transform="translate(${(x+u)/2},${(y+v)/2-17})"><rect x="-59" y="-14" width="118" height="28" rx="5" fill="#102c2a"/><text y="5" text-anchor="middle" fill="#94ffe1">${fmt(pp[0].distanceTo(pp[1])*scale)} ${unit}</text></g>`;
 }
 el.innerHTML=`<svg width="100%" height="100%">${lines}${coords.map(([x,y])=>`<circle cx="${x}" cy="${y}" r="5" fill="#6de3c4" stroke="#11292a" stroke-width="2"/>`).join('')}</svg>`
}
