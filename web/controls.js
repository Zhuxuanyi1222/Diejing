
'use strict'
let settingPage='look',customLayout=false,layoutMove=null,layoutPending=0,loadedFace=''
const families={
 sans:'-apple-system,BlinkMacSystemFont,"Segoe UI","PingFang SC","Microsoft YaHei","Noto Sans CJK SC",sans-serif',
 serif:'"Source Han Serif SC","Noto Serif CJK SC","Songti SC",SimSun,serif',
 rounded:'ui-rounded,"Arial Rounded MT Bold","Hiragino Maru Gothic ProN","YouYuan",sans-serif',
 mono:'ui-monospace,"Cascadia Mono","SFMono-Regular",Consolas,monospace',
 local:'"Diejing Local",sans-serif'
}
let fontNames
bindLanguage(()=>{fontNames={sans:uiText('系统黑体'),serif:uiText('宋体 / 衬线'),rounded:uiText('圆体'),mono:uiText('等宽字体'),local:uiText('导入的字体')}})
let zones
bindLanguage(()=>{zones={toolbar:uiText('创作工具栏'),history:uiText('撤销与重做'),viewtools:uiText('缩放工具'),flip:uiText('视图切换'),orbitPod:uiText('三维球与播放'),selection:uiText('卡片操作栏'),modebar:uiText('批注工具栏'),multiTools:uiText('多选操作')}})
const safeColor=v=>/^#[0-9a-f]{6}$/i.test(v)?v:''
function appearance(p){
 // The ball and transport now share the saved sphere location.
 for(const loc of Object.values(p.positions||{})){
   if(!loc||typeof loc!=='object')continue
   if(!loc.orbitPod&&loc.sphere)loc.orbitPod=loc.sphere
   delete loc.sphere;delete loc.orbitHud
 }
 if(p.hidden){
   if(p.hidden.orbitPod===undefined)p.hidden.orbitPod=!!(p.hidden.sphere&&p.hidden.orbitHud)
   delete p.hidden.sphere;delete p.hidden.orbitHud
 }
 return {layouts:p.layouts&&typeof p.layouts==='object'?p.layouts:{},stepResize:p.stepResize!==false,resizeStep:Math.round(val(p.resizeStep,1,6000,20)),cardLimit:Math.round(val(p.cardLimit,600,6000,1600)/100)*100,
 imageNames:!!p.imageNames,snapDefaultOn:true,snap:p.snap!==false,contrast:!!p.contrast,material:p.material==='clear'?'clear':'frost',face:Object.prototype.hasOwnProperty.call(families,p.face)?p.face:'sans',titleColor:safeColor(p.titleColor),textColor:safeColor(p.textColor),
 thickness:val(p.thickness,4,52,22),fontSize:val(p.fontSize,12,23,15),dockGuard:p.dockGuard!==false,positions:p.positions||{},hidden:p.hidden||{},tools:{...extraToolDefaults,...(p.tools||{}),insert:false},order:Array.isArray(p.order)?p.order:[],labels:p.labels!==false}
}
function styleCard(n,el){
 const p=prefs()
 const title=p.contrast?'var(--ink)':safeColor(n.titleColor)||p.titleColor||'var(--ink)'
 const body=p.contrast?'var(--ink)':safeColor(n.textColor)||p.textColor||'var(--body)'
 const face=families[n.face]||families[p.face]
 if(el._titleInk!==title){el.style.setProperty('--ct',title);el._titleInk=title}
 if(el._bodyInk!==body){el.style.setProperty('--cb',body);el._bodyInk=body}
 if(el._fontStack!==face){el.style.setProperty('--cardFace',face);el._fontStack=face}
}
function applyDesign(){
 const p=prefs()
 document.documentElement.style.setProperty('--fontCard',p.fontSize+'px')
 document.documentElement.style.setProperty('--inkDefault',safeColor(p.textColor)||'var(--body)')
 document.documentElement.style.setProperty('--inkContrast',p.contrast?'var(--ink)':'')
 document.documentElement.dataset.labels=p.labels
 if(data.localFace&&loadedFace!==data.localFace.name)installFace(data.localFace).catch(()=>toast(uiText('本地字体加载失败，已使用系统字体')))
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
 if(!/\.(ttf|otf|woff2?)$/i.test(file.name)||file.size>30*1024*1024){toast(uiText('请选择 30 MB 以内的 TTF、OTF、WOFF 或 WOFF2 字体'));return}
 try{
   const f={data:(await readFile(file)).replace(/^data:[^,]*,/,'data:application/octet-stream;base64,'),name:file.name}
   await installFace(f);data.localFace=f;setPref('face','local');toast(uiText('已应用字体'))
 }catch{toast(uiText('无法加载该字体，请换一个字体文件'))}
}
function typeSelect(obj,individual){
 const pairs=Object.entries(fontNames).filter(([k])=>k!=='local'||data.localFace)
 if(individual)pairs.unshift(['',uiText('跟随全局字体')])
 return `<label class="typeSelect"><span>${uiText('字体')}</span><select aria-label="${individual?uiText('此卡片字体'):uiText('全局字体')}" data-typeface="${individual?'card':'all'}">${options(pairs,obj.face||'')}</select></label>`
}
function paletteRows(obj,where){
 const colors=['#17191d','#f6f7fa','#8b929c','#d05f50','#ab7626','#24856b','#347ac9','#8761cc']
 return ['titleColor','textColor'].map((k,i)=>{
   const title=i?uiText('正文颜色'):uiText('标题颜色'),x=safeColor(obj[k]),attrs=`data-where="${where}" data-key="${k}"`
   return `<div class="inkField"><div class="spread"><span>${title}</span><label class="hexField"><input type="text" maxlength="7" spellcheck="false" aria-label="${title}${uiText('色值')}" placeholder="${uiText('自动')}" value="${x}" data-hex="true" ${attrs}></label></div>
   <div class="inkPalette">${colors.map(c=>`<button data-a="paintColor" ${attrs} data-color="${c}" title="${title} ${c}" style="--pigment:${c}" aria-pressed="${c===x}"></button>`).join('')}<button data-a="paintColor" ${attrs} data-color="" class="neutral" aria-label="${uiText('重置')}${title}">${ic('reset',15)}</button></div></div>`
 }).join('')
}
function segments(k,items,value){
 return `<div class="segments">${items.map(([v,t])=>`<button data-a="pref" data-key="${k}" data-value="${v}" aria-pressed="${v===value}">${t}</button>`).join('')}</div>`
}
function glassSetting(p){
 if(p.contrast)return `<p class="tiny">${uiText('高对比度已开启，液态玻璃已暂停。可在「外观」中关闭高对比度。')}</p>`
 return p.glass?`<div class="glassChoices">${segments('material',[['frost',uiText('毛玻璃')],['clear',uiText('高透明玻璃')]],p.material)}</div>`:''
}
function prefTabs(){
 return `<div class="prefTabs">${[['look',uiText('外观')],['type',uiText('字体')],['layout',uiText('布局')],['canvas',uiText('画布')],['files',uiText('数据')],['labs',uiText('实验性功能')]].map(([k,s])=>`<button data-a="prefTab" data-page="${k}" aria-pressed="${settingPage===k}">${s}</button>`).join('')}</div>`
}
function appearancePanel(p,toggle,slider){
 const cmd=(a,i,s)=>action(a,i,s,'settingAction')
 const z=(key,label,on,prefix='zone')=>`<button class="zoneToggle" role="switch" aria-checked="${on}" data-a="${prefix}" data-key="${key}">${ic(on?'check':'plus',15)}${label}</button>`
 return `<section data-page="type"><h3>${uiText('全局字体')}</h3>${typeSelect(p,false)}${slider('fontSize',uiText('卡片字号'),12,23,p.fontSize)}
 <div class="settingsGrid">${cmd('importFont','import',uiText('导入字体'))}${data.localFace?cmd('removeFont','close',uiText('移除字体')):''}</div><p class="tiny">${data.localFace?esc(data.localFace.name):uiText('支持 TTF、OTF、WOFF、WOFF2，实际字形取决于设备。')}</p>
 <h3>${uiText('默认文字颜色')}</h3>${paletteRows(p,'all')}<p class="tiny">${p.contrast?uiText('高对比度已开启，关闭后恢复自选颜色。'):uiText('支持六位十六进制色值。长按或右键点击卡片可单独调整。')}</p></section>
 <section data-page="layout"><h3>${uiText('界面布局')}</h3>${toggle('dockGuard',uiText('任务栏防误触'),p.dockGuard)}
 <p class="tiny">${uiText('触屏点一次选中工具，再点一次执行。拖到画布可直接创建。')}</p>
 <div class="settingsGrid">${cmd('arrangeUI','panels',uiText('自定义界面'))}${cmd('resetUI','reset',uiText('恢复默认布局'))}</div>
 <h3>${uiText('显示组件')}</h3><div class="settingsGrid">${Object.entries(zones).map(([k,v])=>z(k,v,!p.hidden[k])).join('')}</div>
 <div class="toolHeading"><h3>${uiText('任务栏顺序')}</h3><button data-a="resetToolOrder" class="textbtn">${ic('reset',15)}${uiText('恢复顺序')}</button></div>
 ${toggle('labels',uiText('显示工具文字'),p.labels)}
 <p class="tiny">${uiText('拖动左侧手柄或用上下按钮排序。点眼睛可隐藏工具。屏幕放不下的工具和已隐藏的工具都在「插入」中。')}</p>
 ${toolOrderSettings(p)}
 <p class="tiny">${uiText('拖动组件调整位置，点选按钮可单独调整大小和排列方向。横屏和竖屏分别保存。')}</p></section>`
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
 if(el.id==='inkCustom'){setInkColor(el.value);return true}
 if(el.id==='inkHex'){
   const color=el.value.trim().replace(/^#?/,'#')
   if(safeColor(color))setInkColor(color)
   else if(finish){
     el.value=prefs().inkColor||inkTone('',themeInk())
     toast(uiText('请输入六位颜色值'))
   }
   return true
 }
 if(el.id==='cardCapacity'){
   if(finish)setPref('cardCapacity',el.value)
   return true
 }
 if(el.id==='resizeStep'){
   if(finish){
     const next=el.value===''?prefs().resizeStep:Math.round(val(el.value,1,6000,prefs().resizeStep))
     el.value=next;prefs().resizeStep=next;save()
   }
   return true
 }
 if(el.dataset.hex){
   if(finish){
     const v=el.value.trim().replace(/^#?/,'#')
     if(v!=='#'&&!safeColor(v)){toast(uiText('请输入六位颜色值'));return true}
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
 if(n.type!=='progress'||index!==-1)return `<div class="fixedProgress" role="progressbar" aria-valuenow="${v}" aria-label="${uiText('条件进度')}">${progress({value:v/100})}<output>${text}</output></div>`
 const count=meterSegments(n.segments),tick=count?meterTick(v,count):v
 const verbal=count?` aria-valuetext="${tick}/${count}"`:''
 return `<div class="progressControl"><input data-id="${n.id}" data-meter="-1" aria-label="${uiText('手动进度')}" type="range" min="0" max="${count||100}" step="${count?1:0.1}" value="${tick}"${verbal} style="--filled:${v}%"><output>${text}</output></div>`
}
function updateMeter(el,finish){
 const n=here(el.dataset.id)
 if(!n||n.type!=='progress'||el.dataset.meter!=='-1')return
 if(!finish){
   if(!el._held){remember();el._held=true}
   const count=meterSegments(n.segments)
   const tick=count?Math.round(val(el.value,0,count)):0
   n.progress=count?100*tick/count:val(el.value,0,100)
   if(count)el.setAttribute('aria-valuetext',tick+'/'+count)
   refreshMeterGoals(n,el)
   el.style.setProperty('--filled',n.progress+'%');el.nextElementSibling.textContent=ratioStr(n.progress/100)
   refreshCharts(n)
   if(!el._save)el._save=setTimeout(()=>{save();el._save=0},220)
 }else{
   clearTimeout(el._save);el._save=0;el._held=false;el._goals=null
   renderCards()
   if(panel==='overview')renderPanel(true)
   save()
 }
}

function setUiHidden(el,hidden){
 if(el.hidden!==hidden)el.hidden=hidden
}
function syncMultiBar(){
 const el=$('#multiTools')
 if(!el)return
 setUiHidden(el,!!panel||mode!=='select'||selected.size<(spatialPreview()?1:2))
 if(el.hidden)return
 const count=el.querySelector('.multiCount')
 if(!count)el.innerHTML=multiControls(selected.size)
 else if(count.textContent!==selected.size+` ${uiText('项')}`){
   count.textContent=selected.size+` ${uiText('项')}`
   count.setAttribute('aria-label',`${uiText('已选')} `+selected.size+` ${uiText('项')}`)
 }
}
// A marquee changes only the selection. Preserve the existing toolbar, sphere
// and scene instead of measuring and rebuilding every zone on pointerup.
function showMultiSelection(){
 lastToolbarState=null
 const restoreToolbar=toolbar.hidden
 selectionBar()
 $('#flip').hidden=!spatialPreview()
 refreshOrbit();syncMultiBar()
 const multi=$('#multiTools'),p=prefs(),loc=p.positions[orientationKey()]||{}
 multi.classList.toggle('zoneOff',!!p.hidden.multiTools)
 if(restoreToolbar&&!toolbar.hidden)placeZone(toolbar,loc.toolbar)
 placeZone(multi,loc.multiTools)
}
const orientationKey=()=>innerWidth>innerHeight?'wide':'tall'
function multiControls(count){
 const actionButton=(act,icon,name)=>`<button type="button" data-a="${act}" title="${name}" aria-label="${name}${uiText('所选卡片')}">${ic(icon,19)}<span>${name}</span></button>`
 return `<span class="multiCount" aria-label="${uiText('已选')} ${count} ${uiText('项')}">${count} ${uiText('项')}</span>`+
   actionButton('group','group',uiText('分组'))+actionButton('duplicate','copy',uiText('复制'))+actionButton('delete','trash',uiText('删除'))+
   btn('stop','close',uiText('取消多选'))
}
let layoutNames
bindLanguage(()=>{layoutNames={...zones,headerTools:uiText('顶部操作'),headerBoard:uiText('画布名称')}})
let layoutLabels
bindLanguage(()=>{layoutLabels={boards:uiText('画布'),preferences:uiText('设置'),storage:uiText('保存'),search:uiText('搜索'),overview:uiText('总览'),spin:uiText('播放'),flip:uiText('视图'),
  depthDrag:uiText('Z 轴'),memo:uiText('备注'),duplicate:uiText('复制'),delete:uiText('删除'),cardMenu:uiText('更多'),stop:uiText('完成'),shapes:uiText('形状'),undo:uiText('撤销'),redo:uiText('重做'),
  fit:uiText('总览'),out:uiText('缩小'),in:uiText('放大'),resetzoom:uiText('比例'),sphere:uiText('三维球'),eraser:uiText('橡皮擦'),marker:uiText('荧光笔'),text:uiText('文字批注'),erase:uiText('橡皮擦')}})
let editZone='toolbar',editItem=''
function layoutRoot(k){
 return k==='headerTools'?$('header .end'):k==='headerBoard'?$('header .documentPill'):$('#'+k)
}
function buttonKey(el){
 return el.id==='sphere'?'sphere':el.dataset.kind||el.dataset.a
}
function buttonName(el){
 const key=buttonKey(el)
 if(el.dataset.kind==='pen')return uiText('画笔')
 return layoutLabels[key]||names[key]||el.getAttribute('aria-label')||key
}
function layoutButtons(el){
 return el.id==='flip'?[el]:[...el.querySelectorAll('button[data-a],#sphere')]
}
function zoneStyle(k){
 return prefs().layouts?.[orientationKey()]?.[k]||{}
}
function applyButtonStyles(plan){
 if(!prefs())return
 for(const k of Object.keys(layoutNames)){
   const el=layoutRoot(k)
   if(!el)continue
   const style=zoneStyle(k),buttons=style.buttons||{},axis=style.axis||''
   const modified=!!(axis||style.size&&style.size!==100||Object.keys(buttons).length)
   if(!modified&&!customLayout&&!el.classList.contains('styledZone')&&!el.classList.contains('selectedZone'))continue
   if(!modified&&k==='toolbar')el.style.removeProperty('--fitWidth')
   el.classList.toggle('styledZone',modified)
   el.classList.toggle('selectedZone',customLayout&&editZone===k)
   if(axis)el.dataset.axis=axis;else delete el.dataset.axis
   const controls=layoutButtons(el)
   for(const button of controls){
     const token=buttonKey(button),item=buttons[token]||{}
     const size=clamp((style.size||100)*(item.size||100)/100,65,175)
     button.classList.toggle('selectedTool',customLayout&&editZone===k&&token===editItem)
     button.style.zoom=size===100?'':String(size/100)
     if(item.axis){
       button.dataset.faceAxis=item.axis
       const hasCaption=button.querySelector('span:not(.split)')||[...button.childNodes].some(n=>n.nodeType===3&&n.textContent.trim())
       if(!hasCaption&&button.id!=='sphere')button.dataset.caption=buttonName(button)
       else delete button.dataset.caption
     }else{delete button.dataset.faceAxis;delete button.dataset.caption}
   }
   if(k==='toolbar'&&modified){
     const vertical=axis==='column'
     const length=(plan||toolPlan(prefs())).dockSpan-20
     const n=controls.filter(btn=>!btn.hidden)
     let units=0,fixed=0
     for(const btn of n){
       const zoom=+btn.style.zoom||1
       if(btn.dataset.faceAxis)fixed+=Math.ceil((btn.dataset.faceAxis==='row'?76:46)*zoom)
       else units+=zoom
     }
     el.style.setProperty('--fitWidth',(vertical?56:Math.max(32,Math.min(68,(length-fixed-n.length)/Math.max(1,units))))+'px')
   }
 }
}
function syncLayoutEditor(){
 const root=layoutRoot(editZone)
 $('#zoneChoice').value=editZone
 const map=new Map(layoutButtons(root).map(el=>[buttonKey(el),buttonName(el)]))
 if(!map.has(editItem))editItem=''
 const select=$('#toolChoice')
 select.innerHTML=`<option value="">${uiText('整组')}</option>`+[...map].map(([key,label])=>`<option value="${esc(key)}">${esc(label)}</option>`).join('')
 select.value=editItem
 const config=zoneStyle(editZone),values=editItem?config.buttons?.[editItem]||{}:config
 $('#scaleChoice').value=values.size||100
 $('#scaleValue').textContent=(values.size||100)+'%'
 $('#axisChoice').value=values.axis||''
 $('#axisChoice').disabled=editItem==='sphere'
 $('#layoutInfo').classList.toggle('editingHeader',editZone.startsWith('header'))
 document.body.classList.toggle('editingHeader',editZone.startsWith('header'))
 applyButtonStyles()
}
function writeButtonStyle(prop,value){
 const sizes=prefs().layouts,orient=orientationKey()
 const map=sizes[orient]||(sizes[orient]={})
 const zone=map[editZone]||(map[editZone]={})
 const keys=zone.buttons||(zone.buttons={})
 const target=editItem?(keys[editItem]||(keys[editItem]={})):zone
 if(value===''||value===100)delete target[prop]
 else target[prop]=value
 if(editItem&&!Object.keys(target).length)delete keys[editItem]
 const item=layoutRoot(editZone)
 const pos=prefs().positions[orient]?.[editZone]
 $('#scaleValue').textContent=$('#scaleChoice').value+'%'
 if(editZone==='toolbar')placeTools(prefs())
 applyButtonStyles()
 if(pos)placeZone(item,pos)
 if(editZone==='orbitPod')drawSphere(true)
 deferSave()
}
function setupLayoutEditor(){
 $('#uiPlane').insertAdjacentHTML('beforeend',`<div id="multiTools" class="float" role="toolbar" aria-label="${uiText('多选操作')}" hidden></div>`)
 // Build the hidden toolbar once. On release only the counter changes.
 $('#multiTools').innerHTML=multiControls(2)
 const options=Object.entries(layoutNames).map(([key,label])=>`<option value="${key}">${label}</option>`).join('')
 document.body.insertAdjacentHTML('beforeend',`<div id="layoutInfo" hidden>
   <div class="layoutRow"><select id="zoneChoice" aria-label="${uiText('界面组件')}">${options}</select>
   <select id="toolChoice" aria-label="${uiText('单独调整按钮')}"></select>
   ${btn('editReset','reset',uiText('重置界面布局'))}${action('finishUI','check',uiText('完成'),'primary')}</div>
   <div class="layoutRow"><span>${uiText('大小')}</span><input type="range" min="75" max="150" step="5" id="scaleChoice" aria-label="${uiText('按钮大小')}">
   <output id="scaleValue" for="scaleChoice">100%</output>
   <select id="axisChoice" aria-label="${uiText('排列方向')}"><option value="">${uiText('默认方向')}</option><option value="row">${uiText('横排')}</option><option value="column">${uiText('竖排')}</option></select></div>
 </div>`)
 $('#zoneChoice').onchange=e=>{editZone=e.target.value;editItem='';syncLayoutEditor()}
 $('#toolChoice').onchange=e=>{editItem=e.target.value;syncLayoutEditor()}
 $('#scaleChoice').oninput=e=>writeButtonStyle('size',+e.target.value)
 $('#axisChoice').onchange=e=>writeButtonStyle('axis',e.target.value)
}
function chooseByPoint(el,e){
 editZone=el.id
 const target=layoutButtons(el).find(button=>{
   const r=button.getBoundingClientRect()
   return r.width&&r.left<=e.clientX&&r.right>=e.clientX&&r.top<=e.clientY&&r.bottom>=e.clientY
 })
 editItem=target?buttonKey(target):''
 syncLayoutEditor()
}

function placeZone(el,pos){
 if(!pos){
   if(!el.classList.contains('relocated'))return
   el.classList.remove('relocated');el.style.removeProperty('--ux');el.style.removeProperty('--uy');return
 }
 placeZones([[el,pos]])
}
function placeZones(entries){
 if(!entries.length)return
 // Complete geometry reads for all visible floating zones in a single pass.
 const area=$('#area'),w=area.clientWidth,h=area.clientHeight
 const positions=entries.map(([el,pos])=>{
   const zoom=+el.style.zoom||1
   const maxX=Math.max(0,w-el.offsetWidth*zoom-12),maxY=Math.max(0,h-el.offsetHeight*zoom-12)
   return [el,Math.round((6+clamp(pos[0],0,1)*maxX)/zoom)+'px',
     Math.round((6+clamp(pos[1],0,1)*maxY)/zoom)+'px']
 })
 for(const [el,x,y] of positions){
   if(el.style.getPropertyValue('--ux')!==x)el.style.setProperty('--ux',x)
   if(el.style.getPropertyValue('--uy')!==y)el.style.setProperty('--uy',y)
   if(!el.classList.contains('relocated'))el.classList.add('relocated')
 }
}
let lastToolbarState=null
function syncToolbarLayout(){
 // Explicit setting changes and resize events call updateLayout directly.
 // Camera movement and toggling 2D / 3D leave dock geometry unchanged.
 const p=prefs(),loc=p.positions[orientationKey()]
 const picker=$('#selection')
 const state=[p,innerWidth,innerHeight,mode,panel,customLayout,selected.size>1,
    toolbar.hidden,$('#multiTools').hidden,spatialPreview(),picker.firstElementChild,$('#modebar').firstElementChild]
 if(loc){
   state.push(b.view.three,selected.size)
   if(loc.selection)state.push(picker.querySelector('.ellipsis')?.textContent)
 }
 if(!customLayout&&lastToolbarState&&state.length===lastToolbarState.length&&state.every((v,i)=>v===lastToolbarState[i])){
   if(typeof syncDockGuard==='function')syncDockGuard()
   return
 }
 updateLayout()
 lastToolbarState=state
}
function updateLayout(){
 if(!prefs())return
 lastToolbarState=null
 const p=prefs(),loc=p.positions[orientationKey()]||{},floating=[]
 const plan=toolPlan(p)
 for(const key of Object.keys(zones)){
   const el=$('#'+key);if(!el)continue
   el.classList.toggle('zoneOff',!!p.hidden[key]&&!customLayout&&(key!=='modebar'||mode!=='connect'&&mode!=='follow'&&selected.size<2))
   if(!el.hidden||customLayout){
     if(loc[key])floating.push([el,loc[key]])
     else placeZone(el,null)
   }
 }
 setUiHidden($('#finishMode'),customLayout||!!panel||!p.hidden.modebar||mode!=='pen')
 placeTools(p,plan)
 applyButtonStyles(plan)
 placeZones(floating)
 if(layoutPending){cancelAnimationFrame(layoutPending);layoutPending=0}
 if(floating.length&&!customLayout)layoutPending=requestAnimationFrame(()=>{
   layoutPending=0
   if(!customLayout)placeZones(floating.filter(([el])=>!el.hidden))
 })
}
function hideEditBars(){
 $('#layoutInfo').hidden=true
 document.body.classList.remove('customizing','editingHeader')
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
 $('#modebar')._tool=null
 $('#modebar').classList.add('brushBar')
 $('#multiTools').innerHTML=multiControls(2)
 $('#modebar').innerHTML=brushControls()+action('stop','check',uiText('完成'),'primary')
 const sel=$('#selection')
 sel.innerHTML=[['memo','memo',uiText('备注')],['duplicate','copy',uiText('复制')],['delete','trash',uiText('删除')],['cardMenu','more',uiText('更多')],['stop','close',uiText('取消')]].map(([key,icon,name])=>btn(key,icon,name)).join('')
 updateSpinButton()
 updateLayout()
 const defaults=orientationKey()==='wide'?{selection:[.5,.74],modebar:[.5,.58],orbitPod:[.98,.07],multiTools:[.98,.54]}:{selection:[.5,.77],modebar:[.5,.59],orbitPod:[.035,.37],multiTools:[.98,.49]}
 for(const [k,pos] of Object.entries(defaults))if(!prefs().positions[orientationKey()]?.[k])placeZone($('#'+k),pos)
 editZone='toolbar';editItem='';syncLayoutEditor();drawSphere(true)
}
function setupControls(){
 setupToolOrder()
 $('#fontFile').onchange=importFace
 setupLayoutEditor()
 window.addEventListener('resize',()=>{if(customLayout)hideEditBars();if(ready)updateLayout()})
 document.addEventListener('keydown',e=>{if(customLayout&&!modal.open&&e.key==='Escape'){e.preventDefault();e.stopImmediatePropagation();hideEditBars()}},true)
 const selectedZone=e=>e.target.closest('.editingZone')
 document.addEventListener('pointerdown',e=>{
   if(!customLayout||e.target.closest('#layoutInfo,#modal'))return
   e.stopImmediatePropagation();e.preventDefault()
   const el=selectedZone(e);if(!el)return
   chooseByPoint(el,e)
   const rect=el.getBoundingClientRect()
   layoutMove={el,x:e.clientX-rect.left,y:e.clientY-rect.top,id:e.pointerId,sx:e.clientX,sy:e.clientY}
   el.setPointerCapture(e.pointerId)
 },true)
 document.addEventListener('pointermove',e=>{
   if(!customLayout||!layoutMove||layoutMove.id!==e.pointerId)return
   e.preventDefault();e.stopImmediatePropagation()
   if(Math.hypot(e.clientX-layoutMove.sx,e.clientY-layoutMove.sy)<4)return
   const {el,x,y}=layoutMove,rect=$('#area').getBoundingClientRect()
   const bounds=el.getBoundingClientRect()
   const pos=[clamp((e.clientX-rect.left-x-6)/Math.max(1,rect.width-bounds.width-12),0,1),clamp((e.clientY-rect.top-y-6)/Math.max(1,rect.height-bounds.height-12),0,1)]
   const k=orientationKey(),p=prefs().positions
   if(!p[k])p[k]={}
   p[k][el.id]=pos
   placeZone(el,pos)
 },{capture:true,passive:false})
 for(const event of ['pointerup','pointercancel'])document.addEventListener(event,e=>{
   if(!customLayout||e.target.closest('#layoutInfo,#modal'))return
   e.stopImmediatePropagation();layoutMove=null
 },true)
 document.addEventListener('click',e=>{
   if(customLayout&&!e.target.closest('#layoutInfo,#modal')){e.preventDefault();e.stopImmediatePropagation()}
 },true)
}
function handleControls(act,d,el){
 const p=prefs()
 switch(act){
 case 'inkPalette':showInkPalette(el);return true
 case 'inkPick':setInkColor(d.color);return true
 case 'moveTool':{
   const order=toolPlan(p).order
   const from=order.indexOf(d.key)
   moveTool(order,from,from+Number(d.step),true);return true
 }
 case 'resetToolOrder':
   confirmReset(uiText('恢复任务栏顺序？'),uiText('仅恢复工具的默认排列顺序，保留显示和隐藏设置。'),()=>{
     p.order=[];updateLayout();renderPanel(true);save()
   });return true
 case 'prefTab':switchSettingsPage(d.page);return true
 case 'moreEntries':appendEntries(el);return true
 case 'paintColor':
   if(d.color==='')confirmReset(uiText('重置文字颜色？'),uiText('所选颜色将恢复为默认值。'),()=>setColor(d.where,d.key,''))
   else setColor(d.where,d.key,d.color)
   return true
 case 'importFont':$('#fontFile').click();return true
 case 'removeFont':delete data.localFace;loadedFace='';for(const f of document.fonts)if(f.family==='Diejing Local')document.fonts.delete(f);setPref('face','sans');return true
 case 'numericProgress':{
   const n=here(d.id);if(n?.type!=='goal')return true
   endTyping();remember();n.rows.push(row('number',uiText('进度')));renderCards();pickCard(n)
   const content=elements.get(n.id)?.querySelector('.cardContent')
   if(content)content.scrollTop=content.scrollHeight
   save();return true
 }
 case 'zone':case 'toolVisible':{
   const obj=act==='zone'?p.hidden:p.tools
   obj[d.key]=!obj[d.key];renderPanel(true);updateLayout();save();return true
 }
 case 'arrangeUI':startLayout();return true
 case 'finishUI':hideEditBars();return true
 case 'editReset':
   confirmReset(uiText('重置界面布局？'),uiText('将恢复横屏和竖屏下的组件位置、大小和排列方向。'),()=>{
     if(!customLayout)return
     p.positions={};p.layouts={};hideEditBars();startLayout()
   });return true
 case 'resetUI':
   confirmReset(uiText('恢复默认布局？'),uiText('将重置组件位置、大小、显示状态、工具顺序和文字标签。画布内容不受影响。'),()=>{
     p.positions={};p.layouts={};p.hidden={};p.tools={};p.order=[];p.labels=true
     applyPrefs();renderPanel(true);save();toast(uiText('已恢复默认布局'))
   });return true
 }
 return false
}

// Entries hidden by narrow screens are not user preferences. Recompute them
// on resize while keeping explicit positions and hidden-item choices intact.
const extraToolDefaults={progress:true,table:true}
function toolPlan(p){
 const width=$('#area').clientWidth||innerWidth
 const mobile=width<=700
 // History and zoom live at the edges. The editing dock stays centered.
 const dockSpan=Math.min(mobile?430:612,Math.max(94,width-16))
 const available=dockSpan-(mobile?14:20)
 const ts=zoneStyle('toolbar')
 // On phones, the original dock can fit one more full-height target.
 const minWidth=mobile?(width>=320?36:40):49
 const count=ts.axis==='column'?Math.max(2,Math.floor(($('#area').clientHeight-24)/(51*(ts.size||100)/100))):Math.max(2,Math.floor(available/minWidth))
 let keys=toolsList.filter(k=>k!=='|')
 if(count<keys.length){
   const short=['plain','list','image',...(count>5?['pen']:[]),...(count>6?['board']:[]),...(count>8?['module']:[]),'dialogue','insert','goal']
   keys=[...new Set([...short.filter(k=>keys.includes(k)),...keys])]
 }
 keys=[...new Set([...keys,...Object.keys(extraToolDefaults)])]
 // Keep earlier custom orders intact. Place the new tool within reach on
 // phones until the user explicitly moves or hides it.
 const saved=[...new Set(p.order.filter(k=>keys.includes(k)))]
 if(saved.length&&!saved.includes('dialogue'))saved.splice(5,0,'dialogue')
 const order=[...new Set([...saved,...keys])]
 const visible=order.filter(k=>k!=='insert'&&!p.tools[k]).slice(0,count-1)
 visible.push('insert')
 if(ts.size||ts.axis||Object.keys(ts.buttons||{}).length){
   const vertical=ts.axis==='column'
   const span=vertical?Math.max(96,$('#area').clientHeight-128):dockSpan-20
   function extent(key){
     const item=ts.buttons?.[key]||{}
     const zoom=clamp((ts.size||100)*(item.size||100)/100,65,175)/100
     const px=vertical?56:item.axis==='row'?76:item.axis==='column'?46:34
     return Math.ceil(px*zoom)+1
   }
   let needed=visible.reduce((n,key)=>n+extent(key),0)
   while(needed>span&&visible.length>2)needed-=extent(visible.splice(-2,1)[0])
 }
 const overflow=order.filter(k=>!visible.includes(k))
 const size=Math.min(mobile?54:68,Math.floor(available/visible.length))
 return {order,visible,overflow,size,dockSpan,available}
}
function insertOverflow(){
 return toolPlan(prefs()).overflow
}
function toolOrderSettings(p){
 const {order,overflow}=toolPlan(p)
 return `<ol class="toolOrder" aria-label="${uiText('自定义任务栏顺序')}">${order.map((key,i)=>{
   const label=names[key],base=`data-key="${key}"`
   const step=(d,title,icon,disable)=>`<button type="button" data-a="moveTool" ${base} data-step="${d}" aria-label="${title}${label}" title="${title}${label}" ${disable?'disabled':''}>${ic(icon,17)}</button>`
   const visibility=key==='insert'?`<small class="toolFixed">${uiText('常显')}</small>`:`<button type="button" data-a="toolVisible" ${base} role="switch" aria-checked="${!p.tools[key]}" aria-label="${uiText('显示')}${label}" title="${p.tools[key]?uiText('显示'):uiText('隐藏')}${label}">${ic(p.tools[key]?'hidden':'eye',17)}</button>`
   return `<li data-tool="${key}" class="${p.tools[key]?'toolMuted':''}">
    <span class="toolGrip" title="${uiText('拖动调整')}${label}${uiText('顺序')}" aria-hidden="true">${ic('sixDots',18)}</span>
    <span class="toolName">${ic(key,16)}${label}</span>
    ${overflow.includes(key)&&!p.tools[key]?`<small>${uiText('插入')}</small>`:''}
    ${step(-1,uiText('上移'),'fold',!i)}${step(1,uiText('下移'),'down',i===order.length-1)}${visibility}</li>`
 }).join('')}</ol>`
}
function placeTools(p,plan=toolPlan(p)){
 const {order,visible,size,dockSpan,available}=plan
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
   const short={module:uiText('收纳'),progress:uiText('进度')}
   for(const button of toolbar.querySelectorAll('button')){
     const label=short[button.dataset.a]
     if(label)button.querySelector('span').textContent=label
   }
   toolbar.dataset.order=signature
 }
 for(const button of toolbar.querySelectorAll('button'))setUiHidden(button,!visible.includes(button.dataset.a))
 toolbar.style.setProperty('--toolWidth',size+'px')
 const sel=$('#selection')
 const captions={depthDrag:uiText('Z 轴'),memo:uiText('备注'),duplicate:uiText('复制'),delete:uiText('删除'),cardMenu:uiText('更多'),stop:uiText('取消')}
 const actions=sel.querySelectorAll('button[data-a]')
 const hiddenActions=['duplicate','delete','memo'].slice(0,Math.max(0,actions.length-Math.floor(available/40)))
 for(const el of actions){
   const key=el.dataset.a
   setUiHidden(el,hiddenActions.includes(key))
   if(!captions[key]||el.querySelector('.dockCaption'))continue
   if(key==='memo'){
     el.title=key==='memo'?uiText('查看备注'):captions[key]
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
