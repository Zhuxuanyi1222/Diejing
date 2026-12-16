
'use strict'
Object.assign(icons,{
 sixDots:'M9 5h.01M15 5h.01M9 12h.01M15 12h.01M9 19h.01M15 19h.01',
 progress:'M2 9q0-2 2-2h16q2 0 2 2v6q0 2-2 2H4q-2 0-2-2ZM6 10v4m3-4v4m3-4v4',
 panels:'M3 5q0-2 2-2h14q2 0 2 2v14q0 2-2 2H5q-2 0-2-2ZM3 9h18M14 9v12'
})
let settingPage='look',customLayout=false,layoutMove=null,layoutPending=0,loadedFace=''
const families={
 sans:'-apple-system,BlinkMacSystemFont,"Segoe UI","PingFang SC","Microsoft YaHei","Noto Sans CJK SC",sans-serif',
 serif:'"Source Han Serif SC","Noto Serif CJK SC","Songti SC",SimSun,serif',
 rounded:'ui-rounded,"Arial Rounded MT Bold","Hiragino Maru Gothic ProN","YouYuan",sans-serif',
 mono:'ui-monospace,"Cascadia Mono","SFMono-Regular",Consolas,monospace',
 local:'"Diejing Local",sans-serif'
}
const fontNames={sans:'系统黑体',serif:'宋体 / 衬线',rounded:'圆体',mono:'等宽字体',local:'导入的字体'}
const zones={toolbar:'创作工具栏',history:'撤销与重做',viewtools:'缩放工具',flip:'视图切换',orbitHud:'环绕工具',sphere:'三维球',selection:'卡片操作栏',modebar:'批注工具栏'}
const safeColor=v=>/^#[0-9a-f]{6}$/i.test(v)?v:''
function appearance(p){
 return {imageNames:!!p.imageNames,snap:!!p.snap,contrast:!!p.contrast,cardGlass:!!p.cardGlass,material:p.material==='clear'?'clear':'frost',face:Object.prototype.hasOwnProperty.call(families,p.face)?p.face:'sans',titleColor:safeColor(p.titleColor),textColor:safeColor(p.textColor),
 thickness:val(p.thickness,4,52,22),fontSize:val(p.fontSize,12,23,15),dockGuard:p.dockGuard!==false,positions:p.positions||{},hidden:p.hidden||{},tools:{...extraToolDefaults,...(p.tools||{}),insert:false},order:Array.isArray(p.order)?p.order:[],labels:p.labels!==false}
}
function styleCard(n,el){
 const p=prefs()
 el.style.setProperty('--ct',p.contrast?'var(--ink)':safeColor(n.titleColor)||p.titleColor||'var(--ink)')
 el.style.setProperty('--cb',p.contrast?'var(--ink)':safeColor(n.textColor)||p.textColor||'var(--body)')
 el.style.setProperty('--cardFace',families[n.face]||families[p.face])
}
function applyDesign(){
 const p=prefs()
 document.documentElement.style.setProperty('--fontCard',p.fontSize+'px')
 document.documentElement.style.setProperty('--uiFont',families[p.face])
 document.documentElement.dataset.labels=p.labels
 if(data.localFace&&loadedFace!==data.localFace.name)installFace(data.localFace).catch(()=>toast('本地字体加载失败，已使用系统字体'))
 for(const n of b.items){const el=elements.get(n.id);if(el)styleCard(n,el)}
 updateLayout()
}
async function installFace(f){
 const face=new FontFace('Diejing Local','url('+f.data+')')
 await face.load()
 for(const old of document.fonts)if(old.family==='Diejing Local')document.fonts.delete(old)
 document.fonts.add(face);loadedFace=f.name
 if(b){updateLayout();layout()}
}
async function importFace(e){
 const file=e.target.files?.[0];e.target.value=''
 if(!file)return
 if(!/\.(ttf|otf|woff2?)$/i.test(file.name)||file.size>30*1024*1024){toast('请选择 30 MB 以内的 TTF、OTF、WOFF 或 WOFF2 字体');return}
 try{
   const f={data:(await readFile(file)).replace(/^data:[^,]*,/,'data:application/octet-stream;base64,'),name:file.name}
   await installFace(f);data.localFace=f;setPref('face','local');toast('已应用字体')
 }catch{toast('无法加载该字体，请换一个字体文件')}
}
function typeSelect(obj,individual){
 const pairs=Object.entries(fontNames).filter(([k])=>k!=='local'||data.localFace)
 if(individual)pairs.unshift(['','跟随全局字体'])
 return `<label class="typeSelect"><span>字体</span><select aria-label="${individual?'此卡片字体':'全局字体'}" data-typeface="${individual?'card':'all'}">${options(pairs,obj.face||'')}</select></label>`
}
function paletteRows(obj,where){
 const colors=['#17191d','#f6f7fa','#8b929c','#d05f50','#ab7626','#24856b','#347ac9','#8761cc']
 return ['titleColor','textColor'].map((k,i)=>{
   const title=i?'正文颜色':'标题颜色',x=safeColor(obj[k]),attrs=`data-where="${where}" data-key="${k}"`
   return `<div class="inkField"><div class="spread"><span>${title}</span><label class="hexField"><input type="text" maxlength="7" spellcheck="false" aria-label="${title}色值" placeholder="自动" value="${x}" data-hex="true" ${attrs}></label></div>
   <div class="inkPalette">${colors.map(c=>`<button data-a="paintColor" ${attrs} data-color="${c}" title="${title} ${c}" style="--pigment:${c}" aria-pressed="${c===x}"></button>`).join('')}<button data-a="paintColor" ${attrs} data-color="" class="neutral" aria-label="重置${title}">${ic('reset',15)}</button></div></div>`
 }).join('')
}
function segments(k,items,value){
 return `<div class="segments">${items.map(([v,t])=>`<button data-a="pref" data-key="${k}" data-value="${v}" aria-pressed="${v===value}">${t}</button>`).join('')}</div>`
}
function glassSetting(p){
 if(p.contrast)return '<p class="tiny">高对比度已开启，暂时使用不透明面板和黑白文字。关闭后恢复玻璃效果和自选文字颜色。</p>'
 return p.glass?`<div class="glassChoices">${segments('material',[['frost','毛玻璃'],['clear','高透明玻璃']],p.material)}</div>`:''
}
function prefTabs(){
 return `<div class="prefTabs">${[['look','外观'],['type','字体'],['layout','布局'],['canvas','画布'],['files','数据']].map(([k,s])=>`<button data-a="prefTab" data-page="${k}" aria-pressed="${settingPage===k}">${s}</button>`).join('')}</div>`
}
function appearancePanel(p,toggle,slider){
 const cmd=(a,i,s)=>action(a,i,s,'settingAction')
 const z=(key,label,on,prefix='zone')=>`<button class="zoneToggle" role="switch" aria-checked="${on}" data-a="${prefix}" data-key="${key}">${ic(on?'check':'plus',15)}${label}</button>`
 return `<section data-page="type"><h3>全局字体</h3>${typeSelect(p,false)}${slider('fontSize','卡片字号',12,23,p.fontSize)}
 <div class="settingsGrid">${cmd('importFont','import','导入字体')}${data.localFace?cmd('removeFont','close','移除字体'):''}</div><p class="tiny">${data.localFace?esc(data.localFace.name):'支持 TTF、OTF、WOFF、WOFF2，实际字形取决于设备。'}</p>
 <h3>默认文字颜色</h3>${paletteRows(p,'all')}<p class="tiny">${p.contrast?'高对比度已开启，关闭后恢复自选颜色。':'支持六位十六进制色值。长按或右键点击卡片可单独调整。'}</p></section>
 <section data-page="layout"><h3>界面布局</h3>${toggle('dockGuard','任务栏防误触',p.dockGuard)}
 <p class="tiny">触屏点一次选中工具，再点一次执行。拖到画布可直接创建。</p>
 <div class="settingsGrid">${cmd('arrangeUI','panels','移动组件')}${cmd('resetUI','reset','恢复默认布局')}</div>
 <h3>显示组件</h3><div class="settingsGrid">${Object.entries(zones).map(([k,v])=>z(k,v,!p.hidden[k])).join('')}</div>
 <div class="toolHeading"><h3>任务栏顺序</h3><button data-a="resetToolOrder" class="textbtn">${ic('reset',15)}恢复顺序</button></div>
 ${toggle('labels','显示工具文字',p.labels)}
 <p class="tiny">拖动左侧手柄或用上下按钮排序。点眼睛可隐藏工具。屏幕放不下的工具和已隐藏的工具都在「插入」中。</p>
 ${toolOrderSettings(p)}
 <p class="tiny">横屏和竖屏分别保存组件位置。</p></section>`
}
function setColor(where,key,c){
 if(!['titleColor','textColor'].includes(key))return
 const obj=where==='card'?current():prefs();if(!obj)return
 if(where==='card')remember()
 obj[key]=safeColor(c)
 if(where==='card'){obj.formOpen=true;styleCard(obj,elements.get(obj.id))}else applyDesign()
 renderPanel(true);layout();save()
}
function handleSettingInput(el,finish){
 if(el.dataset.hex){
   if(finish){
     const v=el.value.trim().replace(/^#?/,'#')
     if(v!=='#'&&!safeColor(v)){toast('请输入六位颜色值');return true}
     setColor(el.dataset.where,el.dataset.key,v)
   }
   return true
 }
 if(el.dataset.typeface){
   if(el.dataset.typeface==='all')setPref('face',el.value)
   else if(current()){
     remember();current().face=el.value;styleCard(current(),elements.get(current().id));layout();save()
   }
   return true
 }
 if(el.dataset.meter){updateMeter(el,finish);return true}
 return false
}
function progressControl(n,index,value){
 const v=clamp(+value||0,0,100),text=ratioStr(v/100)
 if(n.type!=='progress'||index!==-1)return `<div class="fixedProgress" role="progressbar" aria-valuenow="${v}" aria-label="条件进度">${progress({value:v/100})}<output>${text}</output></div>`
 return `<div class="progressControl"><input data-id="${n.id}" data-meter="-1" aria-label="手动进度" type="range" min="0" max="100" step="0.1" value="${v}" style="--filled:${v}%"><output>${text}</output></div>`
}
function goalControls(n,m){
 return m.parts.some(p=>p.r.kind==='number')?'':action('numericProgress','progress','添加数值条件','textbtn makeMeter',`data-id="${n.id}"`)
}
function updateMeter(el,finish){
 const n=here(el.dataset.id)
 if(!n||n.type!=='progress'||el.dataset.meter!=='-1')return
 if(!finish){
   if(!el._held){remember();el._held=true}
   n.progress=clamp(+el.value||0,0,100)
   el.style.setProperty('--filled',n.progress+'%');el.nextElementSibling.textContent=ratioStr(n.progress/100)
   refreshCharts(n)
   if(!el._save)el._save=setTimeout(()=>{save();el._save=0},220)
 }else{
   clearTimeout(el._save);el._held=false;renderCards();save()
 }
}

const orientationKey=()=>innerWidth>innerHeight?'wide':'tall'
function placeZone(el,pos){
 const area=$('#area')
 if(!pos){el.classList.remove('relocated');el.style.removeProperty('--ux');el.style.removeProperty('--uy');return}
 const maxX=Math.max(0,area.clientWidth-el.offsetWidth-12),maxY=Math.max(0,area.clientHeight-el.offsetHeight-12)
 el.style.setProperty('--ux',Math.round(6+clamp(pos[0],0,1)*maxX)+'px')
 el.style.setProperty('--uy',Math.round(6+clamp(pos[1],0,1)*maxY)+'px')
 el.classList.add('relocated')
}
function updateLayout(){
 if(!prefs())return
 const p=prefs(),loc=p.positions[orientationKey()]||{}
 for(const key of Object.keys(zones)){
   const el=$('#'+key);if(!el)continue
   el.classList.toggle('zoneOff',!!p.hidden[key]&&!customLayout&&(key!=='modebar'||mode!=='connect'&&selected.size<2))
   if(!el.hidden||customLayout)placeZone(el,loc[key])
 }
 $('#finishMode').hidden=customLayout||!!panel||!p.hidden.modebar||mode!=='pen'
 placeTools(p)
 if(!layoutPending)layoutPending=requestAnimationFrame(()=>{
   layoutPending=0
   if(customLayout)return
   for(const [k,pos] of Object.entries(loc)){const el=$('#'+k);if(el&&!el.hidden&&zones[k])placeZone(el,pos)}
 })
}
function hideEditBars(){
 $('#layoutInfo').hidden=true
 document.body.classList.remove('customizing')
 customLayout=false;layoutMove=null
 for(const k of Object.keys(zones)){
   const el=$('#'+k);el.classList.remove('editingZone')
   if(el.dataset.wasHidden!==undefined){el.hidden=el.dataset.wasHidden==='true';delete el.dataset.wasHidden}
 }
 toolsState();layout();save()
}
function startLayout(){
 changeMode('select');stopOrbit()
 customLayout=true
 $('#layoutInfo').hidden=false;document.body.classList.add('customizing')
 for(const k of Object.keys(zones)){
   const el=$('#'+k)
   el.dataset.wasHidden=String(el.hidden)
   el.dataset.zone=zones[k]
   if(prefs().hidden[k]){el.hidden=true;continue}
   el.hidden=false;el.classList.add('editingZone')
 }
 $('#modebar').innerHTML=brushControls()+action('stop','check','完成','primary')
 const sel=$('#selection')
 sel.innerHTML='<span class="layoutLabel">卡片操作栏</span>'
 const hud=$('#orbitHud')
 if(!hud.querySelector('button')){
   const v=b.view,prev=v.three
   v.three=true;refreshOrbit();v.three=prev
 }
 $('#sphere').classList.toggle('editBall',true)
 $('#sphere').hidden=!!prefs().hidden.sphere;hud.hidden=!!prefs().hidden.orbitHud
 updateLayout()
 const defaults=orientationKey()==='wide'?{selection:[.5,.77],modebar:[.5,.24],sphere:[.98,.15],orbitHud:[.5,.02]}:{selection:[.5,.79],modebar:[.5,.28],sphere:[.96,.42],orbitHud:[.5,.13]}
 for(const [k,pos] of Object.entries(defaults))if(!prefs().positions[orientationKey()]?.[k])placeZone($('#'+k),pos)
 drawSphere(true)
}
function setupControls(){
 setupToolOrder()
 $('#fontFile').onchange=importFace
 document.body.insertAdjacentHTML('beforeend',`<div id="layoutInfo" hidden><span>拖动组件</span>${action('editReset','reset','重置','textbtn')}${action('finishUI','check','完成','primary')}</div>`)
 window.addEventListener('resize',()=>{if(customLayout)hideEditBars();if(ready)updateLayout()})
 document.addEventListener('keydown',e=>{if(customLayout&&e.key==='Escape'){e.preventDefault();e.stopImmediatePropagation();hideEditBars()}},true)
 const selectedZone=e=>e.target.closest('.editingZone')
 document.addEventListener('pointerdown',e=>{
   if(!customLayout||e.target.closest('#layoutInfo'))return
   e.stopImmediatePropagation();e.preventDefault()
   const el=selectedZone(e);if(!el)return
   const rect=el.getBoundingClientRect()
   layoutMove={el,x:e.clientX-rect.left,y:e.clientY-rect.top,id:e.pointerId}
   el.setPointerCapture(e.pointerId)
 },true)
 document.addEventListener('pointermove',e=>{
   if(!customLayout||!layoutMove||layoutMove.id!==e.pointerId)return
   e.preventDefault();e.stopImmediatePropagation()
   const {el,x,y}=layoutMove,rect=$('#area').getBoundingClientRect()
   const pos=[clamp((e.clientX-rect.left-x-6)/Math.max(1,rect.width-el.offsetWidth-12),0,1),clamp((e.clientY-rect.top-y-6)/Math.max(1,rect.height-el.offsetHeight-12),0,1)]
   const k=orientationKey(),p=prefs().positions
   if(!p[k])p[k]={}
   p[k][el.id]=pos
   placeZone(el,pos)
 },{capture:true,passive:false})
 for(const event of ['pointerup','pointercancel'])document.addEventListener(event,e=>{
   if(!customLayout||e.target.closest('#layoutInfo'))return
   e.stopImmediatePropagation();layoutMove=null
 },true)
 document.addEventListener('click',e=>{
   if(customLayout&&!e.target.closest('#layoutInfo')){e.preventDefault();e.stopImmediatePropagation()}
 },true)
}
function handleControls(act,d,el){
 const p=prefs()
 switch(act){
 case 'moveTool':{
   const order=toolPlan(p).order
   const from=order.indexOf(d.key)
   moveTool(order,from,from+Number(d.step),true);return true
 }
 case 'resetToolOrder':p.order=[];updateLayout();renderPanel(true);save();return true
 case 'prefTab':settingPage=d.page;renderPanel();return true
 case 'paintColor':setColor(d.where,d.key,d.color);return true
 case 'importFont':$('#fontFile').click();return true
 case 'removeFont':delete data.localFace;loadedFace='';for(const f of document.fonts)if(f.family==='Diejing Local')document.fonts.delete(f);setPref('face','sans');return true
 case 'numericProgress':{
   const n=here(d.id);if(!n)return true
   endTyping();remember();n.rows.push(row('number','进度'));renderCards();pickCard(n);save();return true
 }
 case 'zone':case 'toolVisible':{
   const obj=act==='zone'?p.hidden:p.tools
   obj[d.key]=!obj[d.key];renderPanel(true);updateLayout();save();return true
 }
 case 'arrangeUI':startLayout();return true
 case 'finishUI':hideEditBars();return true
 case 'editReset':p.positions={};hideEditBars();startLayout();return true
 case 'resetUI':p.positions={};p.hidden={};p.tools={};p.order=[];p.labels=true;applyPrefs();renderPanel(true);save();toast('已恢复默认布局');return true
 }
 return false
}

// Entries hidden by narrow screens are not user preferences. Recompute them
// on resize while keeping explicit positions and hidden-item choices intact.
const extraToolDefaults={progress:true,bars:true,pie:true,table:true}
function toolPlan(p){
 const width=$('#area').clientWidth||innerWidth
 const mobile=width<=700
 // History and zoom live at the edges. The editing dock stays centered.
 const dockSpan=Math.min(mobile?430:612,Math.max(94,width-16))
 const available=dockSpan-(mobile?14:20)
 const count=Math.max(2,Math.floor(available/(mobile?40:49)))
 let keys=toolsList.filter(k=>k!=='|')
 if(count<keys.length){
   const short=['plain','list','image',...(count>5?['pen']:[]),...(count>6?['module']:[]),'insert','goal']
   keys=[...new Set([...short.filter(k=>keys.includes(k)),...keys])]
 }
 keys=[...new Set([...keys,...Object.keys(extraToolDefaults)])]
 const order=[...new Set([...p.order.filter(k=>keys.includes(k)),...keys])]
 const visible=order.filter(k=>k!=='insert'&&!p.tools[k]).slice(0,count-1)
 visible.push('insert')
 const overflow=order.filter(k=>!visible.includes(k))
 const size=Math.min(mobile?54:68,Math.floor(available/visible.length))
 return {order,visible,overflow,size,dockSpan,available}
}
function insertOverflow(){
 return toolPlan(prefs()).overflow
}
function toolOrderSettings(p){
 const {order,overflow}=toolPlan(p)
 return `<ol class="toolOrder" aria-label="自定义任务栏顺序">${order.map((key,i)=>{
   const label=names[key],base=`data-key="${key}"`
   const step=(d,title,icon,disable)=>`<button type="button" data-a="moveTool" ${base} data-step="${d}" aria-label="${title}${label}" title="${title}${label}" ${disable?'disabled':''}>${ic(icon,17)}</button>`
   const visibility=key==='insert'?'<small class="toolFixed">常显</small>':`<button type="button" data-a="toolVisible" ${base} role="switch" aria-checked="${!p.tools[key]}" aria-label="显示${label}" title="${p.tools[key]?'显示':'隐藏'}${label}">${ic(p.tools[key]?'hidden':'eye',17)}</button>`
   return `<li data-tool="${key}" class="${p.tools[key]?'toolMuted':''}">
    <span class="toolGrip" title="拖动调整${label}顺序" aria-hidden="true">${ic('sixDots',18)}</span>
    <span class="toolName">${ic(key,16)}${label}</span>
    ${overflow.includes(key)&&!p.tools[key]?'<small>插入</small>':''}
    ${step(-1,'上移','fold',!i)}${step(1,'下移','down',i===order.length-1)}${visibility}</li>`
 }).join('')}</ol>`
}
function placeTools(p){
 const {order,visible,size,dockSpan,available}=toolPlan(p)
 const area=$('#area')
 area.style.setProperty('--dockSpan',dockSpan+'px')
 const signature=order.join(' ')
 if(toolbar.dataset.order!==signature){
   const existing=new Map(Array.from(toolbar.querySelectorAll('button'),el=>[el.dataset.a,el]))
   for(const key of order){
     const button=existing.get(key)
     if(button)toolbar.append(button)
     else toolbar.insertAdjacentHTML('beforeend',`<button data-a="${key}" aria-label="${names[key]}" title="${names[key]}">${ic(key,22)}<span>${names[key]}</span></button>`)
   }
   const short={module:'收纳',progress:'进度',bars:'柱图',pie:'饼图'}
   for(const button of toolbar.querySelectorAll('button')){
     const label=short[button.dataset.a]
     if(label)button.querySelector('span').textContent=label
   }
   toolbar.dataset.order=signature
 }
 for(const button of toolbar.querySelectorAll('button'))button.hidden=!visible.includes(button.dataset.a)
 toolbar.style.setProperty('--toolWidth',size+'px')
 const sel=$('#selection')
 const captions={memo:'备注',startEdge:'关系线',duplicate:'复制',delete:'删除',cardMenu:'更多',stop:'取消'}
 const actions=sel.querySelectorAll('button[data-a]')
 const hiddenActions=['duplicate','delete','startEdge','memo'].slice(0,Math.max(0,actions.length-Math.floor(available/40)))
 for(const el of actions){
   const key=el.dataset.a
   el.hidden=hiddenActions.includes(key)
   if(!captions[key]||el.querySelector('.dockCaption'))continue
   if(key==='memo'||key==='startEdge'){
     el.title=key==='memo'?'查看备注':captions[key]
     el.setAttribute('aria-label',el.title)
   }
   for(const child of Array.from(el.childNodes))if(child.nodeType===3)child.remove()
   const caption=document.createElement('span')
   caption.className='dockCaption';caption.textContent=captions[key]
   el.append(caption)
 }
 if(typeof syncDockGuard==='function')syncDockGuard()
}
function moveTool(order,from,to,refocus=false){
 if(from<0||from>=order.length||to<0||to>=order.length||to===from)return
 const key=order.splice(from,1)[0]
 order.splice(to,0,key)
 prefs().order=order
 updateLayout();renderPanel(true);save()
 if(refocus){
   const row=drawer.querySelector(`.toolOrder [data-tool="${key}"]`)
   const button=row?.querySelector(`button[data-step="${to>from?1:-1}"]:not(:disabled)`)||row?.querySelector('button:not(:disabled)')
   if(button){button.focus({preventScroll:true});button.scrollIntoView({block:'nearest'})}
 }
}
function setupToolOrder(){
 let drag=null
 function preview(){
   if(!drag)return
   const d=drag
   if(!d.list.isConnected){finish();return}
   const rect=d.body.getBoundingClientRect()
   const delta=d.y<rect.top+32?-8:d.y>rect.bottom-32?8:0
   if(delta)d.body.scrollTop+=delta
   const shift=clamp(d.y-d.start+d.body.scrollTop-d.scroll,-d.from*d.h,(d.rows.length-1-d.from)*d.h)
   d.to=d.from+Math.round(shift/d.h)
   d.rows.forEach((r,i)=>{
     const move=i===d.from?shift:i>d.from&&i<=d.to?-d.h:i<d.from&&i>=d.to?d.h:0
     r.style.transform=`translateY(${move}px)`
   })
   if(delta&&!d.frame)d.frame=requestAnimationFrame(()=>{d.frame=0;if(drag===d)preview()})
 }
 function finish(commit=false){
   if(!drag)return
   const d=drag;drag=null
   if(d.frame)cancelAnimationFrame(d.frame)
   d.list.classList.remove('reordering')
   d.rows[d.from].classList.remove('dragging')
   for(const r of d.rows)r.style.removeProperty('transform')
   if(commit&&d.list.isConnected)moveTool(d.rows.map(el=>el.dataset.tool),d.from,d.to)
 }
 drawer.addEventListener('pointerdown',e=>{
   const handle=e.target.closest('.toolOrder .toolGrip')
   if(e.button!==0||!handle||drag)return
   e.preventDefault()
   const list=handle.closest('.toolOrder'),rows=Array.from(list.children),body=$('#panelBody')
   const row=handle.closest('li'),from=rows.indexOf(row)
   const h=row.getBoundingClientRect().height
   if(!h)return
   drag={id:e.pointerId,list,rows,from,to:from,h,body,start:e.clientY,y:e.clientY,scroll:body.scrollTop}
   list.classList.add('reordering');row.classList.add('dragging')
   try{handle.setPointerCapture(e.pointerId)}catch{}
 })
 window.addEventListener('pointermove',e=>{
   if(!drag||e.pointerId!==drag.id)return
   e.preventDefault();drag.y=e.clientY;preview()
 },{passive:false})
 for(const name of ['pointerup','pointercancel','lostpointercapture'])window.addEventListener(name,e=>{
   if(drag?.id===e.pointerId)finish(name==='pointerup')
 })
 window.addEventListener('blur',()=>finish())
}
