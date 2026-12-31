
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
 const e=$('#saved')
 if(e._good!==good){
   e._good=good;e.classList.toggle('bad',!good)
   e.innerHTML=ic(good?'saved':'warn',19)
 }
 if(e.title!==title)e.title=title
 if(e.getAttribute('aria-label')!==title)e.setAttribute('aria-label',title)
}
function snapshot(){return {id:b.id,title:b.title,marks:(b.marks||[]).slice(),items:b.items.map(n=>({...n,cells:n.cells?.map(a=>a.slice()),chartLinks:n.chartLinks?.slice(),rows:n.rows.map(r=>({...r}))})),edges:b.edges.map(e=>({...e}))}}
function controls(){
 // Restrict history queries to the docks, independent of the number of cards.
 for(const bar of [$('#history'),$('#modebar')]){
   for(const el of bar.querySelectorAll('[data-a=undo],[data-a=redo]')){
     const disabled=!(el.dataset.a==='undo'?undoStack:redoStack).length
     if(el.disabled!==disabled)el.disabled=disabled
   }
 }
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
 for(const n of b.items)if(n.type==='board')updateChildName(n,true)
 selected.clear();if(mode!=='pen')mode='select';source=''
 if(panel==='edit'&&!current())closePanel()
 render();save()
}
function showModal(title,body,submit,ok=uiText('确定'),danger=false){
 modalCallback=submit
 modal.innerHTML=`<form method="dialog"><div class="spread"><h2>${title}</h2>${btn('cancel','close',uiText('关闭'),'iconbtn','type="button"')}</div>${body}<div class="actions">${submit?`<button type="button" class="secondary" data-a="cancel">${uiText('取消')}</button>`:''}<button type="submit" class="primary ${danger?'delete':''}">${ok}</button></div></form>`
 modal.showModal();modal.querySelector('input,textarea')?.select()
}
modal.onsubmit=e=>{e.preventDefault();const v=modal.querySelector('input,textarea')?.value.trim();if(modalCallback&&modalCallback(v)===false)return;modal.close()}
modal.onclick=e=>{if(e.target===modal)modal.close()}
function confirmAction(title,body,go,ok=uiText('删除')){showModal(title,`<p>${body}</p>`,go,ok,true)}
function setBoardName(){
 pathLabel()
 const label=$('#boardname'),title=b.title+` ${uiText('· 叠境')}`
 if(label.textContent!==b.title)label.textContent=b.title
 if(document.title!==title)document.title=title
}
function menuAt(button,html){
 menu.className='float';menuCard=''
 menu.innerHTML=html;menu.hidden=false
 const rect=button.getBoundingClientRect()
 menu.style.left=clamp(rect.left,10,innerWidth-menu.offsetWidth-10)+'px'
 menu.style.top=rect.bottom+9+'px'
}
const item=(act,icon,title,extra='',cls='')=>action(act,icon,title,cls,extra)
function boardsMenu(el){directoryMenu(el)}
let deviceWriteBusy=false
async function writeToDevice(name,raw,mime){
 if(deviceWriteBusy){toast(uiText('正在导出，请稍候'));return}
 deviceWriteBusy=true
 try{
   const device=window.DeviceFiles
   if(typeof raw==='string'){
     const start=raw.indexOf(',')+1,type=mime||raw.slice(5,raw.indexOf(';'))
     if(!start||!device.begin(name,type))throw new Error()
     for(let p=start;p<raw.length;p+=131072){
       if(!device.append(raw.slice(p,p+131072)))throw new Error()
       if((p-start)%2097152===0)await new Promise(r=>setTimeout(r,0))
     }
   }else{
     // An archive can contain many full-resolution attachments. Keep at
     // most one slice encoded. Only the final slice may have base64 padding.
     const bytes=3*32768
     if(!device.begin(name,mime||raw.type||'application/octet-stream'))throw new Error()
     for(let p=0;p<raw.size;p+=bytes){
       const chunk=await readFile(raw.slice(p,p+bytes))
       const start=chunk.indexOf(',')+1
       if(!start||!device.append(chunk.slice(start)))throw new Error()
     }
   }
   if(!device.commit())throw new Error()
 }catch{toast(uiText('无法导出，请检查可用空间后重试'))}
 finally{deviceWriteBusy=false}
}
function download(href,name){
 return writeToDevice(name,href,'')
}
function deliverFile(file){
 return writeToDevice(file.name,file,file.type)
}
function exportData(){
 return exportSheets(false)
}
function appBack(){
 if(closeWireCaption())return true
 if($('#editBoardName')){$('#editBoardName').blur();return true}
 if(atlas){closeAtlas();return true}
 if(gesture?.type==='box'){cancelBox(gesture);return true}
 if(memoStrip){closeMemo('leave');return true}
 if(editor){endTyping();return true}
 if(rotationFrame){stopOrbit();return true}
 if(modal.open){modal.close();return true}
 if(!menu.hidden){menu.hidden=true;menuCard="";return true}
 if(!ready)return false
 if(panel||mode!=='select'||selected.size||source){changeMode('select');return true}
 return goParent()
}
$('#restore').onchange=async e=>{
 let f=e.target.files[0];if(!f)return;e.target.value=''
 try{
   const incoming=imported(JSON.parse(await f.text()))
   showModal(uiText('导入画布'),`<p>${uiText('将添加')} ${incoming.length} ${uiText('张画布，并保留现有内容。')}</p>`,async()=>{if(await activate(incoming[0],incoming))toast(uiText('已导入画布'))},uiText('导入'))
 }catch{toast(uiText('无法读取，请选择叠境导出的备份'))}
}
const toolsList=['plain','note','list','image','pen','board','module','dialogue','insert','|','goal']
toolbar.innerHTML=toolsList.map(type=>type==='|'?split:`<button data-a="${type}" aria-label="${type==='image'?uiText('导入图片'):type==='pen'?uiText('自由批注'):names[type]}" title="${type==='image'?uiText('导入图片'):type==='pen'?uiText('自由批注'):names[type]}">${ic(type,22)}<span>${names[type]}</span></button>`).join('')
function toolsState(){
 for(const top of $('header .end').querySelectorAll('button')){
   const pressed=String(panel===top.dataset.a)
   if(top.getAttribute('aria-pressed')!==pressed)top.setAttribute('aria-pressed',pressed)
 }
 const three=b.view.three
 syncViewEffects()
 $('#area').classList.toggle('spatial',three)
 const flip=$('#flip')
 if(flip._three!==three){
   flip._three=three
   flip.innerHTML=ic(three?'plane':'cube',19)+(three?'2D':'3D')
   flip.title=three?uiText('切换到 2D'):uiText('切换到 3D');flip.setAttribute('aria-label',flip.title)
 }
 setUiHidden(flip,!!panel||mode!=='select'||selected.size>1&&!spatialPreview())
 if(toolbar._mode!==mode){
   toolbar._mode=mode
   for(const el of toolbar.querySelectorAll('button'))el.classList.toggle('active',el.dataset.a===mode)
 }
 const gestureClass=heldSpace?'hand':mode==='connect'||mode==='follow'?'draw':mode==='pen'?'draw annotating':three?'space3':''
 if(stage.className!==gestureClass)stage.className=gestureClass
 const bar=$('#modebar'),tool=mode==='pen'?'pen:'+brush:mode
 if(bar._tool!==tool){
   bar._tool=tool
   let info=''
   if(mode==='connect')info=`<span>${uiText('点选另一张卡片建立关系线')}</span>`
   else if(mode==='follow')info=`<span>${uiText('点选要跟随的卡片')}</span>`
   else if(mode==='pen')info=brushControls()
   bar.innerHTML=info?info+(mode==='pen'?action('stop','check',uiText('完成'),'primary'):action('stop','close',uiText('结束'),'textbtn')):''
   bar.classList.toggle('brushBar',mode==='pen')
   setUiHidden(bar,!info)
 }
 syncMultiBar()
 setUiHidden($('#spatial'),true)
 const intro=$('#intro')
 const hint=three?(finePointer()?uiText('右键拖动环绕，中键平移画布'):uiText('单指平移，双指缩放，拖动三维球环绕')):(finePointer()?uiText('双击空白处输入文字，或从下方拖入卡片'):uiText('双击空白处添加文本，双指缩放画布'))
 if(intro.textContent!==hint)intro.textContent=hint
 setUiHidden($('#welcome'),mode!=='select'||b.items.some(visibleItem))
 selectionBar();refreshOrbit();controls();syncToolbarLayout();renderPorts()
}
function changeMode(m){
 // Only a fresh entry into annotation mode starts a new drawing.
 inkSession=m==='pen'?{board:b.id,id:uid()}:null
 if(gesture?.type==='box')cancelBox(gesture)
 if(m==='select'&&mode==='select'&&!panel&&!source&&!editor&&selected.size){
   stopOrbit();selected.clear();lastField=null;toolsState();highlight();return
 }
 endTyping();stopOrbit();if(m==='pen')b.hideMarks=false;mode=m;source='';wirePoint=null;$('#stroke').innerHTML='';selected.clear()
 closePanel();toolsState();highlight()
 if(m==='pen')requestLayout()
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
function checkbox(done,attr){return `<button data-a="check" class="box ${done?'checked':''}" role="checkbox" aria-checked="${done}" aria-label="${uiText('切换完成状态')}" ${attr}>${done?ic('check',15):''}</button>`}
function donut(m){
 const per=ratioStr(m.value)
 return `<div class="readout"><div class="ring"><svg viewBox="0 0 90 90"><circle cx="45" cy="45" r="38" fill="none" stroke="var(--track)" stroke-width="8"/><circle cx="45" cy="45" r="38" fill="none" stroke="${m.complete?'#23b18a':'var(--ink)'}" stroke-width="8" stroke-linecap="round" pathLength="100" stroke-dasharray="${m.value*100} 100" opacity="${m.value?1:0}"/></svg><b>${per}</b></div><div><strong>${m.complete?uiText('目标已达成'):m.parts.length?`${uiText('还差')} `+ratioStr(1-m.value):uiText('待添加条件')}</strong><span>${m.parts.length?m.count+' / '+m.parts.length+` ${uiText('项已满足')}`+(m.left?` ${uiText('· 剩')} `+m.left+` ${uiText('项')}`:''):uiText('设置达成目标的必要条件')}</span></div></div>`
}
const progress=m=>`<div class="bar"><i style="width:${100*m.value}%;${m.complete?'background:#16b68d':''}"></i></div>`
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
 panelPage=null
 const clearLine=panel==='line',edit=panel==='edit'
 lineKey='';panel='';active='';lastField=null
 hidePanelWindow()
 highlight()
 if(edit&&reproject)requestLayout()
 else if(clearLine&&cameraNow)renderLines(cameraNow)
}
function openPanel(which,id='',focus='',center=false){
 closeWireCaption()
 panelPage=null;prioritizePanel()
 const before=panelBounds(),hadLine=!!lineKey,edit=panel==='edit'
 endTyping();stopOrbit();endSheet();cancelHold();resetFloat()
 if(which!=='line')lineKey=''
 mode='select';source='';selected.clear();panel=which;active=id;lastField=null
 if(which==='overview')filter='all'
 renderPanel(false,before,true);toolsState();highlight()
 if(edit||which==='edit')requestLayout()
 else if((hadLine||which==='line')&&cameraNow)renderLines(cameraNow)
 if(focus)focusField(focus)
}
function focusField(selector){
 const el=drawer.querySelector(selector)
 if(el){el.focus({preventScroll:true});el.scrollIntoView({block:'nearest'})}
}
const field=(name,text,type='text')=>`<label class="field"><span>${text}</span><input data-field="${name}" type="${type}" value="${esc(current()[name])}" autocomplete="off"></label>`

const options=(pairs,value)=>pairs.map(([k,label])=>`<option value="${esc(k)}" ${value===k?'selected':''}>${esc(label)}</option>`).join('')
function relatedChoices(n,i){
 return b.items.filter(t=>['list','goal','progress'].includes(t.type)&&(!t.conditionOf||n.rows[i].ref===t.id)&&!depends(b,t,n.id)&&!n.rows.some((r,j)=>j!==i&&r.kind==='ref'&&r.ref===t.id)).map(t=>[t.id,names[t.type]+' · '+titleOf(t)])
}
function goalRow(n,p,i){
 const r=p.r,ref=r.kind==='ref',number=r.kind==='number'
 const input=(key,label,attrs='')=>`<input data-row="${i}" data-key="${key}" aria-label="${label}" value="${esc(r[key])}" ${attrs}>`
 const numeric='type="number" inputmode="decimal" min="0" max="1000000000000" step="any"'
 const linked=ref?relatedChoices(n,i):[]
 return `<div class="rowbox"><div class="line">${ref?`<select data-row="${i}" data-key="ref" aria-label="${uiText('关联清单、进度条或子目标')}">${options([['',uiText('选择清单、进度条或子目标')],...linked],r.ref)}</select>`:(number?ic('target',18):checkbox(r.done,`data-index="${i}"`))+input('label',uiText('必要条件'),`class="clean" placeholder="${uiText('输入必要条件')}"`)}${btn('removeRow','close',uiText('移除条件'),'iconbtn',`data-index="${i}"`)}</div>
 ${number?`<div class="qty"><label>${uiText('当前值')}${input('now',uiText('当前值'),numeric)}</label><label>${uiText('目标值')}${input('total',uiText('目标值'),numeric)}</label><label>${uiText('单位')}${input('unit',uiText('单位'),'maxlength="12"')}</label></div>`:''}
 <div class="line meta"><select data-row="${i}" data-key="kind" aria-label="${uiText('条件类型')}">${options([['check',uiText('勾选')],['number',uiText('数值')],['ref',uiText('关联')]],r.kind)}</select><label class="line">${uiText('权重')}${input('weight',uiText('权重'),'type="number" inputmode="numeric" min="1" max="100"')}</label><span class="badge" id="gap${i}">${esc(gapLabel(p))}</span></div>
 ${ref?`<div class="spread" style="margin-top:8px">${p.ref?action('follow','link',uiText('打开关联'),'textbtn',`data-id="${r.ref}"`):!linked.length?`<span class="tiny">${uiText('暂无可关联的清单、进度条或子目标')}</span>`:''}${action('child','plus',uiText('新建子目标'),'textbtn',`data-index="${i}"`)}</div>`:''}${conditionEditorButtons(n,i)}</div>`
}
function summary(n,m){
 return `<div class="miniSummary">${progress(m)}<span>${m.count} / ${m.parts.length} ${uiText('已完成')}</span><b>${ratioStr(m.value)}</b></div>`
}
function conditionHTML(n){
 const m=metrics(b,n),goal=n.type==='goal'
 return `<div id="summary">${summary(n,m)}</div><div class="spread block"><h3>${goal?uiText('必要条件'):uiText('清单项')}</h3>${action('batch','list',uiText('批量添加'),'textbtn')}</div>

 ${m.parts.map((p,i)=>goal?goalRow(n,p,i):`<div class="line todoEdit">${checkbox(p.complete,`data-index="${i}"`)}<input class="clean" data-row="${i}" data-key="label" aria-label="${uiText('清单项')}" value="${esc(p.r.label)}" placeholder="${uiText('输入清单项')}">${btn('removeRow','close',uiText('移除清单项'),'iconbtn',`data-index="${i}"`)}${conditionEditorButtons(n,i)}</div>`).join('')}
 ${action('addRow','plus',goal?uiText('添加必要条件'):uiText('添加清单项'),'addrow')}
 ${goal?action('addRef','link',uiText('关联清单、进度条或子目标'),'textbtn full block'):action('asGoal','target',uiText('用清单创建目标'),'textbtn full block')}`
}
function editHTML(n){
 const placeholder=n.type==='goal'?uiText('输入想达成的目标'):uiText('清单名称')
 return `<input class="titlefield" data-field="title" aria-label="${names[n.type]}${uiText('名称')}" maxlength="180" placeholder="${placeholder}" value="${esc(n.title)}">`+conditionHTML(n)
}
function linkPreview(n){const url=urlOf(n.url);return url?`<a class="textbtn line" style="font-size:.875rem;margin-top:7px" href="${esc(url)}" rel="noopener noreferrer">${ic('link',16)}${uiText('打开链接')}</a>`:n.url?`<p class="tiny">${uiText('请输入有效的网页地址')}</p>`:''}
function goalEntries(){
 const memo=new Map(),goals=b.items.filter(n=>n.type==='goal'),prev=layoutIndex
 let count
 layoutIndex=currentScene().index
 try{count=goals.filter(n=>metrics(b,n,memo).complete).length}finally{layoutIndex=prev}
 const subset=goals.filter(n=>filter==='all'||metrics(b,n,memo).complete===(filter==='done'))
 return `<div class="spread"><h3>${uiText('已达成')} ${count} / ${goals.length}</h3>${action('goal','plus',uiText('新建目标'),'primary')}</div>
 <div class="tabs">${[['all',uiText('全部')],['open',uiText('未达成')],['done',uiText('已达成')]].map(([id,label])=>action('filter','',label,id===filter?'active':'',`data-filter="${id}"`)).join('')}</div>
 ${panelEntries(subset,12,n=>{
   const m=metrics(b,n,memo)
   return `<button class="entry" data-a="follow" data-id="${n.id}"><div class="spread"><h3 class="ellipsis">${esc(titleOf(n))}</h3><b style="color:${m.complete?'var(--positive)':'var(--accent)'}">${ratioStr(m.value)}</b></div>${progress(m)}
   <div class="spread tiny"><span>${m.count} / ${m.parts.length} ${uiText('项已满足')}</span><b>${m.complete?uiText('目标已达成'):!m.parts.length?uiText('待添加条件'):`${uiText('还差')} `+ratioStr(1-m.value)}</b></div>
   ${m.parts.filter(p=>!p.complete).map(p=>`<div class="task">${ic(p.r.kind==='ref'?'link':'target',15)}<span class="ellipsis">${esc(p.label)}</span><span class="badge">${esc(gapLabel(p))}</span></div>`).join('')}</button>`
 })||`<div class="panelEmpty">${ic('target',42)}${goals.length?uiText('没有符合条件的目标'):uiText('还没有目标')}</div>`}`
}
function results(query='',extra=new Set()){
 const term=query.toLowerCase().trim()
 const found=b.items.filter(n=>!n.conditionOf&&(!term||extra.has(n.id)||dialogueMatches(n,term)||[titleOf(n),n.text,n.memo||'',n.url,...(n.cells?.flat()||[]),...n.rows.map(r=>r.label)].some(v=>String(v??'').toLowerCase().includes(term))))
 return panelEntries(found,40,n=>action('follow',n.type,`<span class="ellipsis">${esc(titleOf(n))}</span>`,'entry line',`data-id="${n.id}"`))||`<p class="sub block">${uiText('没有匹配的内容')}</p>`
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
 if(!panel||panel==='edit'&&!n){closePanel(false);return}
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
 drawer.innerHTML=`<div class="spread" id="panelHead"><div class="line">${ic(edit?n.type:search?'search':'target')}<h2>${edit?(n.type==='goal'?uiText('编辑条件'):uiText('编辑清单')):search?uiText('搜索画布'):uiText('目标总览')}</h2></div><div class="line">${edit?action('close','',uiText('完成'),'textbtn finishEdit'):btn('close','close',uiText('关闭'))}</div></div>
 <div id="panelBody">${edit?editHTML(n):search?`<input id="query" type="search" aria-label="${uiText('搜索')}" placeholder="${uiText('搜索标题、正文、备注或条件')}"><div id="results">`+results()+'</div>':goalEntries()}</div>
`
 if(scroll)$('#panelBody').scrollTop=scroll
}


function changeInput(el,finish=false){
 if(el.id==='uiLanguage'){if(finish)chooseLanguage(el.value);return}
 if(handleSettingInput(el,finish))return
 if(el.dataset.pref==='cardLimit'&&!finish){$('#pref-cardLimit').textContent=el.value+' px';return}
 if(el.dataset.pref){setPref(el.dataset.pref,el.value,true);return}
 if(el.id==='lineColor'){setLine('color',el.value,el);return}
 if(el.id==='lineHex'){
   const value='#'+el.value.trim().replace(/^#/,'')
   if(safeColor(value))setLine('color',value,el)
   if(finish&&selectedLine())el.value=styleOf(selectedLine()).color.slice(1)
   return
 }
 if(el.id==='lineWidth'){setLine('width',+el.value,el);return}
 if(el.id==='query'){$('#results').innerHTML=results(el.value);findInBodies(el.value);return}
 if(!drawer.contains(el)||!current())return
 const n=current(),d=el.dataset,v=el.value
 if(!d.field&&!d.key)return
 remember(el)
 if(d.field){
   const k=d.field
   if(k==='z'){n.manualLayer=true;n.z=+v;n.shift=0;$('#zLabel').textContent=v}
   else if(k==='w'||k==='h'){n[k]=val(v,160,10000,410);if(finish)el.value=n[k]}
   else n[k]=v
   if(k==='title'&&finish){nameNewCard(n,titlePool(b,n.id));el.value=n.title}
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
   if(k==='ref'&&r.kind==='ref'&&r.ref){
     const card=here(r.ref)
     if(goalPair(n,card))adoptGoalLine(n,card,r)
   }
   if(k==='kind'||k==='ref'){refreshEdit();return}
   const m=metrics(b,n)
   $('#summary').innerHTML=summary(n,m)
   if($('#gap'+d.row))$('#gap'+d.row).textContent=gapLabel(m.parts[d.row])
 }
 renderCards();save()
}
document.addEventListener('input',e=>{if(e.target.tagName!=='SELECT')changeInput(e.target)})
document.addEventListener('change',e=>{if(e.target.dataset.field==='title'||e.target.id==='lineHex'||e.target.tagName==='SELECT'||e.target.dataset.pref==='cardLimit'||e.target.type==='number'||e.target.dataset?.hex||e.target.dataset?.meter)changeInput(e.target,true)})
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
 const pool=groups||b.items.slice().reverse().filter(g=>g.type==='group')
 if(!pool.length){n.parent=null;return}
 // A group has its own plane. Intersect the projected center with that
 // plane before testing its inner bounds, including on the back of a board.
 const cam=b.view.three&&n.type!=='pen'?cameraNow:null
 const p=cam?.project(n.x,n.y,depth(n))
 const place=pos=>{n.x=bound(pos.x);n.y=bound(pos.y)}
 for(const g of pool){
   const q=p?dropOnPlane(cam,p.x,p.y,depth(g),n):n
   const size=shownSize(g)
   if(Math.abs(q.x-g.x)<size.w/2&&Math.abs(q.y-g.y)<size.h/2){
     n.parent=g.id;place(q);return
   }
 }
 if(n.parent&&p)place(dropOnPlane(cam,p.x,p.y,(n.z+(n.shift||0))*b.view.gap,n))
 n.parent=null
}
function spawn(type,loc,extras={},allocate=null){
 const p=newPoint(extras.z??0,loc)
 const n={...make(type,p.x,p.y),...extras}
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
 if(n.title&&type!=='board')nameNewCard(n,allocate||titlePool(b))
 b.items.push(n);return n
}
function add(type,loc,extras){
 if(type==='board'&&!extras)return createBoardAt(loc)
 if(countedCard({type})&&!canFitCards(b,1)){
   if(type==='image'||type==='file'){pendingBox=null;pendingPos=null;requestPicture=false}
   return
 }
 if(type==='image'||type==='file'){
   requestPicture=type==='image';pendingPos=loc;$('#upload').accept=type==='image'?'image/*':'';$('#upload').click();return
 }
 endTyping();remember();const n=spawn(type,loc,extras)
 changeMode('select');renderCards()
 const snapped=snapCard(n)
 if(separateCards([n])||snapped)layout()
 revealNew(n);pickCard(n);save()
 if(!extras)animateEntry(n)
 if(type==='dialogue'&&!extras)openDialogue(n)
}
function readFile(f){
 return new Promise((resolve,reject)=>{
   const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=reject;reader.readAsDataURL(f)
 })
}
async function measureImport(f,mime,item){
 const check=new Image()
 let url
 try{
   // Decode the original Blob for geometry, then release the decode
   // source before generating the persistent original-byte data URL.
   if(f instanceof Blob&&typeof URL.createObjectURL==='function'){
     url=URL.createObjectURL(f.type===mime?f:f.slice(0,f.size,mime))
     check.src=url
   }else{
     item.data=(await readFile(f)).replace(/^data:[^,]*,/,'data:'+mime+';base64,')
     check.src=item.data
   }
   await check.decode()
   const w=check.naturalWidth,h=check.naturalHeight
   item._pixelCount=w*h
   item._frame={w:274,h:Math.min(430,Math.round(258*h/Math.max(1,w)))+16+(prefs().imageNames?52:0)}
 }finally{
   check.removeAttribute('src')
   if(url)URL.revokeObjectURL(url)
 }
}
async function addFiles(files,loc){
 if(fileRead||!files.length)return
 const board=b,destination=here(pendingBox);pendingBox=null;fileRead=true
 const picturesOnly=$('#upload').accept==='image/*'&&requestPicture
 requestPicture=false
 try{
   // Reject the whole request before reading even the file headers. A
   // dropped folder can contain hundreds of large full-resolution photos.
   const eligible=Array.from(files).filter(f=>f.size<=20*1024*1024)
   if(!canFitCards(board,eligible.length))return
   if(eligible.length!==files.length)toast(uiText('单个文件不能超过 20 MB'))
   const stageImages=!forceLocal&&(eligible.length>=12||eligible.reduce((bytes,f)=>bytes+f.size,0)>=12*1024*1024)
   let photos=board.items.reduce((k,n)=>k+(n.type==='image'?1:0),0)
   const batch=[]
   for(const f of eligible){
     if(b!==board)return
     const mime=await detectPicture(f)
     const isPic=!!mime
     if(!isPic&&picturesOnly){toast(uiText('图片格式不支持，请选择 PNG、JPG、WebP、GIF、BMP 或 AVIF'));continue}
     const item={type:isPic?'image':'file',filename:f.name,title:f.name}
     // With placeholders enabled, copy overflow sources without allocating a decoder or
     // object URL. A promoted image receives normal dimensions after load.
     if(isPic&&(!prefs().imagePlaceholders||photos<photoLimit)){
       try{await measureImport(f,mime,item)}catch{toast(uiText('无法解码图片，请检查图片格式'));continue}
     }
     if(!item.data)item.data=(await readFile(f)).replace(/^data:[^,]*,/,'data:'+(mime||'application/octet-stream')+';base64,')
     if(b!==board)return
     if(isPic)photos++
     if(isPic&&(stageImages||photos>photoLimit)){
       try{await stageImportedImage(item,board)}
       catch{toast(uiText('本批图片未导入，请检查可用存储空间'));return}
     }
     batch.push(item)
   }
   // The user may have added a card or changed the cap while decoding.
   if(!batch.length||b!==board||!canFitCards(board,batch.length))return
   remember()
   const allocate=titlePool(b)
   const made=batch.map((t,i)=>spawn(t.type,loc?{x:loc.x+(i%3)*312*b.view.s,y:loc.y+Math.floor(i/3)*450*b.view.s}:null,t,allocate))
   if(destination&&here(destination.id)){rememberBox(made,destination);return}
   changeMode('select');renderCards()
   if(prefs().snap)for(const n of made)snapCard(n)
   if(separateCards(made)||prefs().snap)layout()
   if(made.length>1){if(fitAfterEdit(made))layout()}
   else{revealNew(made[0]);pickCard(made[0])}
   save()
   if(made.every(n=>n.type==='image'))toast(`${uiText('已导入')} `+made.length+` ${uiText('张图片')}`)
 }catch{toast(uiText('文件读取失败'))}finally{fileRead=false}
}
$('#upload').onchange=e=>{addFiles([...e.target.files],pendingPos);e.target.value='';pendingPos=null}
function selectedItems(withChildren=false){
 const ids=active?new Set([active]):selected
 if(!withChildren)return b.items.filter(n=>ids.has(n.id)||n.inkOwner&&ids.has(n.inkOwner))
 const expanded=familyIds(ids,true)
 return b.items.filter(n=>expanded.has(n.id))
}
function removeSelected(skipBoard=false){
 const list=selectedItems(),ids=new Set(list.map(n=>n.id))
 if(!list.length)return
 const single=list.filter(n=>!n.inkOwner)
 if(!skipBoard&&single.length===1&&single[0].type==='board'&&deleteBoardMenu(single[0]))return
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
   toast(list.some(n=>n.type==='board')?uiText('子画布已移到「我的画布」，可撤销'):uiText('已删除，可撤销'))
 }
 if(hasRefs)confirmAction(uiText('删除关联内容'),uiText('引用这些卡片的条件将变为未完成的勾选项，仍计入目标进度。'),go)
 else go()
}
function duplicate(list=selectedItems(true),branches=null){
 if(!list.length||!canFitCards(b,list.filter(countedCard).length))return
 if(!branches&&list.some(n=>n.type==='board'))return clonePortals(list)
 remember()
 const ids=new Set(list.map(n=>n.id))
 const copies=cloneBoard({items:list,marks:(b.marks||[]).filter(m=>m.owner&&ids.has(m.owner)),edges:b.edges.filter(e=>ids.has(e.a)&&ids.has(e.b))})
 const allocate=titlePool(b)
 copies.items.forEach((n,i)=>{
   delete n.stack2D
   delete n.routeId
   nameNewCard(n,allocate)
   if(n.type==='board'){const sub=branches.get(list[i].id);n.childId=sub?.id||'';n.title=sub?.title||n.title}
   n.x+=48;n.y+=48
   if(!n.parent)n.parent=list[i].parent
   if(n.chartLinks)n.chartLinks=n.chartLinks.map((id,j)=>id||list[i].chartLinks[j]||'')
   n.rows.forEach((r,j)=>{if(r.kind==='ref'&&!r.ref)r.ref=list[i].rows[j].ref})
 })
 b.marks=[...(b.marks||[]),...copies.marks];b.items.push(...copies.items);b.edges.push(...copies.edges);changeMode('select');renderCards()
 const shown=copies.items.filter(n=>visibleItem(n)&&!n.inkOwner)
 if(separateCards(shown))layout()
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
 const unitOf=n=>rootLayer(inkHost(n)||n).id
 if(ids)for(const n of shown)if(ids.has(n.id))ids.add(unitOf(n))
 for(const n of shown){
   if(n.parent||n.inkOwner||ids&&!ids.has(n.id))continue
   roots.set(n.id,{n,items:[],left:Infinity,top:Infinity,right:-Infinity,bottom:-Infinity})
 }
 function include(unit,n){
   const el=elements.get(n.id)
   const w=el.offsetWidth,h=el.offsetHeight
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
 const tidy=()=>separateCards(units.map(u=>u.n),{all:!onlySelection,flat:true})
 function tidyInside(){
   if(!units.some(u=>u.n.type==='group'))return false
   const old=snapshot(),frame=canvasFrame()
   if(!tidy())return false
   undoStack.push({...old,frame});if(undoStack.length>60)undoStack.shift()
   redoStack=[];lastField=null;controls()
   layout();save();toast(uiText('已错开重叠卡片，可撤销'))
   return true
 }
 if(units.length<2){if(tidyInside())return;toast(onlySelection?uiText('请先选中至少两张独立卡片'):uiText('至少需要两张独立卡片'));return}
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
 if(!moves.length){if(!tidyInside())toast(uiText('卡片已对齐'));return}
 stopOrbit();endTyping();remember()
 undoStack[undoStack.length-1].frame=canvasFrame()
 for(const {unit,dx,dy} of moves)for(const n of unit.items){
   n.x=bound(n.x+dx);n.y=bound(n.y+dy)
 }
 tidy()
 if(!onlySelection){changeMode('select');fitAfterEdit()}
 layout();save()
 toast(onlySelection?uiText('已整理所选，可撤销'):uiText('已整理画布，可撤销'))
}
function startFromList(n){
 if(!canFitCards(b,1))return
 remember()
 const g=spawn('goal',null,{title:n.title,rows:n.rows.map(r=>({...r}))})
 if(!g.rows.length)g.rows.push({...row('ref'),ref:n.id})
 renderCards();revealNew(g);pickCard(g);editHere(g,'title');save()
}
function showHelp(){
 showModal(uiText('操作指南'),`<p><b>${uiText('画布操作')}</b><br>${uiText('左键拖空白处框选，中键拖动整个视图，滚轮缩放画布。选中卡片后，在卡片内滚动可阅读内容，按住 Ctrl 再滚动仍可缩放画布。手机单指平移，长按空白处松开打开菜单，长按后拖动框选，双指平移和缩放。右键点击画布可一键整理，多选后右键点击所选卡片只整理所选内容。双击空白处添加无标题文本，可从卡片菜单转为待办或进度条。')}</p><p><b>${uiText('编辑卡片')}</b><br>${uiText('单击选中，再点文字输入。2D 中点选或拖动卡片即可置顶。3D 中右键或长按卡片可调层级。选中卡片后，拖动左侧六点可移动卡片，拖动右下角调整尺寸。在「设置 → 画布」可开关分档缩放、设置每档像素和卡片单边上限。移动卡片保持视图不变，点右下角总览可缩放至所有卡片，再点一次进入只读缩略图。按 F 直接预览，按 Esc 返回。右键空白处可全选。创建 Board 后可直接输入名称，点箭头进入子画布，点左上角返回。拖动卡片放到 Board 上可移入，右键选「移到上一级」可取出，关联卡片需一并移动。缩小画布至所有卡片都能看全时停止，仍可选中并编辑卡片。长按卡片或右键可添加备注。选中卡片后将右上角圆点拖到另一张卡片即可连线。单选时才显示圆点。双击线条或文字框可写说明，按回车或点别处保存，按 Esc 取消。右键或长按关系线可调整类型和样式。连接目标与清单或进度条时，普通关系线只作标注，关联关系线会计入目标进度。点备注摘要在卡片旁阅读或编辑。保存或点外部保留输入，取消则放弃修改。点图片按钮导入，也可拖放或粘贴。在「设置 → 画布 → 图片加载」中，可开启图像占位或一键载入当前画布的所有图片。')}</p><p><b>${uiText('自由批注')}</b><br>${uiText('可用画笔、荧光笔、文字或形状。在底部批注栏拖动滑杆调整粗细，点彩色圆圈选色。在支持压感的设备上，用手写笔画线时，画笔和荧光笔会随力度改变粗细。点「完成」前画的所有线条和形状都会组成一条批注，点任意一笔即可整体移动、复制或删除。再次进入「批注」可另画一组。第一笔落在卡片上时，整组会跟随该卡片。显示背面时，批注只在落笔的那一面显示。长按或右击批注，取消跟随后可以重新跟随原卡片，也可选择跟随另一张卡片。橡皮擦和撤销可以逐笔修改。')}</p><p><b>${uiText('目标与条件')}</b><br>${uiText('目标进度由必要条件计算。右键或长按目标卡片，可添加数值条件或必要条件。拖动条件或待办项的手柄排序，点取出按钮将条件放回画布。从目标中取出的进度条仍计入目标进度。独立进度条不重复显示在卡面，可在「编辑条件」中查看关联和修改权重。所有必要条件满足后才达成目标。')}</p><p><b>${uiText('3D 空间')}</b><br>${uiText('单指拖动空白处平移视图，双指可平移和缩放。拖动三维球可 360° 环绕，点击坐标轴对齐视线。鼠标右键拖动或按住 Alt 键左拖也可环绕。点击球下方的播放键自动环绕，再点暂停。斜视拖动卡片可同时移动三个轴。选中独立卡片后，左右滑动底栏的「Z 轴」调整深度，向右增加，向左减小。分组内的卡片跟随分组深度。转到背后可查看卡片背面，选中背面再点一次即可转回正面。在「设置 → 外观」可调整动画速率。在「设置 → 画布」可开关卡片背面。2D 和 3D 缩放低于')} ${CARD_CONTENT_LABEL} ${uiText('时暂停加载卡片内容，放大到')} ${CARD_CONTENT_LABEL} ${uiText('后恢复。3D 低于此比例时，单指平移，长按后拖动框选。鼠标中键或按住空格拖动可平移，左键拖动框选。拖动三维球或按住鼠标右键拖动环绕。框选后可复制或删除，放大后可编辑内容。')}</p><p><b>${uiText('插入与收纳')}</b><br>${uiText('从插入菜单创建空白表格。选中后点击单元格即可输入，右键或长按单元格可删除对应行和列。长按或右键点 Board 可直接删除，确认后无法撤销。下一级 Board 会保留为独立画布。在「删除选项」里也可保留整个画布，或转为分组移回上一级。右键或长按收纳模块，可收纳卡片或导入图片。在收纳模块内可逐项展开，点取出按钮放回画布。')}</p><p><b>${uiText('布局与字体')}</b><br>${uiText('在「设置 → 实验性功能」中可切换全局性能模式和液态玻璃。全局性能模式默认开启。在「设置 → 布局 → 自定义界面」可移动组件、调整各按钮大小和排列方向，横屏、竖屏分别保存。「字体」可导入本地字体和更改默认字色，长按或右键打开「样式与层级」，可调整单张卡片。触屏任务栏默认点两次执行，可在「布局」中关闭防误触。')}</p><p><b>${uiText('存储')}</b><br>${uiText('内容保存在本机，请定期导出备份。')}</p>`,null,uiText('知道了'))
}

function doAction(act,el,loc){
 if(!ready||switching||atlas)return
 if(spatialPreview()&&act==='follow'&&el&&drawer.contains(el)){
   const item=here(el.dataset.id)
   if(item){closePanel(false);focusOn(here(item.box||item.conditionOf)||item,1);toolsState()}
   return
 }
 if(spatialPreview()&&!previewAllows(act,el)){
   toast(`${uiText('放大到')} ${CARD_CONTENT_LABEL} ${uiText('后可操作卡片')}`);return
 }
 const n=current(),d=el?.dataset||{},i=Number(d.index),v=b.view
 if(act==='newRowMeter'&&!canFitCards(b,1))return
 if(appearanceAction(act,d)||handleAction(act,d,el))return
 if(act==='board')return createBoardAt(loc)
 if(act==='groupBoard')return groupToBoard(here(d.id))
 if(act==='unpackBoard')return unpackBoard(d.child)
 if(act==='detachBoard'){
   if(b.items.some(n=>n.type==='board'&&n.childId===d.child&&selected.has(n.id)))removeSelected(true)
   return
 }
 if(act==='eraseBoard'){if(b.id===d.child)eraseCurrentBoard();return}
 if(act==='renameChild')return editBoardTitle(here(d.id))
 if(act==='openBoard')return openBoardCard(here(d.id))
 if(act==='toParent')return moveBranchItems(boardHeader(b.parentId))
 if(act==='upBoard')return goParent()
 if(act==='selectAll')return selectAllCards()
 if(act==='cancel'){modal.close();return}
 if(['plain','goal','note','image','list','link','group','file','table','module','progress','dialogue'].includes(act))return add(act,loc)
 if(['pen','connect'].includes(act))return changeMode(mode===act?'select':act)
 switch(act){
   case 'boards':boardsMenu(el);break
   case 'manageBoards':manageBoards();break

   case 'switchBoard':if(d.board!==b.id)activate(data.boards.find(o=>o.id===d.board));break
   case 'newboard':newIndependentSheet();break
   case 'rename':renameHeader();break
   case 'dupboard':duplicateSheet();break
   case 'delboard':if(!deleteBoardMenu())eraseCurrentBoard();break
   case 'exportOne':exportSheets(true);break
   case 'restoreAuto':restoreArchive();break
   case 'saveFile':save();flushSave().then(ok=>{if(ok){queueArchive(latestSheet);flushArchive()}});break
   case 'export':exportData();break
   case 'import':$('#restore').click();break
   case 'storage':showModal(uiText('存储状态'),`<p>${stored?uiText('本机已保存当前画布。'):uiText('当前画布尚未完成保存。')}</p><p>${prefs().autoFile?esc(fileStatus||uiText('正在检查自动存档…')):uiText('自动保存文件已关闭')}</p><p>${uiText('自动存档位于应用私有空间。清除数据或卸载前，请先导出备份。')}</p>`,()=>exportSheets(true),uiText('导出当前画布'));break
   case 'help':showHelp();break
   case 'arrange':arrange(d.scope==='selection');break

   case 'undo':historyStep();break
   case 'redo':historyStep(false);break
   case 'out':zoomTo(v.s/1.2);break
   case 'in':zoomTo(v.s*1.2);break
   case 'resetzoom':zoomTo(1);break
   case 'fit':if(el?.closest('#zoomtools'))fitOrPreview();else openAtlas();break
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
   case 'batch':showModal(n.type==='goal'?uiText('批量添加必要条件'):uiText('批量添加清单项'),`<textarea rows="7" placeholder="${uiText('每行输入一项')}" required aria-label="${uiText('每行一项')}"></textarea>`,val=>{const labels=val.split(/\r?\n/).map(s=>s.trim()).filter(Boolean);if(!labels.length)return false;addRow('check',labels)},uiText('添加'));break
   case 'removeRow':remember();releaseRow(n,n.rows[i]);n.rows.splice(i,1);refreshEdit();break
   case 'child':{
     if(!canFitCards(b,1))break
     remember();releaseRow(n,n.rows[i]);const sub=spawn('goal',null,{title:n.rows[i].label})
     n.rows[i].ref=sub.id;renderCards();pickCard(sub);revealNew(sub);editHere(sub,'title');save();break
   }
   case 'asGoal':startFromList(n);break

   case 'ungroup':remember();n.parent=null;refreshEdit();break
   case 'delete':removeSelected();break
   case 'duplicate':duplicate();break
   case 'download':{const f=here(d.id);openDetail(f,()=>download(f.data,f.filename));break}
   case 'viewImage':openDetail(n,()=>showModal(uiText('图片'),`<img class="fullimage" src="${esc(n.data)}" alt="">`,null,uiText('关闭')));break
 }
}
let clickedMenu='',blockClick=false
document.addEventListener('click',e=>{
 if(e.target.closest('[contenteditable],#markText'))return
 // A previous canvas release must not consume a fresh header or drawer tap.
 if(blockClick||eatRelease){
   blockClick=false;eatRelease=false
   if(!e.target.closest('header,#drawer'))return
 }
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
 if(spatialPreview()||e.button!==0||e.isPrimary===false||ghost||customLayout||!el||!['plain','note','list','link','goal','group','image','module','board','progress','table','dialogue'].includes(el.dataset.a))return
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
 // A new contact consumes the previous tap, even when the new gesture
 // eventually becomes a drag, a pinch or a long press.
 const previousWire=lastTap.wire?lastTap:null
 if(previousWire)lastTap={time:0}
 if(pendingLayout||settling)layout()
 cancelHold()
 if(!ready||switching||atlas||customLayout||e.button>2)return
 const preview=spatialPreview()
 let target=preview?stage:retargetOnPress&&e.target===stage&&!pointers.size&&!motionActive()?
    document.elementFromPoint(e.clientX,e.clientY)?.closest('#stage *')||stage:e.target
 retargetOnPress=false
 // On Android, tap adjustment sometimes moves a touch on a link to a
 // nearby card title. Keep ordinary card touches and buttons intact.
 let tappedWire
 if(e.pointerType==='touch'&&!pointers.size&&wirePlane&&!wirePlane.layer.hidden&&
    target.closest('.card')&&document.elementFromPoint(e.clientX,e.clientY)===stage){
   tappedWire=denseWireAt(localPoint(e))
   if(tappedWire)target=stage
 }
 const orbitMouse=b.view.three&&e.pointerType==='mouse'&&(e.button===2||e.button===0&&e.altKey)
 if(e.button===2&&!orbitMouse){noMenuBefore=0;return}
 if(e.button===1||orbitMouse)e.preventDefault()
 else if(!heldSpace&&mode==='select'&&target.closest('button,a,[data-a],[contenteditable],input,textarea,select')&&!target.closest('[data-wire]'))return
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
   gesture={type:'pinch',pinch,startScale:b.view.s,minimum:zoomFloor(undefined,undefined,pinch),anchor:cameraForView().atDepth(pinch.x,pinch.y)}
   return
 }
 const port=mode==='select'&&e.button===0&&!heldSpace&&!orbitMouse&&target.closest('.portGrip')
 if(port){
   const host=here(port.dataset.port)
   if(!host)return
   const q=planeFor(host)
   gesture={type:'port',node:host,start:p,corner:q.screen(q.w,0),id:e.pointerId,moved:false}
   stage.classList.add('wiring');e.preventDefault();return
 }
 const node=here(target.closest('.card')?.dataset.id)
 const mouse=e.pointerType==='mouse'
 const gripHit=node&&selected.size===1&&selected.has(node.id)&&target.closest('.card[data-resizable] .resizeGrip')
 const type=e.button===1||heldSpace?'pan':orbitMouse?'rotate':mode==='pen'?'draw':mode==='follow'?'pan':mode==='connect'?(node?'wire':'pan'):gripHit&&node?'resize':node?'move':mouse||e.shiftKey?'box':'pan'
 gesture={type,previewOnly:preview,start:p,view:{...b.view},cam:type==='box'?cameraNow:cameraForView(),node,shift:e.shiftKey,points:[p],moved:false,id:e.pointerId,field:target.closest('[data-write]')?.dataset.write,wire:!preview&&(target.closest('[data-wire]')?.dataset.wire||(!node&&!e.shiftKey&&(tappedWire??denseWireAt(p)))),aux:e.button!==0||orbitMouse,initial:e.shiftKey?[...selected]:[]}
 if(gesture.wire)gesture.previousWire=previousWire
 if(type==='box')e.preventDefault()
 if(type==='resize'){initResize(gesture);e.preventDefault();return}
 if(type==='draw'){inkSample(p,e);beginStroke(gesture);e.preventDefault();return}
 if(!mouse&&!node&&mode==='select'){
   const g=gesture
   holdTimer=setTimeout(()=>{if(g===gesture&&!g.moved&&pointers.size===1){g.type='box';g.boxHold=true;noMenuBefore=Date.now()+650;if(!g.wire)toast(preview?uiText('拖动框选卡片'):uiText('松开打开菜单，拖动框选卡片'))}},460)
 }
 if(type==='move'){
   const content=target.closest('.cardContent')
   const horizontal=target.closest('.dataScroll,.plot')
   if(horizontal&&horizontal.scrollWidth>horizontal.clientWidth+1&&selected.has(node.id)){
     gesture.horizontal=horizontal;gesture.initialX=horizontal.scrollLeft
   }
   if(!mouse&&selected.has(node.id)&&content&&content.scrollHeight>content.clientHeight+2&&!target.closest('.ctitle,.dragTag,.resizeGrip')&&(gesture.field||target.closest('.dataScroll,.boxList,.plot'))){
     gesture.scroll=content;gesture.scrollY=content.scrollTop
   }
   const ids=selected.has(node.id)?selected:new Set([node.id])
   const members=familyIds(ids)
   gesture.moving=b.items.filter(n=>members.has(n.id)).map(n=>({n,x:n.x,y:n.y,shift:n.shift||0}))
   if(b.view.three){
     const moving=new Set(gesture.moving.map(item=>item.n.id))
     for(const item of gesture.moving){
       const host=inkHost(item.n)
       if(host&&!moving.has(host.id))item.inkPlane=hostPlane(host,gesture.cam)
     }
   }
   gesture.d=positions.get(node.id)?.d||0
   gesture.grab=!!target.closest('.dragTag,.caption i,.moveInk,.textInk i')
   if(!mouse)gesture.touch=true
   if(!gesture.grab)scheduleMenu(e,node)
 }

}
function moveContact(e){
 const g=gesture
 if(!g||!pointers.has(e.pointerId))return
 const v=b.view
 // Keep input sampling free of layout reads once the stage is measured.
 const rect=(g.type==='pan'||g.type==='rotate'||g.type==='pinch'||g.type==='move'||g.type==='draw')?
    (g.flatRect??=stage.getBoundingClientRect()):null
 const p=rect?{x:e.clientX-rect.left,y:e.clientY-rect.top}:g.type==='box'?boxPoint(g,e):localPoint(e)
 pointers.set(e.pointerId,p)
 if(g.type==='pinch'){
   if(pointers.size<2)return
   const pinch=pinching()
   if(rect&&!v.three){
     v.s=clamp(g.startScale*pinch.d/g.pinch.d,Math.min(g.startScale,g.minimum),3)
     v.x=bound(g.anchor.x-(pinch.x-rect.width*.5)/v.s)
     v.y=bound(g.anchor.y-(pinch.y-rect.height*.5)/v.s)
   }else{
     const lens=g.zoomLens??={width:rect.width,height:rect.height,lens:cameraLens(v)}
     setViewScale(g.startScale*pinch.d/g.pinch.d,pinch.x,pinch.y,g.anchor,g.startScale,g.minimum,lens)
   }
   requestLayout();return
 }
 if(g.id!==e.pointerId)return
 if(!g.moved&&distance(p,g.start)<(g.type==='draw'||g.type==='resize'?1:e.pointerType==='touch'?6:3)){
   // A tip can press harder without travelling a pixel. Keep this a tap.
   if(g.type==='draw'&&e.pointerType==='pen'&&(g.brush==='pen'||g.brush==='marker'))extendStroke(g,inkSample(p,e))
   return
 }
 if(g.type==='port'){g.moved=true;updatePort(g,p);return}
 if(!g.moved){
   if(g.horizontal&&Math.abs(p.x-g.start.x)>Math.abs(p.y-g.start.y))g.type='scrollTable'
   else if(g.scroll&&Math.abs(p.y-g.start.y)>Math.abs(p.x-g.start.x))g.type='scrollCard'
   cancelHold()
   if(g.type==='resize')beginEdgeCheck(g)
   if(g.type==='move'){
     remember();liftOnPlane(g.node,g.moving)
     if(prefs().autoZoomFloor&&v.s<=editFloor()+1e-7&&insideRoom(editRoom()))g.fitOnDrop=undoStack.at(-1)
   }
   g.moved=true
   if(g.type==='move'){if(!selected.has(g.node.id))pickCard(g.node);elements.get(g.node.id)?.classList.add('moving')}
   if(['move','pan','rotate'].includes(g.type))stage.classList.add('grab')
 }
 if(g.type==='scrollTable'){g.horizontal.scrollLeft=g.initialX+(g.start.x-p.x)/Math.max(.06,positions.get(g.node.id).s);return}
 if(g.type==='scrollCard'){g.scroll.scrollTop=g.scrollY+(g.start.y-p.y)/Math.max(.08,g.view.s);return}
 if(g.type==='pan'&&mode==='connect')wirePoint=null
 if(g.type==='pan'||g.type==='move')projectDrag(g,p)
 if(g.type==='move'){
   // Without a possible destination, hit testing would only force layout.
   if((g.dropTargets??=b.items.some(n=>n.type==='board'||n.type==='goal'||n.type==='module')))hoverDestination(g,p)
 }
 if(g.type==='rotate'){
   v.yaw=wrap(g.view.yaw+(p.x-g.start.x)*Math.PI*2/Math.max(320,rect.width*.92))
   v.pitch=wrap(g.view.pitch-(p.y-g.start.y)*Math.PI*1.5/Math.max(280,rect.height))
   requestLayout()
 }
 if(g.type==='draw')extendStroke(g,inkSample(p,e))
 if(g.type==='resize')growCard(g,p)
 if(g.type==='box')queueBox(g,p)
}
let lastTap={time:0}
function endPointer(e){
 cancelHold()
 const g=gesture
 if(!pointers.has(e.pointerId))return
 pointers.delete(e.pointerId)
 if(!g||g.type!=='pinch'&&g.id!==e.pointerId)return
 if(g.type==='box'&&!g.moved&&e.type==='pointerup'&&distance(boxPoint(g,e),g.start)>=(e.pointerType==='touch'?6:3))g.moved=true
 if(g.type==='move'&&g.moved&&e.type==='pointerup'&&b.view.three)projectDrag(g,localPoint(e))
 const settled=flatContact(g)||!!flatGestureJob
 if(settled){
   gesture=null
   layout()
 }else{
   if(pendingLayout)layout()
   gesture=null
   if(g.type==='pinch'||b.view.three&&(g.type==='rotate'||g.type==='pan')){
     if(!(g.moved||g.type==='pinch')||!pauseProjection())requestLayout()
   }
 }
 stage.classList.remove('grab','sizing');$('#stroke').innerHTML='';$('#marquee').hidden=true
 if(rightOrbit){rightOrbit=false;noMenuBefore=Date.now()+220}
 if(g.type==='box'&&(g.moved||e.type==='pointercancel')){
   if(e.type==='pointercancel')cancelBox(g)
   else commitBox(g,boxPoint(g,e))
   return
 }
 clearHover();if(g.node)elements.get(g.node.id)?.classList.remove('moving')
 if(g.type==='port'){if(e.type==='pointercancel')clearPort();else finishPort(g,localPoint(e));return}
 if(settling&&['pinch','rotate','pan'].includes(g.type)){deferSave();return}
 if(e.type==='pointercancel'||g.type==='pinch'){
   const card=g.node&&elements.get(g.node.id);if(card)delete card.dataset.measure
   save();return
 }
 if(settled&&g.type==='pan'&&g.moved){save();return}
 const n=g.node,p=localPoint(e)
 if(g.previewOnly){
   if(g.moved)save()
   return
 }
 if(g.type==='draw'){finishStroke(g,inkSample(p,e));return}
 if(g.type==='resize'){endResize(g);return}
 if(g.aux){
   if(!g.moved&&e.button===2){if(n)cardMenu(n,e.clientX,e.clientY);else if(g.wire)openLine(g.wire,e);else boardMenu(e.clientX,e.clientY)}
   save();return
 }
 if(g.moved){
   if(g.type==='move'){
     if(dropIntoBoard(g,p)||dropInGoal(g,p)||dropInBox(g,p))return
     snapCard(g.node,g.moving.map(t=>t.n))
     const moving=new Set(g.moving.map(item=>item.n.id))
     const groups=b.items.filter(n=>n.type==='group').reverse()
     for(const t of g.moving)if(t.n.inkOwner&&!moving.has(t.n.inkOwner))adjustInk(t.n)
     for(const t of g.moving)if(!moving.has(t.n.parent))attachToGroup(t.n,groups)
     if(b.view.three)separateCards(g.moving.map(t=>t.n))
     if(panel==='edit')renderPanel(true)
     // Only an opt-in, committed drop can expand an already fully framed
     // board. Let the pointer finish first, and undo the move and pose together.
     if(g.fitOnDrop&&g.fitOnDrop===undoStack.at(-1)){
       const next=edgeFrame(g.view,editRoom())
       if(next){
         g.fitOnDrop.frame=canvasFrame(g.view)
         layout()
         glide(()=>{Object.assign(b.view,next);if(!preparingFlight){layout();save()}})
         return
       }
     }
   }
   layout();save();return
 }
 if(mode==='follow'&&g.type==='pan'){pickFollowTarget(p);return}
 if(mode==='connect'&&g.type==='pan'){changeMode('select');return}
 if(g.type==='wire'){
   // Ignore the compatibility click from this release. Otherwise it closes
   // the new type picker before the user has a chance to make a choice.
   if(n&&source&&source!==n.id){pauseClick();connect(source,n.id,false,p)}
   else if(!n)changeMode('select')
   else toast(uiText('请选择另一张卡片'))
   return
 }
 if(g.wire&&!n&&mode==='select'&&!heldSpace&&!g.shift){
   lastTap={time:0}
   if(g.boxHold){openLine(g.wire,e);return}
   // Both SVG and high-density Canvas use this path. A compatibility
   // click after pointerup must never count as a second tap.
   const prev=g.previousWire,now=performance.now(),kind=e.pointerType
   if(prev&&prev.board===b&&prev.wire===g.wire&&prev.kind===kind&&
      now-prev.time<380&&distance(prev.p,p)<(kind==='mouse'?12:23)){
     editWireCaption(g.wire)
   }else lastTap={time:now,p,kind,wire:g.wire,board:b}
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
   }else{
     if(liftOnPlane(n))deferSave()
     if(g.grab)pickCard(n);else tapCard(n,g,e)
   }
 }else{
   if(panel){selected.clear();closePanel(false);toolsState();return}
   if(selected.size){selected.clear();lastField=null;highlight();toolsState();return}
   const now=performance.now()
   if(now-lastTap.time<340&&lastTap.p&&distance(lastTap.p,p)<22){lastTap={time:0};add('plain',p)}
   else lastTap={time:now,p}
 }
}
attachContacts(stage,startContact,moveContact,endPointer)
stage.addEventListener('wheel',handleStageWheel,{passive:false})
function pasted(text,loc){
 text=text.trim();if(!text)return
 if(/^https?:\/\//i.test(text)&&urlOf(text))add('link',loc,{url:text})
 else add('plain',loc,{text})
}
stage.addEventListener('dragover',e=>{e.preventDefault();e.dataTransfer.dropEffect=spatialPreview()?'none':'copy'})
stage.addEventListener('drop',e=>{
 e.preventDefault()
 if(spatialPreview())return
 const f=[...e.dataTransfer.files];if(f.length)addFiles(f,localPoint(e));else pasted(e.dataTransfer.getData('text/plain'),localPoint(e))
})
document.addEventListener('paste',e=>{
 if(!ready||modal.open||e.target.closest('input,textarea,select,[contenteditable]'))return
 if(spatialPreview()){e.preventDefault();return}
 const files=[...e.clipboardData.files]
 if(files.length)addFiles(files);else pasted(e.clipboardData.getData('text/plain'))
})
document.addEventListener('keydown',e=>{
 if(e.isComposing||modal.open||!ready||switching)return
 const key=e.key.toLowerCase(),mod=e.ctrlKey||e.metaKey
 if(key==='escape'){if(gesture?.type==='box'){cancelBox(gesture);return}if(gesture?.type==='port'){abortPort();pauseClick();return}menu.hidden=true;changeMode('select');return}
 if(spatialPreview()&&!e.target.closest('input,textarea,select,[contenteditable]')&&
    (mod&&key==='a'||key==='p'||stage.contains(e.target)&&key==='enter')){
   e.preventDefault();return
 }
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
 if(e.altKey&&key==='arrowleft'&&goParent()){e.preventDefault();return}
 if(mod&&key==='a'){e.preventDefault();selectAllCards();return}
 if(mod&&key==='k'){e.preventDefault();openPanel('search','','#query');return}
 if(mod&&['z','y'].includes(key)){e.preventDefault();historyStep(key==='z'&&!e.shiftKey);return}
 if(mod&&key==='d'){e.preventDefault();doAction('duplicate');return}
 if(key==='delete'||key==='backspace'){e.preventDefault();doAction('delete');return}
 if((key==='enter'||key==='f2')&&e.target.dataset.wire&&e.target.closest('#wires')){
   e.preventDefault()
   if(key==='f2')editWireCaption(e.target.dataset.wire)
   else openLine(e.target.dataset.wire)
   return
 }
 if(key==='enter'&&e.target.classList.contains('card')){
   const n=here(e.target.dataset.id)
   if(n?.type==='board'){e.preventDefault();openBoardCard(n)}else if(n)editHere(n,n.type==='plain'?'text':'title')
 }
 if(key===' '&&!e.target.closest('button')){e.preventDefault();heldSpace=true;stage.classList.add('hand')}
 if(!mod&&key==='f'&&!e.repeat)openAtlas()
 if(!mod&&key==='v')changeMode('select')
 if(!mod&&key==='p')changeMode(mode==='pen'?'select':'pen')
})
window.addEventListener('keyup',e=>{if(e.key===' '&&heldSpace){heldSpace=false;toolsState()}})
window.addEventListener('blur',()=>{heldSpace=false;rightOrbit=false;cancelBox(gesture);pointers.clear();gesture=null;if(ready)requestLayout();stage.classList.remove('sizing','grab');$('#marquee').hidden=true;$('#stroke').innerHTML='';if(ready)toolsState()})
window.addEventListener('resize',()=>{menu.hidden=true;if(ready)toolsState()})
new ResizeObserver(()=>{resetFlatContact();if(sceneState)sceneState.plan=null;layout()}).observe(stage)
attachControls();setupMemo();bindWorkspace();setupControls();setupDockGuard();initInputTools();setupSphere();setupConditions();load()

function refreshEdit(selector=''){
 renderCards();renderPanel(true);save()
 if(selector)focusField(selector)
}

function depthLayout(){
 const references=b.items.flatMap(n=>n.rows.filter(r=>r.kind==='ref'&&here(r.ref)).map(r=>r.ref))
 if(!references.length){toast(uiText('关联清单或子目标后即可自动分层'));return}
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
   if(n.type==='group')for(const t of b.items)if(t.parent&&rootLayer(t)===n&&levels.has(t.id))level=Math.min(level??Infinity,levels.get(t.id))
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
     n.manualLayer=true;n.z=level<0?0:clamp(1-level,-5,5);n.shift=0
     for(const t of b.items)if(t===n||t.parent&&rootLayer(t)===n){t.x+=dx;t.y+=dy}
     y+=h
   }
   x+=w+118
 }
 Object.assign(b.view,{three:true,pitch:.28,yaw:-.46})
 renderCards();toolsState();fitAfterEdit();layout();save();toast(uiText('已按目标关联分层，可撤销'))
}
