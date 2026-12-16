
'use strict'
const prefs=()=>data?.prefs
const darkMode=()=>document.documentElement.dataset.theme==='dark'
const themeInk=()=>darkMode()?'#f5f6f9':'#191b1f'
const paper=()=>({dot:prefs()?.contrast?(darkMode()?'#747474':'#999999'):darkMode()?'#383838':'#d4d4d4'})
const flatCard=()=>false
const visibleItem=n=>!n.box&&!n.conditionOf&&(n.type!=='pen'||!b.hideMarks)
const boundsFor=(n,c,p,w,h)=>flatCard(n)?[[-1,-1],[1,-1],[1,1],[-1,1]].map(([i,j])=>({x:p.x+i*p.s*w/2,y:p.y+j*p.s*h/2})):c.corners(p,w,h)
icons.upArrow='M12 2 20 21l-8-4-8 4Z'
try{document.documentElement.dataset.theme=localStorage.getItem('diejing.theme')||'light'}catch{}
function applyPrefs(){
 const p=data.prefs||{}
 data.prefs={...appearance(p),theme:p.theme==='dark'?'dark':'light',glass:p.glass!==false,motion:p.motion!==false,weight:val(p.weight,1,16,3),speed:val(p.speed,4,36,16)}
 thick=prefs().weight
 const d=document.documentElement.dataset
 d.cardGlass=prefs().glass&&prefs().cardGlass&&!prefs().contrast
 d.contrast=prefs().contrast;d.material=prefs().material;d.theme=prefs().theme;d.glass=prefs().glass;d.motion=prefs().motion
 $('meta[name=theme-color]').content=darkMode()?'#151515':'#ffffff'
 try{localStorage.setItem('diejing.theme',d.theme)}catch{}
 applyDesign()
}
function setPref(k,x,live=false){
 const p=prefs(),v=b.view
 if(['theme','material','face'].includes(k))p[k]=x
 else if(k==='backs'){v.backs=!backsOn(v);if(v.backs)v.front=false}
 else if(k==='front'){v.front=!v.front;if(v.front)v.backs=false}
 else if(k==='grid')v.grid=!v.grid
 else if(k==='dockGuard'||k==='imageNames'||k==='snap'||k==='glass'||k==='cardGlass'||k==='motion'||k==='contrast'||k==='labels')p[k]=!p[k]
 else if(k==='marks')b.hideMarks=!b.hideMarks
 else if(k==='gap'){v.cz=v.gap?(v.cz||0)*x/v.gap:0;v.gap=+x}
 else p[k]=+x
 applyPrefs()
 if(k==='imageNames')renderCards()
 if(live)$('#pref-'+k).textContent=x+(k==='speed'?'°/s':' px')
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
 const slider=(k,t,min,max,n)=>`<label class="prefSlider"><span>${t}</span><input type="range" data-pref="${k}" aria-label="${t}" min="${min}" max="${max}" value="${n}"><small id="pref-${k}">${n}${k==='speed'?'°/s':' px'}</small></label>`
 const command=(act,icon,t)=>action(act,icon,t,'settingAction')
 drawer.innerHTML=`<div id="panelHead" class="spread"><div class="line"><h2>设置</h2></div>${btn('close','close','关闭')}</div>
 ${prefTabs()}<div id="panelBody" class="settingsBody">
 <section data-page="look"><h3>外观</h3><div class="themes">${theme('light','sun','浅色模式')}${theme('dark','moon','深色模式')}</div><div class="prefRows">${toggle('contrast','高对比度',p.contrast)}${toggle('motion','过渡动画',p.motion)}${p.contrast?'':toggle('glass','玻璃效果',p.glass)}${glassSetting(p)}${!p.contrast&&p.glass?toggle('cardGlass','玻璃效果应用到卡片',p.cardGlass):''}</div></section>
 ${appearancePanel(p,toggle,slider)}
 <section data-page="canvas"><h3>画布与批注</h3>${toggle('grid','显示网格',v.grid)}${toggle('snap','对齐背景网格',p.snap)}${toggle('imageNames','显示图片名称',p.imageNames)}${toggle('marks','显示批注卡片',!b.hideMarks)}${slider('weight','笔触粗细',1,16,p.weight)}</section>
 <section data-page="canvas"><h3>3D 视图</h3>${toggle('backs','显示卡片背面',backsOn(v))}${toggle('front','卡片始终正对视线',v.front)}<p class="tiny">${backsOn(v)?'转到背面可查看标题和进度，点「正」回到正面。':v.front?'卡片将始终朝向你。开启「显示卡片背面」后会取消正面锁定。':'环绕时保留卡片正面的可读角度。'}</p>${slider('gap','层间距',12,360,v.gap)}${slider('speed','环绕速度',4,36,p.speed)}${slider('thickness','卡片厚度',4,52,p.thickness)}
 <div class="settingsGrid">${command('byDepth','cube','按关联分层')}${command('arrange','arr','整理卡片')}</div></section>
 <section data-page="files"><h3>文件与数据</h3><div class="settingsGrid">${command('image','image','导入图片')}${command('file','file','添加文件')}${command('import','import','导入备份')}${command('export','export','导出全部画布')}${command('storage','saved','存储状态')}${command('help','note','操作指南')}</div></section>
 </div><div id="panelFoot"><button class="resetPrefs" data-a="resetAll">${ic('reset',17)}重置所有设置</button><span class="tiny">1.8.1</span>${action('close','check','完成','primary')}</div>`
 for(const el of drawer.querySelectorAll('section[data-page]'))el.hidden=el.dataset.page!==settingPage
}
function brushControls(){
 return '<div class="brushPick">'+[['pen','pen','画笔'],['marker','marker','荧光笔'],['text','text','文字批注'],['erase','eraser','橡皮擦']].map(([k,i,t])=>btn('drawKind',i,t,'iconbtn '+(brush===k?'active':''),`data-kind="${k}" aria-pressed="${brush===k}"`)).join('')+split+btn('undo','undo','撤销批注')+btn('redo','redo','重做批注')+'</div>'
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
 if(distance(old,p)>=1)g.points.push(p)
 $('#stroke polyline')?.setAttribute('points',g.points.map(t=>t.x+','+t.y).join(' '))
}
function finishStroke(g,p){
 if(g.brush==='erase')return
 const text=g.brush==='text'
 if(text&&g.node?.kind==='text'){changeMode('select');pickCard(g.node);return}
 if(!text&&distance(g.points[g.points.length-1],p)>.5)g.points.push(p)
 const scale=g.view.s,pts=g.points.map(t=>[t.x/scale,t.y/scale])
 const n=inkCard(g.brush,pts,(text?thick+15:g.size)/scale)
 const world=g.cam.atDepth(n.x*scale,n.y*scale)
 n.x=bound(world.x);n.y=bound(world.y)
 if(g.view.three&&g.view.gap>0)n.shift=clamp(world.z/g.view.gap,-50,50)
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
   const flat=flatCard(n)||v.front,closest=Math.hypot(r,h)+(flat?0:Math.hypot(half,vert))
   lim=Math.min(lim,1/((r+half)/hx+closest/cam.focal),1/((y+vert+(flat?0:half*(backsOn(v)?Math.abs(Math.sin(v.pitch)):.44)))/hy+closest/cam.focal))
 }
 v.s=clamp(lim,.06,3);layout()
}
function grid3d(cam,width,height,ctx,step){
 const v=b.view,sp=Math.sin(v.pitch),cp=Math.cos(v.pitch)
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
     ctx.moveTo(p.x+size,p.y);ctx.arc(p.x,p.y,size,0,2*Math.PI)
   }
   ctx.fill()
 })
 ctx.restore()
}
let flying=0
function glide(change){
 cancelAnimationFrame(flying)
 const v=b.view,from={...v},board=b
 change()
 if(!prefs().motion)return
 const target={...v},start=performance.now()
 const a=from.three?from.yaw:0,t=from.three?from.pitch:0
 const da=wrap((target.three?target.yaw:0)-a),dt=wrap((target.three?target.pitch:0)-t)
 const prior=from.three?from.cz||0:0,next=target.three?target.cz||0:0
 function end(){Object.assign(v,target);flying=0;if(board===b){layout();save()}}
 function frame(time){
   if(b!==board||gesture||!prefs().motion){end();return}
   const f=clamp((time-start)/480,0,1)
   if(f>=1){end();return}
   const k=1-(1+6.7*f)*Math.exp(-7.2*f)*(1-f)
   const temp={...target,three:true,yaw:a+da*k,pitch:t+dt*k,cz:prior+(next-prior)*k}
   for(const key of ['x','y','s'])temp[key]=from[key]+(target[key]-from[key])*k
   temp.gap=(from.three?from.gap:0)*(1-k)+(target.three?target.gap:0)*k
   board.view=temp
   try{layout()}finally{board.view=v}
   flying=requestAnimationFrame(frame)
 }
 flying=requestAnimationFrame(frame)
}
function stopFly(){if(flying){cancelAnimationFrame(flying);flying=0;layout()}}
for(const event of ['pointerdown','wheel','keydown'])document.addEventListener(event,stopFly,true)
function switchView(){
 endTyping();stopOrbit()
 glide(()=>{const v=b.view;v.three=!v.three;mode='select';source='';toolsState();highlight();fit()})
}
function animateEntry(n){
 const el=elements.get(n.id)
 if(!prefs().motion||!el?.animate)return
 el.animate([{opacity:.15,scale:'.965'},{opacity:1,scale:'1'}],{duration:270,easing:'cubic-bezier(.2,.82,.3,1)'})
}

document.addEventListener('pointermove',e=>{
 const el=e.target.closest('#toolbar,#selection,#flip,#orbitHud')
 if(!el||!prefs()?.glass||!prefs().motion)return
 const r=el.getBoundingClientRect()
 el.style.setProperty('--hx',(e.clientX-r.left)+'px');el.style.setProperty('--hy',(e.clientY-r.top)+'px')
},{passive:true})
