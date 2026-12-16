
'use strict'
const prefs=()=>data?.prefs
const darkMode=()=>document.documentElement.dataset.theme==='dark'
const themeInk=()=>darkMode()?'#f5f6f9':'#191b1f'
const paper=()=>({dot:prefs()?.contrast?(darkMode()?'#747474':'#999999'):darkMode()?'#383838':'#d4d4d4'})
const flatCard=n=>n.type==='pen'
const visibleItem=n=>!n.box&&!n.conditionOf&&(n.type!=='pen'||!b.hideMarks&&inkVisible(n))
const boundsFor=(n,c,p,w,h)=>freeInk(n)?[[-1,-1],[1,-1],[1,1],[-1,1]].map(([i,j])=>({x:p.x+i*p.s*w/2,y:p.y+j*p.s*h/2})):c.corners(p,w,h)
icons.upArrow='M12 2 20 21l-8-4-8 4Z'
try{document.documentElement.dataset.theme=localStorage.getItem('diejing.theme')||'light'}catch{}
const motionTime=ms=>Math.round(ms/(prefs()?.motionRate||1.5))
const motionLabel=value=>Number(value)+'×'
function syncViewEffects(){
 const p=prefs(),v=b?.view
 if(!p||!v||preparingFlight)return
 const three=!!v.three,fast=three&&p.performance3D
 const glass=!!(p.glass&&!p.contrast&&(!three||p.glass3D&&!fast))
 const d=document.documentElement.dataset
 if(d.glass!==String(glass))d.glass=glass
 const tinted=glass&&p.cardGlass
 if(d.cardGlass!==String(tinted))d.cardGlass=tinted
 if(d.performance3d!==String(fast))d.performance3d=fast
}
function spatialOptions(p,toggle){
 const note=p.performance3D?'性能模式已暂停 3D 玻璃。关闭后恢复原设置。':
   p.contrast?'高对比度模式下暂时停用玻璃。':
   !p.glass?'请先在“外观”中开启玻璃效果。':'沿用外观中的玻璃材质和卡片设置。'
 return `${toggle('performance3D','3D 性能模式',p.performance3D)}
   <p class="tiny spatialHelp">减轻阴影和模糊开销，转动时简化网格和卡片侧面。停下后恢复细节。</p>
   ${toggle('glass3D','3D 液态玻璃',p.glass3D)}
   <p class="tiny spatialHelp">${note}</p>`
}
function motionControl(p){
 if(!p.motion)return ''
 return `<label class="prefSlider" data-rate><span>动画速率</span><input type="range" step=".25" data-pref="motionRate" aria-label="动画速率" min=".5" max="3" value="${p.motionRate}"><small id="pref-motionRate">${motionLabel(p.motionRate)}</small></label>`
}

function applyPrefs(){
 const p=data.prefs||{}
 data.prefs={...appearance(p),theme:p.theme==='dark'?'dark':'light',glass:p.glass!==false,motion:p.motion!==false,
   glass3D:p.glass3D!==false,performance3D:p.performance3D===true,
   motionRate:Math.round(val(p.motionRate,.5,3,1.5)*4)/4,weight:val(p.weight,1,16,3),speed:val(p.speed,4,36,16)}
 thick=prefs().weight
 const d=document.documentElement.dataset
 syncViewEffects()
 document.documentElement.style.setProperty('--motion-rate',String(prefs().motionRate))
 d.contrast=prefs().contrast;d.material=prefs().material;d.theme=prefs().theme;d.motion=prefs().motion
 $('meta[name=theme-color]').content=darkMode()?'#151515':'#ffffff'
 try{localStorage.setItem('diejing.theme',d.theme)}catch{}
 applyDesign()
}
function setPref(k,x,live=false){
 const p=prefs(),v=b.view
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
 else if(k==='performance3D'||k==='glass3D'||k==='stepResize'||k==='dockGuard'||k==='imageNames'||k==='snap'||k==='glass'||k==='cardGlass'||k==='motion'||k==='contrast'||k==='labels')p[k]=!p[k]
 else if(k==='marks')b.hideMarks=!b.hideMarks
 else if(k==='gap'){v.cz=v.gap?(v.cz||0)*x/v.gap:0;v.gap=+x}
 else p[k]=+x
 applyPrefs()
 if(k==='imageNames'||k==='cardLimit'||k==='textLimit3D'&&v.three)renderCards()
 if(live)$('#pref-'+k).textContent=x+(k==='speed'?'°/s':k==='textLimit3D'?' 字':' px')
 else{
   renderPanel(true);toolsState()
   if(panel==='preferences'&&prefs().motion){
     for(const sw of drawer.querySelectorAll('.switchRow'))if(sw.dataset.key===k)sw.classList.add('switched')
   }
 }
 layout();save()
}
function paintPrefs(){
 const p=prefs(),v=b.view
 const theme=(k,i,t)=>`<button class="sampleTheme ${k}" data-a="pref" data-key="theme" data-value="${k}" aria-pressed="${p.theme===k}"><span class="themeMini"><i></i><i></i></span><span class="line">${ic(i,17)}${t}${p.theme===k?ic('check',16):''}</span></button>`
 const toggle=(k,t,on)=>`<button class="switchRow" role="switch" aria-checked="${on}" data-a="pref" data-key="${k}"><span>${t}</span><i></i></button>`
 const slider=(k,t,min,max,n)=>`<label class="prefSlider"><span>${t}</span><input type="range" step="${k==='textLimit3D'||k==='cardLimit'?100:1}" data-pref="${k}" aria-label="${t}" min="${min}" max="${max}" value="${n}"><small id="pref-${k}">${n}${k==='speed'?'°/s':k==='textLimit3D'?' 字':' px'}</small></label>`
 const command=(act,icon,t)=>action(act,icon,t,'settingAction')
 drawer.innerHTML=`<div id="panelHead" class="spread"><div class="line"><h2>设置</h2></div>${btn('close','close','关闭')}</div>
 ${prefTabs()}<div id="panelBody" class="settingsBody">
 <section data-page="look"><h3>外观</h3><div class="themes">${theme('light','sun','浅色模式')}${theme('dark','moon','深色模式')}</div><div class="prefRows">${toggle('contrast','高对比度',p.contrast)}${toggle('motion','过渡动画',p.motion)}${motionControl(p)}${p.contrast?'':toggle('glass','玻璃效果',p.glass)}${glassSetting(p)}${!p.contrast&&p.glass?toggle('cardGlass','玻璃效果应用到卡片',p.cardGlass):''}</div><h3>3D 视图</h3>${spatialOptions(p,toggle)}</section>
 ${appearancePanel(p,toggle,slider)}
 <section data-page="canvas"><h3>画布与批注</h3>${toggle('grid','显示网格',v.grid)}${toggle('snap','对齐背景网格',p.snap)}
 ${toggle('stepResize','分档缩放',p.stepResize)}
 <label class="stepBlock" ${p.stepResize?'':'hidden'}><span>每档像素</span><span class="stepField"><input id="resizeStep" type="number" min="1" max="6000" step="1" inputmode="numeric" value="${p.resizeStep}" aria-label="每档像素"><span>px</span></span></label>
 ${slider('cardLimit','卡片单边上限',600,6000,p.cardLimit)}
 <p class="tiny">拖动右下角时按设定步长吸附，关闭后可自由调整。网格对齐只影响卡片位置。</p>${toggle('imageNames','显示图片名称',p.imageNames)}${toggle('marks','显示批注卡片',!b.hideMarks)}${slider('weight','笔触粗细',1,16,p.weight)}</section>
 <section data-page="canvas"><h3>3D 视图</h3>${slider('textLimit3D','长文本阈值',100,3000,p.textLimit3D)}
 <p class="tiny">超过阈值的文本在 3D 中折叠。选中卡片后，再点字数即可在 2D 查看全文。</p>${toggle('backs','显示卡片背面',backsOn(v))}${toggle('front','卡片始终正对视线',v.front)}<p class="tiny">${backsOn(v)?'转到背面可查看标题和进度，点击三维球的 Z 轴回到正面。':v.front?'卡片将始终朝向你。开启「显示卡片背面」后会取消正面锁定。':'环绕时保留卡片正面的可读角度。'}</p>${slider('gap','层间距',12,360,v.gap)}${slider('speed','环绕速度',4,36,p.speed)}${slider('thickness','卡片厚度',4,52,p.thickness)}
 <div class="settingsGrid">${command('byDepth','cube','按关联分层')}</div></section>
 <section data-page="files"><h3>文件与数据</h3><div class="settingsGrid">${command('image','image','导入图片')}${command('file','file','添加文件')}${command('import','import','导入备份')}${command('export','export','导出全部画布')}${command('storage','saved','存储状态')}${command('help','note','操作指南')}</div></section>
 </div><div id="panelFoot"><button class="resetPrefs" data-a="resetAll">${ic('reset',17)}重置所有设置</button><span class="tiny">1.0.2</span>${action('close','check','完成','primary')}</div>`
 for(const el of drawer.querySelectorAll('section[data-page]'))el.hidden=el.dataset.page!==settingPage
}
const shapeBrushes=[
 ['arrow','箭头','M3 20 20 3M8 3h12v12'],
 ['line','直线','M3 21 21 3'],
 ['rect','矩形','M3 5h18v14H3Z'],
 ['ellipse','椭圆','<ellipse cx="12" cy="12" rx="10" ry="8"/>'],
 ['triangle','三角形','M12 3 22 20H2Z'],
 ['diamond','菱形','M12 2 22 12 12 22 2 12Z'],
 ['doubleArrow','双向箭头','M3 21 21 3M11 3h10v10M3 11v10h10']
]
for(const [kind,,path] of shapeBrushes)icons['ink'+kind]=path
const isShapeBrush=k=>shapeBrushes.some(([key])=>key===k)
function showShapes(button){
 const rows=shapeBrushes.map(([k,title])=>item('drawKind','ink'+k,title,`data-kind="${k}" aria-pressed="${brush===k}"`)).join('')
 menuAt(button,rows);menuCard='shapes';menu.classList.add('shapeList')
 const r=button.getBoundingClientRect()
 menu.style.top=clamp(r.bottom+menu.offsetHeight+16<innerHeight?r.bottom+8:r.top-menu.offsetHeight-8,8,Math.max(8,innerHeight-menu.offsetHeight-8))+'px'
 menu.style.left=clamp(r.left+(r.width-menu.offsetWidth)/2,8,innerWidth-menu.offsetWidth-8)+'px'
}
function brushControls(){
 const shape=shapeBrushes.find(([k])=>k===brush)
 const draw=(k,i,t)=>btn('drawKind',i,t,'iconbtn '+(brush===k?'active':''),`data-kind="${k}" aria-pressed="${brush===k}"`)
 return '<div class="brushPick">'+draw('pen','pen','画笔')+draw('marker','marker','荧光笔')+
   btn('shapes','ink'+(shape?.[0]||'arrow'),'形状'+(shape?' · '+shape[1]:''),'iconbtn shapePick '+(shape?'active':''),`aria-haspopup="true" aria-pressed="${!!shape}"`)+
   draw('text','text','文字批注')+draw('erase','eraser','橡皮擦')+split+btn('undo','undo','撤销批注')+btn('redo','redo','重做批注')+'</div>'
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
// Only a free annotation is a camera-facing billboard.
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
 const layer=here(host.parent)||host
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
 const n=inkCard(g.brush,local.map(p=>[p.x,p.y]),width)
 putOnHost(n,host)
 return n
}
// Project each vector sample through the old plane, then invert the new one.
// This avoids a jump when attaching or detaching from an oblique viewpoint.
function transferInk(n,host){
 const old=positions.get(n.id),layer=here(n.parent)
 if(layer){n.z=layer.z;n.shift=layer.shift||0}
 if(!b.view.three||!old||old.inkAway){
   if(host){const z=here(host.parent)||host;n.z=z.z;n.shift=z.shift||0}
   delete n.inkBack
   return
 }
 const sourcePlane=planeFor(n),dest=host&&hostPlane(host)
 const center=dest?dest.local(old):{x:old.x/old.s,y:old.y/old.s}
 const scale=dest?dest.screen(center.x,center.y).s:old.s
 if(n.kind==='text'){
   n.x=center.x;n.y=center.y
 }else{
   const sx=sourcePlane.w/(n.pathW||n.w),sy=sourcePlane.h/(n.pathH||n.h)
   const points=n.paths.map(([x,y])=>{
     const screen=sourcePlane.screen(x*sx,y*sy)
     if(!dest)return [screen.x/scale,screen.y/scale]
     const local=dest.local(screen)
     return [local.x,local.y]
   })
   const mark=inkCard(n.kind,points,n.line*Math.min(sx,sy)*old.s/Math.max(VIEW_EPS,scale))
   for(const key of ['x','y','paths','pathW','pathH','w','h','line'])n[key]=mark[key]
   delete n.manualSize
 }
 if(host)putOnHost(n,host)
 else{
   const world=cameraNow.atDepth(n.x*scale,n.y*scale,old.d)
   n.x=bound(world.x);n.y=bound(world.y)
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
 const layer=here(host.parent)||host
 n.inkOffset={x:n.x-host.x,y:n.y-host.y,z:n.z+(n.shift||0)-layer.z-(layer.shift||0)}
 n.parent=null
}
function syncInk(){
 for(const n of b.items){
   if(!n.inkOwner)continue
   const host=inkHost(n)
   if(!host){attachInk(n,null);continue}
   if(!n.inkOffset)attachInk(n,host)
   const delta=n.inkOffset,layer=here(host.parent)||host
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

function penBody(n){
 if(n.kind==='text')return `<div class="textInk" style="font-size:${clamp(n.line,10,150)}px"><i title="移动批注">${ic('dragInk',16)}</i>${writable('text',n.text,'输入批注')}</div>`+grip
 const pts=n.paths.map(p=>p.join(',')).join(' ')
 return `<svg class="freeInk" width="100%" height="100%" viewBox="0 0 ${n.pathW||n.w} ${n.pathH||n.h}" preserveAspectRatio="none">
 <polyline points="${pts}" fill="none" stroke="transparent" stroke-width="${Math.max(n.line+10,16)}" stroke-linecap="round" stroke-linejoin="round"/>
 <polyline points="${pts}" stroke="currentColor" stroke-width="${n.line}" stroke-opacity="${n.kind==='marker'?.32:1}" fill="none" stroke-linejoin="round" stroke-linecap="round"/></svg><i class="moveInk">${ic('dragInk',14)}</i>`+grip
}
function inkCard(kind,pts,line,text=''){
 let x0=Infinity,y0=Infinity,x1=-Infinity,y1=-Infinity
 for(const [x,y] of pts){x0=Math.min(x0,x);x1=Math.max(x1,x);y0=Math.min(y0,y);y1=Math.max(y1,y)}
 const pad=Math.max(7,line/2+4),isText=kind==='text'
 const w=isText?Math.max(150,Math.min(340,text.length*line+50)):x1-x0+pad*2,h=isText?line*1.45+14:y1-y0+pad*2
 const n=make('pen',isText?x0+w/2-25:(x0+x1)/2,isText?y0+h/2-line:(y0+y1)/2)
 const paths=pts.map(([x,y])=>[x-x0+pad,y-y0+pad])
 if(paths.length===1)paths.push([paths[0][0]+.015,paths[0][1]+.015])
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
   if(host){const layer=here(host.parent)||host;n.z=layer.z;n.shift=layer.shift||0}
   else n.shift=clamp((m.pts[0][2]||0)/(b.view.gap||165),-50,50)
   if(host&&host.type!=='pen')attachInk(n,host)
   b.items.push(n);moved=true
 }
 b.marks=pending;return moved
}
function updateImage(){if(migrateMarks()){renderCards();save()}else layout()}
function eraseAt(g,p){
 const rect=stage.getBoundingClientRect()
 const hit=document.elementsFromPoint(rect.left+p.x,rect.top+p.y).find(el=>el.closest('.card.pen'))
 if(!hit)return
 const id=hit.closest('.card.pen').dataset.id
 if(!g.erased){remember();g.erased=true}
 b.items=b.items.filter(n=>n.id!==id);b.edges=b.edges.filter(e=>e.a!==id&&e.b!==id);renderCards();save()
}
function beginStroke(g){
 g.brush=brush
 if(brush==='erase'){eraseAt(g,g.start);return}
 g.host=hitCard(g.start)
 if(g.host&&g.view.three)g.inkPlane=hostPlane(g.host,g.cam)
 if(brush==='text')return
 g.size=brush==='marker'?thick*2+10:thick
 $('#stroke').innerHTML=`<polyline stroke="${themeInk()}" stroke-opacity="${brush==='marker'?.32:1}" stroke-width="${g.size}" fill="none" stroke-linejoin="round" stroke-linecap="round"/>`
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
 if(distance(old,p)>=1)g.points.push(p)
 // Append just this sample instead of re-parsing the whole stroke for every event.
 const svg=$('#stroke'),line=svg.firstElementChild
 if(!line||line.points.numberOfItems===g.points.length)return
 const point=svg.createSVGPoint();point.x=p.x;point.y=p.y
 line.points.appendItem(point)
}
function finishStroke(g,p){
 if(g.brush==='erase')return
 const text=g.brush==='text'
 if(text&&g.node?.kind==='text'){changeMode('select');pickCard(g.node);return}
 if(isShapeBrush(g.brush)){
   if(distance(g.start,p)<3)return
   g.points=shapePoints(g.brush,g.start,p,g.size)
 }else if(!text&&distance(g.points[g.points.length-1],p)>.5)g.points.push(p)
 const host=g.host&&here(g.host.id)
 let n
 if(host&&g.inkPlane)n=finishInkOnFace(g,host,text)
 else{
   const scale=g.view.s
   const pts=g.points.map(t=>[t.x/scale,t.y/scale])
   n=inkCard(g.brush,pts,(text?thick+15:g.size)/scale)
   const world=g.cam.atDepth(n.x*scale,n.y*scale,0)
   n.x=bound(world.x);n.y=bound(world.y)
   if(g.view.three&&g.view.gap>0)n.shift=clamp(world.z/g.view.gap,-50,50)
   else if(host){const layer=here(host.parent)||host;n.z=layer.z;n.shift=layer.shift||0}
 }
 attachInk(n,host)
 remember();b.items.push(n);renderCards();save()
 if(text){changeMode('select');pickCard(n);editHere(n,'text')}
}

function fitOrbit(){
 const v=b.view,cam=cameraForView()
 let lim=1
 const hx=Math.max(85,cam.cx-26),hy=Math.max(78,cam.cy-(innerWidth<701?135:106))
 for(const n of b.items.filter(visibleItem)){
   const el=elements.get(n.id)
   const r=Math.hypot(n.x-v.x,depth(n)-(v.cz||0))+(backsOn(v)?cardThickness(n):0),h=Math.abs(n.y-v.y)
   const y=h*Math.abs(Math.cos(v.pitch))+r*Math.abs(Math.sin(v.pitch))
   const half=el.offsetWidth/2,vert=el.offsetHeight/2+(n.type==='group'?34:0)
   const flat=freeInk(n)||v.front,closest=Math.hypot(r,h)+(flat?0:Math.hypot(half,vert))
   lim=Math.min(lim,1/((r+half)/hx+closest/cam.focal),1/((y+vert+(flat?0:half*(backsOn(v)?Math.abs(Math.sin(v.pitch)):.44)))/hy+closest/cam.focal))
 }
 v.s=clamp(lim,VIEW_EPS,3);layout()
}
function grid3d(cam,width,height,ctx,step){
 const v=b.view,sp=Math.sin(v.pitch),cp=Math.cos(v.pitch)
 const light=cameraMoving()&&prefs().performance3D
 if(light)step*=2
 const weights=[(cp*Math.cos(v.yaw))**4,(cp*Math.sin(v.yaw))**4,sp**4]
 const sum=weights.reduce((a,b)=>a+b,0),r=Math.min(58,Math.ceil(.66*Math.max(width,height)/(step*v.s))+4)
 const X=Math.round(v.x/step)*step,Y=Math.round(v.y/step)*step,Z=Math.round((v.cz||0)/step)*step
 ctx.save();ctx.fillStyle=themeInk()
 weights.forEach((w,index)=>{
   if(w/sum<.04)return
   ctx.globalAlpha=w/sum*.14;ctx.beginPath()
   for(let i=-r;i<=r;i++)for(let j=-r;j<=r;j++){
     const x=X+(index===1?0:i*step),y=Y+(index===2?0:j*step),z=Z+(index===0?0:(index===1?i:j)*step)
     const p=cam.project(x,y,z)
     if(p.d>cam.focal*.72||p.x<0||p.x>width||p.y<0||p.y>height)continue
     const size=clamp(.95*p.s/v.s,.55,1.6)
     if(light)ctx.rect(p.x-size,p.y-size,size*2,size*2)
     else{ctx.moveTo(p.x+size,p.y);ctx.arc(p.x,p.y,size,0,2*Math.PI)}
   }
   ctx.fill()
 })
 ctx.restore()
}
let flying=0,flight=null,preparingFlight=false
function motionAllowed(){
 return prefs().motion&&!matchMedia('(prefers-reduced-motion: reduce)').matches&&!document.hidden
}
function endFlight(){
 const state=flight
 cancelAnimationFrame(flying);flying=0;flight=null
 stage.classList.remove('gliding')
 if(!state||state.board!==b)return
 if(state.restore){
   renderCards()
   if(!viewRooms(false).some(insideRoom))fit()
   if(motionAllowed())for(const el of state.restore){
     if(el.isConnected&&el.animate)el.animate([{opacity:.48},{opacity:1}],{duration:motionTime(155),easing:'ease-out'})
   }
 }
 layout();save()
}
function glide(change,restore=null){
 const board=b,v=b.view,from=flight?.board===board?flight.pose:{...v}
 cancelAnimationFrame(flying);flying=0;flight=null
 // Measure the destination without painting it twice before the first frame.
 const animate=motionAllowed()
 preparingFlight=animate
 try{change()}finally{preparingFlight=false}
 if(!animate){
   stage.classList.remove('gliding')
   if(restore){renderCards();fit()}
   return
 }
 const target={...v},a=from.three?from.yaw:0,t=from.three?from.pitch:0
 const da=wrap((target.three?target.yaw:0)-a),dt=wrap((target.three?target.pitch:0)-t)
 const prior=from.three?from.cz||0:0,next=target.three?target.cz||0:0
 const oldGap=from.three?from.gap:0,newGap=target.three?target.gap:0
 const z0=from._blend??(from.three?1:0),z1=target.three?1:0
 const state=flight={board,pose:from,restore}
 const duration=motionTime(420)
 const start=performance.now()
 stage.classList.add('gliding')
 function draw(k){
   const mix=(x,y)=>x+(y-x)*k
   const temp={...target,three:true,yaw:a+da*k,pitch:t+dt*k,cz:mix(prior,next),
     x:mix(from.x,target.x),y:mix(from.y,target.y),s:Math.exp(mix(Math.log(from.s),Math.log(target.s))),
     gap:mix(oldGap,newGap),_blend:mix(z0,z1)}
   state.pose=temp
   // Only the rendered camera is temporary. Autosave always sees the endpoint.
   board.view=temp
   try{layout()}finally{board.view=v}
 }
 function frame(now){
   if(flight!==state)return
   if(b!==board||gesture||!motionAllowed()){endFlight();return}
   const f=clamp((now-start)/duration,0,1)
   if(f>=1){endFlight();return}
   draw(f*f*(3-2*f))
   flying=requestAnimationFrame(frame)
 }
 // change() measures the destination synchronously. Paint the starting
 // transform before yielding, so the end frame is never flashed first.
 draw(0)
 flying=requestAnimationFrame(frame)
}
function stopFly(){if(flight)endFlight()}
for(const event of ['pointerdown','wheel','keydown'])document.addEventListener(event,e=>{
 if(event==='pointerdown'&&e.target.closest?.('#flip'))return
 stopFly()
},true)
document.addEventListener('visibilitychange',()=>{if(document.hidden)stopFly()})
function switchView(){
 endTyping();stopOrbit()
 const returning=b.view.three,folded=returning&&motionAllowed()?
    [...elements.values()].filter(el=>el._folded||el.querySelector('.foldedMemo')):[]
 const restore=folded.length?folded:null
 glide(()=>{
   b.view.three=!b.view.three;mode='select';source=''
   // Defer long 2D paragraphs until after the camera is flat.
   if(!restore)renderCards()
   toolsState();fit()
 },restore)
}

function animateEntry(n){
 const el=elements.get(n.id)
 if(!prefs().motion||!el?.animate)return
 el.animate([{opacity:.15,scale:'.965'},{opacity:1,scale:'1'}],{duration:motionTime(270),easing:'cubic-bezier(.2,.82,.3,1)'})
}

document.addEventListener('pointermove',e=>{
 const el=e.target.closest('#toolbar,#selection,#flip,#orbitHud')
 if(!el||!prefs()?.glass||!prefs().motion)return
 const r=el.getBoundingClientRect()
 el.style.setProperty('--hx',(e.clientX-r.left)+'px');el.style.setProperty('--hy',(e.clientY-r.top)+'px')
},{passive:true})
