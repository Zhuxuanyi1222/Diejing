
'use strict'
const prefs=()=>data?.prefs
const darkMode=()=>document.documentElement.dataset.theme==='dark'
const themeInk=()=>darkMode()?'#f5f6f9':'#191b1f'
const paper=()=>({dot:prefs()?.contrast?(darkMode()?'#747474':'#999999'):darkMode()?'#383838':'#d4d4d4'})
const flatCard=n=>n.type==='pen'
const visibleItem=n=>!n.box&&!n.conditionOf&&(n.type!=='pen'||!b.hideMarks&&inkVisible(n))
const boundsFor=(n,c,p,w,h)=>c.corners(p,w,h)
try{document.documentElement.dataset.theme=localStorage.getItem('diejing.theme')||'light'}catch{}
const motionTime=ms=>Math.round(ms/(prefs()?.motionRate||1.5))
const motionLabel=value=>Number(value)+'×'
// Both projections share the saved global switch.
const fast2D=()=>prefs()?.performanceGlobal!==false
const fast3D=fast2D
function syncViewEffects(){
 const p=prefs(),v=b?.view
 if(!p||!v||preparingFlight)return
 const three=!!v.three,fast=fast2D(),glass=p.glass&&!p.contrast
 const d=document.documentElement.dataset
 if(d.uiGlass!==String(glass))d.uiGlass=glass
 if(d.performance2d!==String(!three&&fast))d.performance2d=!three&&fast
 if(d.depthView!==String(three))d.depthView=three
 if(d.glass!==String(glass))d.glass=glass
 const tinted=glass&&(three?p.glass3D:p.cardGlass)
 if(d.cardGlass!==String(tinted))d.cardGlass=tinted
 if(d.performance3d!==String(three&&fast))d.performance3d=three&&fast
}
let glassLabels
bindLanguage(()=>{glassLabels={glass:uiText('液态玻璃'),cardGlass:uiText('2D 卡片液态玻璃'),glass3D:uiText('3D 卡片液态玻璃')}})
function labSettings(p,toggle){
 return `<section data-page="labs"><h3>${uiText('实验性功能')}</h3>
 ${toggle('performanceGlobal',uiText('全局性能模式'),p.performanceGlobal)}
 <p class="tiny spatialHelp">${uiText('默认开启。2D 和 3D 卡片使用直角、关闭阴影，环绕时简化网格和卡片侧面。')}</p>
 ${toggle('glass',glassLabels.glass,p.glass)}
 ${glassSetting(p)}
 ${!p.contrast&&p.glass?toggle('cardGlass',glassLabels.cardGlass,p.cardGlass)+toggle('glass3D',glassLabels.glass3D,p.glass3D):''}</section>`
}
function motionControl(p){
 if(!p.motion)return ''
 return `<label class="prefSlider" data-rate><span>${uiText('动画速率')}</span><input type="range" step=".25" data-pref="motionRate" aria-label="${uiText('动画速率')}" min=".5" max="3" value="${p.motionRate}"><small id="pref-motionRate">${motionLabel(p.motionRate)}</small></label>`
}

function applyPrefs(){
 const p=data.prefs||{}
 data.prefs={...appearance(p),language:uiPreference(p.language??uiChoice),autoFile:p.autoFile!==false,theme:p.theme==='dark'?'dark':'light',glassOptIn:true,glass:p.glassOptIn===true&&p.glass===true,motion:p.motion!==false,
   minZoom:Math.round(val(p.minZoom,1,100,20)),adaptiveZoomV1:true,
   autoZoomFloor:p.adaptiveZoomV1?p.autoZoomFloor!==false:p.autoZoomFloor===true||p.minZoom==null||p.minZoom===20,
   loadPhotosOnStartup:p.loadPhotosOnStartup!==false,imagePlaceholders:p.imagePlaceholders===true,capacityV2:true,cardCapacity:capValue(!p.capacityV2&&p.cardCapacity===200?150:p.cardCapacity),
   cardGlass:p.glassOptIn===true&&p.cardGlass===true,glass3D:p.glassOptIn===true&&p.glass3D===true,
   performanceGlobal:p.performanceGlobal!==false,performance2D:p.performanceGlobal!==false,performance3D:p.performanceGlobal!==false,
   inkColor:typeof p.inkColor==='string'?safeColor(p.inkColor).toLowerCase():'',
   motionRate:Math.round(val(p.motionRate,.5,3,1.5)*4)/4,weight:val(p.weight,1,16,3),speed:val(p.speed,4,36,16)}
 thick=prefs().weight
 const d=document.documentElement.dataset
 syncViewEffects()
 document.documentElement.style.setProperty('--motion-rate',String(prefs().motionRate))
 d.contrast=prefs().contrast;d.material=prefs().material;d.theme=prefs().theme;d.motion=prefs().motion
 $('meta[name=theme-color]').content=darkMode()?'#151515':'#ffffff'
 try{localStorage.setItem('diejing.theme',d.theme)}catch{}
 if(data.prefs.language!==uiChoice)setLanguage(data.prefs.language)
 applyDesign()
}
function setPref(k,x,live=false){
 const p=prefs(),v=b.view
 if(['performance2D','performance3D'].includes(k))return
 if(Object.prototype.hasOwnProperty.call(glassLabels,k)&&!p[k]){
   if(p.contrast){toast(uiText('请先在外观中关闭高对比度'));return}
   if(k!=='glass'&&!p.glass)return
 }
 if(k==='loadPhotosOnStartup'){
   p.loadPhotosOnStartup=!p.loadPhotosOnStartup
   if(panel==='preferences')renderPanel(true)
   save();return
 }
 if(k==='imagePlaceholders'){
   p.imagePlaceholders=!p.imagePlaceholders
   resetPhotoBatch()
   renderCards()
   if(panel==='preferences')renderPanel(true)
   save();return
 }
 if(k==='cardCapacity'){
   const before=p.cardCapacity
   p.cardCapacity=capValue(x===''?before:x)
   const input=$('#cardCapacity'),stat=$('#capacityStatus')
   if(input)input.value=p.cardCapacity
   if(stat)stat.textContent=capLabel()
   if(p.cardCapacity!==before)save()
   return
 }
 if(k==='minZoom'||k==='autoZoomFloor'){
   endFit();manualFitFloor=null
   if(k==='minZoom'){
     p.minZoom=Math.round(val(x,1,100,20))
     const label=$('#pref-minZoom')
     if(label)label.textContent=p.minZoom+'%'
   }else p.autoZoomFloor=!p.autoZoomFloor
   if(!p.autoZoomFloor&&v.s<p.minZoom/100){v.s=p.minZoom/100;requestLayout()}
   if(!live){renderPanel(true);toolsState();save()}else deferSave()
   return
 }
 if(k==='motionRate'){
   p.motionRate=Math.round(val(x,.5,3,1.5)*4)/4
   document.documentElement.style.setProperty('--motion-rate',String(p.motionRate))
   const label=$('#pref-motionRate')
   if(label)label.textContent=motionLabel(p.motionRate)
   if(live)deferSave();else save()
   return
 }
 if(['theme','material','face'].includes(k))p[k]=x
 else if(k==='backs'){v.backs=!backsOn(v);if(v.backs)v.front=false}
 else if(k==='front'){v.front=!v.front;if(v.front)v.backs=false}
 else if(k==='grid')v.grid=!v.grid
 else if(k==='performanceGlobal'||k==='autoFile'||k==='glass3D'||k==='stepResize'||k==='dockGuard'||k==='imageNames'||k==='snap'||k==='glass'||k==='cardGlass'||k==='motion'||k==='contrast'||k==='labels')p[k]=!p[k]
 else if(k==='marks')b.hideMarks=!b.hideMarks
 else if(k==='gap'){v.cz=v.gap?(v.cz||0)*x/v.gap:0;v.gap=+x}
 else p[k]=+x
 // View-independent controls must not invalidate every card's font,
 // resize the dock or synchronously serialize the entire current sheet.
 const uiOnly=['motion','labels','stepResize','snap','dockGuard','speed','weight'].includes(k)
 if(uiOnly){
   if(k==='motion')document.documentElement.dataset.motion=p.motion
   if(k==='labels'){document.documentElement.dataset.labels=p.labels;updateLayout()}
   if(k==='weight'){
     thick=p.weight=val(p.weight,1,16,3)
     const slider=$('#inkSize')
     if(slider){slider.value=thick;slider.nextElementSibling.textContent=thick+' px'}
   }
   if(k==='speed')p.speed=val(p.speed,4,36,16)
 }else applyPrefs()
 if(k==='autoFile'){
   if(prefs().autoFile)lastContent=''
   else{cancelArchive(b.id);fileNote('')}
 }
 if(k==='imageNames'||k==='cardLimit')renderCards()
 if(live){
   const label=$('#pref-'+k)
   if(label)label.textContent=x+(k==='speed'?'°/s':' px')
 }
 else{
   renderPanel(true);toolsState()
   if(panel==='preferences'&&prefs().motion){
     for(const sw of drawer.querySelectorAll('.switchRow'))if(sw.dataset.key===k)sw.classList.add('switched')
   }
 }
 if(!uiOnly&&!['autoFile','imageNames','cardLimit'].includes(k))layout()
 if(uiOnly||live)deferSave()
 else save()
}
function paintPrefs(){
 const p=prefs(),v=b.view
 const theme=(k,i,t)=>`<button class="sampleTheme ${k}" data-a="pref" data-key="theme" data-value="${k}" aria-pressed="${p.theme===k}"><span class="themeMini" aria-hidden="true"></span><span class="line">${ic(i,17)}${t}${p.theme===k?ic('check',16):''}</span></button>`
 const toggle=(k,t,on)=>`<button class="switchRow" role="switch" aria-checked="${on}" data-a="pref" data-key="${k}"><span>${t}</span><i></i></button>`
 const slider=(k,t,min,max,n)=>`<label class="prefSlider"><span>${t}</span><input type="range" step="${k==='cardLimit'?100:1}" data-pref="${k}" aria-label="${t}" min="${min}" max="${max}" value="${n}"><small id="pref-${k}">${n}${k==='speed'?'°/s':' px'}</small></label>`
 const command=(act,icon,t)=>action(act,icon,t,'settingAction')
 drawer.innerHTML=`<div id="panelHead" class="spread"><div class="line"><h2>${uiText('设置')}</h2></div>${btn('close','close',uiText('关闭'))}</div>
 ${prefTabs()}<div id="panelBody" class="settingsBody">
 <section data-page="look">${languagePicker()}<h3>${uiText('外观')}</h3><div class="themes">${theme('light','sun',uiText('浅色模式'))}${theme('dark','moon',uiText('深色模式'))}</div><div class="prefRows">${toggle('contrast',uiText('高对比度'),p.contrast)}${toggle('motion',uiText('过渡动画'),p.motion)}${motionControl(p)}</div></section>
 ${appearancePanel(p,toggle,slider)}
 <section data-page="canvas"><h3>${uiText('画布容量')}</h3>${capacitySettings(toggle)}<h3>${uiText('画布缩放')}</h3>
 <label class="prefSlider"><span>${uiText('常规最小缩放')}</span><input type="range" min="1" max="100" step="1" data-pref="minZoom" aria-label="${uiText('最小缩放')}" value="${p.minZoom}"><small id="pref-minZoom">${p.minZoom}%</small></label>
 <p class="tiny">${uiText('2D 和 3D 缩放低于')} ${CARD_CONTENT_LABEL} ${uiText('时只显示卡片轮廓和关系线。放大到')} ${CARD_CONTENT_LABEL} ${uiText('后恢复卡片内容。3D 预览时单指平移，长按拖动框选，拖动三维球环绕。框选后可直接复制或删除。')}</p>
 ${toggle('autoZoomFloor',uiText('自动降低缩放下限'),p.autoZoomFloor)}
 <p class="tiny">${uiText('默认开启。2D 和 3D 缩到常规下限时，如果卡片还没显示全，可以继续缩小。已缩到下限时，拖出边界的卡片会在松手后自动纳入视图。点击右下角总览可临时突破下限，再点一次进入只读缩略图。')}</p>
 <h3>${uiText('画布与批注')}</h3>${toggle('grid',uiText('显示网格'),v.grid)}${toggle('snap',uiText('对齐背景网格'),p.snap)}
 ${toggle('stepResize',uiText('分档缩放'),p.stepResize)}
 <label class="stepBlock" ${p.stepResize?'':'hidden'}><span>${uiText('每档像素')}</span><span class="stepField"><input id="resizeStep" type="number" min="1" max="6000" step="1" inputmode="numeric" value="${p.resizeStep}" aria-label="${uiText('每档像素')}"><span>px</span></span></label>
 ${slider('cardLimit',uiText('卡片单边上限'),600,6000,p.cardLimit)}
 <p class="tiny">${uiText('拖动右下角时按设定步长吸附，关闭后可自由调整。网格对齐只影响卡片位置。')}</p>${toggle('imageNames',uiText('显示图片名称'),p.imageNames)}${toggle('marks',uiText('显示批注卡片'),!b.hideMarks)}${slider('weight',uiText('笔触粗细'),1,16,p.weight)}</section>
 <section data-page="canvas"><h3>${uiText('3D 视图')}</h3>
 ${toggle('backs',uiText('显示卡片背面'),backsOn(v))}${toggle('front',uiText('卡片始终正对视线'),v.front)}<p class="tiny">${backsOn(v)?uiText('转到背面可查看标题和进度，点击三维球的 Z 轴回到正面。'):v.front?uiText('卡片将始终朝向你。开启「显示卡片背面」后会取消正面锁定。'):uiText('环绕时保留卡片正面的可读角度。')}</p>${slider('gap',uiText('层间距'),12,360,v.gap)}${slider('speed',uiText('环绕速度'),4,36,p.speed)}${slider('thickness',uiText('卡片厚度'),4,52,p.thickness)}
 <div class="settingsGrid">${command('byDepth','cube',uiText('按关联分层'))}</div></section>
 <section data-page="files"><h3>${uiText('当前画布')}</h3>
 ${toggle('autoFile',uiText('自动保存文件'),p.autoFile)}
 <p class="tiny">${uiText('编辑会自动保存。开启后，停止编辑约 2 秒会更新本画布的独立 JSON 存档。存档位于应用私有空间，卸载前请导出。')}</p>
 <p class="tiny" id="fileStatus">${esc(fileStatus)}</p>
 <div class="settingsGrid">${command('exportOne','export',uiText('导出当前画布')) }${command('restoreAuto','undo',uiText('从存档恢复'))}</div>
 <h3>${uiText('文件与数据')}</h3><div class="settingsGrid">${command('image','image',uiText('导入图片'))}${command('file','file',uiText('添加文件'))}${command('import','import',uiText('导入备份'))}${command('export','export',uiText('导出全部画布'))}${command('storage','saved',uiText('存储状态'))}${command('help','note',uiText('操作指南'))}</div></section>
 ${labSettings(p,toggle)}
 </div><div id="panelFoot"><button class="resetPrefs" data-a="resetAll">${ic('reset',17)}${uiText('重置所有设置')}</button><span class="tiny">1.1.3</span>${action('close','check',uiText('完成'),'primary')}</div>`
 for(const el of drawer.querySelectorAll('section[data-page]'))el.hidden=el.dataset.page!==settingPage
}
let shapeBrushes
bindLanguage(()=>{shapeBrushes=[
 ['arrow',uiText('箭头')],
 ['line',uiText('直线')],
 ['rect',uiText('矩形')],
 ['ellipse',uiText('椭圆')],
 ['triangle',uiText('三角形')],
 ['diamond',uiText('菱形')],
 ['doubleArrow',uiText('双向箭头')]
]})
const isShapeBrush=k=>shapeBrushes.some(([key])=>key===k)
function brushMenu(button,html,key,cls){
 menuAt(button,html);menuCard=key;menu.classList.add(cls)
 const r=button.getBoundingClientRect()
 const bar=$('#modebar').getBoundingClientRect(),h=menu.offsetHeight,w=menu.offsetWidth
 const above=bar.top-h-8,below=bar.bottom+8
 menu.style.top=clamp(above>=8||bar.top>innerHeight-bar.bottom?above:below,8,Math.max(8,innerHeight-h-8))+'px'
 menu.style.left=clamp(r.left+(r.width-w)/2,8,Math.max(8,innerWidth-w-8))+'px'
}
function showShapes(button){
 const rows=shapeBrushes.map(([k,title])=>item('drawKind','ink'+k,title,`data-kind="${k}" aria-pressed="${brush===k}"`)).join('')
 brushMenu(button,rows,'shapes','shapeList')
}
const brushColors=[
 '#191b1f','#596273','#9ca3af','#ffffff','#905738','#d8a77b',
 '#dc263d','#f66d24','#f5b522','#68b32f','#0a9a76','#009bb3',
 '#0065e1','#4148bd','#8b45d3','#d43fa6','#f15383','#93314b',
 '#ff9e93','#ffd399','#fff264','#a5efab','#81dbff','#cfbaff'
]
function showInkPalette(button){
 const current=prefs().inkColor,value=current||inkTone('',themeInk())
 const swatches=brushColors.map(c=>`<button data-a="inkPick" data-color="${c}" title="${c}" aria-label="${c}" aria-pressed="${c===current}" style="--pigment:${c}"></button>`).join('')
 brushMenu(button,`<div class="brushSwatches">${swatches}</div>
   <div class="brushCustom">
     <input id="inkCustom" type="color" aria-label="${uiText('笔迹颜色')}" value="${value}">
     <input id="inkHex" data-hex="ink" aria-label="${uiText('色值')}" maxlength="7" spellcheck="false" autocomplete="off" value="${value}">
     <button data-a="inkPick" data-color="" aria-pressed="${!current}">${uiText('跟随主题')}</button>
   </div>`,'inkPalette','inkPicker')
 // Share the style menu's keyboard navigation and native colour picker focus handling.
 menu.classList.add('styleMenu')
}
function setInkColor(color){
 if(color!==''&&!safeColor(color))return
 const value=color.toLowerCase()
 if(prefs().inkColor===value)return
 prefs().inkColor=value
 const dot=$('#modebar [data-a=inkPalette]')
 if(dot)dot.style.setProperty('--pigment',inkTone(value,'var(--ink)'))
 if(menu.classList.contains('inkPicker')){
   for(const button of menu.querySelectorAll('[data-a=inkPick]'))button.setAttribute('aria-pressed',String(button.dataset.color===value))
   const tone=value||inkTone('',themeInk())
   for(const input of [$('#inkCustom'),$('#inkHex')]){
     if(input!==document.activeElement)input.value=tone
   }
 }
 deferSave()
}
function brushControls(){
 const shape=shapeBrushes.find(([k])=>k===brush)
 const color=uiText('笔迹颜色'),weight=uiText('笔触粗细')
 const draw=(k,i,t)=>btn('drawKind',i,t,'iconbtn '+(brush===k?'active':''),`data-kind="${k}" aria-pressed="${brush===k}"`)
 return '<div class="brushPick">'+draw('pen','pen',uiText('画笔'))+draw('marker','marker',uiText('荧光笔'))+
   btn('shapes','ink'+(shape?.[0]||'arrow'),uiText('形状')+(shape?' · '+shape[1]:''),'iconbtn shapePick '+(shape?'active':''),`aria-haspopup="true" aria-pressed="${!!shape}"`)+
   draw('text','text',uiText('文字批注'))+draw('erase','eraser',uiText('橡皮擦'))+split+btn('undo','undo',uiText('撤销批注'))+btn('redo','redo',uiText('重做批注'))+'</div>'+
   `<div class="brushSettings">
     <button class="iconbtn" data-a="inkPalette" aria-label="${color}" title="${color}" aria-haspopup="true" style="--pigment:${inkTone(prefs().inkColor,'var(--ink)')}"></button>
     <input id="inkSize" type="range" min="1" max="16" step="1" value="${thick}" data-pref="weight" aria-label="${weight}" title="${weight}">
     <output for="inkSize">${thick} px</output>
   </div>`
}
// The preview and the saved vector stroke share exactly the same samples.
function shapePoints(kind,a,b,line){
 const x=a.x,y=a.y,u=b.x,v=b.y,cx=(x+u)/2,cy=(y+v)/2
 if(kind==='rect')return [a,{x:u,y},b,{x,y:v},a]
 if(kind==='triangle')return [{x:cx,y},{x:u,y:v},{x,y:v},{x:cx,y}]
 if(kind==='diamond')return [{x:cx,y},{x:u,y:cy},{x:cx,y:v},{x,y:cy},{x:cx,y}]
 if(kind==='ellipse')return Array.from({length:73},(_,i)=>{
   const t=Math.PI*i/36
   return {x:cx+(u-x)*Math.cos(t)/2,y:cy+(v-y)*Math.sin(t)/2}
 })
 if(kind==='line')return [a,b]
 const size=Math.min(Math.max(11,line*4.2),distance(a,b)*(kind==='arrow'?.46:.37))
 function head(start,end){
   const angle=Math.atan2(end.y-start.y,end.x-start.x)
   const wing=k=>({x:end.x-size*Math.cos(angle+k),y:end.y-size*Math.sin(angle+k)})
   return [wing(-.49),end,wing(.49)]
 }
 return [...(kind==='doubleArrow'?[...head(b,a),a]:[a]),b,...head(a,b)]
}
// Bound strokes use the same local coordinate system as the host face.
// Independent strokes remain on parallel world XY sheets, even when cards face the viewer.
// Keep the session transient: loading a saved board must never extend an
// earlier drawing. The stable card ID also survives undo/redo inside a session.
let inkSession=null
function inkStrokes(n){return n.inkParts?.length?[n,...n.inkParts]:[n]}
function inkPadding(line,pressures){return Math.max(7,(pressures?inkRadius(line,1):line/2)+4)}
function inkPart(stroke,paths,line){
 const part={kind:stroke.kind,paths,line}
 if(stroke.pressures)part.pressures=stroke.pressures
 if(stroke.textColor)part.textColor=stroke.textColor
 return part
}
// Origin of the local SVG coordinate system in the plane of the drawing.
// Expanding the viewBox instead of shifting every original sample keeps the
// previous stroke geometry immutable and shared with undo history.
function inkOrigin(n){
 const sx=n.w/(n.pathW||n.w),sy=n.h/(n.pathH||n.h)
 return {x:n.x-n.w/2-(n.pathX||0)*sx,y:n.y-n.h/2-(n.pathY||0)*sy,sx,sy}
}
function frameInk(n,origin,left,top,right,bottom){
 n.pathX=left;n.pathY=top
 n.pathW=right-left;n.pathH=bottom-top
 n.w=n.pathW*origin.sx;n.h=n.pathH*origin.sy
 n.x=bound(origin.x+left*origin.sx+n.w/2)
 n.y=bound(origin.y+top*origin.sy+n.h/2)
}
function appendInk(n,stroke){
 const origin=inkOrigin(n),{sx,sy}=origin
 const x=(stroke.x-stroke.w/2-origin.x)/sx,y=(stroke.y-stroke.h/2-origin.y)/sy
 const pts=stroke.paths.map(([u,v])=>[x+u/sx,y+v/sy])
 const part=inkPart(stroke,pts,stroke.line/Math.min(sx,sy))
 n.inkParts=[...(n.inkParts||[]),part]
 const left=n.pathX||0,top=n.pathY||0
 frameInk(n,origin,Math.min(x,left),Math.min(y,top),
   Math.max(left+n.pathW,x+stroke.w/sx),Math.max(top+n.pathH,y+stroke.h/sy))
 adjustInk(n)
}
// Used after erasing one stroke, or projecting the drawing onto another face.
// Retain the first stroke in the legacy fields for single-stroke compatibility.
function rebuildInk(n,strokes,origin){
 let x0=Infinity,y0=Infinity,x1=-Infinity,y1=-Infinity
 for(const stroke of strokes){
   const pad=inkPadding(stroke.line,stroke.pressures)
   for(const [x,y] of stroke.paths){
     x0=Math.min(x0,x-pad);x1=Math.max(x1,x+pad)
     y0=Math.min(y0,y-pad);y1=Math.max(y1,y+pad)
   }
 }
 if(!Number.isFinite(x0+y0+x1+y1))return
 for(const k of ['kind','paths','line','pressures','textColor']){
   if(strokes[0][k]===undefined)delete n[k]
   else n[k]=strokes[0][k]
 }
 if(strokes.length>1)n.inkParts=strokes.slice(1)
 else delete n.inkParts
 frameInk(n,origin,x0,y0,x1,y1)
}
const freeInk=n=>n.type==='pen'&&!n.inkOwner
function hostPlane(host,cam=cameraNow){
 const p=positions.get(host.id)
 if(!p)return null
 const face=p.back?cam.opposite():cam
 return planeAt(face,p.surface||p,cam.scale,0,0)
}
function inkOnFace(n,host,cam){
 const root=cardPose(host,cam,depth(host))
 const {point:origin,face}=root
 const plane=planeAt(face,origin,cam.scale,0,0)
 const point=plane.screen(n.x-host.x,n.y-host.y)
 point.back=false
 point.inkBack=origin.back
 point.inkAway=origin.edge||cam.doubleSided&&!!n.inkBack!==origin.back
 point.edge=point.inkAway
 point.inset=0
 return {point,face}
}
function putOnHost(n,host){
 const layer=rootLayer(host)
 n.x=bound(n.x+host.x);n.y=bound(n.y+host.y)
 n.z=layer.z;n.shift=layer.shift||0
 if(positions.get(host.id)?.back)n.inkBack=true
 else delete n.inkBack
}
function finishInkOnFace(g,host,text){
 const plane=g.inkPlane
 const local=g.points.map(p=>plane.local(p))
 const anchor=plane.screen(local[0].x,local[0].y)
 const width=(text?thick+15:g.size)/Math.max(VIEW_EPS,anchor.s)
 const n=inkCard(g.brush,local.map(p=>[p.x,p.y]),width,'',g.pressures)
 putOnHost(n,host)
 return n
}
// Project each vector sample through the old plane, then invert the new one.
// This avoids a jump when attaching or detaching from an oblique viewpoint.
function transferInk(n,host){
 const old=positions.get(n.id),layer=here(n.parent)
 if(layer){n.z=layer.z;n.shift=layer.shift||0}
 if(!b.view.three||!old||old.inkAway){
   if(host){const z=rootLayer(host);n.z=z.z;n.shift=z.shift||0}
   delete n.inkBack
   return
 }
 const sourcePlane=planeFor(n),world=cameraNow.atDepth(old.x,old.y,old.d)
 const dest=host?hostPlane(host):planeAt(cameraNow.inkPlane(),old,cameraNow.scale,0,0)
 if(!dest)return
 const center=dest.local(old),scale=dest.screen(center.x,center.y).s
 if(n.kind==='text'){
   n.x=center.x;n.y=center.y
 }else{
   const sx=sourcePlane.w/(n.pathW||n.w),sy=sourcePlane.h/(n.pathH||n.h)
   const widthScale=Math.min(sx,sy)*old.s/Math.max(VIEW_EPS,scale)
   const strokes=inkStrokes(n).map(stroke=>{
     const points=stroke.paths.map(([x,y])=>{
       const screen=sourcePlane.screen((x-(n.pathX||0))*sx,(y-(n.pathY||0))*sy)
       const local=dest.local(screen)
       return [local.x,local.y]
     })
     return inkPart(stroke,points,stroke.line*widthScale)
   })
   rebuildInk(n,strokes,{x:0,y:0,sx:1,sy:1})
   delete n.manualSize
 }
 if(host)putOnHost(n,host)
 else{
   n.x=bound(world.x+n.x);n.y=bound(world.y+n.y)
   n.shift=clamp(world.z/b.view.gap-n.z,-50,50)
   delete n.inkBack
 }
}

function inkHost(n){
 if(n.type!=='pen'||!n.inkOwner)return null
 const host=here(n.inkOwner)
 return host&&host.type!=='pen'?host:null
}
function attachInk(n,host){
 n.inkOwner=host?.id||''
 if(!host){delete n.inkOffset;delete n.inkBack;return}
 delete n.lastInkOwner
 const layer=rootLayer(host)
 n.inkOffset={x:n.x-host.x,y:n.y-host.y,z:n.z+(n.shift||0)-layer.z-(layer.shift||0)}
 n.parent=null
}
function syncInk(){
 for(const n of b.items){
   if(!n.inkOwner)continue
   const host=inkHost(n)
   if(!host){attachInk(n,null);continue}
   if(!n.inkOffset)attachInk(n,host)
   const delta=n.inkOffset,layer=rootLayer(host)
   n.x=bound(host.x+delta.x);n.y=bound(host.y+delta.y)
   n.z=layer.z;n.shift=layer.shift||0
 }
}
function adjustInk(n){
 const host=inkHost(n)
 if(host)attachInk(n,host)
}
function inkVisible(n){
 const host=inkHost(n)
 return !host||!host.box&&!host.conditionOf
}
// Use hit testing beneath ink, the floating connection handle and touch capture.
function hitCard(p,except='',allowPen=false){
 const rect=stage.getBoundingClientRect()
 const stack=document.elementsFromPoint(rect.left+p.x,rect.top+p.y)
 for(const el of stack){
   const card=el.closest('.card')
   if(!card||card.hidden||card.dataset.id===except)continue
   const n=here(card.dataset.id)
   if(n&&(allowPen||n.type!=='pen')&&visibleItem(n))return n
 }
 // A group's middle is transparent. Use it only as the last hit.
 for(const n of b.items){
   if(n.type!=='group'||n.id===except||!positions.has(n.id))continue
   const q=planeFor(n),local=q.local(p)
   if(local.x>=0&&local.y>=0&&local.x<=q.w&&local.y<=q.h)return n
 }
 return null
}

// The normal size is the width at half pressure, the fallback value on
// non-pressure hardware. Keep pressure independent of zoom and reprojection.
function inkRadius(size,pressure){return size*(.1+.8*pressure)}
function inkTone(color,fallback){
 const p=prefs()
 return p.contrast?fallback:safeColor(color)||safeColor(p.textColor)||fallback
}
const inkCoord=x=>Math.round(x*1000)/1000
function inkDisk(x,y,r){
 const a=inkCoord(x-r),b=inkCoord(x+r),v=inkCoord(y),size=inkCoord(r)
 return `M${a} ${v}A${size} ${size} 0 1 1 ${b} ${v}A${size} ${size} 0 1 1 ${a} ${v}Z`
}
// Join the two pressure discs along their common external tangents. All
// segments wind clockwise, so a single nonzero fill keeps marker crossings
// translucent without dark joins or holes when the pen reverses.
function inkSegment(x,y,r,u,v,s){
 const dx=u-x,dy=v-y,d=Math.hypot(dx,dy)
 if(d<=Math.abs(r-s))return r>=s?inkDisk(x,y,r):inkDisk(u,v,s)
 const k=(r-s)/d,t=Math.sqrt(Math.max(0,1-k*k))
 const ax=(dx*k+dy*t)/d,ay=(dy*k-dx*t)/d
 const bx=(dx*k-dy*t)/d,by=(dy*k+dx*t)/d
 const X=inkCoord(x+r*ax),Y=inkCoord(y+r*ay),R=inkCoord(r),S=inkCoord(s)
 return `M${X} ${Y}L${inkCoord(u+s*ax)} ${inkCoord(v+s*ay)}A${S} ${S} 0 ${s>r?1:0} 1 ${inkCoord(u+s*bx)} ${inkCoord(v+s*by)}L${inkCoord(x+r*bx)} ${inkCoord(y+r*by)}A${R} ${R} 0 ${r>s?1:0} 1 ${X} ${Y}Z`
}
function pressurePath(n,step=1){
 const path=n.paths,last=path.length-1,r=i=>inkRadius(n.line,n.pressures[i])
 if(last===0)return inkDisk(path[0][0],path[0][1],r(0))
 let out=''
 for(let i=0;i<last;i+=step){
   const j=Math.min(i+step,last),a=path[i],b=path[j]
   out+=inkSegment(a[0],a[1],r(i),b[0],b[1],r(j))
 }
 return out
}
// Motion and overview previews reuse a bounded-resolution vector for the
// whole stroke. Only the affine transform changes as the camera moves.
const motionPens=new WeakMap()
// Geometry belongs to a stroke, not to its position in the annotation.
// Appending a stroke or removing a neighbour can reuse both rendered forms.
function strokeGeometry(n){
 let cached=motionPens.get(n.paths)
 if(!cached||cached.pressures!==n.pressures||cached.size!==n.line||cached.kind!==n.kind||cached.length!==n.paths.length){
   cached={pressures:n.pressures,size:n.line,kind:n.kind,length:n.paths.length}
   motionPens.set(n.paths,cached)
 }
 return cached
}
function paintPressurePreview(ctx,n,corners,tone,normalAlpha=1){
 const a=corners[0],x=corners[1],y=corners[3],w=n.pathW||n.w,h=n.pathH||n.h
 const ux=(x.x-a.x)/w,uy=(x.y-a.y)/w,vx=(y.x-a.x)/h,vy=(y.y-a.y)/h
 const left=n.pathX||0,top=n.pathY||0
 const minLine=.7/Math.max(VIEW_EPS,Math.hypot(ux,uy),Math.hypot(vx,vy))
 ctx.save()
 ctx.transform(ux,uy,vx,vy,a.x-left*ux-top*vx,a.y-left*uy-top*vy)
 ctx.lineJoin=ctx.lineCap='round'
 for(const part of inkStrokes(n)){
   if(!part.paths?.length)continue
   const cached=strokeGeometry(part),color=inkTone(part.textColor,tone)
   ctx.globalAlpha=part.kind==='marker'?.32:normalAlpha
   if(!cached.path){
     const step=Math.max(1,Math.ceil(part.paths.length/160))
     if(part.pressures&&typeof Path2D!=='undefined'){
       cached.path=new Path2D(pressurePath(part,step))
     }else{
       const path=typeof Path2D==='undefined'?ctx:(cached.path=new Path2D())
       if(path===ctx)ctx.beginPath()
       const pts=part.paths,last=pts.length-1
       path.moveTo(pts[0][0],pts[0][1])
       for(let i=step;i<last;i+=step)path.lineTo(pts[i][0],pts[i][1])
       path.lineTo(pts[last][0],pts[last][1])
     }
   }
   if(part.pressures&&cached.path){
     ctx.fillStyle=color;ctx.fill(cached.path)
   }else{
     ctx.strokeStyle=color;ctx.lineWidth=Math.max(minLine,part.line)
     if(cached.path)ctx.stroke(cached.path);else ctx.stroke()
   }
 }
 ctx.restore()
 return true
}
function strokeGroup(part,index){
 if(!part.paths?.length)return ''
 const cached=strokeGeometry(part)
 if(!cached.svg){
   const pts=part.paths.map(p=>p.join(',')).join(' '),opacity=part.kind==='marker'?.32:1
   const ink=part.pressures?`<path d="${pressurePath(part)}" fill="currentColor" fill-opacity="${opacity}" pointer-events="fill"/>`:
     `<polyline points="${pts}" stroke="currentColor" stroke-width="${part.line}" stroke-opacity="${opacity}" fill="none" stroke-linejoin="round" stroke-linecap="round"/>`
   cached.svg=`<polyline points="${pts}" fill="none" stroke="transparent" stroke-width="${part.pressures?16:Math.max(part.line+10,16)}" stroke-linecap="round" stroke-linejoin="round"/>${ink}`
 }
 // The card style only controls its first stroke. Later strokes with no
 // explicit colour follow the global default, even after a theme change.
 const color=index?` style="color:var(--inkContrast,${safeColor(part.textColor)||'var(--inkDefault,var(--body))'})"`:''
 return `<g data-ink-index="${index}"${color}>${cached.svg}</g>`
}
function penBody(n){
 if(n.kind==='text')return `<div class="textInk" style="font-size:${clamp(n.line,10,150)}px"><i title="${uiText('移动批注')}">${ic('dragInk',16)}</i>${writable('text',n.text,uiText('输入批注'))}</div>`+grip
 return `<svg class="freeInk" width="100%" height="100%" viewBox="${n.pathX||0} ${n.pathY||0} ${n.pathW||n.w} ${n.pathH||n.h}" preserveAspectRatio="none">
 ${inkStrokes(n).map(strokeGroup).join('')}</svg><i class="moveInk">${ic('dragInk',14)}</i>`+grip
}
function inkCard(kind,pts,line,text='',pressures){
 let x0=Infinity,y0=Infinity,x1=-Infinity,y1=-Infinity
 for(const [x,y] of pts){x0=Math.min(x0,x);x1=Math.max(x1,x);y0=Math.min(y0,y);y1=Math.max(y1,y)}
 const pad=inkPadding(line,pressures),isText=kind==='text'
 const w=isText?Math.max(150,Math.min(340,text.length*line+50)):x1-x0+pad*2,h=isText?line*1.45+14:y1-y0+pad*2
 const n=make('pen',isText?x0+w/2-25:(x0+x1)/2,isText?y0+h/2-line:(y0+y1)/2)
 const paths=pts.map(([x,y])=>[x-x0+pad,y-y0+pad])
 if(paths.length===1)paths.push([paths[0][0]+.015,paths[0][1]+.015])
 if(pressures)n.pressures=pressures.length===1?[pressures[0],pressures[0]]:pressures
 return Object.assign(n,{paths,line,kind,w,h,text,pathW:w,pathH:h,autoText:isText})
}
function migrateMarks(){
 if(!b.marks?.length)return false
 let moved=false
 const pending=[]
 for(const m of b.marks){
   const host=here(m.owner),el=elements.get(m.owner),pic=el?.querySelector('img')
   if(pic&&!pic.complete){pending.push(m);continue}
   if(!m.pts?.length)continue
   const pts=m.pts.map(([x,y])=>host&&el?[host.x-el.offsetWidth/2+x*(host.type==='image'?el.offsetWidth:1),host.y-el.offsetHeight/2+y*(host.type==='image'?el.offsetHeight:1)]:[x,y])
   const n=inkCard(m.kind,pts,m.size,m.text||'')
   if(safeColor(m.color))n.textColor=m.color
   if(host){const layer=rootLayer(host);n.z=layer.z;n.shift=layer.shift||0}
   else n.shift=clamp((m.pts[0][2]||0)/(b.view.gap||165),-50,50)
   if(host&&host.type!=='pen')attachInk(n,host)
   b.items.push(n);moved=true
 }
 b.marks=pending;return moved
}
// Decoding many images used to trigger a complete projected layout per
// image. Batch geometry changes, and keep the hit map stable during a drag.
let waitingPictures=false
function updateImage(){
 // The settling pass will measure the arriving image. An onload must
 // never discard a pending wheel target or split a burst in two.
 if(zoomBurst?.changed&&!b.marks?.length)return
 if(gesture?.type==='box'&&gesture.moved){waitingPictures=true;return}
 if(b?.marks?.length&&migrateMarks()){renderCards();save()}
 else requestLayout()
}
function flushPictures(){
 if(waitingPictures){waitingPictures=false;updateImage()}
}
function eraseAt(g,p){
 const rect=stage.getBoundingClientRect()
 const hit=document.elementsFromPoint(rect.left+p.x,rect.top+p.y).find(el=>el.closest('.card.pen'))
 if(!hit)return
 const id=hit.closest('.card.pen').dataset.id,n=here(id)
 if(!n)return
 const strokes=inkStrokes(n)
 const index=strokes.length===1?0:Number(hit.closest('[data-ink-index]')?.dataset.inkIndex)
 if(!Number.isInteger(index)||index<0||index>=strokes.length)return
 if(!g.erased){remember();g.erased=true}
 if(strokes.length>1){
   rebuildInk(n,strokes.filter((_,i)=>i!==index),inkOrigin(n))
   adjustInk(n)
 }else{
   b.items=b.items.filter(item=>item.id!==id)
   b.edges=b.edges.filter(e=>e.a!==id&&e.b!==id)
 }
 renderCards();save()
}
// A stylus may start with an unsupported/default sample, then report a
// varying force. Keep the existing constant-width path until it actually
// varies. Zero on lift or a dropped sample must not pinch off the endpoint.
function strokeForce(p){
 return Number.isFinite(p.pressure)&&p.pressure>0?Math.min(1,p.pressure):null
}
function addInkSample(g,p,finish=false){
 const count=g.points.length,old=g.points[count-1],d=distance(old,p)
 const force=strokeForce(p)
 if(d<(finish ? .5 : 1)){
   // A stationary press can still leave a pressure-sensitive dot.
   if(count!==1||force==null||force<=(g.pressures?.[0]??strokeForce(old)??0))return false
   g.pressures=[force];return true
 }
 if(!g.pressures&&force!=null&&force!==.5)g.pressures=new Array(count).fill(.5)
 if(g.pressures){
   const prev=g.pressures[count-1]
   // Dampen low-speed sensor jitter without lagging behind faster strokes.
   const weight=1-.62*Math.exp(-d/5)
   g.pressures.push(Math.round(1024*(prev+((force??prev)-prev)*weight))/1024)
 }
 g.points.push(p)
 return true
}
function previewPressure(g,svg){
 if(!g.liveInk){
   svg.innerHTML=`<g fill="${g.tone}" opacity="${g.brush==='marker'?.32:1}"></g>`
   g.liveInk={group:svg.firstElementChild,i:0,d:''}
 }
 // Only reparse the current short tail, including coalesced pointer input.
 // Keep opacity on the single parent group to avoid overlapping marker seams.
 const live=g.liveInk,r=i=>inkRadius(g.size,g.pressures[i])
 if(!live.path){
   live.path=document.createElementNS(svg.namespaceURI,'path')
   live.group.append(live.path)
 }
 if(g.points.length===1){
   live.path.setAttribute('d',inkDisk(g.start.x,g.start.y,r(0)));return
 }
 while(live.i<g.points.length-1){
   const i=live.i++,a=g.points[i],b=g.points[i+1]
   if(i&&i%24===0){
     live.path.setAttribute('d',live.d)
     live.path=document.createElementNS(svg.namespaceURI,'path')
     live.group.append(live.path);live.d=''
   }
   live.d+=inkSegment(a.x,a.y,r(i),b.x,b.y,r(i+1))
 }
 live.path.setAttribute('d',live.d)
}
function beginStroke(g){
 g.brush=brush
 if(brush==='erase'){eraseAt(g,g.start);return}
 g.inkColor=safeColor(prefs().inkColor)
 g.tone=inkTone(g.inkColor,themeInk())
 // The first stroke chooses the drawing plane. Later strokes can start
 // on another card, or on empty space, without splitting this drawing.
 g.session=brush!=='text'&&inkSession?.board===b.id?inkSession:null
 g.drawing=g.session&&here(g.session.id)
 g.host=g.drawing?inkHost(g.drawing):hitCard(g.start)
 if(g.host&&g.view.three)g.inkPlane=hostPlane(g.host,g.cam)
 if(brush==='text')return
 g.size=brush==='marker'?thick*2+10:thick
 const pressure=strokeForce(g.start)
 if(pressure!=null&&pressure!==.5&&(brush==='pen'||brush==='marker')){
   g.pressures=[pressure];previewPressure(g,$('#stroke'));return
 }
 $('#stroke').innerHTML=`<polyline stroke="${g.tone}" stroke-opacity="${brush==='marker'?.32:1}" stroke-width="${g.size}" fill="none" stroke-linejoin="round" stroke-linecap="round"/>`
 extendStroke(g,g.start)
}
function extendStroke(g,p){
 const old=g.points[g.points.length-1]
 if(g.brush==='erase'){
   const count=Math.ceil(distance(old,p)/8)
   for(let i=1;i<=count;i++)eraseAt(g,{x:old.x+(p.x-old.x)*i/count,y:old.y+(p.y-old.y)*i/count})
   g.points.push(p);return
 }
 if(g.brush==='text')return
 if(isShapeBrush(g.brush)){
   g.points=shapePoints(g.brush,g.start,p,g.size)
   $('#stroke').firstElementChild?.setAttribute('points',g.points.map(t=>t.x+','+t.y).join(' '))
   return
 }
 if(p!==g.start&&!addInkSample(g,p))return
 if(g.pressures){previewPressure(g,$('#stroke'));return}
 // Append just this sample instead of re-parsing the whole stroke for every event.
 const svg=$('#stroke'),line=svg.firstElementChild
 if(!line||line.points.numberOfItems===g.points.length)return
 const point=svg.createSVGPoint();point.x=p.x;point.y=p.y
 line.points.appendItem(point)
}
function finishStroke(g,p){
 if(g.brush==='erase')return
 if(g.session&&(g.session!==inkSession||g.session.board!==b.id||mode!=='pen'||g.drawing!==here(g.session.id)))return
 const text=g.brush==='text'
 if(text&&g.node?.kind==='text'){changeMode('select');pickCard(g.node);return}
 if(isShapeBrush(g.brush)){
   if(distance(g.start,p)<3)return
   g.points=shapePoints(g.brush,g.start,p,g.size)
 }else if(!text)addInkSample(g,p,true)
 const host=g.host&&here(g.host.id)
 let n
 if(host&&g.inkPlane)n=finishInkOnFace(g,host,text)
 else if(g.view.three){
   const {x,y,cz=0,gap,s}=g.view,cam=g.cam.inkPlane()
   const plane=planeAt(cam,cam.project(x,y,g.drawing?depth(g.drawing):cz),s,0,0)
   const pts=[]
   for(const sample of g.points){
     const q=plane.local(sample),check=plane.screen(q.x,q.y)
     if(!Number.isFinite(check.x+check.y)||check.d>=cam.focal*.9||Math.hypot(check.x-sample.x,check.y-sample.y)>1){
       toast(uiText('当前视角接近侧面，请稍微转动画布后再批注'));return
     }
     pts.push([q.x+x,q.y+y])
   }
   n=inkCard(g.brush,pts,(text?thick+15:g.size)/s,'',g.pressures)
   n.shift=clamp(cz/gap,-50,50)
 }
 else{
   const scale=g.view.s
   const pts=g.points.map(t=>[t.x/scale,t.y/scale])
   n=inkCard(g.brush,pts,(text?thick+15:g.size)/scale,'',g.pressures)
   const world=g.cam.atDepth(n.x*scale,n.y*scale,0)
   n.x=bound(world.x);n.y=bound(world.y)
   if(host){const layer=rootLayer(host);n.z=layer.z;n.shift=layer.shift||0}
 }
 if(g.inkColor)n.textColor=g.inkColor
 remember()
 if(g.drawing)appendInk(g.drawing,n)
 else{
   if(g.session)n.id=g.session.id
   attachInk(n,host)
   b.items.push(n)
 }
 renderCards();save()
 if(text){changeMode('select');pickCard(n);editHere(n,'text')}
}

function fitOrbit(){
 const v=b.view,cam=cameraForView()
 let lim=v.s
 const hx=Math.max(85,cam.cx-26),hy=Math.max(78,cam.cy-(innerWidth<701?135:106))
 for(const n of b.items.filter(visibleItem)){
   const el=elements.get(n.id)
   const r=Math.hypot(n.x-v.x,depth(n)-(v.cz||0))+(backsOn(v)?cardThickness(n):0),h=Math.abs(n.y-v.y)
   const y=h*Math.abs(Math.cos(v.pitch))+r*Math.abs(Math.sin(v.pitch))
   const half=el.offsetWidth/2,vert=el.offsetHeight/2+(n.type==='group'?34:0)
   const flat=!freeInk(n)&&v.front,closest=Math.hypot(r,h)+(flat?0:Math.hypot(half,vert))
   lim=Math.min(lim,1/((r+half)/hx+closest/cam.baseFocal),1/((y+vert+(flat?0:half*(backsOn(v)?Math.abs(Math.sin(v.pitch)):.44)))/hy+closest/cam.baseFocal))
 }
 v.s=clamp(lim,VIEW_EPS,3);layout()
}
function animateEntry(n){
 const el=elements.get(n.id)
 if(!motionAllowed()||!el?.animate)return
 el.animate([{opacity:.15,scale:'.965'},{opacity:1,scale:'1'}],{duration:motionTime(270),easing:'cubic-bezier(.2,.82,.3,1)'})
}

