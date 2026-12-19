'use strict'
// Only one sheet owns live elements. Structure, content, measured geometry
// and projection have different lifetimes. Camera ticks touch only the last
// layer. Persistent views never contain an interpolated camera.
let sceneState=null,framePose=null,faceObserver=null
function resetRenderer(){
 if(warmFrame)cancelAnimationFrame(warmFrame)
 warmFrame=0
 finishMotionPlane(true)
 releaseFlatGesture()
 endFit();manualFitFloor=null
 resetDepthGrid()
 faceObserver?.disconnect()
 sceneState=null;framePose=null
}
function buildScene(){
 cancelSettle()
 if(motionPlane)motionPlane.preview=null
 const index=new Map(),rows=[]
 for(let i=0;i<b.items.length;i++){
   const n=b.items[i]
   index.set(n.id,n);rows.push({n,i,el:elements.get(n.id)})
 }
 // Keep 2D stacking out of document order, 3D planes and the spatial index.
 const stack=rows.slice()
 if(rows.some(r=>r.n.stack2D!=null))stack.sort((a,b)=>(a.n.stack2D??Infinity)-(b.n.stack2D??Infinity))
 stack.forEach((r,i)=>r.rank=i)
 cards.toggleAttribute('data-dense',rows.length>=24)
 document.body.toggleAttribute('data-busy-board',rows.length>=48||b.edges.length>=96)
 sceneState={owner:b,items:b.items,index,rows,stack,plan:null,three:b.view.three}
 return sceneState
}
function currentScene(){
 const state=sceneState
 return state&&state.owner===b&&state.items===b.items&&state.rows.length===b.items.length?state:buildScene()
}
function planeOrder(n,i){
 const rank=sceneState.rows[i]?.rank??i
 return (flatCard(n)?3000000:n.type==='group'?2:320000)+2*rank
}
function liftOnPlane(node,members=null){
 if(b.view.three||!node)return false
 const scene=currentScene(),stack=scene.stack
 const moving=new Set(members?members.map(t=>t.n):[node])
 const keep=[],lift=[]
 let top
 for(const row of stack){
   if(row.n===node)top=row
   else (moving.has(row.n)?lift:keep).push(row)
 }
 if(!top)return false
 const next=keep.concat(lift,top)
 if(next.every((row,i)=>row===stack[i]))return false
 scene.stack=next
 for(const [rank,row] of next.entries()){
   row.n.stack2D=rank
   if(row.rank===rank)continue
   row.rank=rank
   if(row.el)row.el.style.zIndex=String(planeOrder(row.n,row.i))
 }
 return true
}
// Parallel faces keep their depth order until the viewer crosses the plane.
// Reuse that ordering through camera motion. Ties use stable IDs, not dates.
function rankSpatial(batch,v,cam){
 const parallel=cam.doubleSided||cam.frontPlane
 const sign=Math.cos(v.yaw)*Math.cos(v.pitch)<0?-1:1
 if(parallel&&batch.depthSign===sign)return
 batch.depthSign=parallel?sign:0
 for(const r of batch){
   const layer=rootLayer(r.n)
   r.distance=parallel?sign*(layer.z+(layer.shift||0)):r.p.d
 }
 const sorted=batch.slice().sort((a,b)=>a.distance-b.distance||(a.n.id<b.n.id?-1:a.n.id>b.n.id?1:0))
 sorted.forEach((row,i)=>row.spatialRank=i)
}
function paintOrder(row,v){
 const {n,i}=row
 if(!v.three||v._blend===0)return planeOrder(n,i)
 return flatCard(n)?3000000+2*i:n.type==='group'?2:320000+2*row.spatialRank
}
function observeFace(el){
 if(typeof ResizeObserver==='undefined')return
 if(!faceObserver)faceObserver=new ResizeObserver(entries=>{
   let changed=false
   for(const entry of entries){
     const el=entry.target,old=el._geometry,box=entry.borderBoxSize?.[0]
     if(!old||el.hidden||el._lite||!el.isConnected)continue
     if(box&&Math.round(box.inlineSize)===old.w&&Math.round(box.blockSize)===old.h)continue
     el._geometry=null;changed=true
   }
   if(changed&&sceneState){
     sceneState.plan=null
     if(!flight&&!zoomBurst)requestLayout()
   }
 })
 faceObserver.observe(el,{box:'border-box'})
}
// Explicit sizes, editor changes and auto-height all use one measurement
// cache. Style dimensions catch synchronous resizes before ResizeObserver.
function measureFace(n,el){
 if(el._lite||el._parked)return frameSize(n,el)
 const old=el._geometry,style=el.style
 if(old&&old.width===style.width&&old.height===style.height&&old.html===el._last&&editor?.n!==n)return old
 const w=el.offsetWidth,h=el.offsetHeight
 if(!w||!h)return frameSize(n,el)
 if(!n.size)el._measured={w,h}
 return el._geometry={w,h,width:style.width,height:style.height,html:el._last}
}
function depth(n){
 const v=viewNow()
 if(!v.three)return 0
 const layer=rootLayer(n)
 return (layer.z+(layer.shift||0))*v.gap
}
function viewNow(){return framePose||b.view}
function projectionChanged(scene){
 if(scene.three===b.view.three)return
 scene.three=b.view.three
 for(const {n,el} of scene.rows){
   if(!el)continue
   // Only a long 2D paragraph may use a shorter preview.
   if(n._lazy?.field==='text'||n.text?.length>4096)el._dirty=true
 }
}
function cameraPlan(scene){
 // A settled flat frame is safe only for 2D motion. An orbit or a
 // transition needs the complete lens and per-card depth measurements.
 if(scene.plan&&!scene.plan.flatOnly)return scene.plan
 const items=[]
 syncInk()
 for(const row of scene.rows){
   const {n,el}=row
   if(!el||el.hidden)continue
   const layer=rootLayer(n),size=measureFace(n,el)
   row.layer=layer.z+(layer.shift||0)
   row.w=size.w;row.h=size.h
   items.push(row)
 }
 return scene.plan={project:true,items,index:scene.index,lines:relations(),
    width:stage.clientWidth,height:stage.clientHeight,lens:cameraLens({three:true})}
}
// All contacts in a flat camera gesture share one measured scene. A change
// of owner, dimensions, or card geometry invalidates the reference layer.
let flatGestureJob=null
function releaseFlatGesture(){
 if(!flatGestureJob)return
 releaseFlatLayers(flatGestureJob)
 flatGestureJob=null
}
function flatContact(g){
 return !!(g&&!b.view.three&&(g.type==='pinch'||g.type==='pan'&&g.moved))
}
function paintFlatContact(scene){
 const job=flatGestureJob
 if(job&&scene.plan===job.plan){
   // Adding the second finger changes the contact, not the reference plane.
   job.contact=gesture
   paintFlatZoom(job)
   return
 }
 releaseFlatGesture()
 // Start from the last measured frame when possible. This also skips
 // reprojecting the whole board when a very short swipe starts.
 let plan=scene.plan
 if(plan?.flatBase){
   flatGestureJob={...plan,plan,start:plan.flatBase,contact:gesture}
   paintFlatZoom(flatGestureJob)
 }else{
   plan=cameraPlan(scene)
   paintScene(plan)
   flatGestureJob={...plan,plan,start:{...b.view},contact:gesture,lens:0}
 }
}
// A 2D drag changes only its members and their attached marks. Refresh
// the whole scene on the first frame, on invalidation and on drop.
function paintFlatDrag(scene,g){
 const v=b.view,drag=g.flatDrag
 if(!drag||drag.plan!==scene.plan||drag.x!==v.x||drag.y!==v.y||drag.s!==v.s){
   scene.plan=null
   paintScene()
   const plan=scene.plan,ids=new Set(g.moving.map(t=>t.n.id))
   const items=plan.items.filter(({n})=>ids.has(n.id)||ids.has(n.inkOwner))
   g.flatDrag={plan,items,project:true,x:v.x,y:v.y,s:v.s,cam:cameraNow}
   return
 }
 const {plan,cam}=drag
 syncInk()
 const rows=projectRows(drag,v,cam)
 for(const row of rows)writeProjection(row,cam,v,plan.width,plan.height,false,plan.items.length)
 if(plan.lines.length)renderLines(cam,plan.lines)
 refreshOutlines();renderPorts()
}
// On a stationary camera, changing one card does not change the projection
// of the other cards. Retain their geometry, but keep depth ordering live.
function paintSpatialDrag(scene,g){
 const v=b.view,drag=g.spatialDrag
 const view=[v.x,v.y,v.s,v.cz,v.gap,v.pitch,v.yaw,v.front,v.backs].join('/')
 if(!drag||drag.plan!==scene.plan||drag.view!==view||drag.cam!==cameraNow){
   scene.plan=null
   paintScene()
   const cam=cameraNow,plan=cameraPlan(scene)
   const ids=new Set(g.moving.map(t=>t.n.id))
   const items=plan.items.filter(({n})=>ids.has(n.id)||ids.has(n.parent)||ids.has(n.inkOwner))
   for(const {n} of items)ids.add(n.id)
   g.spatialDrag={view,plan,cam,items,ids}
   return
 }
 const {plan,cam,items}=drag
 syncInk()
 for(const row of items){
   const {n}=row,layer=rootLayer(n)
   row.layer=layer.z+(layer.shift||0)
   row.z=row.layer*v.gap
   const {point,face}=cardPose(n,cam,row.z)
   row.p=point;row.face=face
   presentFace(n,row.el,point)
 }
 plan.items.depthSign=0
 rankSpatial(plan.items,v,cam)
 for(const row of items)writeProjection(row,cam,v,plan.width,plan.height,true,plan.items.length)
 for(const row of plan.items){
   const order=paintOrder(row,v)
   if(row.el.style.zIndex===String(order)||row.el.style.visibility==='hidden')continue
   row.el.style.zIndex=order
   const rim=solids.get(row.n.id)
   if(rim){rim.style.zIndex=order-1;rim._order=order}
 }
 if(plan.lines.length)renderLines(cam,plan.lines,drag)
 refreshOutlines();renderPorts()
}
function resetFlatContact(){
 if(!gesture)return
 gesture.flatRect=null;gesture.zoomLens=null
 if(sceneState)sceneState.plan=null
}
window.addEventListener('resize',resetFlatContact)
function layout(){
 cancelSettle()
 if(zoomBurst)stopWheel(false)
 if(pendingLayout){cancelAnimationFrame(pendingLayout);pendingLayout=0}
 if(!b||preparingFlight||atlas)return
 enforceEditScale()
 if(motionActive()&&!cameraMoving())finishMotionPlane()
 const flat=flatContact(gesture)&&!flight&&mode==='select'&&!editor
 if(!flat&&flatGestureJob)releaseFlatGesture()
 const scene=currentScene()
 if(flight?.board===b){projectCamera(flight.pose,scene);return}
 const previous=layoutIndex
 layoutIndex=scene.index
 try{
   syncViewEffects()
   projectionChanged(scene)
   if(flat){
     paintFlatContact(scene)
   }else if(gesture?.type==='move'&&gesture.moved&&mode==='select'&&!editor&&gesture.moving&&
            (!b.view.three||scene.rows.length>=48&&!cameraMoving())){
     if(b.view.three)paintSpatialDrag(scene,gesture)
     else paintFlatDrag(scene,gesture)
   }else if(sphereMoving||rotationFrame||gesture?.type==='pinch'||gesture?.moved&&['pan','rotate'].includes(gesture.type)){
     paintScene(cameraPlan(scene))
   }else{
     scene.plan=null
     paintScene()
   }
 }finally{layoutIndex=previous}
 if(memoStrip)queueMemoPosition()
 if(wireCaptionEditor)queueWireCaptionPosition()
 if(fitted)checkFittedSize()
}
function projectCamera(pose,scene=currentScene()){
 if(scene.owner!==b||atlas)return
 const previous=layoutIndex
 layoutIndex=scene.index;framePose=pose
 try{paintScene(cameraPlan(scene))}
 finally{framePose=null;layoutIndex=previous}
 if(memoStrip)queueMemoPosition()
}
// An incoming card may have been outside the viewport at the start of
// a gesture. Bring back cached faces immediately. Queue cold reads once.
function projectRows(job,v,cam){
 const batch=job.items
 for(const row of batch){
   const z=job.project?(v.three?row.layer*v.gap:0):row.z
   const {point,face}=cardPose(row.n,cam,z)
   row.p=point;row.face=face;row.z=z
 }
 cam.motionCards=wantMotionPlane(job,v,cam)
 if(cam.motionCards)return batch
 finishMotionPlane()
 if(outlinesOnly(v)){
   for(const {n,el,p} of batch)if(isStroke(n))presentFace(n,el,p)
   return batch
 }
 let pending=null
 for(const row of batch){
   const {n,el,p}=row
   if(job.project&&p.d<cam.focal*.9&&(el._parked||el._lite&&(!el._wants||!n._lazy))){
     const r=Math.hypot(row.w,row.h)*p.s*.7+96
     if(Math.abs(p.x-cam.cx)<=cam.cx+r&&Math.abs(p.y-cam.cy)<=cam.cy+r){
       detailFor(n,el,p,cam,new Map())
       if(!el._lite)(pending??=[]).push(row)
       continue
     }
   }
   presentFace(n,el,p)
 }
 if(pending)for(const row of pending){
   const {w,h}=measureFace(row.n,row.el);row.w=w;row.h=h
 }
 return batch
}
function resolveRows(cam){
 const scene=currentScene(),batch=[],memo=new Map()
 for(const row of scene.rows){
   const {n,el}=row
   if(!el)continue
   const hidden=!visibleItem(n)
   if(el.hidden!==hidden)el.hidden=hidden
   if(hidden){resetLargeFace(el);paintSolid(n,el,cam,null,0);continue}
   row.z=depth(n)
   const {point:p,face}=cardPose(n,cam,row.z)
   detailFor(n,el,p,cam,memo)
   row.p=p;row.face=face
   batch.push(row)
 }
 trimFaces()
 for(const row of batch){
   const {w,h}=measureFace(row.n,row.el)
   row.w=w;row.h=h
 }
 return batch
}
// During wheel input, reject a whole solid only if its bounding sphere is
// beyond an expanded frustum plane. Keep its true wire anchor and compute
// the precise convex hull lazily for lines that still cross the viewport.
function frustumSide(pts,width,height,pad){
 let mask=15
 for(let i=0;i<pts.length&&mask;i++){
   const q=pts[i]
   mask&=(q.x< -pad?1:q.x>width+pad?2:0)|(q.y< -pad?4:q.y>height+pad?8:0)
 }
 return mask
}
function outsideWheel(row,cam,v,quiet=false){
 const {n,p,w,h,el,face}=row
 if(Math.abs(p.x-cam.cx)<=cam.cx+96&&Math.abs(p.y-cam.cy)<=cam.cy+96)return false
 if(flatCard(n)||p.edge||selected.has(n.id))return false
 const thick=cam.doubleSided?cardThickness(n):0
 const r=(Math.sqrt(w*w+h*h)*.5+thick)*v.s
 if(p.d+r>=cam.focal*.9)return false
 const near=(cam.focal-p.d+r)/cam.focal
 const pad=96+90*v.s
 const x=Math.abs(p.dx)-r>(cam.cx+pad)*near,y=Math.abs(p.dy)-r>(cam.cy+pad)*near
 if(!x&&!y)return false
 const anchor=Object.assign(row.wheelAnchor??={get corners(){
   return this.hull??=solidBounds(row.n,this.camera,row.face,this.surface,row.w,row.h).corners
 }},thick?cam.project(n.x,n.y,row.z-thick/2):p)
 anchor.camera=cam;anchor.hull=null
 anchor.outside=(x?(p.dx<0?1:2):0)|(y?(p.dy<0?4:8):0)
 anchor.surface=p;anchor.back=p.back;anchor.edge=false
 positions.set(n.id,anchor)
 if(quiet)return true
 if(el.style.visibility!=='hidden')el.style.visibility='hidden'
 if(el._orbitLayer){el._orbitLayer=false;el.style.removeProperty('will-change')}
 resetLargeFace(el);paintSolid(n,el,face,null,0)
 return true
}
function writeProjection(row,cam,v,width,height,dense,count){
 const {i,n,el,p,face,w,h}=row
 if(v.three&&count>=24&&outsideWheel(row,cam,v))return
 const solid=solidBounds(n,cam,face,p,w,h)
 positions.set(n.id,solid)
 const pts=solid.corners
 const outside=frustumSide(pts,width,height,96)
 if(outside&&v.three)solid.outside=frustumSide(pts,width,height,96+100*v.s)
 const culled=outside||p.d>=cam.focal*.9
 const pixels=w*h
 const cached=!!(!outlinesOnly(v)&&cam.layerBudget>=pixels&&pixels>0&&!culled&&!p.edge&&w<=640&&h<=560&&
    n.type!=='group'&&n.type!=='pen'&&p.s<1.45&&!el._lite)
 if(cached)cam.layerBudget-=pixels
 if(cached!==!!el._orbitLayer){
   el._orbitLayer=cached
   if(cached)el.style.willChange='transform'
   else el.style.removeProperty('will-change')
 }
 const vis=p.edge||culled?'hidden':'visible',style=el.style
 if(style.visibility!==vis)style.visibility=vis
 if(culled){
   resetLargeFace(el)
   paintSolid(n,el,face,null,0)
   if(!v.three&&style.transform!=='none')style.transform='none'
   return
 }
 const order=paintOrder(row,v)
 if(style.zIndex!==String(order))style.zIndex=String(order)
 if(n.type==='image'){
   const small=count>=12&&Math.max(w,h)*p.s<(el._smallPhoto?200:176)
   if(!!el._smallPhoto!==small){el._smallPhoto=small;el.toggleAttribute('data-small-photo',small)}
 }
 const interior=el._lite||outlinesOnly(v)&&!isStroke(n)||limitSurface(row,v)
 paintSolid(n,el,face,interior?null:p,order,w,h)
 if(style.left!==cam.cx+'px')style.left=cam.cx+'px'
 if(style.top!==cam.cy+'px')style.top=cam.cy+'px'
 style.transform=faceTransform(row,v,dense)
}

// Keep independent faces intact when a different card changes. Containers,
// linked rows and tables can depend on other records and are refreshed as
// a unit on model edits. Camera motion never invalidates their content.
function contentStamp(n){
 if(n.cells||n.type==='pen'||n.type==='goal'||n.type==='list'||n.type==='module'||n.type==='board')return null
 const p=prefs(),size=shownSize(n)
 const paragraph=n.type==='note'||n.type==='plain'
 return [n.type,n.title,n.text,n.url,n.memo,n.progress,n.segments,n.autoText,n.filename,
   size?.w,size?.h,p.imageNames,p.cardLimit,b.view.three,
   paragraph&&heavyScene&&b.items.length>=12&&n.text?.length>4096&&!selected.has(n.id),
   n._lazy?.key,n._lazy?.chars,imageHeld(n),overflowPhoto(n)]
}
function faceChanged(n,el){
 const prev=el._stamp
 if(!prev||!el._last||el._lite||el._dirty||el._readError)return true
 const next=contentStamp(n)
 if(!next||prev.length!==next.length)return true
 for(let i=0;i<prev.length;i++)if(prev[i]!==next[i])return true
 return n.type==='image'&&!imageHeld(n)&&n.data&&el.querySelector('img.pic')?._source!==n.data
}
function paintCardDetail(n,el,memo,size){
   el._stamp=contentStamp(n)
   el.style.width=size?size.w+'px':''
   el.style.height=n.autoText?'auto':size?size.h+'px':''
   el.classList.toggle('done',n.type==='goal'&&metrics(b,n,memo).complete)
   el._faceTitle=surfaceTitle(n)
   el.ariaLabel=el._faceTitle+(el.dataset.side?` ${uiText('· 背面')}`:'')
   if(editor?.n===n)return
   el.classList.toggle('hasMemo',!!n.memo?.trim())
   el.classList.toggle('memoTiny',!!(n.size&&n.size.h<122))
   const html=cardBody(n,memo)+memoBadge(n)
   if(el._last!==html){
     el._geometry=null
     const scroll=el.querySelector('.cardContent')?.scrollTop||el._detailY||0;el._detailY=0
     const prevX=el.querySelector('.dataScroll')?.scrollLeft,plotX=el.querySelector('.plot')?.scrollLeft
     let photos
     if(n.type==='module'){
       photos=new Map();detachBox(el)
       for(const img of el.querySelectorAll('img[data-box-photo][src]')){
         const child=here(img.dataset.boxPhoto)
         if(child&&!imageHeld(child)&&img._source===child.data)photos.set(child.id,img)
       }
     }
     const original=n.type==='image'&&(el.querySelector('img.pic')||takeRecovered(n))
     const focusMeter=n.type==='progress'&&el.contains(document.activeElement)&&document.activeElement?.matches('input[data-meter]')
     el.innerHTML=html;el._last=html
     if(focusMeter)el.querySelector('input[data-meter]')?.focus({preventScroll:true})
     if(original){
       const slot=el.querySelector('img.pic')
       if(slot){original.alt=slot.alt;slot.replaceWith(original)}
       else{original.onload=original.onerror=null;original._source=null;original.removeAttribute('src')}
     }
     if(n.type==='module'){
       for(const slot of el.querySelectorAll('img[data-box-photo]')){
         const child=here(slot.dataset.boxPhoto)
         const img=photos.get(slot.dataset.boxPhoto)||(child&&takeRecovered(child))
         if(img){img.className=slot.className;img.alt=slot.alt;slot.replaceWith(img)}
       }
       observeBox(el)
     }
     if(prevX&&el.querySelector('.dataScroll'))el.querySelector('.dataScroll').scrollLeft=prevX
     if(plotX&&el.querySelector('.plot'))el.querySelector('.plot').scrollLeft=plotX
     if(scroll&&el.querySelector('.cardContent'))el.querySelector('.cardContent').scrollTop=scroll
     const pic=el.querySelector('img.pic')
     if(pic)pic.onload=pic.onerror=()=>{
       if(pic.naturalWidth)photoReady(n,pic)
       if(!n.size)el._geometry=null
       if(!n.size||b.marks?.length)updateImage()
     }
   }
   // Do not rebuild a multi-megabyte data URL for an unrelated edit.
   if(n.type==='image'){
     const pic=el.querySelector('img.pic')
     showPhoto(pic,n,el)
   }
}
function renderCards(){
 inspectScene()
 const scene=buildScene();layoutIndex=scene.index
 syncConditions();syncInk()
 for(const [id,el] of elements)if(!here(id)){if(el.classList.contains('module'))detachBox(el);requests.delete(id);releaseFace(el);faceObserver?.unobserve(el);el.remove();clearSolid(id);elements.delete(id)}
 for(const row of scene.rows){
   const n=row.n
   let el=row.el
   if(!el){el=document.createElement('article');el.dataset.id=n.id;el.tabIndex=0;cards.append(el);elements.set(n.id,el);observeFace(el);row.el=el}
   const was=el._kind
   if(was&&was!==n.type){
     releaseFace(el);el._last=null
     el._measured=null;el._boxKey=''
   }
   el._kind=n.type
   if(was!==n.type)el.className='card '+n.type
   el.classList.toggle('sized',!!n.size)
   el.classList.toggle('imageNamed',n.type==='image'&&prefs().imageNames)
   el.classList.toggle('penText',n.kind==='text')
   const dirty=outlinesOnly()&&!isStroke(n)||faceChanged(n,el),visible=visibleItem(n),font=el._fontStack
   styleCard(n,el)
   if(el.hidden===visible)el.hidden=!visible
   if(dirty||font!==el._fontStack||el._fontSize!==prefs().fontSize)el._geometry=null
   el._fontSize=prefs().fontSize
   el._dirty=!!dirty;el._readError=false
   if(el.hidden)el._wants=false
   if((el.hidden||imageHeld(n)&&el.querySelector('img.pic'))&&el.childElementCount&&editor?.n!==n)shellCard(n,el,frameSize(n,el))
 }
 layoutIndex=null
 if(b.marks?.length){
   layout()
   if(migrateMarks()){renderCards();save();return}
 }
 $('#welcome').hidden=b.items.some(visibleItem)||mode!=='select'
 highlight();layout()
}


function layerOf(n){return rootLayer(n).z}
function cameraLens(v){
 // Prevent oversized cards crossing the camera plane. The rotation-invariant
 // radius keeps the same lens during orbit, for both faces, picking and rims.
 let radius=0
 if(v.three)for(const n of b.items){
   if(!visibleItem(n))continue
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
 if(settling){
   if(!cameraMoving()&&!gesture){settling.refresh=true;return}
   cancelSettle()
 }
 if(!pendingLayout)pendingLayout=requestAnimationFrame(()=>{
   pendingLayout=0
   // Give header and drawer input the next paint before restoring a dense
   // editable scene. Stage contacts can still flush this job immediately.
   if(!gesture&&!cameraMoving()&&busyCanvas()&&panelPriority()){requestLayout();return}
   layout()
 })
}
let dotPlane
// Both grid levels wrap at the same world points. At the switch the
// coarse level is identical to the next fine level, including dot size.
// Normal panning only changes one transform, even on a high-DPI screen.
function drawDots(width,height,v){
 if(!dotPlane){
   dotPlane=document.createElement('div')
   dotPlane.id='dots';dotPlane.setAttribute('aria-hidden','true')
   dotPlane.append(document.createElement('div'),document.createElement('div'))
   grid.before(dotPlane)
 }
 const sheet=dotPlane.firstChild,coarse=dotPlane.lastChild
 const step=26*2**Math.ceil(Math.log2(15/(26*v.s)))
 const pitch=step*v.s,cell=pitch*2,k=pitch/20
 const offset=n=>((n%cell+cell)%cell)-cell-pitch*.5
 const x=offset(width*.5-v.x*v.s),y=offset(height*.5-v.y*v.s)
 sheet.style.transform='matrix('+[k,0,0,k,x,y].join(',')+')'
 if(pitch<22)coarse.style.transform='matrix('+[2*k,0,0,2*k,x-pitch*.5,y-pitch*.5].join(',')+')'
 if(sheet._pitch!==pitch){
   sheet._pitch=pitch
   const fade=clamp((pitch-15)/7,0,1)
   const coverage=1.08/(k*k)
   sheet.style.opacity=String(fade*Math.min(1,coverage))
   coarse.style.opacity=String((1-fade)*coverage*.25)
 }
}
function drawGrid(cam,width,height){
 const v=viewNow(),low=v.three&&fast3D()&&cameraMoving()
 const d=low?1:Math.min(2,devicePixelRatio||1)
 const stamp=[width,height,d,low,v.grid,v.three,v.s,v.x,v.y,v.cz,v.yaw,v.pitch,cam.focal,paper().dot].join('|')
 if(stamp===lastGrid)return
 lastGrid=stamp
 if(dotPlane)setUiHidden(dotPlane,!!v.three||!v.grid)
 setUiHidden(grid,!v.three||!v.grid)
 if(v.three&&v.grid){queueDepthGrid(cam,width,height,gridPitch(v.s),d,low);return}
 resetDepthGrid()
 if(v.grid)drawDots(width,height,v)
}
function paintScene(job=null){
 cancelSettle()
 if(!job){syncInk();followEdge(gesture)}
 const v=viewNow(),cam=cameraNow=job?burstCamera(v,job):cameraForView()
 syncCardLevel(v)
 const width=cam.cx*2,height=cam.cy*2
 if(v.three&&(!job||job.project))drawSphere()
 drawGrid(cam,width,height)
 publishZoom(v.s)
 if(v.three){
   const welcome=$('#welcome')
   if(!welcome.hidden){
     welcome.style.setProperty('--ax',Math.sin(v.pitch)*32+'deg')
     welcome.style.setProperty('--ay',Math.sin(v.yaw)*47+'deg')
   }
 }
 positions.clear()

 const batch=job?projectRows(job,v,cam):resolveRows(cam)
 if(v.three)rankSpatial(batch,v,cam)
 const dense=batch.length>=48
 if(v.three&&cameraMoving()&&batch.length>=12){
   cam.wheel3D=!!job&&job===zoomBurst
   if(!dense&&(v.s<.8||cam.wheel3D))cam.layerBudget=(lowMemoryViewport?4000000:9800000)/Math.max(1,(devicePixelRatio||1)**2)
   cam.fastRims=batch.length>=24
 }

 if(cam.reverseCam)cam.reverseCam.fastRims=cam.fastRims
 if(!cam.motionCards||!paintMotionPlane(batch,cam,v)){
   finishMotionPlane()
   for(const row of batch)writeProjection(row,cam,v,width,height,dense,batch.length)
 }
 if(!job&&v.three)prepareMotionText(sceneState,cam)
 const lines=job?.lines||relations()
 renderLines(cam,lines);refreshOutlines();renderPorts()
 if(!job&&!v.three){
   // Use the existing row and wire arrays. A render, resize or geometry
   // change already invalidates scene.plan. A drag has no fixed anchor.
   sceneState.plan={project:true,items:batch,lines,index:sceneState.index,width,height,lens:0,
     flatBase:gesture?null:{x:v.x,y:v.y,s:v.s},flatOnly:true}
 }
}
// Motion interpolates the camera separately from the saved view. The
// zero-depth endpoint is an exactly flat projection, even with a stored orbit.
let flying=0,flight=null,preparingFlight=false
function motionAllowed(){
 return prefs().motion&&!matchMedia('(prefers-reduced-motion: reduce)').matches&&!document.hidden
}
function endFlight(){
 const state=flight
 cancelAnimationFrame(flying);flying=0;flight=null
 stage.classList.remove('gliding')
 if(!state||state.board!==b)return
 // Refresh newly visible content once, and store the final pose only.
 layout();save()
}
function orbitPose(view){
 if(view._blend!=null)return view
 return view.three?{...view,_blend:1}:{...view,three:true,_blend:0,yaw:0,pitch:0,cz:0,gap:0}
}
function glide(change){
 if(zoomBurst)finishWheel()
 if(flatGestureJob){releaseFlatGesture();if(sceneState)sceneState.plan=null}
 const board=b,prior=flight?.board===b?flight.pose:orbitPose(b.view)
 cancelAnimationFrame(flying);flying=0;flight=null
 const animate=motionAllowed()
 preparingFlight=animate
 try{change()}finally{preparingFlight=false}
 if(!animate){
   stage.classList.remove('gliding')
   return
 }
 const target=orbitPose(b.view)
 const da=wrap(target.yaw-prior.yaw),dt=wrap(target.pitch-prior.pitch)
 const span=target._blend-prior._blend
 const duration=motionTime(!span?620:720*Math.max(.4,Math.sqrt(Math.abs(span))))
 const startZoom=Math.log(prior.s),dz=Math.log(target.s)-startZoom
 const scene=currentScene()
 syncViewEffects()
 stage.classList.add('gliding')
 const state=flight={board,pose:{...prior},ballSide:$('#sphere').clientWidth}
 // A reversal starts at the previous displayed pose. Geometry is shared
 // throughout the flight, including a reversal before it settles.
 const pose=state.pose
 pose.three=!!(prior._blend||target._blend)
 let start
 function frame(now){
   if(flight!==state)return
   if(b!==board||gesture||!motionAllowed()){endFlight();return}
   if(start===undefined)start=now
   const f=clamp((now-start)/duration,0,1)
   if(f>=1){endFlight();return}
   // 1.8.1's damped response, exact endpoints, no overshoot.
   const k=1-(1+6.7*f)*Math.exp(-7.2*f)*(1-f)
   const mix=(a,z)=>a+(z-a)*k
   pose.yaw=prior.yaw+da*k;pose.pitch=prior.pitch+dt*k
   pose.gap=mix(prior.gap,target.gap);pose._blend=prior._blend+span*k
   pose.cz=mix(prior.cz||0,target.cz||0)
   pose.x=mix(prior.x,target.x);pose.y=mix(prior.y,target.y)
   pose.s=dz?Math.exp(startZoom+dz*k):prior.s
   if(f>0)projectCamera(pose)
   flying=requestAnimationFrame(frame)
 }
 projectCamera(pose,scene)
 flying=requestAnimationFrame(frame)
}
function stopFly(){if(flight)endFlight()}
for(const event of ['pointerdown','wheel','keydown'])document.addEventListener(event,e=>{
 if(event==='pointerdown')retargetOnPress=!!(motionActive()&&e.target===stage&&!pointers.size)
 if(e.target.closest?.('header,#drawer,#menu,#modal,#layoutInfo'))return
 if(event!=='wheel'&&e.target.closest?.('#flip')&&(event==='pointerdown'||e.key==='Enter'||e.key===' '))return
 stopFly()
},true)
document.addEventListener('visibilitychange',()=>{if(document.hidden)stopFly()})
function switchView(){
 endTyping();stopOrbit()
 glide(()=>{
   b.view.three=!b.view.three;mode='select';source=''
   toolsState()
   if(preparingFlight&&b.view.three&&$('#orbitPod').animate){
     $('#orbitPod').animate([{opacity:0},{opacity:1}],{duration:motionTime(250),easing:'ease-out'})
   }
   if(!preparingFlight){layout();save()}
 })
}


// Motion previews have a fixed pixel budget. They are never saved in cards,
// undo or exports. The resting renderer remains the source of editable detail.
let motionPlane=null,retargetOnPress=false
// During playback the inert preview covers the cards. A press on the stage
// first stops the camera, then resolves the target at the displayed pose.

// Freeze the last projected pose immediately on pause. While its bitmap is
// visible, restore a few full faces per frame in scene order. Reuse the
// camera and wire anchors that were already calculated for this exact pose.
let settling=null
function cancelSettle(){
 const job=settling
 if(!job)return
 settling=null
 cancelAnimationFrame(job.frame)
}
function pauseProjection(){
 const scene=sceneState,plan=scene?.plan
 if(!motionActive()||!plan?.project||!cameraNow?.motionCards||!b?.view.three||
    cameraMoving()||gesture||switching||editor||atlas||customLayout||mode!=='select')return false
 if(settling)return true
 if(pendingLayout){cancelAnimationFrame(pendingLayout);pendingLayout=0}
 const cam=cameraNow
 const job=settling={cam,scene,plan,owner:b,cursor:0,
   memo:new Map(),frame:0,view:{...b.view}}
 job.frame=requestAnimationFrame(()=>restoreProjection(job))
 return true
}
function restoreProjection(job){
 if(settling!==job)return
 const {cam,scene,plan,view}=job
 if(scene!==sceneState||scene.plan!==plan||b!==job.owner||cam!==cameraNow||gesture||
    cameraMoving()||editor||atlas||switching||Object.keys(view).some(k=>view[k]!==b.view[k])){
   cancelSettle()
   if(scene===sceneState&&!switching&&!atlas)requestLayout()
   return
 }
 const next=()=>{job.frame=requestAnimationFrame(()=>restoreProjection(job))}
 if(controlsBusy()){next();return}
 const prev=layoutIndex
 layoutIndex=scene.index
 try{
   // Prepare live cards under a single visibility gate. Exposing each
   // restored row over the bitmap would show both projections at once.
   if(job.cursor<plan.items.length){
     const end=performance.now()+3
     for(let n=0;job.cursor<plan.items.length&&n<16;n++){
       const row=plan.items[job.cursor++],{n:node,el,p}=row
       const measure=el._lite||el._dirty||el._parked||!el._geometry
       detailFor(node,el,p,cam,job.memo)
       if(measure){
         const size=measureFace(node,el)
         if(row.w!==size.w||row.h!==size.h){row.w=size.w;row.h=size.h;job.remeasure=true}
       }
       writeProjection(row,cam,view,plan.width,plan.height,true,plan.items.length)
       if(performance.now()>end)break
     }
   }else{
     trimFaces()
     if(job.remeasure)scene.plan=null
     cam.motionCards=false
     finishMotionPlane()
     refreshOutlines();renderPorts()
     drawGrid(cam,plan.width,plan.height)
     renderLines(cam,plan.lines)
     if(job.refresh)requestLayout()
     else prepareMotionText(scene,cam)
     return
   }
 }finally{layoutIndex=prev}
 next()
}

function motionActive(){return motionPlane&&!motionPlane.layer.hidden}
function finishMotionPlane(release=false){
 cancelSettle()
 if(!motionPlane)return
 if(!motionPlane.layer.hidden){
   cards.removeAttribute('data-in-flight')
   motionPlane.layer.hidden=true;motionPlane.items.length=0
 }
 if(release){
   motionPlane.layer.width=motionPlane.layer.height=1
   motionPlane.preview=null;motionPlane.items.length=0
 }
}
function wantMotionPlane(job,v,cam){
 if(!job||!v.three||!cameraMoving()||job.items.length<48||editor||customLayout||mode!=='select')return false
 // Keep the raster through a pan or orbit across a sparse part of a
 // dense board. Zooming in close still restores full resolution photos.
 if(motionPlane?.ctx.isContextLost?.())return false
 if(motionActive()&&v.s<=.4)return true
 const min=motionActive()?19:32
 let count=0
 for(const row of job.items){
   const {p,w,h}=row
   if(p.d>=cam.focal*.9)continue
   const r=(w+h)*.5*p.s
   if(Math.abs(p.x-cam.cx)<cam.cx+r&&Math.abs(p.y-cam.cy)<cam.cy+r&&++count>=min)return true
 }
 return false
}
// Fill already visible text tiles between gestures. Never load an offscreen
// body or start a photo decode to make a preview. The atlas is shared with
// the live projection and its memory cap stays unchanged.
let warmFrame=0
function prepareMotionText(scene,cam){
 if(warmFrame)cancelAnimationFrame(warmFrame)
 warmFrame=0
 if(scene.rows.length<48||outlinesOnly()||!b.view.three||cameraMoving())return
 let index=0
 function fill(){
   warmFrame=0
   if(scene!==sceneState||cam!==cameraNow||!b.view.three||outlinesOnly()||
      gesture||cameraMoving()||motionActive()||document.hidden||switching||atlas)return
   if(controlsBusy()){warmFrame=requestAnimationFrame(fill);return}
   const cache=motionTiles(scene,darkMode())
   cache.metrics=new Map();cache.full=false
   cache.budget=32;cache.deadline=performance.now()+2
   while(index<scene.rows.length&&cache.budget&&performance.now()<cache.deadline){
     const row=scene.rows[index++],{el,n,p,w,h}=row
     if(!p||!el||el.hidden||el._lite||el.style.visibility==='hidden'||p.edge||
        n.type==='group'||isStroke(n)||n.type==='image'&&!p.back||w*p.s<18||h*p.s<10)continue
     motionTile(cache,row)
   }
   if(index<scene.rows.length)warmFrame=requestAnimationFrame(fill)
 }
 warmFrame=requestAnimationFrame(fill)
}
function motionTiles(scene,dark){
 if(scene.preview?.dark===dark&&scene.preview.prefs===prefs())return scene.preview
 const sheet=scene.preview?.sheet||null
 const factor=scene.rows.length<=128?1:scene.rows.length<=512?.5:.25
 const preview=scene.preview={sheet,c:null,factor,capacity:128/(factor*factor),dark,prefs:prefs(),slots:new Map(),sequence:0,tick:0}
 preview.paper=prefs().contrast?(dark?'#0b0b0c':'#fff'):dark?'#262626':'#fff'
 preview.ink=themeInk()
 preview.border=prefs().contrast?preview.ink:dark?'#505050':'#cdd0d5'
 preview.rim=dark?'#737373':'#bbc1ca'
 preview.muted=dark?'#bbc0ca':'#525966'
 preview.accent=dark?'#79baff':'#0969e3'
 return preview
}
function motionTile(cache,row){
 const {n,el,p}=row
 const id=n.id,back=p.back
 let tile=cache.slots.get(id)
 if(tile&&tile.back===back&&tile.title===n.title&&tile.body===n.text&&tile.source===el._last){
   tile.tick=cache.tick;return tile
 }
 if(cache.budget<=0||performance.now()>cache.deadline)return null
 if(!tile){
   // Never evict an image that was used on the previous frame: a crowded
   // sheet should not fill and recycle the entire atlas on every tick.
   if(cache.slots.size>=cache.capacity){
     if(cache.full)return null
     for(const [key,old] of cache.slots)if(old.tick<cache.tick-1){
       cache.slots.delete(key);tile=old;break
     }
     if(!tile){cache.full=true;return null}
   }else{
     const k=cache.sequence++,cols=8/cache.factor
     tile={x:k%cols*128*cache.factor,y:Math.floor(k/cols)*64*cache.factor}
   }
   cache.slots.set(id,tile)
 }
 // Allocate the 4 MiB text atlas only when a legible tile is needed.
 if(!cache.c){
   const sheet=cache.sheet??=document.createElement('canvas')
   sheet.width=1024;sheet.height=1024
   cache.c=sheet.getContext('2d')
 }
 const c=cache.c
 c.setTransform(cache.factor,0,0,cache.factor,tile.x,tile.y)
 c.clearRect(0,0,128,64)
 const label=(n.type==='plain'?n.text||'':n.title||n.filename||el._faceTitle||names[n.type]||'').slice(0,32)
 const line=back?'':(n.type==='plain'?'':n.text||n._lazy?.head||n.rows?.[0]?.label||n.url||'').slice(0,48)
 c.fillStyle=!prefs().contrast&&safeColor(n.titleColor)||cache.ink
 c.textAlign=back?'center':'left';c.font='600 11px sans-serif'
 c.fillText(label,back?64:6,back?36:16,116)
 if(line){
   c.font='10px sans-serif';c.fillStyle=!prefs().contrast&&safeColor(n.textColor)||cache.muted
   c.fillText(line.slice(0,16),6,32,116)
   if(line.length>16)c.fillText(line.slice(16,32),6,46,116)
 }
 if(n.type==='progress'||n.type==='goal'||n.type==='list'){
   const value=n.type==='progress'?n.progress/100:metrics(b,n,cache.metrics).value
   c.fillStyle=cache.border;c.fillRect(6,53,116,4)
   c.fillStyle=cache.accent;c.fillRect(6,53,116*clamp(value||0,0,1),4)
 }
 Object.assign(tile,{back,title:n.title,body:n.text,source:el._last,tick:cache.tick})
 cache.budget--
 return tile
}
function drawMotionFace(plane,cache,row){
 const {ctx:c,dx,dy}=plane,{n,p,w,h}=row
 const hull=positions.get(n.id),pts=hull.facePoints||hull.corners
 if(pts.length!==4)return
 const a=pts[0],u=pts[1],v=pts[3]
 const ink=n.type==='pen',group=n.type==='group'
 c.setTransform(dx,0,0,dy,0,0)
 c.globalAlpha=1
 if(ink&&n.kind!=='text'){
   if(!n.paths?.length)return
   const step=Math.max(1,Math.ceil(n.paths.length/160))
   c.lineWidth=Math.max(.7,n.line*p.s);c.strokeStyle=n.ink||cache.ink
   c.globalAlpha=n.kind==='marker'?.32:1;c.beginPath()
   for(let i=0;i<n.paths.length;i+=step){
     const x=n.paths[i][0]/(n.pathW||n.w),y=n.paths[i][1]/(n.pathH||n.h)
     c.lineTo(a.x+x*(u.x-a.x)+y*(v.x-a.x),a.y+x*(u.y-a.y)+y*(v.y-a.y))
   }
   c.stroke();return
 }
 const chosen=selected.has(n.id)
 if(!group&&!ink&&hull.surface){
   c.fillStyle=cache.rim;c.beginPath();atlasPath(c,hull.corners);c.fill()
 }
 if(p.edge)return
 c.beginPath();atlasPath(c,pts)
 if(!ink||cache.outline){
   c.fillStyle=group?(cache.dark?'#ffffff10':'#0000000b'):cache.paper
   c.fill()
 }
 if(!ink||chosen||cache.outline){
   c.lineWidth=chosen?1.7:Math.min(1,Math.max(.45,p.s))
   c.strokeStyle=chosen?cache.accent:cache.border;c.stroke()
 }
 if(group||cache.outline)return
 const photo=n.type==='image'&&!p.back?photoForMotion(n,row.el,Math.max(w,h)*p.s):null
 const tile=cache.slots.get(n.id)
 if(!photo&&(w*p.s<18||h*p.s<10||!tile||tile.tick!==cache.tick))return
 // Map the cached interior to the projected face. The frame and side walls
 // use exact perspective corners, including when the face turns away.
 const ux=(u.x-a.x+pts[2].x-v.x)*.5,uy=(u.y-a.y+pts[2].y-v.y)*.5
 const vx=(v.x-a.x+pts[2].x-u.x)*.5,vy=(v.y-a.y+pts[2].y-u.y)*.5
 const fraction=Math.min(1,w*.54/h)
 const clip=Math.abs(u.x-a.x-ux)+Math.abs(v.y-a.y-vy)>2
 if(clip){c.save();c.clip()}
 if(photo){
   // Pictures never wait for a text-atlas slot. Match the live card's
   // object-fit:contain rectangle, including the optional name strip.
   const sw=photo.naturalWidth||photo.width,sh=photo.naturalHeight||photo.height
   const aw=Math.max(1,w-14),ah=Math.max(1,h-(prefs().imageNames?65:14))
   const k=Math.min(aw/sw,ah/sh),pw=sw*k,ph=sh*k
   c.setTransform(dx*ux/w,dy*uy/w,dx*vx/h,dy*vy/h,dx*p.x,dy*p.y)
   c.drawImage(photo,-pw/2,7-h/2+(ah-ph)/2,pw,ph)
 }else{
   c.setTransform(dx*ux/128,dy*uy/128,dx*vx/64,dy*vy/64,dx*p.x,dy*p.y)
   const f=cache.factor
   c.drawImage(cache.sheet,tile.x+f,tile.y+f,126*f,62*f,-63,p.back?-31*fraction:-31,126,62*fraction)
 }
 if(clip)c.restore()
}
function paintMotionPlane(batch,cam,v){
 if(!motionPlane){
   motionPlane=canvasLayer('motionFaces',cards)
   if(!motionPlane)return false
   motionPlane.layer.setAttribute('aria-hidden','true')
   motionPlane.layer.addEventListener('contextlost',()=>{
     if(motionActive()){cancelSettle();requestLayout()}
   })
 }
 const plane=motionPlane
 if(plane.ctx.isContextLost?.()||!beginLayer(plane,cam,1.5,1500000))return false
 const cache=plane.preview=motionTiles(currentScene(),darkMode())
 cache.outline=outlinesOnly(v)
 cache.tick++;cache.metrics=new Map();cache.full=false
 const visible=plane.items
 visible.length=0
 for(const row of batch){
   const {n,p,face,w,h}=row
   if(outsideWheel(row,cam,v,true))continue
   const solid=solidBounds(n,cam,face,p,w,h)
   positions.set(n.id,solid)
   if(p.inkAway||p.d>=cam.focal*.9)continue
   const side=frustumSide(solid.corners,cam.cx*2,cam.cy*2,12)
   if(side){solid.outside=frustumSide(solid.corners,cam.cx*2,cam.cy*2,96+100*v.s);continue}
   row.previewOrder=paintOrder(row,v)
   visible.push(row)
 }
 visible.sort((a,b)=>a.previewOrder-b.previewOrder)
 cache.budget=32;cache.deadline=performance.now()+1.8
 // Populate near faces first, before the bitmap is used as a source.
 if(!cache.outline)for(let i=visible.length-1;i>=0;i--){
   const row=visible[i],{n,p,w,h}=row
   if(n.type==='image'&&!p.back&&!imageHeld(n))continue
   if(!p.edge&&n.type!=='group'&&(n.type!=='pen'||n.kind==='text')&&w*p.s>=18&&h*p.s>=10)motionTile(cache,row)
 }
 for(const row of visible)drawMotionFace(plane,cache,row)
 if(!cards.hasAttribute('data-in-flight'))cards.setAttribute('data-in-flight','')
 return true
}
