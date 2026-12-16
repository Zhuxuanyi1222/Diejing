
'use strict'
const $=s=>document.querySelector(s), $$=s=>[...document.querySelectorAll(s)]
const stage=$('#stage'),grid=$('#grid'),cards=$('#cards'),wires=$('#wires'),drawer=$('#drawer'),menu=$('#menu'),modal=$('#modal'),toolbar=$('#toolbar')
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
const btn=(act,icon,title,cls='iconbtn',extra='')=>`<button class="${cls}" data-a="${act}" title="${esc(title)}" aria-label="${esc(title)}" ${extra}>${ic(icon,18)}</button>`
const action=(act,icon,title,cls='secondary',extra='')=>`<button class="${cls}" data-a="${act}" ${extra}>${icon?ic(icon,17):''}${title}</button>`
const divider='<div class="divider"></div>',split='<i class="split"></i>'
let data,db,b,active='',panel='',filter='all',mode='select',thick=3,source='',selected=new Set()
let undoStack=[],redoStack=[],lastField=null,cameraNow,toastTimeout,modalCallback,pendingPos,writeSeq=0,gesture,ghost,heldSpace=false
let fileRead=false,stored=false,forceLocal=false,ready=false
const pointers=new Map(),elements=new Map(),positions=new Map()
let layoutIndex=null
const here=id=>id?(layoutIndex?layoutIndex.get(id):lookup(b,id)):undefined,current=()=>here(active)
function toast(msg){clearTimeout(toastTimeout);$('#toast').textContent=msg;$('#toast').hidden=false;toastTimeout=setTimeout(()=>$('#toast').hidden=true,2600)}
function storageState(good,title){
 stored=good
 let e=$('#saved');e.classList.toggle('bad',!good);e.innerHTML=ic(good?'saved':'warn',19);e.title=title;e.ariaLabel=title
}
function openDB(){
 return new Promise((resolve,reject)=>{
   const req=indexedDB.open('diejing.workspace',1)
   req.onupgradeneeded=()=>req.result.createObjectStore('workspace')
   req.onerror=req.onblocked=()=>reject(req.error)
   req.onsuccess=()=>resolve(req.result)
 })
}
async function load(){
 try{
   db=await openDB()
   data=await new Promise((resolve,reject)=>{
     const req=db.transaction('workspace').objectStore('workspace').get('main')
     req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error)
   })
 }catch{forceLocal=true}
 try{
   let fallback=JSON.parse(localStorage.getItem('diejing.backup')||'null')
   if(fallback&&(!data||fallback.time>data.time))data=fallback
 }catch{}
 if(!data?.boards?.length){const board=fresh();data={boards:[board],active:board.id}}
 b=data.boards.find(v=>v.id===data.active)||data.boards[0]
 for(const board of data.boards)for(const n of board.items)migrateNote(n)
 ready=true;applyPrefs();render();if(data.time)storageState(true,'已自动保存在本机');else save()
}
// Do not serialize every embedded photo for every wheel or IME event.
let saveTimer=0
function deferSave(){
 clearTimeout(saveTimer)
 saveTimer=setTimeout(save,240)
}
function flushSave(){if(saveTimer)save()}
window.addEventListener('pagehide',flushSave)
document.addEventListener('visibilitychange',()=>{if(document.hidden)flushSave()})
function save(){
 if(ready&&b)syncInk()
 clearTimeout(saveTimer);saveTimer=0
 if(!ready)return
 const seq=++writeSeq
 data.time=Date.now()
 function fallback(){
   if(seq!==writeSeq)return
   try{localStorage.setItem('diejing.backup',JSON.stringify(data));storageState(true,'已保存在本机')}
   catch{if(stored||seq===1)toast('本机存储不可用，请及时导出备份');storageState(false,'存储失败，请导出备份')}
 }
 if(!db||forceLocal)return fallback()
 try{
   const tx=db.transaction('workspace','readwrite')
   tx.objectStore('workspace').put(data,'main')
   tx.oncomplete=()=>{if(seq===writeSeq)storageState(true,'已自动保存在本机')}
   tx.onabort=fallback
 }catch{fallback()}
}
function snapshot(){return {id:b.id,title:b.title,marks:(b.marks||[]).slice(),items:b.items.map(n=>({...n,cells:n.cells?.map(a=>a.slice()),chartLinks:n.chartLinks?.slice(),rows:n.rows.map(r=>({...r}))})),edges:b.edges.map(e=>({...e}))}}
function controls(){
 for(const el of $$('[data-a=undo]'))el.disabled=!undoStack.length
 for(const el of $$('[data-a=redo]'))el.disabled=!redoStack.length
}
function remember(field=null){
 if(field&&lastField===field)return
 lastField=field;undoStack.push(snapshot());if(undoStack.length>60)undoStack.shift()
 redoStack=[];controls()
}
function historyStep(back=true){
 const from=back?undoStack:redoStack
 if(!from.length)return
 const {frame,...entry}=from.pop(),now=snapshot()
 if(frame&&frame.three===b.view.three){
   now.frame=canvasFrame()
   Object.assign(b.view,frame)
 }
 ;(back?redoStack:undoStack).push(now)
 Object.assign(b,entry);lastField=null
 selected.clear();if(mode!=='pen')mode='select';source=''
 if(panel==='edit'&&!current())closePanel()
 render();save()
}
function showModal(title,body,submit,ok='确定',danger=false){
 modalCallback=submit
 modal.innerHTML=`<form method="dialog"><div class="spread"><h2>${title}</h2>${btn('cancel','close','关闭','iconbtn','type="button"')}</div>${body}<div class="actions">${submit?'<button type="button" class="secondary" data-a="cancel">取消</button>':''}<button type="submit" class="primary ${danger?'delete':''}">${ok}</button></div></form>`
 modal.showModal();modal.querySelector('input,textarea')?.select()
}
modal.onsubmit=e=>{e.preventDefault();const v=modal.querySelector('input,textarea')?.value.trim();if(modalCallback&&modalCallback(v)===false)return;modal.close()}
modal.onclick=e=>{if(e.target===modal)modal.close()}
const promptName=(title,value,go)=>showModal(title,`<input placeholder="画布名称" required maxlength="120" aria-label="画布名称" value="${esc(value)}">`,s=>{if(!s)return false;go(s)})
function confirmAction(title,body,go,ok='删除'){showModal(title,`<p>${body}</p>`,go,ok,true)}
function activate(board){
 cancelBox(gesture);stopOrbit();endSheet();endTyping();
 b=board;data.active=b.id;undoStack=[];redoStack=[];lastField=null
 selected.clear();mode='select';source='';panel='';active='';filter='all'
 render();save()
}
function setBoardName(){
 $('#boardname').textContent=b.title;document.title=b.title+' · 叠境'
}
function menuAt(button,html){
 menu.className='float';menuCard=''
 menu.innerHTML=html;menu.hidden=false
 const rect=button.getBoundingClientRect()
 menu.style.left=clamp(rect.left,10,innerWidth-menu.offsetWidth-10)+'px'
 menu.style.top=rect.bottom+9+'px'
}
const item=(act,icon,title,extra='',cls='')=>action(act,icon,title,cls,extra)
function boardsMenu(el){
 menuAt(el,`<div class="flabel">我的画布</div>`+data.boards.map(t=>item('switchBoard','plane',`<span class="ellipsis">${esc(t.title)}</span>${t===b?ic('check',15):''}`,`data-board="${t.id}"`,t===b?'active':'')).join('')+divider+item('newboard','plus','新建画布')+item('rename','pen','重命名当前画布')+item('dupboard','copy','复制当前画布')+item('delboard','trash','删除当前画布','','danger'))
}
async function writeToDevice(name,raw,mime){
 try{
   const dataURL = typeof raw==='string' ? raw : await readFile(raw)
   const start=dataURL.indexOf(',')+1
   const type=mime||dataURL.slice(5,dataURL.indexOf(';'))
   if(!start||!window.DeviceFiles.begin(name,type))throw new Error()
   for(let p=start;p<dataURL.length;p+=131072){
     if(!window.DeviceFiles.append(dataURL.slice(p,p+131072)))throw new Error()
     if((p-start)%2097152===0)await new Promise(r=>setTimeout(r,0))
   }
   if(!window.DeviceFiles.commit())throw new Error()
 }catch{toast('无法导出，请检查可用空间后重试')}
}
function download(href,name){
 return writeToDevice(name,href,'')
}
function exportData(){
 const payload=JSON.stringify({app:'diejing',version:1,boards:data.boards})
 return writeToDevice('叠境-'+new Date().toISOString().slice(0,10)+'.json',new Blob([payload],{type:'application/json'}),'application/json')
}
function appBack(){
 if(gesture?.type==='box'){cancelBox(gesture);return true}
 if(memoStrip){closeMemo('leave');return true}
 if(editor){endTyping();return true}
 if(rotationFrame){stopOrbit();return true}
 if(modal.open){modal.close();return true}
 if(!menu.hidden){menu.hidden=true;menuCard="";return true}
 if(!ready)return false
 if(panel||mode!=='select'||selected.size||source){changeMode('select');return true}
 return false
}
$('#restore').onchange=async e=>{
 let f=e.target.files[0];if(!f)return;e.target.value=''
 try{
   const incoming=imported(JSON.parse(await f.text()))
   showModal('导入画布',`<p>将添加 ${incoming.length} 张画布，并保留现有内容。</p>`,()=>{data.boards.push(...incoming);activate(incoming[0]);toast('已导入画布')},'导入')
 }catch{toast('无法读取，请选择叠境导出的备份')}
}
const toolsList=['plain','note','list','image','pen','module','insert','|','goal']
toolbar.innerHTML=toolsList.map(type=>type==='|'?split:`<button data-a="${type}" aria-label="${type==='image'?'导入图片':type==='pen'?'自由批注':names[type]}" title="${type==='image'?'导入图片':type==='pen'?'自由批注':names[type]}">${ic(type,22)}<span>${names[type]}</span></button>`).join('')
function toolsState(){
 for(const top of $$('header .end button'))top.setAttribute('aria-pressed',String(panel===top.dataset.a))
 const three=b.view.three
 syncViewEffects()
 $('#area').classList.toggle('spatial',three)
 const flip=$('#flip')
 flip.innerHTML=ic(three?'plane':'cube',19)+(three?'2D':'3D')
 flip.title=three?'切换到 2D':'切换到 3D';flip.setAttribute('aria-label',flip.title)
 flip.hidden=!!panel||mode!=='select'||selected.size>1
 toolbar.querySelectorAll('button').forEach(el=>el.classList.toggle('active',el.dataset.a===mode))
 stage.className=heldSpace?'hand':mode==='connect'||mode==='follow'?'draw':mode==='pen'?'draw annotating':three?'space3':''
 const bar=$('#modebar'),sp=$('#spatial')
 let info=''
 if(mode==='connect')info='<span>点选另一张卡片建立关系线</span>'
 else if(mode==='follow')info='<span>点选要跟随的卡片</span>'
 else if(mode==='pen')info=brushControls()
 const multi=$('#multiTools')
 if(multi){
   multi.hidden=!!panel||mode!=='select'||selected.size<2
   if(!multi.hidden)multi.innerHTML=multiControls(selected.size)
 }
 bar.innerHTML=info?info+(mode==='pen'?action('stop','check','完成','primary'):action('stop','close','结束','textbtn')):''
 bar.classList.toggle('brushBar',mode==='pen')
 bar.hidden=!info
 sp.hidden=true
 $('#intro').textContent=three?(finePointer()?'右键拖动环绕，中键平移画布':'单指环绕，双指平移或缩放'):(finePointer()?'双击空白处输入文字，或从下方拖入卡片':'双击空白处添加文本，双指缩放画布')
 $('#welcome').hidden=b.items.some(visibleItem)||mode!=='select'
 selectionBar();refreshOrbit();controls();updateLayout();renderPorts()
}
function changeMode(m){
 if(gesture?.type==='box')cancelBox(gesture)
 if(m==='select'&&mode==='select'&&!panel&&!source&&!editor&&selected.size){
   stopOrbit();selected.clear();lastField=null;toolsState();highlight();return
 }
 endTyping();stopOrbit();if(m==='pen')b.hideMarks=false;mode=m;source='';wirePoint=null;$('#stroke').innerHTML='';selected.clear()
 closePanel();toolsState();highlight()
}
const litCards=new Set()
function highlight(keepPreview=false){
 renderPorts()
 if(!keepPreview)refreshOutlines()
 if(gesture?.type==='box'&&gesture.preview)return
 const next=selected.size<bulkLimit?new Set(selected):new Set()
 if(active)next.add(active)
 if(source)next.add(source)
 for(const id of litCards)if(!next.has(id))elements.get(id)?.classList.remove('chosen')
 litCards.clear()
 for(const id of next){elements.get(id)?.classList.add('chosen');litCards.add(id)}
}
function checkbox(done,attr){return `<button data-a="check" class="box ${done?'checked':''}" role="checkbox" aria-checked="${done}" aria-label="切换完成状态" ${attr}>${done?ic('check',15):''}</button>`}
function donut(m){
 const per=ratioStr(m.value)
 return `<div class="readout"><div class="ring"><svg viewBox="0 0 90 90"><circle cx="45" cy="45" r="38" fill="none" stroke="var(--track)" stroke-width="8"/><circle cx="45" cy="45" r="38" fill="none" stroke="${m.complete?'#23b18a':'var(--ink)'}" stroke-width="8" stroke-linecap="round" pathLength="100" stroke-dasharray="${m.value*100} 100" opacity="${m.value?1:0}"/></svg><b>${per}</b></div><div><strong>${m.complete?'目标已达成':m.parts.length?'还差 '+ratioStr(1-m.value):'待添加条件'}</strong><span>${m.parts.length?m.count+' / '+m.parts.length+' 项已满足'+(m.left?' · 剩 '+m.left+' 项':''):'设置达成目标的必要条件'}</span></div></div>`
}
const progress=m=>`<div class="bar"><i style="width:${100*m.value}%;${m.complete?'background:#16b68d':''}"></i></div>`
function renderCards(){
 syncConditions();syncInk()
 const memo=new Map()
 for(const [id,el] of elements)if(!here(id)){el.remove();clearSolid(id);elements.delete(id)}
 for(const n of b.items){
   let el=elements.get(n.id)
   if(!el){el=document.createElement('article');el.dataset.id=n.id;el.tabIndex=0;cards.append(el);elements.set(n.id,el)}
   el.className='card '+n.type+(n.size?' sized':'')+(n.type==='goal'&&metrics(b,n,memo).complete?' done':'')
   el.classList.toggle('imageNamed',n.type==='image'&&prefs().imageNames)
   styleCard(n,el)
   el.classList.toggle('penText',n.kind==='text');el.hidden=!visibleItem(n)
   const size=shownSize(n)
   el.style.width=size?size.w+'px':''
   el.style.height=n.autoText?'auto':size?size.h+'px':''
   el._faceTitle=surfaceTitle(n)
   el.ariaLabel=el._faceTitle+(el.dataset.side?' · 背面':'')
   if(editor?.n===n)continue
   el.classList.toggle('hasMemo',!!n.memo?.trim())
   el.classList.toggle('memoTiny',!!(n.size&&n.size.h<122))
   const html=cardBody(n,memo)+memoBadge(n)
   if(el._last!==html){
     let scroll=el.querySelector('.cardContent')?.scrollTop||0
     const folded=html.includes('class="textFold"')
     if(folded&&!el._folded)el._planeScroll=scroll
     if(!folded&&el._folded){scroll=el._planeScroll||0;delete el._planeScroll}
     el._folded=folded
     const prevX=el.querySelector('.dataScroll')?.scrollLeft,plotX=el.querySelector('.plot')?.scrollLeft
     el.innerHTML=html;el._last=html
     if(prevX&&el.querySelector('.dataScroll'))el.querySelector('.dataScroll').scrollLeft=prevX
     if(plotX&&el.querySelector('.plot'))el.querySelector('.plot').scrollLeft=plotX
     if(scroll&&el.querySelector('.cardContent'))el.querySelector('.cardContent').scrollTop=scroll
     const pic=el.querySelector('img');if(pic)pic.onload=pic.onerror=updateImage
   }
   // Do not rebuild a multi-megabyte data URL for an unrelated edit.
   if(n.type==='image'){
     const pic=el.querySelector('img.pic')
     if(pic&&pic._source!==n.data){pic._source=n.data;pic.src=n.data}
   }
 }
 if(migrateMarks()){renderCards();save();return}
 $('#welcome').hidden=b.items.some(visibleItem)||mode!=='select'
 highlight();layout()
}


function layerOf(n){return n.parent&&here(n.parent)?here(n.parent).z:n.z}
function depth(n){const layer=here(n.parent)||n;return b.view.three?(layer.z+(layer.shift||0))*b.view.gap:0}
function viewNow(){return b.view}
function cameraLens(v){
 // Prevent oversized cards crossing the camera plane. The rotation-invariant
 // radius keeps the same lens during orbit, for both faces, picking and rims.
 let radius=0
 if(v.three)for(const n of b.items){
   if(!visibleItem(n)||freeInk(n))continue
   const size=shownSize(n)
   if(size)radius=Math.max(radius,Math.hypot(size.w,size.h)/2)
 }
 return radius*2.35
}
function cameraForView(){
 const v=viewNow()
 return camera(v,stage.clientWidth,stage.clientHeight,false,cameraLens(v)*v.s)
}
let lastGrid='',pendingLayout=0
function requestLayout(){
 if(!pendingLayout)pendingLayout=requestAnimationFrame(()=>{pendingLayout=0;layout()})
}
function drawGrid(cam,width,height){
 const v=viewNow(),low=v.three&&prefs().performance3D&&cameraMoving()
 const d=low?1:Math.min(2,devicePixelRatio||1)
 const stamp=[width,height,d,low,v.grid,v.three,v.s,v.x,v.y,v.cz,v.yaw,v.pitch,cam.focal,paper().dot].join('|')
 if(stamp===lastGrid)return
 lastGrid=stamp
 const ctx=grid.getContext('2d')
 if(grid.width!==Math.round(width*d)||grid.height!==Math.round(height*d)){grid.width=Math.round(width*d);grid.height=Math.round(height*d)}
 if(v.three||!v.grid)grid.style.backgroundImage=''
 if(v.three||grid._spatial){ctx.setTransform(d,0,0,d,0,0);ctx.clearRect(0,0,width,height)}
 grid._spatial=!!v.three
 if(!v.grid)return
 const step=gridPitch(v.s)
 const sx=Math.round(v.x/step)*step,sy=Math.round(v.y/step)*step
 if(!v.three){
   const px=step*v.s
   grid.style.backgroundImage='radial-gradient(circle,'+paper().dot+' .85px,transparent 1.2px)'
   grid.style.backgroundSize=px+'px '+px+'px'
   grid.style.backgroundPosition=(width/2+(sx-v.x)*v.s-px/2)+'px '+(height/2+(sy-v.y)*v.s-px/2)+'px'
   return
 }
 grid3d(cam,width,height,ctx,step)
}
function layout(){
 if(zoomBurst)stopWheel(false)
 if(pendingLayout){cancelAnimationFrame(pendingLayout);pendingLayout=0}
 if(!b||preparingFlight)return
 syncViewEffects()
 layoutIndex=new Map()
 for(const n of b.items)layoutIndex.set(n.id,n)
 try{paintScene()}finally{layoutIndex=null}
 if(memoStrip)queueMemoPosition()
}
function paintScene(job=null){
 if(!job){syncInk();followEdge(gesture)}
 const v=viewNow(),cam=cameraNow=job?burstCamera(v,job):cameraForView()
 const width=cam.cx*2,height=cam.cy*2
 drawGrid(cam,width,height)
 const percent=$('#percent'),label=v.s<.01?'<1%':Math.round(v.s*100)+'%'
 if(percent.textContent!==label)percent.textContent=label
 if(v.three){
   if(!job)drawSphere()
   const welcome=$('#welcome')
   if(!welcome.hidden){
     welcome.style.setProperty('--ax',Math.sin(v.pitch)*32+'deg')
     welcome.style.setProperty('--ay',Math.sin(v.yaw)*47+'deg')
   }
 }
 positions.clear()
 const batch=job?job.items:[]
 if(job){
   for(const row of batch){
     const {point:p,face}=cardPose(row.n,cam,row.z)
     row.p=p;row.face=face;presentFace(row.n,row.el,p)
   }
 }else{
   for(const [i,n] of b.items.entries()){
     const el=elements.get(n.id)
     if(!el)continue
     const hidden=!visibleItem(n)
     if(el.hidden!==hidden)el.hidden=hidden
     if(hidden){resetLargeFace(el);paintSolid(n,el,cam,null,0);continue}
     const {point:p,face}=cardPose(n,cam,depth(n))
     presentFace(n,el,p)
     batch.push({i,n,el,p,face})
   }
   // Finish all geometry reads before mutating transforms or SVG paths.
   for(const row of batch){row.w=row.el.offsetWidth;row.h=row.el.offsetHeight}
 }
 for(const row of batch){
   if(row.n.type==='image'&&v.three&&!row.picture)measurePicture(row)
 }
 for(const row of batch){
   const {i,n,el,p,face,w,h}=row
   if(!el._folded)el._planeHeight=h
   const solid=solidBounds(n,cam,face,p,w,h)
   positions.set(n.id,solid)
   const pts=solid.corners
   const outside=pts.length>0&&(pts.every(q=>q.x< -96)||pts.every(q=>q.x>width+96)||
      pts.every(q=>q.y< -96)||pts.every(q=>q.y>height+96))
   const culled=outside||p.d>=cam.focal*.9
   el.style.visibility=p.edge||culled?'hidden':'visible'
   if(culled){
     resetLargeFace(el)
     paintSolid(n,el,face,null,0)
     if(!v.three)el.style.transform='none'
     continue
   }
   const order=flatCard(n)?3000000+2*i:n.type==='group'?2:320000+Math.round(clamp(v.three?solid.d*4:0,-80000,80000))*2+2*i
   el.style.zIndex=String(order)
   const interior=limitSurface(row,v)
   paintSolid(n,el,face,interior?null:p,order,w,h)
   el.style.left=cam.cx+'px';el.style.top=cam.cy+'px'
   el.style.transform=faceTransform(row,v,batch.length>=48)
 }
 renderLines(cam);refreshOutlines();renderPorts()
}
function focusOn(n,scale){
 const v=b.view
 if(scale)v.s=scale
 v.x=n.x;v.y=n.y;v.cz=depth(n)
 layout();save()
}
function render(){
 b.view.gap=val(b.view.gap,12,360,165)
 setBoardName();renderPanel();renderCards();toolsState()
}
function closePanel(reproject=true){
 const clearLine=panel==='line'
 lineKey='';panel='';active='';lastField=null
 hidePanelWindow()
 highlight()
 if(reproject)layout()
 else if(clearLine)renderLines(cameraNow)
}
function openPanel(which,id='',focus='',center=false){
 const before=panelBounds()
 endTyping();stopOrbit();endSheet();cancelHold();resetFloat()
 if(which!=='line')lineKey=''
 mode='select';source='';selected.clear();panel=which;active=id;lastField=null
 if(which==='overview')filter='all'
 renderPanel(false,before,true);toolsState();highlight();layout()
 if(focus)focusField(focus)
}
function focusField(selector){
 const el=drawer.querySelector(selector)
 if(el){el.focus({preventScroll:true});el.scrollIntoView({block:'nearest'})}
}
const field=(name,text,type='text')=>`<label class="field"><span>${text}</span><input data-field="${name}" type="${type}" value="${esc(current()[name])}" autocomplete="off"></label>`

const options=(pairs,value)=>pairs.map(([k,label])=>`<option value="${esc(k)}" ${value===k?'selected':''}>${esc(label)}</option>`).join('')
function relatedChoices(n,i){
 return b.items.filter(t=>['list','goal'].includes(t.type)&&(!t.conditionOf||n.rows[i].cardId===t.id)&&!depends(b,t,n.id)&&!n.rows.some((r,j)=>j!==i&&r.kind==='ref'&&r.ref===t.id)).map(t=>[t.id,names[t.type]+' · '+titleOf(t)])
}
function goalRow(n,p,i){
 const r=p.r,ref=r.kind==='ref',number=r.kind==='number'
 const input=(key,label,attrs='')=>`<input data-row="${i}" data-key="${key}" aria-label="${label}" value="${esc(r[key])}" ${attrs}>`
 const numeric='type="number" inputmode="decimal" min="0" max="1000000000000" step="any"'
 const linked=ref?relatedChoices(n,i):[]
 return `<div class="rowbox"><div class="line">${ref?`<select data-row="${i}" data-key="ref" aria-label="关联清单或子目标">${options([['','选择清单或子目标'],...linked],r.ref)}</select>`:(number?ic('target',18):checkbox(r.done,`data-index="${i}"`))+input('label','必要条件','class="clean" placeholder="输入必要条件"')}${btn('removeRow','close','移除条件','iconbtn',`data-index="${i}"`)}</div>
 ${number?`<div class="qty"><label>当前值${input('now','当前值',numeric)}</label><label>目标值${input('total','目标值',numeric)}</label><label>单位${input('unit','单位','maxlength="12"')}</label></div>`:''}
 <div class="line meta"><select data-row="${i}" data-key="kind" aria-label="条件类型">${options([['check','勾选'],['number','数值'],['ref','关联']],r.kind)}</select><label class="line">权重${input('weight','权重','type="number" inputmode="numeric" min="1" max="100"')}</label><span class="badge" id="gap${i}">${esc(gapLabel(p))}</span></div>
 ${ref?`<div class="spread" style="margin-top:8px">${p.ref?action('follow','link','打开关联','textbtn',`data-id="${r.ref}"`):!linked.length?'<span class="tiny">暂无可关联的清单或子目标</span>':''}${action('child','plus','新建子目标','textbtn',`data-index="${i}"`)}</div>`:''}${conditionEditorButtons(n,i)}</div>`
}
function summary(n,m){
 return `<div class="miniSummary">${progress(m)}<span>${m.count} / ${m.parts.length} 已完成</span><b>${ratioStr(m.value)}</b></div>`
}
function conditionHTML(n){
 const m=metrics(b,n),goal=n.type==='goal'
 return `<div id="summary">${summary(n,m)}</div><div class="spread block"><h3>${goal?'必要条件':'清单项'}</h3>${action('batch','list','批量添加','textbtn')}</div>

 ${m.parts.map((p,i)=>goal?goalRow(n,p,i):`<div class="line todoEdit">${checkbox(p.complete,`data-index="${i}"`)}<input class="clean" data-row="${i}" data-key="label" aria-label="清单项" value="${esc(p.r.label)}" placeholder="输入清单项">${btn('removeRow','close','移除清单项','iconbtn',`data-index="${i}"`)}${conditionEditorButtons(n,i)}</div>`).join('')}
 ${action('addRow','plus',goal?'添加必要条件':'添加清单项','addrow')}
 ${goal?action('addRef','link','关联清单或子目标','textbtn full block'):action('asGoal','target','用清单创建目标','textbtn full block')}`
}
function editHTML(n){
 const placeholder=n.type==='goal'?'输入想达成的目标':'清单名称'
 return `<input class="titlefield" data-field="title" aria-label="${names[n.type]}名称" maxlength="180" placeholder="${placeholder}" value="${esc(n.title)}">`+conditionHTML(n)
}
function linkPreview(n){const url=urlOf(n.url);return url?`<a class="textbtn line" style="font-size:.875rem;margin-top:7px" href="${esc(url)}" rel="noopener noreferrer">${ic('link',16)}打开链接</a>`:n.url?'<p class="tiny">请输入有效的网页地址</p>':''}
function goalEntries(){
 const memo=new Map(),goals=b.items.filter(n=>n.type==='goal'),count=goals.filter(n=>metrics(b,n,memo).complete).length
 const subset=goals.filter(n=>filter==='all'||metrics(b,n,memo).complete===(filter==='done'))
 return `<div class="spread"><h3>已达成 ${count} / ${goals.length}</h3>${action('goal','plus','新建目标','primary')}</div>
 <div class="tabs">${[['all','全部'],['open','未达成'],['done','已达成']].map(([id,label])=>action('filter','',label,id===filter?'active':'',`data-filter="${id}"`)).join('')}</div>
 ${subset.map(n=>{
   const m=metrics(b,n,memo)
   return `<button class="entry" data-a="follow" data-id="${n.id}"><div class="spread"><h3 class="ellipsis">${esc(titleOf(n))}</h3><b style="color:${m.complete?'var(--positive)':'var(--accent)'}">${ratioStr(m.value)}</b></div>${progress(m)}
   <div class="spread tiny"><span>${m.count} / ${m.parts.length} 项已满足</span><b>${m.complete?'目标已达成':!m.parts.length?'待添加条件':'还差 '+ratioStr(1-m.value)}</b></div>
   ${m.parts.filter(p=>!p.complete).map(p=>`<div class="task">${ic(p.r.kind==='ref'?'link':'target',15)}<span class="ellipsis">${esc(p.label)}</span><span class="badge">${esc(gapLabel(p))}</span></div>`).join('')}</button>`
 }).join('')||`<div class="panelEmpty">${ic('target',42)}${goals.length?'没有符合条件的目标':'还没有目标'}</div>`}`
}
function results(query=''){
 const term=query.toLowerCase().trim()
 const found=b.items.filter(n=>!n.conditionOf&&[titleOf(n),n.text,n.memo||'',n.url,...(n.cells?.flat()||[]),...n.rows.map(r=>r.label)].some(v=>v.toLowerCase().includes(term)))
 return found.map(n=>action('follow',n.type,`<span class="ellipsis">${esc(titleOf(n))}</span>`,'entry line',`data-id="${n.id}"`)).join('')||'<p class="sub block">没有匹配的内容</p>'
}
function renderPanel(keepScroll=false,before=panelBounds(),opening=false){
 if(panel)stopPanelMotion()
 paintPanel(keepScroll)
 if(!panel||drawer.hidden)return
 if(opening||!before||panel==='preferences')placeFloat()
 animatePanelWindow(before)
}
function paintPanel(keepScroll){
 const n=current(),scroll=keepScroll?$('#panelBody')?.scrollTop:0
 if(!panel||panel==='edit'&&!n){closePanel();return}
 drawer.hidden=false;document.body.classList.add('panel')
 document.body.classList.toggle('detailSheet',panel==='edit')
 document.body.classList.toggle('lineSheet',panel==='line')
 if(panel==='line'){paintLinePanel();return}
 if(panel==='preferences'){
   paintPrefs()
   if(scroll)$('#panelBody').scrollTop=scroll
   return
 }
 const edit=panel==='edit',search=panel==='search'
 drawer.innerHTML=`<div class="spread" id="panelHead"><div class="line">${ic(edit?n.type:search?'search':'target')}<h2>${edit?(n.type==='goal'?'编辑条件':'编辑清单'):search?'搜索画布':'目标总览'}</h2></div><div class="line">${edit?action('close','','完成','textbtn finishEdit'):btn('close','close','关闭')}</div></div>
 <div id="panelBody">${edit?editHTML(n):search?'<input id="query" type="search" aria-label="搜索" placeholder="搜索标题、正文、备注或条件"><div id="results">'+results()+'</div>':goalEntries()}</div>
`
 if(scroll)$('#panelBody').scrollTop=scroll
}


function changeInput(el,finish=false){
 if(handleSettingInput(el,finish))return
 if(el.dataset.pref==='cardLimit'&&!finish){$('#pref-cardLimit').textContent=el.value+' px';return}
 if(el.dataset.pref==='textLimit3D'&&!finish){$('#pref-textLimit3D').textContent=el.value+' 字';return}
 if(el.dataset.pref){setPref(el.dataset.pref,el.value,true);return}
 if(el.id==='lineColor'){setLine('color',el.value,el);return}
 if(el.id==='lineHex'){
   const value='#'+el.value.trim().replace(/^#/,'')
   if(safeColor(value))setLine('color',value,el)
   if(finish&&selectedLine())el.value=styleOf(selectedLine()).color.slice(1)
   return
 }
 if(el.id==='lineWidth'){setLine('width',+el.value,el);return}
 if(el.id==='query'){$('#results').innerHTML=results(el.value);return}
 if(!drawer.contains(el)||!current())return
 const n=current(),d=el.dataset,v=el.value
 if(!d.field&&!d.key)return
 remember(el)
 if(d.field){
   const k=d.field
   if(k==='z'){n.z=+v;n.shift=0;$('#zLabel').textContent=v}
   else if(k==='w'||k==='h'){n[k]=val(v,160,10000,410);if(finish)el.value=n[k]}
   else n[k]=v
   if(k==='url')$('#urlLink').innerHTML=linkPreview(n)
 }else{
   const r=n.rows[+d.row],k=d.key
   if((k==='kind'||k==='ref')&&r[k]!==v)releaseRow(n,r)
   if(['weight','total','now'].includes(k)){
     r[k]=k==='weight'?Math.round(val(v,1,100,1)):Math.round(num(v)*1e6)/1e6
     if(finish)el.value=r[k]
   }else if(k==='kind'){
     const old=r.kind
     if(v==='number'&&old==='check')r.now=r.done?r.total:0
     if(v==='check')r.done=old==='number'&&r.total>0&&r.now>=r.total
     r.kind=v
     if(v!=='ref')r.ref=''
   }else r[k]=v
   if(k==='kind'||k==='ref'){refreshEdit();return}
   const m=metrics(b,n)
   $('#summary').innerHTML=summary(n,m)
   if($('#gap'+d.row))$('#gap'+d.row).textContent=gapLabel(m.parts[d.row])
 }
 renderCards();save()
}
document.addEventListener('input',e=>{if(e.target.tagName!=='SELECT')changeInput(e.target)})
document.addEventListener('change',e=>{if(e.target.id==='lineHex'||e.target.tagName==='SELECT'||e.target.dataset.pref==='textLimit3D'||e.target.dataset.pref==='cardLimit'||e.target.type==='number'||e.target.dataset?.hex||e.target.dataset?.meter)changeInput(e.target,true)})
drawer.addEventListener('focusout',e=>{if(e.target===lastField)lastField=null})
function addRow(kind='check',labels=['']){
 const n=current();if(!n)return
 const i=n.rows.length
 remember();n.rows.push(...labels.map(t=>row(kind,t)))
 refreshEdit(`[data-row="${i}"][data-key="${kind==='ref'?'ref':'label'}"]`)
}
function newPoint(z=0,loc){
 const v=b.view,cam=cameraForView()
 if(loc)return cam.unproject(loc.x,loc.y,v.three?z*v.gap:0)
 const at=cam.atDepth(cam.cx,cam.cy-20)
 if(!b.items.length)return at
 for(let i=0;i<20;i++){
   const checks=[[i,0],[-i,0],[0,i],[0,-i]]
   for(let j=-i;j<=i;j++)checks.push([j,i],[j,-i],[i,j],[-i,j])
   for(const [k,j] of checks){
     const p={x:at.x+k*338,y:at.y+j*312}
     if(!b.items.some(n=>visibleItem(n)&&n.type!=='group'&&Math.abs(n.x-p.x)<310&&Math.abs(n.y-p.y)<273))return p
   }
 }
 return at
}
function attachToGroup(n,groups){
 if(n.type==='group'||n.box||n.inkOwner)return
 n.parent=(groups||b.items.slice().reverse()).find(g=>g.type==='group'&&Math.abs(n.x-g.x)<shownSize(g).w/2&&Math.abs(n.y-g.y)<shownSize(g).h/2)?.id||null
}
function spawn(type,loc,extras={}){
 const z=type==='group'?0:[0,1,-1,2,-2][b.items.length%5]
 const p=newPoint(z,loc)
 const n={...make(type,p.x,p.y),z,...extras}
 if(type==='group'){
   n.color=1
   const children=b.items.filter(t=>selected.has(t.id)&&t.type!=='group'&&!t.inkOwner)
   if(children.length){
     const xs=children.flatMap(t=>[t.x-elements.get(t.id).offsetWidth/2,t.x+elements.get(t.id).offsetWidth/2])
     const ys=children.flatMap(t=>[t.y-elements.get(t.id).offsetHeight/2,t.y+elements.get(t.id).offsetHeight/2])
     n.w=Math.max(...xs)-Math.min(...xs)+72;n.h=Math.max(...ys)-Math.min(...ys)+72
     n.x=(Math.max(...xs)+Math.min(...xs))/2;n.y=(Math.max(...ys)+Math.min(...ys))/2
     for(const child of children)child.parent=n.id
   }else for(const t of b.items)if(t.type!=='group'&&!t.parent&&!t.box&&!t.inkOwner&&Math.abs(t.x-p.x)<n.w/2&&Math.abs(t.y-p.y)<n.h/2)t.parent=n.id
 }else attachToGroup(n)
 b.items.push(n);return n
}
function add(type,loc,extras){
 if(type==='image'||type==='file'){
   requestPicture=type==='image';pendingPos=loc;$('#upload').accept=type==='image'?'image/*':'';$('#upload').click();return
 }
 endTyping();remember();const n=spawn(type,loc,extras)
 changeMode('select');renderCards();if(snapCard(n))layout();revealNew(n);pickCard(n);save()
 if(!extras)animateEntry(n)
}
function readFile(f){
 return new Promise((resolve,reject)=>{
   const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=reject;reader.readAsDataURL(f)
 })
}
async function addFiles(files,loc){
 if(fileRead||!files.length)return
 const board=b,destination=here(pendingBox);pendingBox=null;fileRead=true
 const picturesOnly=$('#upload').accept==='image/*'&&requestPicture
 requestPicture=false
 try{
   let batch=[]
   for(const f of files){
     if(f.size>20*1024*1024){toast('单个文件不能超过 20 MB');continue}
     const mime=await detectPicture(f)
     const isPic=!!mime
     if(!isPic&&picturesOnly){toast('图片格式不支持，请选择 PNG、JPG、WebP、GIF、BMP 或 AVIF');continue}
     let data=await readFile(f)
     if(isPic){
       data=data.replace(/^data:[^,]*,/,'data:'+mime+';base64,')
       const check=new Image();check.src=data
       try{await check.decode()}catch{toast('无法解码图片，请检查图片格式');continue}
     }
     if(!isPic)data=data.replace(/^data:[^,]*,/,'data:application/octet-stream;base64,')
     batch.push({type:isPic?'image':'file',filename:f.name,title:f.name,data})
   }
   if(!batch.length||b!==board)return
   remember()
   const made=batch.map((t,i)=>spawn(t.type,loc?{x:loc.x+(i%3)*312*b.view.s,y:loc.y+Math.floor(i/3)*450*b.view.s}:null,t))
   if(destination&&here(destination.id)){rememberBox(made,destination);return}
   changeMode('select');renderCards();save()
   if(prefs().snap){for(const n of made)snapCard(n);layout();save()}
   if(made.length>1)fit()
   else{revealNew(made[0]);pickCard(made[0])}
   if(made.every(n=>n.type==='image'))toast('已导入 '+made.length+' 张图片')
 }catch{toast('文件读取失败')}finally{fileRead=false}
}
$('#upload').onchange=e=>{addFiles([...e.target.files],pendingPos);e.target.value='';pendingPos=null}
function selectedItems(withChildren=false){
 const ids=active?new Set([active]):selected
 if(!withChildren)return b.items.filter(n=>ids.has(n.id)||n.inkOwner&&ids.has(n.inkOwner))
 const expanded=new Set(ids)
 for(let i=0;i<3;i++)for(const n of b.items)if(expanded.has(n.parent)||expanded.has(n.box)||expanded.has(n.conditionOf)||n.inkOwner&&expanded.has(n.inkOwner))expanded.add(n.id)
 return b.items.filter(n=>expanded.has(n.id))
}
function removeSelected(){
 const list=selectedItems(),ids=new Set(list.map(n=>n.id))
 if(!list.length)return
 const hasRefs=b.items.some(n=>!ids.has(n.id)&&n.rows.some(r=>r.kind==='ref'&&ids.has(r.ref)))
 const go=()=>{
   remember()
   for(const n of list){
     for(const r of n.rows)releaseRow(n,r)
     unbindProgress(n.id)
   }
   b.items=b.items.filter(n=>!ids.has(n.id))
   for(const n of b.items){
     if(ids.has(n.lastInkOwner))delete n.lastInkOwner
     if(ids.has(n.parent))n.parent=null
     if(ids.has(n.box))n.box=null
     for(const r of n.rows)if(ids.has(r.cardId))delete r.cardId
     for(const r of n.rows)if(ids.has(r.ref)){
       r.label=titleOf(list.find(t=>t.id===r.ref));r.kind='check';r.done=false;r.ref=''
     }
   }
   b.marks=(b.marks||[]).filter(m=>!ids.has(m.owner))
   b.edges=b.edges.filter(e=>!ids.has(e.a)&&!ids.has(e.b))
   changeMode('select');render();save()
   toast('已删除，可撤销')
 }
 if(hasRefs)confirmAction('删除关联内容','引用这些卡片的条件将变为未完成的勾选项，仍计入目标进度。',go)
 else go()
}
function duplicate(){
 const list=selectedItems(true)
 if(!list.length)return
 remember()
 const copies=cloneBoard({items:list,marks:(b.marks||[]).filter(m=>m.owner&&list.some(n=>n.id===m.owner)),edges:b.edges.filter(e=>list.some(t=>t.id===e.a)&&list.some(t=>t.id===e.b))})
 copies.items.forEach((n,i)=>{
   n.x+=48;n.y+=48
   if(!n.parent)n.parent=list[i].parent
   if(n.chartLinks)n.chartLinks=n.chartLinks.map((id,j)=>id||list[i].chartLinks[j]||'')
   n.rows.forEach((r,j)=>{if(r.kind==='ref'&&!r.ref)r.ref=list[i].rows[j].ref})
 })
 b.marks=[...(b.marks||[]),...copies.marks];b.items.push(...copies.items);b.edges.push(...copies.edges);changeMode('select');renderCards()
 const shown=copies.items.filter(n=>visibleItem(n)&&!n.inkOwner)
 if(shown.length===1)pickCard(shown[0])
 else{selected=new Set(shown.map(n=>n.id));toolsState();highlight()}
 save()
}
// Arrange visible units in canvas space. A group and its members move by
// the same delta. Contained items stay in their module or goal.
function arrange(onlySelection=false){
 const ids=onlySelection?new Set(selected):null
 const shown=b.items.filter(visibleItem)
 const roots=new Map()
 const unitOf=n=>{const host=inkHost(n)||n;return host.parent||host.id}
 if(ids)for(const n of shown)if(ids.has(n.id))ids.add(unitOf(n))
 for(const n of shown){
   if(n.parent||n.inkOwner||ids&&!ids.has(n.id))continue
   roots.set(n.id,{n,items:[],left:Infinity,top:Infinity,right:-Infinity,bottom:-Infinity})
 }
 function include(unit,n){
   const el=elements.get(n.id)
   // On a board opened directly in 3D, reserve room for auto-height text in 2D.
   const reserved=el._folded&&!n.size&&n.type!=='pen'&&n.type!=='group'?(el._planeHeight||550):0
   const w=el.offsetWidth,h=Math.max(el.offsetHeight,reserved)
   unit.items.push(n)
   unit.left=Math.min(unit.left,n.x-w/2)
   unit.top=Math.min(unit.top,n.y-h/2-(n.type==='group'?44:0))
   unit.right=Math.max(unit.right,n.x+w/2)
   unit.bottom=Math.max(unit.bottom,n.y+h/2)
 }
 for(const n of shown){
   const unit=roots.get(unitOf(n))
   if(unit)include(unit,n)
 }
 // Freehand marks drawn on a card should travel with that card. Do not
 // change any stored ownership or move unselected marks in a local tidy.
 if(!ids)for(const [id,unit] of roots){
   const p=unit.n
   if(p.type!=='pen'||p.kind==='text'||p.inkOwner!==undefined)continue
   let host=null,layer=-Infinity
   for(const n of shown){
     if(n.type==='pen'||n.type==='group')continue
     const el=elements.get(n.id)
     if(Math.abs(p.x-n.x)>el.offsetWidth/2||Math.abs(p.y-n.y)>el.offsetHeight/2)continue
     const z=+el.style.zIndex
     if(z>=layer){host=roots.get(unitOf(n));layer=z}
   }
   if(host){include(host,p);roots.delete(id)}
 }
 const units=[...roots.values()]
 if(units.length<2){toast(onlySelection?'请先选中至少两张独立卡片':'至少需要两张独立卡片');return}
 const bounds=units.reduce((r,u)=>({
   x0:Math.min(r.x0,u.left),y0:Math.min(r.y0,u.top),
   x1:Math.max(r.x1,u.right),y1:Math.max(r.y1,u.bottom)
 }),{x0:Infinity,y0:Infinity,x1:-Infinity,y1:-Infinity})
 const aspect=stage.clientWidth/Math.max(1,stage.clientHeight)
 const gap=48
 // Choose the grid that uses the viewport best, allowing unequal sizes.
 const ideal=Math.sqrt(units.length*aspect)
 const options=new Set([1,units.length])
 for(let i=-3;i<=3;i++)options.add(clamp(Math.round(ideal)+i,1,units.length))
 let grid=null
 for(const count of options){
   const cols=Array(count).fill(0),rows=Array(Math.ceil(units.length/count)).fill(0)
   units.forEach((u,i)=>{
     cols[i%count]=Math.max(cols[i%count],u.right-u.left)
     rows[Math.floor(i/count)]=Math.max(rows[Math.floor(i/count)],u.bottom-u.top)
   })
   const span=line=>line.reduce((a,x)=>a+x+gap,-gap)
   const w=span(cols),h=span(rows),score=Math.max(w/aspect,h)+.04*(w/aspect+h)
   if(!grid||score<grid.score)grid={count,cols,rows,w,h,score}
 }
 const startX=(bounds.x0+bounds.x1-grid.w)/2,startY=(bounds.y0+bounds.y1-grid.h)/2
 let x=startX,y=startY
 const moves=[]
 units.forEach((u,i)=>{
   const col=i%grid.count,row=Math.floor(i/grid.count)
   if(!col&&i){x=startX;y+=grid.rows[row-1]+gap}
   const dx=Math.round(x-u.left),dy=Math.round(y-u.top)
   if(dx||dy)moves.push({unit:u,dx,dy})
   x+=grid.cols[col]+gap
 })
 if(!moves.length){toast('卡片已对齐');return}
 stopOrbit();endTyping();remember()
 undoStack[undoStack.length-1].frame=canvasFrame()
 for(const {unit,dx,dy} of moves)for(const n of unit.items){
   n.x=bound(n.x+dx);n.y=bound(n.y+dy)
 }
 if(!onlySelection){changeMode('select');fit()}
 else{layout();save()}
 toast(onlySelection?'已整理所选，可撤销':'已整理画布，可撤销')
}
function startFromList(n){
 remember()
 const g=spawn('goal',null,{title:n.title,rows:n.rows.map(r=>({...r}))})
 if(!g.rows.length)g.rows.push({...row('ref'),ref:n.id})
 renderCards();revealNew(g);pickCard(g);editHere(g,'title');save()
}
function showHelp(){
 showModal('操作指南',`<p><b>画布操作</b><br>左键拖空白处框选，中键拖动整个视图，滚轮缩放。手机单指平移，长按空白处松开打开菜单，长按后拖动框选，双指平移和缩放。右键点击画布可一键整理，多选后右键点击所选卡片只整理所选内容。双击空白处添加无标题文本，可从卡片菜单转为待办或进度条。</p><p><b>编辑卡片</b><br>单击选中，再点文字输入。拖动标题左侧的手柄移动卡片，拖动右下角调整尺寸。在「设置 → 画布」可开关分档缩放、设置每档像素和卡片单边上限。移动卡片保持视图不变，点适应画布可看全。缩小画布至所有卡片都能看全时停止。长按卡片或右键可添加备注。选中卡片后将右上角圆点拖到另一张卡片即可连线。单选时才显示圆点。点圆点或线条可管理关系线，独立设置颜色、箭头和线型。点备注摘要在卡片旁阅读或编辑。保存或点外部保留输入，取消则放弃修改。点图片按钮导入，也可拖放或粘贴。</p><p><b>自由批注</b><br>可用画笔、荧光笔、文字或形状。在卡片上起笔的批注会贴合卡面并跟随转动，仍可单独拖动。显示背面时，批注只在落笔的那一面显示。长按或右击批注，取消跟随后可以重新跟随原卡片，也可选择跟随另一张卡片。橡皮擦可移除单条批注。</p><p><b>目标与条件</b><br>目标进度由必要条件计算。拖动条件或待办项的手柄排序，点取出按钮将条件放回画布。独立进度条可拖动。点「编辑条件」修改条件类型、数值和权重，关联清单或子目标。所有必要条件满足后才达成目标。</p><p><b>3D 空间</b><br>右键拖动、按住 Alt 键左拖或单指拖动空白处可 360° 环绕。拖动三维球转动视角，点击坐标轴对齐视线。点击球下方的播放键自动环绕，再点暂停。转到背后可查看卡片背面，选中背面再点一次即可转回正面。在「设置 → 外观」可调整动画速率、关闭 3D 液态玻璃或打开 3D 性能模式。在「设置 → 画布」可开关背面或更改长文本阈值。选中折叠的长文本后，再点字数可在 2D 中查看全文。</p><p><b>插入与收纳</b><br>从插入菜单创建表格。选中后点击单元格即可输入。在收纳模块内可逐项展开，点取出按钮放回画布。</p><p><b>布局与字体</b><br>「外观」可单独控制玻璃效果是否应用到卡片。在「设置 → 布局 → 自定义界面」可移动组件、调整各按钮大小和排列方向，横屏、竖屏分别保存。「字体」可导入本地字体和更改默认字色，长按或右键打开「样式与层级」，可调整单张卡片。触屏任务栏默认点两次执行，可在「布局」中关闭防误触。</p><p><b>存储</b><br>内容保存在本机，请定期导出备份。</p>`,null,'知道了')
}

function doAction(act,el,loc){
 if(!ready)return
 const n=current(),d=el?.dataset||{},i=Number(d.index),v=b.view
 if(appearanceAction(act,d)||handleAction(act,d,el))return
 if(act==='cancel'){modal.close();return}
 if(['plain','goal','note','image','list','link','group','file','table','module','progress'].includes(act))return add(act,loc)
 if(['pen','connect'].includes(act))return changeMode(mode===act?'select':act)
 switch(act){
   case 'boards':boardsMenu(el);break

   case 'switchBoard':if(d.board!==b.id)activate(data.boards.find(o=>o.id===d.board));break
   case 'newboard':promptName('新建画布','',title=>{const t=fresh(title);data.boards.push(t);activate(t)});break
   case 'rename':promptName('重命名画布',b.title,title=>{remember();b.title=title;setBoardName();save()});break
   case 'dupboard':{let t=cloneBoard(b);t.title+=' 副本';data.boards.push(t);activate(t);break}
   case 'delboard':confirmAction('删除当前画布','这张画布和里面的所有内容将被永久删除，无法撤销。',()=>{data.boards=data.boards.filter(o=>o!==b);if(!data.boards.length)data.boards.push(fresh());activate(data.boards[0])});break
   case 'export':exportData();break
   case 'import':$('#restore').click();break
   case 'storage':showModal('存储状态',`<p>${stored?'内容已自动保存在本机。':'本机无法保存最新内容。'}清除应用数据会移除本机内容。请定期导出备份，换设备后可导入。</p>`,exportData,'导出备份');break
   case 'help':showHelp();break
   case 'arrange':arrange(d.scope==='selection');break

   case 'undo':historyStep();break
   case 'redo':historyStep(false);break
   case 'out':zoomTo(v.s/1.2);break
   case 'in':zoomTo(v.s*1.2);break
   case 'resetzoom':zoomTo(1);break
   case 'fit':fit();break
   case 'byDepth':changeMode('select');depthLayout();break
   case 'stop':changeMode('select');break
   case 'close':closePanel();toolsState();break
   case 'overview':case 'search':if(panel===act){closePanel();toolsState()}else openPanel(act,'',act==='search'?'#query':'');break
   case 'filter':filter=d.filter;renderPanel();break
   case 'locate':if(n){closePanel();toolsState();focusOn(n,1)}break
   case 'follow':focusResult(d.id);break
   case 'check':{
     const item=d.id?here(d.id):n
     if(!item?.rows[i])break
     remember();item.rows[i].done=!item.rows[i].done
     renderCards();if(panel!=='search')renderPanel(true);save();break
   }
   case 'addRow':addRow();break
   case 'addRef':addRow('ref');break
   case 'batch':showModal(n.type==='goal'?'批量添加必要条件':'批量添加清单项','<textarea rows="7" placeholder="每行输入一项" required aria-label="每行一项"></textarea>',val=>{const labels=val.split(/\r?\n/).map(s=>s.trim()).filter(Boolean);if(!labels.length)return false;addRow('check',labels)},'添加');break
   case 'removeRow':remember();releaseRow(n,n.rows[i]);n.rows.splice(i,1);refreshEdit();break
   case 'child':{
     remember();releaseRow(n,n.rows[i]);const sub=spawn('goal',null,{title:n.rows[i].label,z:clamp(n.z-1,-5,5)})
     n.rows[i].ref=sub.id;renderCards();pickCard(sub);revealNew(sub);editHere(sub,'title');save();break
   }
   case 'asGoal':startFromList(n);break

   case 'ungroup':remember();n.parent=null;refreshEdit();break
   case 'delete':removeSelected();break
   case 'duplicate':duplicate();break
   case 'download':{const f=here(d.id);download(f.data,f.filename);break}
   case 'viewImage':showModal('图片',`<img class="fullimage" src="${n.data}" alt="">`,null,'关闭');break
 }
}
let clickedMenu='',blockClick=false
document.addEventListener('click',e=>{
 if(e.target.closest('[contenteditable],#markText'))return
 if(blockClick||eatRelease){blockClick=false;eatRelease=false;return}
 const el=e.target.closest('[data-a]')
 const act=el?.dataset.a,hide=!menu.hidden&&clickedMenu===act
 menu.hidden=true;clickedMenu='';menuCard=''
 if(!act||hide)return
 if(act==='boards'||act==='more')clickedMenu=act
 doAction(act,el)
})


function localPoint(e){
 const rect=stage.getBoundingClientRect()
 return {x:e.clientX-rect.left,y:e.clientY-rect.top}
}
function distance(p,q){return Math.hypot(p.x-q.x,p.y-q.y)}
function pinching(){
 const [p,q]=[...pointers.values()]
 return {x:(p.x+q.x)/2,y:(p.y+q.y)/2,d:Math.max(1,distance(p,q))}
}
function pauseClick(){blockClick=true;setTimeout(()=>blockClick=false,50)}
toolbar.addEventListener('pointerdown',e=>{
 const el=e.target.closest('button')
 if(e.button!==0||e.isPrimary===false||ghost||customLayout||!el||!['plain','note','list','link','goal','group','image','module','progress','table'].includes(el.dataset.a))return
 el.setPointerCapture(e.pointerId)
 ghost={el,start:localPoint(e),action:el.dataset.a,id:e.pointerId}
})
toolbar.addEventListener('pointermove',e=>{
 if(!ghost||ghost.id!==e.pointerId)return
 if(!ghost.ui&&distance(localPoint(e),ghost.start)>dockDragThreshold(e)){
   ghost.ui=document.createElement('div');ghost.ui.className='ghost';ghost.ui.innerHTML=ghost.el.innerHTML;document.body.append(ghost.ui)
 }
 if(ghost.ui)Object.assign(ghost.ui.style,{left:e.clientX+'px',top:e.clientY+'px'})
})
toolbar.addEventListener('pointerup',e=>{
 if(ghost&&ghost.id!==e.pointerId)return
 if(ghost?.ui){
   const p=localPoint(e)
   ghost.ui.remove();pauseClick()
   if(p.y>0&&p.y<stage.clientHeight&&p.x>0&&p.x<stage.clientWidth&&dockDropAllowed(e,ghost.el))doAction(ghost.action,null,p)
 }
 ghost=null
})
toolbar.onpointercancel=e=>{if(ghost?.id===e.pointerId){ghost.ui?.remove();ghost=null}}
window.addEventListener('blur',()=>{ghost?.ui?.remove();ghost=null})
function startContact(e){
 if(pendingLayout)layout()
 cancelHold()
 if(!ready||customLayout||e.button>2)return
 const orbitMouse=b.view.three&&e.pointerType==='mouse'&&(e.button===2||e.button===0&&e.altKey)
 if(e.button===2&&!orbitMouse)return
 if(e.button===1||orbitMouse)e.preventDefault()
 else if(!heldSpace&&mode==='select'&&e.target.closest('button,a,[data-a],[contenteditable],input,textarea,select'))return
 if(orbitMouse&&e.button===2)rightOrbit=true
 if(!menu.hidden){menu.hidden=true;rightOrbit=false;return}
 const p=localPoint(e)
 if(!e.direct){try{stage.setPointerCapture(e.pointerId)}catch{}}
 pointers.set(e.pointerId,p)
 if(pointers.size>=2){
   if(gesture?.type==='port')clearPort()
   if(gesture?.type==='box')cancelBox(gesture,true)
   if(gesture?.node){
     const card=elements.get(gesture.node.id)
     if(card){card.classList.remove('moving');delete card.dataset.measure}
     clearHover()
   }
   cancelHold();rightOrbit=false;stage.classList.remove('grab');stage.classList.remove('sizing')
   $('#stroke').innerHTML='';$('#marquee').hidden=true
   const pinch=pinching()
   gesture={type:'pinch',pinch,startScale:b.view.s,minimum:overview(),anchor:cameraForView().atDepth(pinch.x,pinch.y)}
   return
 }
 const port=mode==='select'&&e.button===0&&!heldSpace&&!orbitMouse&&e.target.closest('.portGrip')
 if(port){
   const host=here(port.dataset.port)
   if(!host)return
   const q=planeFor(host)
   gesture={type:'port',node:host,start:p,corner:q.screen(q.w,0),id:e.pointerId,moved:false}
   stage.classList.add('wiring');e.preventDefault();return
 }
 const node=here(e.target.closest('.card')?.dataset.id)
 const mouse=e.pointerType==='mouse'
 const gripHit=e.target.closest('.resizeGrip')
 const type=e.button===1||heldSpace?'pan':orbitMouse?'rotate':mode==='pen'?'draw':mode==='follow'?'pan':mode==='connect'?(node?'wire':'pan'):gripHit&&node?'resize':node?'move':mouse||e.shiftKey?'box':b.view.three?'rotate':'pan'
 gesture={type,folded:!!e.target.closest('.textFold'),
   childId:e.target.closest('.boxItem')?.querySelector('.boxToggle')?.dataset.id,start:p,view:{...b.view},cam:type==='box'?cameraNow:cameraForView(),node,shift:e.shiftKey,points:[p],moved:false,id:e.pointerId,field:e.target.closest('[data-write]')?.dataset.write,wire:e.target.closest('[data-wire]')?.dataset.wire,aux:e.button!==0||orbitMouse,initial:e.shiftKey?[...selected]:[]}
 if(type==='resize'){initResize(gesture);e.preventDefault();return}
 if(type==='draw'){beginStroke(gesture);e.preventDefault();return}
 if(!mouse&&!node&&mode==='select'){
   const g=gesture
   holdTimer=setTimeout(()=>{if(g===gesture&&!g.moved&&pointers.size===1){g.type='box';g.boxHold=true;noMenuBefore=Date.now()+650;toast('松开打开菜单，拖动框选卡片')}},460)
 }
 if(type==='move'){
   const content=e.target.closest('.cardContent')
   const horizontal=e.target.closest('.dataScroll,.plot')
   if(horizontal&&horizontal.scrollWidth>horizontal.clientWidth+1&&selected.has(node.id)){
     gesture.horizontal=horizontal;gesture.initialX=horizontal.scrollLeft
   }
   if(!mouse&&selected.has(node.id)&&content&&content.scrollHeight>content.clientHeight+2&&!e.target.closest('.ctitle,.dragTag,.resizeGrip')&&(gesture.field||e.target.closest('.dataScroll,.boxList,.plot'))){
     gesture.scroll=content;gesture.scrollY=content.scrollTop
   }
   const ids=selected.has(node.id)?selected:new Set([node.id])
   gesture.moving=b.items.filter(n=>ids.has(n.id)||ids.has(n.parent)).map(n=>({n,x:n.x,y:n.y,shift:n.shift||0}))
   if(b.view.three){
     const moving=new Set(gesture.moving.map(item=>item.n.id))
     for(const item of gesture.moving){
       const host=inkHost(item.n)
       if(host&&!moving.has(host.id))item.inkPlane=hostPlane(host,gesture.cam)
     }
   }
   gesture.d=positions.get(node.id)?.d||0
   gesture.grab=!!e.target.closest('.dragTag,.caption i,.moveInk,.textInk i')
   if(!mouse)gesture.touch=true
   if(!gesture.grab)scheduleMenu(e,node)
 }

}
function moveContact(e){
 const g=gesture
 if(!g||!pointers.has(e.pointerId))return
 const p=g.type==='box'?boxPoint(g,e):localPoint(e),v=b.view
 pointers.set(e.pointerId,p)
 if(g.type==='pinch'){
   if(pointers.size<2)return
   const pinch=pinching()
   setViewScale(g.startScale*pinch.d/g.pinch.d,pinch.x,pinch.y,g.anchor,g.startScale,g.minimum)
   requestLayout();return
 }
 if(g.id!==e.pointerId)return
 if(!g.moved&&distance(p,g.start)<(g.type==='draw'||g.type==='resize'?1:e.pointerType==='touch'?6:3))return
 if(g.type==='port'){g.moved=true;updatePort(g,p);return}
 if(!g.moved){
   if(g.horizontal&&Math.abs(p.x-g.start.x)>Math.abs(p.y-g.start.y))g.type='scrollTable'
   else if(g.scroll&&Math.abs(p.y-g.start.y)>Math.abs(p.x-g.start.x))g.type='scrollCard'
   cancelHold()
   if(g.type==='resize')beginEdgeCheck(g)
   if(g.type==='move')remember()
   g.moved=true
   if(g.type==='move'){if(!selected.has(g.node.id))pickCard(g.node);elements.get(g.node.id)?.classList.add('moving')}
   if(['move','pan','rotate'].includes(g.type))stage.classList.add('grab')
 }
 if(g.type==='scrollTable'){g.horizontal.scrollLeft=g.initialX+(g.start.x-p.x)/Math.max(.06,positions.get(g.node.id).s);return}
 if(g.type==='scrollCard'){g.scroll.scrollTop=g.scrollY+(g.start.y-p.y)/Math.max(.08,g.view.s);return}
 if(g.type==='pan'&&mode==='connect')wirePoint=null
 if(g.type==='pan'||g.type==='move')projectDrag(g,p)
 if(g.type==='move')hoverDestination(g,p)
 if(g.type==='rotate'){
   v.yaw=wrap(g.view.yaw+(p.x-g.start.x)*Math.PI*2/Math.max(320,stage.clientWidth*.92))
   v.pitch=wrap(g.view.pitch-(p.y-g.start.y)*Math.PI*1.5/Math.max(280,stage.clientHeight))
   requestLayout()
 }
 if(g.type==='draw')extendStroke(g,p)
 if(g.type==='resize')growCard(g,p)
 if(g.type==='box')queueBox(g,p)
}
let lastTap={time:0}
function endPointer(e){
 cancelHold()
 const g=gesture
 if(!pointers.has(e.pointerId))return
 pointers.delete(e.pointerId)
 if(!g)return
 if(pendingLayout)layout()
 gesture=null
 if(b.view.three&&(g.type==='rotate'||g.type==='pan'||g.type==='pinch'))requestLayout()
 stage.classList.remove('grab','sizing');$('#stroke').innerHTML='';$('#marquee').hidden=true
 if(rightOrbit){rightOrbit=false;noMenuBefore=Date.now()+220}
 if(g.type==='box'&&(g.moved||e.type==='pointercancel')){
   if(e.type==='pointercancel')cancelBox(g)
   else commitBox(g,boxPoint(g,e))
   return
 }
 clearHover();if(g.node)elements.get(g.node.id)?.classList.remove('moving')
 if(g.type==='port'){if(e.type==='pointercancel')clearPort();else finishPort(g,localPoint(e));return}
 if(e.type==='pointercancel'||g.type==='pinch'){
   const card=g.node&&elements.get(g.node.id);if(card)delete card.dataset.measure
   save();return
 }
 const n=g.node,p=localPoint(e)
 if(g.type==='draw'){finishStroke(g,p);return}
 if(g.type==='resize'){endResize(g);return}
 if(g.aux){
   if(!g.moved&&e.button===2){if(n)cardMenu(n,e.clientX,e.clientY);else if(g.wire)openLine(g.wire);else boardMenu(e.clientX,e.clientY)}
   save();return
 }
 if(g.moved){
   if(g.type==='move'){
     if(dropInGoal(g,p)||dropInBox(g,p))return
     snapCard(g.node,g.moving.map(t=>t.n))
     const moving=new Set(g.moving.map(item=>item.n.id))
     const groups=b.items.filter(n=>n.type==='group').reverse()
     for(const t of g.moving)if(t.n.inkOwner&&!moving.has(t.n.inkOwner))adjustInk(t.n)
     for(const t of g.moving)if(!moving.has(t.n.parent))attachToGroup(t.n,groups)
     if(panel==='edit')renderPanel(true)
   }
   layout();save();return
 }
 if(mode==='follow'&&g.type==='pan'){pickFollowTarget(p);return}
 if(mode==='connect'&&g.type==='pan'){changeMode('select');return}
 if(g.type==='wire'){
   if(n&&source&&source!==n.id)connect(source,n.id)
   else if(!n)changeMode('select')
   else toast('请选择另一张卡片')
   return
 }
 if(g.boxHold){
   noMenuBefore=Date.now()+450;eatRelease=true
   boardMenu(e.clientX,e.clientY);pauseClick();return
 }
 if(heldSpace)return
 if(n){
   if(g.shift){
     if(active)selected.add(active)
     if(panel)closePanel(false)
     lastField=null
     if(selected.has(n.id))selected.delete(n.id);else selected.add(n.id)
     highlight();toolsState()
   }else if(g.grab)pickCard(n);else tapCard(n,g,e)
 }else{
   if(panel){selected.clear();closePanel(false);toolsState();return}
   if(selected.size){selected.clear();lastField=null;highlight();toolsState();return}
   const now=performance.now()
   if(now-lastTap.time<340&&lastTap.p&&distance(lastTap.p,p)<22){lastTap={time:0};add('plain',p)}
   else lastTap={time:now,p}
 }
}
attachContacts(stage,startContact,moveContact,endPointer)
stage.addEventListener('wheel',e=>{
 const horizontal=e.target.closest('.dataScroll,.plot')
 if(horizontal&&horizontal.scrollWidth>horizontal.clientWidth+1&&(e.shiftKey||Math.abs(e.deltaX)>Math.abs(e.deltaY))){
   e.preventDefault();horizontal.scrollLeft+=e.deltaX||e.deltaY;return
 }
 const scroll=e.target.closest('.cardContent')
 if(scroll&&scroll.scrollHeight>scroll.clientHeight+1&&!e.ctrlKey&&!e.metaKey&&mode==='select'){
   e.preventDefault();scroll.scrollTop+=e.deltaY;return
 }
 e.preventDefault();queueWheel(e)
},{passive:false})
function pasted(text,loc){
 text=text.trim();if(!text)return
 if(/^https?:\/\//i.test(text)&&urlOf(text))add('link',loc,{url:text})
 else add('plain',loc,{text})
}
stage.addEventListener('dragover',e=>{e.preventDefault();e.dataTransfer.dropEffect='copy'})
stage.addEventListener('drop',e=>{
 e.preventDefault()
 const f=[...e.dataTransfer.files];if(f.length)addFiles(f,localPoint(e));else pasted(e.dataTransfer.getData('text/plain'),localPoint(e))
})
document.addEventListener('paste',e=>{
 if(!ready||modal.open||e.target.closest('input,textarea,select,[contenteditable]'))return
 const files=[...e.clipboardData.files]
 if(files.length)addFiles(files);else pasted(e.clipboardData.getData('text/plain'))
})
document.addEventListener('keydown',e=>{
 if(e.isComposing||modal.open||!ready)return
 const key=e.key.toLowerCase(),mod=e.ctrlKey||e.metaKey
 if(key==='escape'){if(gesture?.type==='box'){cancelBox(gesture);return}if(gesture?.type==='port'){abortPort();pauseClick();return}menu.hidden=true;changeMode('select');return}
 if((key==='enter'||key===' ')&&e.target.dataset.port){e.preventDefault();portMenu(here(e.target.dataset.port));return}
 if(e.target.closest('input,textarea,select,[contenteditable]')){
   if(key==='enter'&&e.target.tagName==='INPUT'&&drawer.contains(e.target)){
     e.preventDefault()
     if(e.target.dataset.key==='label'||e.target.dataset.field==='title'&&['list','goal'].includes(current()?.type))addRow()
     else if(e.target.dataset.field==='title'&&current().type==='note')focusField('[data-field=text]')
     else e.target.blur()
   }
   return
 }
 if(mod&&key==='k'){e.preventDefault();openPanel('search','','#query');return}
 if(mod&&['z','y'].includes(key)){e.preventDefault();historyStep(key==='z'&&!e.shiftKey);return}
 if(mod&&key==='d'){e.preventDefault();duplicate();return}
 if(key==='delete'||key==='backspace'){e.preventDefault();removeSelected();return}
 if(key==='enter'&&e.target.dataset.wire)openLine(e.target.dataset.wire)
 if(key==='enter'&&e.target.classList.contains('card')){
   const n=here(e.target.dataset.id)
   if(n)editHere(n,n.type==='plain'?'text':'title')
 }
 if(key===' '&&!e.target.closest('button')){e.preventDefault();heldSpace=true;stage.classList.add('hand')}
 if(!mod&&key==='f')fit()
 if(!mod&&key==='v')changeMode('select')
 if(!mod&&key==='p')changeMode(mode==='pen'?'select':'pen')
})
window.addEventListener('keyup',e=>{if(e.key===' '&&heldSpace){heldSpace=false;toolsState()}})
window.addEventListener('blur',()=>{heldSpace=false;rightOrbit=false;cancelBox(gesture);pointers.clear();gesture=null;if(ready)requestLayout();stage.classList.remove('sizing','grab');$('#marquee').hidden=true;$('#stroke').innerHTML='';if(ready)toolsState()})
window.addEventListener('resize',()=>{menu.hidden=true;if(ready)toolsState()})
new ResizeObserver(()=>layout()).observe(stage)
attachControls();setupMemo();bindWorkspace();setupControls();setupDockGuard();initInputTools();setupSphere();setupConditions();load()

function refreshEdit(selector=''){
 renderCards();renderPanel(true);save()
 if(selector)focusField(selector)
}

function depthLayout(){
 const references=b.items.flatMap(n=>n.rows.filter(r=>r.kind==='ref'&&here(r.ref)).map(r=>r.ref))
 if(!references.length){toast('关联清单或子目标后即可自动分层');return}
 const levels=new Map()
 function visit(n,level){
   if((levels.get(n.id)??-1)>=level)return
   levels.set(n.id,level)
   for(const r of n.rows)if(r.kind==='ref'&&here(r.ref))visit(here(r.ref),level+1)
 }
 for(const n of b.items)if(n.type==='goal'&&!references.includes(n.id))visit(n,0)
 const columns=new Map()
 for(const n of b.items.filter(t=>!t.parent&&visibleItem(t))){
   let level=levels.get(n.id)
   if(n.type==='group')for(const t of b.items)if(t.parent===n.id&&levels.has(t.id))level=Math.min(level??Infinity,levels.get(t.id))
   level=level??-1
   if(!columns.has(level))columns.set(level,[])
   columns.get(level).push(n)
 }
 remember();changeMode('select')
 let x=0
 for(const [level,list] of [...columns].sort((a,b)=>a[0]-b[0])){
   const w=Math.max(...list.map(t=>elements.get(t.id).offsetWidth))
   let y=-list.reduce((sum,t)=>sum+elements.get(t.id).offsetHeight+100,0)/2
   for(const n of list){
     const h=elements.get(n.id).offsetHeight+100,dx=x+w/2-n.x,dy=y+h/2-n.y
     n.z=level<0?0:clamp(1-level,-5,5);n.shift=0
     for(const t of b.items)if(t===n||t.parent===n.id){t.x+=dx;t.y+=dy}
     y+=h
   }
   x+=w+118
 }
 Object.assign(b.view,{three:true,pitch:.28,yaw:-.46})
 renderCards();toolsState();fit();toast('已按目标关联分层，可撤销')
}
