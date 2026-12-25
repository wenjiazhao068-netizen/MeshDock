import * as T from 'three';
import {printInput} from './geometry.js';
import {icon} from './icons.js';
import {defaults,category,num} from './print-core.js';
const $=s=>document.getElementById(s), hud=$('printHUD'),overlay=$('printOverlay');
const thinKeys=['wall','detail','tip','sample'];
const measure=q=>Number.isFinite(q.min)?(q.min<.0005?'<0.001':num(q.min))+' mm':'';
function evidence(q){
 if(!thinKeys.includes(q.kind))return '';
 const support=Number.isFinite(q.support)?'沿 '+q.supportAxis+' 轴至背面 '+num(q.support)+' mm':'未确认该点有宽底支撑';
 return '<span class="p-evidence">'+support+'<br>'+q.samples.toLocaleString('zh-CN')+' 个标记面'+(q.belowNozzle==null?'':' · '+q.belowNozzle.toLocaleString('zh-CN')+' 个短于喷嘴直径')+'</span>'
}
const vector=a=>new T.Vector3().fromArray(a);
const dot=k=>`<i style="--dot:${category[k]?.[1]||'#ff8b32'}"></i>`;
const safePreset=()=>{
 const preset={...defaults};if(new URLSearchParams(location.search).has('qa'))return preset;try{
 const prev=JSON.parse(localStorage.getItem('md-print-profile')||'{}');
 for(const k of Object.keys(preset))if(typeof prev[k]===typeof preset[k])preset[k]=prev[k]
 }catch{}return preset
};
export function createPrintPanel({view,state,refresh,modal,esc,makeNote,reportError,white,saveJSON}){
 let result=null,worker,debounce,timeout,config=safePreset(),filter='',focus=-1,msg='',active=false,error=false,initial=true,seeThrough=true,limit=40;
 const scene=view.diagnostics;
 function dispose(){
  for(const o of [...scene.children]){scene.remove(o);o.geometry?.dispose();o.material?.dispose()}
  overlay.innerHTML='';hud.innerHTML='';overlay.hidden=true;hud.hidden=true;view.ghost(null);view.mark()
 }
 function cancel(){
  clearTimeout(debounce);clearTimeout(timeout);worker?.terminate();worker=null
 }
 function exit(drop=true){
  if(drop){result=null;config=safePreset()}
  cancel();dispose();active=false;document.body.classList.remove('print-mode')
 }
 function start(fresh=true,trialAxis=null){
  if(['X','Y','Z'].includes(trialAxis))config={...config,up:trialAxis};
  cancel();dispose();active=true;initial=fresh;focus=-1;limit=40;result=null;error=false;
  document.body.classList.add('print-mode');white();
  const {unit,playing}=state();
  msg=unit==='原单位'?'请选择坐标单位，再运行毫米级检查。':playing?'播放中已隐藏标注，暂停后自动复查。':'正在分析当前姿势…';
  refresh();
  if(unit!=='原单位'&&!playing)debounce=setTimeout(run,fresh?24:240)
 }
 function invalidate(){
  result=null;
  if(!active)return;
  if(state().playing){if(worker||debounce||!msg.startsWith('播放中')){cancel();debounce=null;dispose();msg='播放中已隐藏标注，暂停后自动复查。';refresh()}return}
  start(false)
 }
 function fail(e){
  cancel();dispose();result=null;error=true;msg=e.message||String(e);refresh()
 }
 function run(){
  if(!active)return;
  debounce=null;
  try{
   const {model,scale}=state(),input=printInput(model.root,model.mesh);
   const w=new Worker('./print-worker.js',{type:'module'});worker=w;
   w.onerror=e=>{if(worker===w){e.preventDefault();fail(Error(e.message||'本机分析模块未能载入。'))}};
   w.onmessage=e=>{
    if(worker!==w||!active)return;
    cancel();if(e.data.error)return fail(Error(e.data.error));
    result=e.data.result;result.frame=state().frame;msg='';
    result.issues.forEach((q,i)=>q.i=i);
    const groups=sections();filter=groups.find(g=>g.issues.length)?.id||'all';
    if(thinKeys.includes(filter)&&groups.filter(g=>thinKeys.includes(g.id)&&g.issues.length).length>1)filter='thin';
    focus=-1;refresh();show(initial)
   };
   timeout=setTimeout(()=>fail(Error('计算超过 45 秒，分析已停止。请分件重试。')),45000);
   w.postMessage({input,settings:{...config,scale}},input.flatMap(o=>[o.positions.buffer,o.indices.buffer]))
  }catch(e){fail(e)}
 }
 function sections(){
  const a=result.issues;
  return [
   ['cross','跨组穿插','collision',q=>q.kind==='collision'&&q.across],
   ['collision','组内穿插','collision',q=>q.kind==='collision'&&!q.across],
   ...['topology','self','gap','contact',...thinKeys,'overhang','bed','unknown'].map(k=>[k,category[k][0],k,q=>q.kind===k])
  ].map(([id,title,key,check])=>({id,title,key,issues:a.filter(check)})).filter(g=>!['unknown','contact'].includes(g.key)||g.issues.length)
 }
 const filtered=()=>filter==='all'?result.issues:filter==='thin'?result.issues.filter(q=>thinKeys.includes(q.kind)):sections().find(g=>g.id===filter)?.issues||[];
 const selected=()=>focus>=0?[result.issues[focus]]:filtered();
 const caption=()=>filter==='all'?'全部问题':filter==='thin'?'薄壁与细节':sections().find(g=>g.id===filter)?.title||'';
 function names(q,raw=false){
  const cn={HingeL:'左铰链',HingeR:'右铰链',TopBand:'上包边',LeftTrim:'左饰边',RightTrim:'右饰边',LeftRail:'左护条',RightRail:'右护条',Lock:'锁牌',Mount:'固定座',Edging:'包边',Vault:'拱形盖板',Seat:'承托边框',Tub:'箱体'};
  return q.ids.map(i=>{let n=result.parts[i].name;return raw?n:cn[n]||n}).join(' × ')||'成型空间'
 }
 function status(){
  return {fail:['发现几何冲突或尺寸超限','需要处理'],warn:['存在风险或未完成项','待复核'],pass:['已执行的检查均通过','初筛通过']}[result.status]
 }
 function ui(){
  const {unit,scale,stats}=state();
  let html=`<div class="print-wrap"><div class="p-tools"><button data-pt="settings" title="配置工艺、壁厚、间隙、方向与平台">${icon('ruler',15)} ${config.process} · ${config.process==='FDM'?config.nozzle+' mm':'树脂'} ${icon('down',12)}</button><button data-pt="run">${icon('refresh',14)} 复查</button></div>
  <div class="p-unit">原始单位 <select id="sourceunit">${[['请选择',0],['毫米',1],['厘米',10],['米',1000],['英寸',25.4]].map(([n,v])=>`<option value="${v}" ${(unit==='原单位'?0:scale)===v?'selected':''}>${n}</option>`).join('')}</select><span>${config.up} 向上 · ${config.percent}%</span></div>`;
  if(!result)return html+`<div class="p-loading ${error?'bad':''}">${esc(msg)}</div><p class="hint">没有有效检测结果时，任何颜色都不能代表合格。</p></div>`;
  const a=result,groups=sections(),color=a.status==='fail'?'#ff9677':a.status==='warn'?'#ffce70':'#75e5c3';
  const missed=a.missed||a.checked!==a.parts.length;
  html+=`<div class="p-status" style="--sign:${color}"><strong>${icon(a.status==='pass'?'check':'inspect',16)}${status()[0]}</strong>
  <div>${a.checked} / ${a.parts.length} 个网格可求交 · ${a.counts.collision} 对实体穿插</div>
  ${missed?`<div>部分检查未完成 · 跳过 ${a.missed} 个候选对</div>`:''}</div>
  <div class="p-heading">检测图层 <button data-pt="filter" data-v="thin" class="${filter==='thin'?'sel':''}">薄壁与细节</button><button data-pt="filter" data-v="all" class="${filter==='all'?'sel':''}">全部问题</button></div>
  <div class="p-kinds">${groups.map(g=>`<button data-pt="filter" data-v="${g.id}" class="${filter===g.id?'chosen':''}" style="--accent:${category[g.key][1]}">${dot(g.key)}${g.title}<b>${g.issues.length||((missed&&['collision','gap',...thinKeys].includes(g.key))?'—':'0')}</b></button>`).join('')}</div>`;
  const matches=filtered();
  const geometricLimit=num(config.process==='FDM'?Math.max(config.wall,config.nozzle):config.wall);
  const axes=[...a.horizontal,a.axis], shortest=a.dims.indexOf(Math.min(...a.dims));
  if(shortest!==2&&a.dims[shortest]*3<Math.min(...a.dims.filter((n,i)=>i!==shortest))){
   const axis=axes[shortest].toUpperCase();
   html+='<button class="p-flat" data-pt="axis" data-v="'+axis+'">按最短轴试算 · '+axis+' 向上</button>'
  }
  const summary={cross:'不同父级的部件发生实体重叠，优先检查活动连接。',collision:'同一父级的装饰件也可能有意相交。请按装配用途复核。',thin:'按 '+geometricLimit+' mm 筛查。色块区分结构、表面细节和局部短距。数值是每个网格在该类的最短采样，点击分类可看原因。',wall:'紫色为疑似结构薄壁。内向采样小于 '+geometricLimit+' mm，未确认宽底支撑。请结合截面检查强度。',detail:'蓝色为有宽底支撑的局部起伏。浮雕或小字可能在切片时变细、缺失或粘连。背面距离针对最短点。',tip:'粉色为共边斜面或向尖端收窄的位置。请检查尖端、连接和切片轮廓。',sample:'灰蓝色为共享顶点或斜掠命中。局部短距的可信度较低，不能据此判定整件壁厚。请复核邻近截面。',gap:'实体间最短正距离小于 '+config.gap+' mm。仅检查当前姿势。',overhang:'与竖直面夹角超过 '+config.angle+'° 的朝下表面，不计平台底面。未模拟支撑。',contact:'最短间距近零，未测出相交体积。',bed:'按当前方向和试算比例，比较轴对齐外形与打印平台。',self:'同一网格内三角面的交线或共面重叠。',topology:'开放边、非流形边、方向冲突、退化面及重复面。'};
  html+=`<div class="p-heading">${filter==='all'?'问题列表':caption()} · ${matches.length}<button data-pt="overview">查看全景</button></div>
    <p class="p-explain">${summary[filter]||'点击条目定位，编号对应视口中的标记。'}</p>
    <div class="p-list">${matches.slice(0,limit).map((q,i)=>`<button data-pt="focus" data-v="${q.i}" class="${focus===q.i?'sel':''}" title="${esc(category[q.kind][0]+' · '+names(q,true))}"><b style="color:${category[q.kind][1]}">${String(i+1).padStart(2,'0')}</b><span><strong>${thinKeys.includes(q.kind)?category[q.kind][0]+' · '+esc(measure(q)):esc(names(q))}</strong><small>${thinKeys.includes(q.kind)?esc(names(q)):esc(q.text)}</small>${evidence(q)}</span>${icon('chevron',14)}</button>`).join('')||`<p class="hint">${missed?'当前已完成的检查未发现此类问题。':'当前检查未发现此类问题。'}</p>`}</div>${matches.length>limit?'<button data-pt="more">再显示 40 条</button>':''}
  <div class="p-sizing">宽 × 深 × 高　·　mm<br>模型　${a.dims.map(n=>Number(n.toFixed(2))).join(' × ')}<br>平台　${a.bed.join(' × ')}</div>
  <div class="p-sizing">全模型网格 · 逐部件统计<br>边界边 ${stats.boundary}　非流形边 ${stats.nonmanifold}<br>退化面 ${stats.degenerate}　重复面 ${stats.duplicate}</div>
  <button class="border p-save" data-pt="export">${icon('save',15)} 导出检查与批注 JSON</button>
  <p class="hint">按当前姿势检查全部部件，包含先前隐藏的网格。数字为部件、部件对或平台问题数。白色仅表示当前图层未标记。仍需切片复核，未验证制件气密性。</p></div>`;
  return html
 }


 function layer(pos,color,line,kind,through=true){
  if(!pos?.length)return;
  const geom=new T.BufferGeometry();
  geom.setAttribute('position',new T.BufferAttribute(Float32Array.from(pos,n=>n/result.scale),3));
  const props={color,transparent:true,opacity:line?1:kind==='collision'?.95:.82,depthWrite:false,depthTest:!through,polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-2};
  if(!line)geom.computeVertexNormals();
  const obj=line?new T.LineSegments(geom,new T.LineBasicMaterial(props)):new T.Mesh(geom,new T.MeshBasicMaterial({...props,side:T.DoubleSide}));
  obj.renderOrder=line?21:kind==='collision'?18:kind==='overhang'?9:14;
  scene.add(obj);
  if(!line&&kind==='collision'&&pos.length<160000){
   const wire=new T.LineSegments(new T.EdgesGeometry(geom,12),new T.LineBasicMaterial({color:0x993c16,transparent:true,opacity:.86,depthTest:!through,depthWrite:false}));
   wire.renderOrder=20;scene.add(wire)
  }
 }
 function space(){
  const {plate,horizontal,axis,bed,scale}=result;
  const dims=new T.Vector3();dims[horizontal[0]]=bed[0]/scale;dims[horizontal[1]]=bed[1]/scale;dims[axis]=bed[2]/scale;
  const pos=vector(plate).divideScalar(scale);pos[axis]+=dims[axis]/2;
  const helper=new T.Box3Helper(new T.Box3().setFromCenterAndSize(pos,dims),0xff5066);
  helper.material.transparent=true;helper.material.depthTest=false;helper.renderOrder=20;scene.add(helper)
 }
 function show(reframe=false){
  dispose();if(!result||!active)return;
  const items=selected(),single=focus>=0,first=items[0],center=state().model.bbox.getCenter(new T.Vector3()),length=state().model.bbox.getSize(new T.Vector3()).length();
  const drawSets=new Map();
  for(const q of items){
   if(q.kind==='bed'){space();continue}
   if(!drawSets.has(q.kind))drawSets.set(q.kind,{faces:[],lines:[]});
   const rec=drawSets.get(q.kind);
   if(q.faces)for(const f of q.faces)rec.faces.push(f);
   if(q.lines)for(const f of q.lines)rec.lines.push(f)
  }
  for(const [kind,g] of drawSets){
   const through=seeThrough&&(kind!=='overhang'||single);
   layer(g.faces,category[kind][1],false,kind,through);layer(g.lines,category[kind][1],true,kind,through)
  }
  const title=caption();
  if(first&&reframe){
   let anchor=vector(first.at).divideScalar(result.scale),dir=anchor.clone().sub(center);
   if(!single&&items.length>1){
    dir.set(0,0,0);for(const q of items)dir.add(vector(q.at).divideScalar(result.scale).sub(center))
   }
   const front=dir.z<0?-1:1,side=dir.x<0?-1:1;
   let direction=Math.abs(dir.x)>Math.abs(dir.z)*1.5?[side*1.7,.6,front*.7]:[side*.72,.64,front*1.7];
   if(first.kind==='overhang')direction=result.axis==='x'?[-1.5,.6,1]:result.axis==='z'?[.6,1,-1.5]:[.6,-1.5,1];
   if(thinKeys.includes(first.kind)&&!single){
    const dims=state().model.bbox.getSize(new T.Vector3());
    if(dims.z*3<Math.min(dims.x,dims.y))direction=[0,0,1];
   }
   if(first.kind==='bed')direction=[.8,.75,1.5];
   if(single&&first.kind!=='bed'){
    const span=first.span?Math.max(...first.span)/result.scale:0;
    const dist=Math.min(length*.83,Math.max(length*.115,span*1.8));
    view.inspectFrom(anchor.toArray(),dist,direction)
   }else view.inspectFrom(null,0,direction)
  }else if(reframe)view.setView('home');
  if(single&&seeThrough&&first.ids.length&&state().mode==='white')view.ghost(new Set(first.ids.map(i=>result.parts[i].objIndex)));
  for(const kind of ['gap','contact','unknown']){
   const hits=items.filter(q=>q.kind===kind);
   if(!hits.length)continue;
   const g=new T.BufferGeometry().setFromPoints(hits.map(q=>vector(q.at).divideScalar(result.scale)));
   const markers=new T.Points(g,new T.PointsMaterial({color:category[kind][1],size:8,transparent:true,depthTest:!seeThrough,depthWrite:false,sizeAttenuation:false}));
   markers.renderOrder=22;scene.add(markers)
  }
  const showLabels=items.length<=14;overlay.hidden=false;hud.hidden=false;
  if(showLabels)overlay.innerHTML=items.map((q,i)=>q.kind==='bed'?'':`<button data-pt="focus" data-q="${i}" data-v="${q.i}" style="--dot:${category[q.kind][1]}" title="${esc(names(q,true))}">${single?esc(q.text):String(i+1).padStart(2,'0')}</button>`).join('');
  hud.innerHTML=`<div class="p-chip">${dot(first?.kind||'unknown')}<span>${single?esc(names(first,true)):title+' · '+items.length}</span>${single&&first.ids.length?'<button data-pt="note">转为批注</button>':''}
  <button data-pt="xray" class="${seeThrough?'sel':''}">透视标注</button>${single?'<button data-pt="overview">返回全景</button>':''}</div>`;
  project();view.mark()
 }
 function project(){
  if(!result||!active||overlay.hidden||!overlay.childElementCount)return;
  const items=selected(),placed=[],h=overlay.clientHeight,w=overlay.clientWidth;
  for(const b of overlay.children){
   const q=items[b.dataset.q];if(!q)continue;
   const p=vector(q.at).divideScalar(result.scale).project(view.cam);
   b.hidden=Math.abs(p.x)>1||Math.abs(p.y)>1;
   const x=(p.x+1)*w/2,y=(1-p.y)*h/2;
   let lift=28;
   if(!b.hidden){
    for(let k=0;k<14&&placed.some(([u,t])=>Math.abs(u-x)<35&&Math.abs(t-y+lift)<29);k++)lift+=32;
    placed.push([x,y-lift])
   }
   b.style.setProperty('--leader',lift+'px');
   b.style.left=x+'px';b.style.top=y+'px';
  }
 }
 function settings(){
  const field=(key,title,min,max)=>`<label>${title}<input name="${key}" type="number" required value="${Number(config[key])}" min="${min}" max="${max}" step="any"></label>`;
  modal('打印检查配置',`<form id="pcfg"><p>参数仅用于当前姿势的检查试算，源模型和导出文件尺寸保持不变。请按实际设备及材料填写。</p>
  <div class="pcfg"><label>打印工艺<select name="process"><option>FDM</option><option>SLA</option></select></label>
  <label>竖直方向<select name="up"><option>Y</option><option>Z</option><option>X</option></select></label>
  ${field('nozzle','喷嘴直径 · mm',.01,20)}${field('wall','最小壁厚 · mm',.001,1000)}
  ${field('gap','装配间隙 · mm',.001,500)}${field('angle','悬垂阈值 · °',0,90)}
  ${field('percent','试算比例 · %',.001,10000)}${field('bedX','平台宽 · mm',1,100000)}
  ${field('bedZ','平台深 · mm',1,100000)}${field('bedY','成型高 · mm',1,100000)}</div>
  <p class="hint">FDM 按喷嘴直径和设定壁厚中的较大值筛查。光固化 SLA 不使用喷嘴直径。悬垂角从竖直面起算。平台以当前外形底面中心对齐，宽深按其余两轴的 X、Y、Z 顺序。默认值仅作示例。</p>
  <div class="actions"><button type="button" id="pdefaults">示例参数</button><button class="primary">应用并检查</button></div></form>`);
  const form=$('pcfg'),el=form.elements;
  const init=cfg=>{for(const k in defaults)el[k].value=cfg[k];el.nozzle.disabled=cfg.process!=='FDM'};
  init(config);el.process.onchange=()=>{el.nozzle.disabled=el.process.value!=='FDM'};
  $('pdefaults').onclick=()=>init(defaults);
  form.onsubmit=e=>{
   e.preventDefault();for(const k in defaults)config[k]=typeof defaults[k]==='number'?Number(el[k].value):el[k].value;
   if(!state().qa)try{localStorage.setItem('md-print-profile',JSON.stringify(config))}catch{}
   $('dialog').close();start()
  }
 }
 function act(btn){
  const action=btn.dataset.pt,value=btn.dataset.v;
  if(action==='settings')return settings();
  if(action==='run')return start();
  if(action==='axis'&&['X','Y','Z'].includes(value)){config.up=value;return start()}
  if(!result)return;
  if(action==='export')return saveJSON();
  if(action==='more'){limit+=40;refresh();return}
  if(action==='xray'){seeThrough=!seeThrough;show();return}
  if(action==='filter'){focus=-1;filter=value;limit=40}
  if(action==='overview')focus=-1;
  if(action==='focus'){focus=+value;seeThrough=true}
  if(action==='note'&&focus>=0){
   const q=result.issues[focus];makeNote(q,result,names(q,true));return
  }
  refresh();show(true)
 }
 function click(e){
  const b=e.target.closest('[data-pt]');if(!b)return;
  e.stopPropagation();try{act(b)}catch(e){reportError(e)}
 }
 hud.onclick=click;overlay.onclick=click;
 function serialize(){
  if(!result||state().frame!==result.frame)return null;
  return {...result,analysisVersion:'0.3.1',sampling:'Each category per mesh reports its shortest normal chord; support is axial distance to a broad planar back at that sample. Counts are flagged faces, not defect counts.',coordinateSystem:'world / mm at trial scale',issues:result.issues.map(({faces,lines,...q})=>({...q,category:category[q.kind][0],witnessMM:thinKeys.includes(q.kind)?lines:undefined,parts:names(q,true)}))}
 }
 return {start,exit,invalidate,ui,act,show,project,serialize,get result(){return result},get active(){return active},get message(){return msg}}
}

