'use strict'
// A read-only overview has one bitmap. It never creates an image element,
// decodes a note, or runs the per-card event handlers.
let atlas=null
// The zoom-strip action has two stages. Keyboard F and the canvas menu
// retain their direct, read-only overview command.
let fitted=null,manualFitFloor=null
const fitButton=document.querySelector('#zoomtools [data-a="fit"]')
function showFitAction(next){
 const label=next?uiText('查看全局缩略图（只读）'):uiText('缩放至全部卡片，再点查看缩略图')
 fitButton.title=label
 fitButton.setAttribute('aria-label',label)
 fitButton.querySelector('ui-icon').dataset.img=next?'miniature':'fit'
 fitButton.toggleAttribute('data-preview-ready',next)
}
function endFit(){
 if(!fitted)return
 if(fitted.frame)cancelAnimationFrame(fitted.frame)
 fitted=null
 showFitAction(false)
}
function sameFit(){
 if(!fitted||fitted.board!==b||fitted.count!==b.items.length)return false
 const v=b.view,p=fitted.pose
 return v.x===p.x&&v.y===p.y&&v.s===p.s&&v.three===p.three&&v.cz===p.cz&&
   v.yaw===p.yaw&&v.pitch===p.pitch&&v.gap===p.gap&&v.front===p.front&&v.backs===p.backs
}
// A deliberate fit can exceed the usual editing range. Let the user pan
// and zoom back in without snapping to the minimum on the next layout.
function enforceEditScale(){
 const v=b.view
 if(manualFitFloor&&(manualFitFloor.view!==v||v.s>=editFloor()||prefs().autoZoomFloor))manualFitFloor=null
 if(!prefs().autoZoomFloor)v.s=Math.max(v.s,manualFitFloor?.limit??editFloor())
}
function useFitPose(pose){
 const v=b.view
 if(!v.three)pose.cz=v.cz
 Object.assign(v,pose)
 manualFitFloor=v.s<editFloor()&&!prefs().autoZoomFloor?{view:v,limit:v.s}:null
 fitted.pose={...v}
}
// Cold, auto-sized faces can first be measured after moving into the view.
// Recheck once per layout while armed. Do not fit again after any user edit.
function checkFittedSize(){
 const state=fitted
 if(!state||flight||atlas||state.frame||!sameFit())return
 state.frame=requestAnimationFrame(()=>{
   state.frame=0
   if(state!==fitted||!sameFit()||gesture||flight||zoomBurst||atlas)return
   const scene=frameMembers()
   if(!scene)return
   const pose=overview(scene,viewRooms(),3)
   if(Math.abs(pose.s-b.view.s)*Math.max(stage.clientWidth,stage.clientHeight)<.01&&
     Math.hypot(pose.x-b.view.x,pose.y-b.view.y,b.view.three?pose.cz-b.view.cz:0)*pose.s<.05)return
   if(++state.refits>3)return
   useFitPose(pose);layout();deferSave()
 })
}
function fitOrPreview(){
 if(atlas||!ready||switching||customLayout||modal.open||fileRead||gesture)return
 if(sameFit()){endFit();openAtlas();return}
 endFit();endTyping();stopOrbit();stopFly();finishWheel();cancelHold();dismissContext()
 if(memoStrip)closeMemo('leave')
 if(panel||mode!=='select')changeMode('select')
 if(pendingLayout)layout()
 const scene=frameMembers()
 if(!scene){toast(uiText('当前画布为空'));return}
 const pose=overview(scene,viewRooms(),3)
 fitted={board:b,count:b.items.length,frame:0,refits:0}
 showFitAction(true)
 glide(()=>{
   useFitPose(pose)
   if(!preparingFlight){layout();save()}
 })
}
window.addEventListener('pointerdown',e=>{
 if(fitted&&!fitButton.contains(e.target))endFit()
},true)
window.addEventListener('resize',endFit)


function atlasModel(){
 const old=layoutIndex
 layoutIndex=new Map(b.items.map(n=>[n.id,n]))
 try{
   const scene=frameMembers()
   if(!scene)return null
   const lines=relations()
   return {scene,lines,index:layoutIndex}
 }finally{layoutIndex=old}
}
function atlasPath(ctx,pts){
 ctx.moveTo(pts[0].x,pts[0].y)
 for(let j=1;j<pts.length;j++)ctx.lineTo(pts[j].x,pts[j].y)
 ctx.closePath()
}
function drawAtlas(){
 if(!atlas)return
 const {canvas,model:{scene,lines,index}}=atlas
 const w=atlas.root.clientWidth,h=atlas.root.clientHeight
 if(!w||!h)return
 const scale=Math.min(devicePixelRatio||1,2,3584/Math.max(w,h))
 canvas.width=Math.round(w*scale);canvas.height=Math.round(h*scale)
 Object.assign(canvas.style,{left:'0px',top:'0px',width:w+'px',height:h+'px'})
 const ctx=canvas.getContext('2d'),tone=themeInk(),old=layoutIndex
 ctx.setTransform(scale,0,0,scale,0,0)
 ctx.lineJoin='round'
 layoutIndex=index
 try{
   // Reserve the actual safe-area insets of both controls, even after
   // a rotation to landscape. Keep the miniature map clear of the button.
   const margin=Math.min(30,w*.06,h*.075)
   const pad=Math.min(h*.41,Math.max(margin,atlas.title.getBoundingClientRect().bottom+12,h-atlas.back.getBoundingClientRect().top+12))
   const rect={left:margin,top:pad,right:w-margin,bottom:h-pad}
   const view=atlas.pose=roomFit(frameGeometry(scene,scene.center,w,h),rect,1,false)
   const cam=atlas.cam=camera({...b.view,...view},w,h,false,scene.radius*2.35*view.s)
   const rows=[],lookup=new Map()
   for(const {n,z,w,h,i} of scene.items){
     const {point:p,face}=cardPose(n,cam,z)
     if(p.inkAway||p.d>=cam.focal*.9)continue
     const pts=boundsFor(n,face,p,w,h)
     lookup.set(n.id,p)
     rows.push({n,pts,p,i})
   }
   // Center the visible silhouettes, not the bounds of the hidden back
   // faces, group titles and editor controls. Store the inverse for zoom-in.
   let x0=Infinity,y0=Infinity,x1=-Infinity,y1=-Infinity
   for(const {pts} of rows)for(const p of pts){
     x0=Math.min(x0,p.x);x1=Math.max(x1,p.x)
     y0=Math.min(y0,p.y);y1=Math.max(y1,p.y)
   }
   const dx=rows.length?(w-x0-x1)/2:0,dy=rows.length?(h-y0-y1)/2:0
   atlas.offset={dx,dy}
   ctx.translate(dx,dy)
   if(b.view.three)rankSpatial(rows,b.view,cam)
   for(const row of rows)row.order=paintOrder(row,b.view)
   rows.sort((a,b)=>a.order-b.order)
   ctx.strokeStyle=tone;ctx.lineWidth=1
   ctx.globalAlpha=.35;ctx.beginPath()
   for(const line of lines){
     const a=lookup.get(line.a),z=lookup.get(line.b)
     if(a&&z){ctx.moveTo(a.x,a.y);ctx.lineTo(z.x,z.y)}
   }
   ctx.stroke()
   const paper=getComputedStyle(document.body).getPropertyValue('--panel').trim()||'#fafafa'
   const contrast=prefs().contrast
   for(const {n,pts,p} of rows){
     const kind=n.type,group=kind==='group'
     if(kind==='pen'&&n.paths?.length&&n.kind!=='text'){
       const a=pts[0],x=pts[1],y=pts[3]
       ctx.globalAlpha=.72;ctx.strokeStyle=n.ink||tone;ctx.beginPath()
       const every=Math.max(1,Math.ceil(n.paths.length/96))
       for(let j=0;j<n.paths.length;j+=every){
         const u=n.paths[j][0]/(n.pathW||n.w),v=n.paths[j][1]/(n.pathH||n.h)
         ctx.lineTo(a.x+u*(x.x-a.x)+v*(y.x-a.x),a.y+u*(x.y-a.y)+v*(y.y-a.y))
       }
       ctx.stroke();continue
     }
     ctx.beginPath();atlasPath(ctx,pts)
     if(!group){ctx.globalAlpha=1;ctx.fillStyle=paper;ctx.fill()}
     ctx.fillStyle=tone;ctx.strokeStyle=tone
     ctx.globalAlpha=group?.045:kind==='image'?.19:kind==='board'?.28:.08
     ctx.fill()
     ctx.globalAlpha=contrast?.95:.5
     ctx.stroke()
     if(kind==='board'&&Math.abs(pts[1].x-pts[0].x)>15){
       ctx.beginPath();ctx.moveTo(p.x-4,p.y-3);ctx.lineTo(p.x+4,p.y-3);ctx.lineTo(p.x+4,p.y+3);ctx.lineTo(p.x-4,p.y+3);ctx.closePath();ctx.stroke()
     }
   }
 }finally{layoutIndex=old}
}
function openAtlas(){
 endFit()
 if(atlas||!ready||switching||customLayout||modal.open||fileRead)return
 if(gesture?.type==='box')cancelBox(gesture)
 if(gesture)return
 endTyping();stopOrbit();stopFly();finishWheel();cancelHold();dismissContext()
 if(memoStrip)closeMemo('leave')
 if(panel||mode!=='select')changeMode('select')
 if(pendingLayout)layout()
 const model=atlasModel()
 if(!model){toast(uiText('当前画布为空'));return}
 heldSpace=false;lastTap={time:0};pointers.clear()
 const root=document.createElement('section')
 root.id='atlas';root.setAttribute('role','dialog');root.setAttribute('aria-modal','true')
 root.setAttribute('aria-label',uiText('全局预览，只读'))
 root.innerHTML=`<canvas aria-hidden="true"></canvas><div class="float atlasTitle">${ic('fit',16)}${uiText('全局预览')}<i></i>${uiText('只读')}</div><button type="button" id="leaveAtlas">${ic('upBoard',17)}${uiText('返回编辑')}</button>`
 document.body.appendChild(root)
 const canvas=root.querySelector('canvas'),back=root.querySelector('button')
 const inactive=[$('body>main'),$('body>header')]
 atlas={root,canvas,model,inactive,back,title:root.querySelector('.atlasTitle')}
 drawAtlas()
 for(const el of inactive)el.inert=true
 document.body.classList.add('readingAtlas')
 back.addEventListener('click',e=>{e.stopPropagation();closeAtlas()})
 back.focus({preventScroll:true})
 let span=0
 const dist=t=>Math.hypot(t[0].clientX-t[1].clientX,t[0].clientY-t[1].clientY)
 root.addEventListener('touchstart',e=>{if(e.touches.length===2)span=dist(e.touches)},{passive:true})
 root.addEventListener('touchmove',e=>{
   e.preventDefault()
   const t=e.touches
   if(t.length===2&&span&&dist(t)>span*1.09)closeAtlas((t[0].clientX+t[1].clientX)/2,(t[0].clientY+t[1].clientY)/2)
 },{passive:false})
 root.addEventListener('wheel',e=>{e.preventDefault();if(e.deltaY<0)closeAtlas(e.clientX,e.clientY)},{passive:false})
}
function closeAtlas(x,y){
 if(!atlas)return
 const {root,inactive,cam,pose,offset}=atlas
 atlas=null;root.remove()
 document.body.classList.remove('readingAtlas')
 for(const el of inactive)el.inert=false
 if(Number.isFinite(x)&&cam){
   const rect=stage.getBoundingClientRect(),p=cam.atDepth(x-offset.dx,y-offset.dy)
   Object.assign(b.view,pose,{s:clamp(pose.s*1.45,zoomFloor(),3)})
   translateView(b.view,b.view,p,cameraForView().atDepth(x-rect.left,y-rect.top))
   deferSave()
 }
 stage.focus({preventScroll:true});toolsState();layout();runDetails()
 for(const el of elements.values())if(el.classList.contains('module')&&!el._lite)observeBox(el)
}
window.addEventListener('resize',()=>{if(atlas)drawAtlas()})
for(const name of ['keydown','keyup','paste','cut','drop','dragover','contextmenu','beforeinput']){
 window.addEventListener(name,e=>{
   if(!atlas)return
   if(name==='keydown'&&(e.key==='Escape'||e.key.toLowerCase()==='f'&&!e.ctrlKey&&!e.metaKey)){closeAtlas()}
   else if(name.startsWith('key')&&['Enter',' '].includes(e.key)&&e.target.closest?.('#leaveAtlas')){e.stopImmediatePropagation();return}
   e.preventDefault();e.stopImmediatePropagation()
 },true)
}

