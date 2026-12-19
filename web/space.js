
'use strict'
// Extrude a card face in its local negative Z direction. Vertices use the
// same camera, focal length and card-local axes as the front and resize grips.
const solids=new Map()
function shellFor(id){
 if(solids.has(id))return solids.get(id)
 const svg=document.createElementNS('http://www.w3.org/2000/svg','svg')
 svg.setAttribute('class','shell');svg.setAttribute('aria-hidden','true')
 for(let i=0;i<6;i++)svg.append(document.createElementNS(svg.namespaceURI,'path'))
 cards.prepend(svg);solids.set(id,svg);return svg
}
// The projected hull already encloses both faces. In performance mode use it
// for a single rim while the camera moves; preserve the face and text.
function lightRim(points,radius){
 const count=points.length
 if(count<3)return ''
 if(!radius){
   let path=''
   for(const p of points)path+=(path?'L':'M')+Math.round(p.x*10)/10+' '+Math.round(p.y*10)/10
   return path+'Z'
 }
 const coord=(p,q)=>{
   const x=q.x-p.x,y=q.y-p.y,k=Math.min(.45,radius/Math.max(1,Math.hypot(x,y)))
   return Math.round((p.x+x*k)*10)/10+' '+Math.round((p.y+y*k)*10)/10
 }
 let s=''
 for(let i=0;i<count;i++){
   const p=points[i]
   s+=(i?'L':'M')+coord(p,points[(i+count-1)%count])+'Q'+Math.round(p.x*10)/10+' '+Math.round(p.y*10)/10+' '+coord(p,points[(i+1)%count])
 }
 return s+'Z'
}
// Store the trigonometry for rounded corners outside the per-frame draw loop.
function arcTable(steps){
 const table=[]
 for(let i=0;i<4;i++)for(let j=0;j<=steps;j++){
   const angle=(i+j/steps)*Math.PI*.5
   table.push({x:i===0||i===3?1:-1,y:i<2?1:-1,c:Math.cos(angle),s:Math.sin(angle)})
 }
 return table
}
const rimFull=arcTable(4),rimMoving=arcTable(2)
// A square face has four true corners. Never emit duplicate arc points
// or degenerate side quads when the radius is zero.
const rimSquare=[{x:1,y:-1},{x:1,y:1},{x:-1,y:1},{x:-1,y:-1}]

function faces3D(cam,p,w,h,r,thickness,scale,moving){
 const ax=Math.cos(cam.tiltY),bx=Math.sin(cam.tiltY),ay=Math.cos(cam.tiltX),by=Math.sin(cam.tiltX)
 const lines=[[],[],[],[],[],[]],front=[],back=[]
 const point=(u,v,z)=>{
   const dx=(ax*u+bx*z)*scale,rz=(-bx*u+ax*z)*scale
   const k=cam.factorAt(p.d+by*v*scale+ay*rz)
   return [cam.cx+(p.dx+dx)*k,cam.cy+(p.dy+ay*v*scale-by*rz)*k]
 }
 for(const k of !r?rimSquare:moving?rimMoving:rimFull){
   const u=r?k.x*(w/2-r)+r*k.c:k.x*w/2,v=r?k.y*(h/2-r)+r*k.s:k.y*h/2
   front.push(point(u,v,0));back.push(point(u,v,-thickness))
 }
 const pair=v=>v[0].toFixed(2)+' '+v[1].toFixed(2)
 const path=a=>'M'+a.map(pair).join('L')+'Z'
 lines[0].push(path(back))
 for(let i=0;i<front.length;i++){
   const next=(i+1)%front.length
   const a=front[i],c=front[next],d=back[next],e=back[i]
   const u=c[0]-a[0],v=c[1]-a[1]
   if(u*(e[1]-a[1])-v*(e[0]-a[0])>=0)continue
   const l=Math.hypot(u,v)||1
   const shade=clamp(Math.round(2+1.6*(v*.55-u*.82)/l),0,4)
   lines[1+shade].push(path([a,c,d,e]))
 }
 return lines.map(a=>a.join(''))
}
function paintSolid(n,el,cam,p,order,w,h){
 const v=viewNow()
 const visible=v.three&&!cam.frontPlane&&!flatCard(n)&&p&&p.d<cam.focal*.9
 if(!visible){const svg=solids.get(n.id);if(svg&&svg.style.display!=='none')svg.style.display='none';return}
 const svg=shellFor(n.id)
 if(svg.style.display)svg.style.display=''
 if(svg._order!==order){svg.style.zIndex=order-1;svg._order=order}
 if(svg._kind!==n.type){svg.classList.toggle('frame',n.type==='group'||n.type==='module');svg._kind=n.type}
 const fast=fast3D()
 const r=(b.view.three?fast:fast2D())?0:Math.min(15,w/2,h/2)
 const t=cardThickness(n)
 const moving=cameraMoving()
 const simple=!!(moving&&cam.doubleSided&&(fast||cam.fastRims&&!p.edge&&Math.max(w,h)*p.s<600))
 if(svg._simple!==simple){svg.classList.toggle('simpleRim',simple);svg._simple=simple}
 if(simple){
   const path=lightRim(positions.get(n.id).corners,r*p.s)
   if(svg.firstElementChild.getAttribute('d')!==path)svg.firstElementChild.setAttribute('d',path)
   return
 }
 const paths=faces3D(cam,p,w,h,r,t,v.s,moving)
 if(p.edge||document.documentElement.dataset.cardGlass==='true')paths[0]=''
 for(let i=0;i<paths.length;i++)if(svg.children[i].getAttribute('d')!==paths[i])svg.children[i].setAttribute('d',paths[i])
}
function clearSolid(id){solids.get(id)?.remove();solids.delete(id)}
const axisColors=['#e86e63','#41ac92','#5197ed']
let axisDots=[],sphereMoving=false,wheelEnd=0
// Share one requestAnimationFrame with the camera. The final frame always
// uses full detail, even after a cancelled touch or an interrupted flight.
function cameraMoving(){
 return !!(b&&viewNow().three&&(sphereMoving||flight||rotationFrame||wheelEnd||zoomBurst||
   gesture?.type==='pinch'||gesture?.moved&&['rotate','pan'].includes(gesture.type)))
}
function wheelMotion(){
 clearTimeout(wheelEnd)
 wheelEnd=setTimeout(()=>{wheelEnd=0;requestLayout()},115)
}
// Both themes, axis badges and labels are rasterized at build time.
const orbitArt=new Image()
orbitArt.onload=()=>{
 const ball=document.getElementById('sphere')
 if(ball?._pose){ball._pose='';drawSphere(customLayout)}
}
orbitArt.src='orbit.png'
function drawSphere(edit=false){
 const ball=document.getElementById('sphere')
 if(!ball||(!viewNow().three&&!edit))return
 const side=flight?.ballSide||ball.clientWidth
 if(!side)return
 const dark=darkMode(),v=viewNow()
 const dpr=Math.min(fast3D()&&v.three?1.5:3,window.devicePixelRatio||1)
 const size=Math.round(side*dpr*(+ball.style.zoom||1))
 const signature=[size,v.yaw,v.pitch,dark].join('/')
 if(ball._pose===signature)return
 ball._pose=signature
 if(ball.width!==size||ball.height!==size)ball.width=ball.height=size
 const c=ball.getContext('2d')
 c.setTransform(size/100,0,0,size/100,0,0);c.clearRect(0,0,100,100)
 const loaded=orbitArt.naturalWidth===800
 if(loaded)c.drawImage(orbitArt,dark?400:0,0,400,400,0,0,100,100)
 const ca=Math.cos(v.yaw),sa=Math.sin(v.yaw),cb=Math.cos(v.pitch),sb=Math.sin(v.pitch)
 // The orthographic projection of each great circle is an ellipse. Use
 // the same three normals for both the live arcs and touch targets.
 const axes=[[ca,sb*sa,-cb*sa],[0,cb,sb],[sa,-sb*ca,cb*ca]]
 c.lineWidth=.95;c.strokeStyle=dark?'#e2edff':'#596989'
 axisDots.length=0
 for(let i=0;i<3;i++){
   const [x,y,z]=axes[i],angle=Math.atan2(-x,y),minor=38*Math.abs(z)
   if(minor>37.99999){
     c.globalAlpha=.34;c.beginPath();c.arc(50,50,38,0,Math.PI*2);c.stroke()
   }else{
     const start=z>0?Math.PI:0
     c.globalAlpha=.1;c.beginPath();c.ellipse(50,50,38,minor,angle,start+Math.PI,start+2*Math.PI);c.stroke()
     c.globalAlpha=.34;c.beginPath();c.ellipse(50,50,38,minor,angle,start,start+Math.PI);c.stroke()
   }
   for(const sign of [-1,1])axisDots.push({x:50+38*sign*x,y:50+38*sign*y,z:sign*z,sign,i})
 }
 c.globalAlpha=1
 axisDots.sort((a,b)=>a.z-b.z)
 for(const a of axisDots){
   const {i,x,y,z,sign}=a
   const color=axisColors[i],back=z<-.025
   c.lineWidth=sign===1?2.2:1.3;c.strokeStyle=color;c.globalAlpha=back?.45:1
   c.beginPath();c.moveTo(50,50);c.lineTo(x,y);c.stroke();c.globalAlpha=1
   if(loaded)c.drawImage(orbitArt,80*(i+(sign===1?0:dark?6:3)),400,80,80,x-10,y-10,20,20)

 }
}
function setupSphere(){
 const ball=document.getElementById('sphere')
 let start=null
 ball.addEventListener('pointerdown',e=>{
   if(start||customLayout||e.button!==0||!ready)return
   e.stopPropagation();e.preventDefault();stopOrbit();stopFly()
   ball.setPointerCapture(e.pointerId)
   start={id:e.pointerId,x:e.clientX,y:e.clientY,yaw:b.view.yaw,pitch:b.view.pitch,moved:false}
 })
 ball.addEventListener('pointermove',e=>{
   if(!start||start.id!==e.pointerId)return
   const dx=e.clientX-start.x,dy=e.clientY-start.y
   if(!start.moved&&Math.hypot(dx,dy)<3)return
   start.moved=true
   b.view.yaw=wrap(start.yaw+dx*Math.PI/125);b.view.pitch=wrap(start.pitch-dy*Math.PI/125)
   sphereMoving=true;requestLayout()
 })
 function finish(e){
   if(!start||e.pointerId!==start.id)return
   if(!start.moved&&e.type==='pointerup'){
     const rect=ball.getBoundingClientRect(),x=100*(e.clientX-rect.left)/rect.width,y=100*(e.clientY-rect.top)/rect.height
     const dot=axisDots.slice().reverse().find(t=>Math.hypot(t.x-x,t.y-y)<12)
     const yaw=dot?dot.i===0?-dot.sign*Math.PI/2:dot.i===2&&dot.sign<0?Math.PI:0:-.52
     const pitch=dot?dot.i===1?dot.sign*Math.PI/2:0:.36
     glide(()=>{
       Object.assign(b.view,{yaw,pitch})
       if(yaw||pitch)fitAfterEdit()
       if(!preparingFlight){layout();save()}
     })
   }
   if(start.moved){
     if(pendingLayout)layout()
     sphereMoving=false
     if(!pauseProjection())requestLayout()
     deferSave()
   }
   start=null
 }
 ball.onpointerup=ball.onpointercancel=ball.onlostpointercapture=finish
 function release(){
   if(!start)return
   start=null;sphereMoving=false;requestLayout();save()
 }
 window.addEventListener('blur',release)
 document.addEventListener('visibilitychange',()=>{if(document.hidden)release()})
 ball.addEventListener('keydown',e=>{
   if(!e.key.startsWith('Arrow'))return
   e.preventDefault();stopOrbit()
   const v=b.view
   if(e.key==='ArrowLeft'||e.key==='ArrowRight')v.yaw=wrap(v.yaw+(e.key==='ArrowRight'?1:-1)*Math.PI/12)
   else v.pitch=wrap(v.pitch+(e.key==='ArrowUp'?1:-1)*Math.PI/12)
   layout();save()
 })
}

function backsOn(v){return !v.front&&v.backs!==false}
function cardThickness(n){
 return (viewNow()._blend??1)*prefs().thickness*(n.type==='pen'?.42:n.type==='group'?.5:1)
}
// The camera can sit between the two planes. In that interval only the rim
// is visible. Use the world's Z coordinate, not a hard-coded yaw threshold.
function cardPose(n,cam,z){
 // Annotations stay above the cards without generating shells of their own.
 const host=viewNow().three&&inkHost(n)
 if(host)return inkOnFace(n,host,cam)
 if(flatCard(n)){
   const point=cam.project(n.x,n.y,z)
   point.back=false;point.edge=false;point.inset=0
   return {point,face:cam.inkPlane()}
 }
 const thickness=cam.doubleSided?cardThickness(n):0
 const distance=cam.eyeZ-z
 const back=cam.doubleSided&&distance < -thickness/2
 const edge=cam.doubleSided&&distance<=1e-7&&distance>=-thickness-1e-7
 const face=back?(cam.reverseCam||(cam.reverseCam=cam.opposite())):cam
 const inset=back?thickness:0
 const point=cam.project(n.x,n.y,z-inset)
 point.back=back;point.edge=edge;point.inset=inset
 return {point,face}
}

// Count Unicode code points for stored text metadata.
function characterCount(value){
 if(!value)return 0
 if(!/[\uD800-\uDBFF]/.test(value))return value.length
 let count=0
 for(const char of value)count++
 return count
}
function surfaceTitle(n){return titleOf(n)}
function backHTML(n,title){
 const kind=names[n.type]||uiText('卡片')
 const label=n.type==='pen'&&n.kind!=='text'?'':title
 const stats=n.type==='goal'||n.type==='list'?metrics(b,n):null
 const ratio=stats&&stats.parts.length?stats.value:n.type==='progress'?(n.progress||0)/100:null
 const meter=ratio===null?'':`<div class="backMeter"><i><b style="width:${100*ratio}%"></b></i><span>${ratioStr(ratio)}</span></div>`
 return `<div class="backHead">${ic(n.type,16)}<span>${esc(kind)}</span><small>${uiText('背面')}</small></div>
 <div class="backCenter"><ui-icon class="emblem" data-img="emblem" aria-hidden="true"></ui-icon><strong>${esc(label)}</strong></div>${meter}`
}
function presentFace(n,el,p){
 if(outlinesOnly()&&!isStroke(n))return
 if(el._lite&&!(n.type==='image'&&photoSamples.has(n)))return
 if(flatCard(n))el.classList.toggle('inkAway',!!p.inkAway)
 el.classList.toggle('onBack',p.back)
 el.classList.toggle('edgeOn',p.edge)
 if(!p.back){
   if(el.dataset.side){delete el.dataset.side;el.ariaLabel=el._faceTitle}
   return
 }
 let rear=el._rear
 if(rear?.parentElement!==el)rear=null
 if(!rear){
   rear=document.createElement('div');rear.className='backPanel'
   rear.title=uiText('选中后再次点击，转到正面')
   el.append(rear);el._rear=rear
 }
 if(!el.dataset.side||rear._stamp!==el._last||rear._title!==el._faceTitle){
   el.dataset.side='back'
   rear.innerHTML=backHTML(n,el._faceTitle);rear._stamp=el._last;rear._title=el._faceTitle
   el.ariaLabel=el._faceTitle+` ${uiText('· 背面')}`
 }
}
function showCardFront(n,animate=true){
 stopOrbit();stopFly()
 const turn=()=>{b.view.yaw=0;b.view.pitch=0;focusOn(n)}
 if(animate)glide(turn);else turn()
}

// The visual face changes during a turn. Keep the picking and wire origin on
// the volume's midplane and project the outer boundary of both rectangles.
function solidBounds(n,cam,face,p,w,h){
 const a=boundsFor(n,face,p,w,h)
 if(selected.has(n.id))p.port=a[1]
 if(cam.frontPlane||!cam.doubleSided||flatCard(n)){p.corners=a;return p}
 // Culling an offscreen text body must not change the wire anchor.
 const t=cardThickness(n),z=depth(n)
 const center=cam.project(n.x,n.y,z-t/2)
 const far=cam.project(n.x,n.y,p.back?z:z-t)
 const vertices=a.concat(cam.corners(far,w,h)).sort((a,b)=>a.x-b.x||a.y-b.y)
 const chain=points=>{
   const stack=[]
   for(const q of points){
     while(stack.length>1){
       const a=stack[stack.length-2],b=stack[stack.length-1]
       if((b.x-a.x)*(q.y-a.y)>(b.y-a.y)*(q.x-a.x))break
       stack.pop()
     }
     stack.push(q)
   }
   stack.pop()
   return stack
 }
 const corners=chain(vertices).concat(chain(vertices.reverse()))
 return {...center,back:p.back,edge:p.edge,inset:p.inset,surface:p,corners,facePoints:a,port:p.port}
}

// The size limit is a display preference. Lowering it must not rewrite the
// original dimensions on other boards, images or backups.
function shownSize(n){
 const frame=n.type==='group'||n.type==='pen'
 const size=frame?n:n.size
 if(!size||frame&&!n.manualSize)return size
 const limit=prefs().cardLimit
 return {w:Math.min(limit,size.w),h:Math.min(limit,size.h)}
}
function canvasFrame(v=b.view){
 const {three,x,y,cz,s}=v
 return {three,x,y,cz:cz||0,s}
}
function frameMembers(edit=null){
 if(atlas)return atlas.model.scene
 // Reuse the board index while resolving group membership and attached ink.
 if(layoutIndex)return collectFrames(edit)
 layoutIndex=new Map(b.items.map(n=>[n.id,n]))
 try{return collectFrames(edit)}finally{layoutIndex=null}
}
function collectFrames(edit){
 syncInk()
 const items=[]
 let x0=Infinity,y0=Infinity,z0=Infinity,x1=-Infinity,y1=-Infinity,z1=-Infinity,radius=0
 for(const [i,n] of b.items.entries()){
   if(!visibleItem(n))continue
   const el=elements.get(n.id)
   if(!el)continue
   const measured=measureFace(n,el),w=measured.w,z=depth(n)
   const h=measured.h
   // An import must not pull a distant, deliberately off-screen card into view.
   if(edit?.added&&!edit.added.has(n.id)&&!cornersInside(positions.get(n.id)?.corners,edit.room))continue
   const top=!edit&&n.type==='group'?44:0
   const thick=b.view.three&&backsOn(b.view)&&!flatCard(n)?cardThickness(n):0
   x0=Math.min(x0,n.x-w/2);x1=Math.max(x1,n.x+w/2)
   y0=Math.min(y0,n.y-h/2-top);y1=Math.max(y1,n.y+h/2)
   z0=Math.min(z0,z-thick);z1=Math.max(z1,z)
   if(b.view.three&&(flatCard(n)||n.type==='group'||n.size||n.inkOwner))radius=Math.max(radius,Math.hypot(w,h)/2)
   items.push({i,n,w,h,z,top,thick})
 }
 if(!items.length)return null
 return {items,radius,x0,y0,x1,y1,center:{x:(x0+x1)/2,y:(y0+y1)/2,cz:(z0+z1)/2}}
}
// Work in stage coordinates. Its top already excludes the app header.
// Floating controls should not act like full-width or full-height walls.
function editRoom(){
 const w=stage.clientWidth,h=stage.clientHeight,pad=Math.min(16,w/8,h/8)
 return {left:pad,top:pad,right:w-pad,bottom:h-pad}
}
function viewRooms(avoidBall=true){
 if(!avoidBall)return [editRoom()]
 const stageRect=stage.getBoundingClientRect(),w=stage.clientWidth,h=stage.clientHeight
 const pad=Math.min(20,Math.round(w*.046),Math.round(h*.045))
 const room={left:pad,top:pad,right:w-pad,bottom:h-pad}
 for(const id of ['#toolbar','#selection','#viewtools','#history','#modebar','#flip','#multiTools']){
   const el=$(id)
   if(!el||el.hidden)continue
   const box=el.getBoundingClientRect()
   if(!box.width||!box.height)continue
   const y=box.top-stageRect.top,x=box.left-stageRect.left
   if(box.height>box.width&&box.width<w*.45){
     if(x<24&&x+box.width+112<room.right)room.left=Math.max(room.left,x+box.width+12)
     else if(x+box.width>w-24&&x-112>room.left)room.right=Math.min(room.right,x-12)
   }else if(y>=h*.54&&y+box.height>h-165)room.bottom=Math.min(room.bottom,y-12)
   else if(id==='#flip'&&x>w*.75)room.right=Math.min(room.right,x-12)
 }
 if(!b.view.three||$('#orbitPod').hidden)return [room]
 const ball=$('#orbitPod').getBoundingClientRect()
 if(!ball.width||!ball.height)return [room]
 const x=ball.left-stageRect.left,y=ball.top-stageRect.top
 const candidates=[{...room,right:x-12},{...room,left:x+ball.width+12},
   {...room,bottom:y-12},{...room,top:y+ball.height+12}]
 const usable=candidates.filter(r=>r.right-r.left>=100&&r.bottom-r.top>=95)
 return usable.length?usable:[room]
}
// Relative camera coordinates keep the perspective solve independent of zoom.
// Include both faces, the group caption and front-facing annotation planes.
function frameGeometry(scene,base,width=stage.clientWidth,height=stage.clientHeight){
 const v=b.view,cam=camera({...v,...base,s:1},width,height)
 const points=[]
 if(!v.three){
   points.push([scene.x0-base.x,scene.y0-base.y,0],[scene.x1-base.x,scene.y1-base.y,0])
 }else{
   const ax=Math.cos(cam.tiltY),bx=Math.sin(cam.tiltY),ay=Math.cos(cam.tiltX),by=Math.sin(cam.tiltX)
   for(const {n,w,h,z,thick,top} of scene.items){
     const host=inkHost(n)
     if(host||freeInk(n)){
       const {point,face}=host?inkOnFace(n,host,cam):cardPose(n,cam,z)
       const plane=planeAt(face,point,1,0,0)
       for(const x of [-w/2,w/2])for(const y of [-h/2,h/2]){
         const c=plane.screen(x,y)
         points.push([c.dx,c.dy,c.d])
       }
       continue
     }
     const flat=!freeInk(n)&&v.front
     for(const plane of thick?[z,z-thick]:[z]){
       const p=cam.project(n.x,n.y,plane)
       for(const x of [-w/2,w/2])for(const y of [-h/2-top,h/2+top]){
         if(flat)points.push([p.dx+x,p.dy+y,p.d])
         else points.push([p.dx+ax*x,p.dy+ay*y+by*bx*x,p.d+by*y-ay*bx*x])
       }
     }
   }
 }
 return {cam,points,lens:scene.radius*2.35}
}
// A corner at (u,v,d) is drawn at (u,v) / (1/s - d/f). Intersecting the
// permitted camera offsets gives the closest framing without a trial render.
function roomFit(geom,rect,ceiling,nearest){
 const {cam,points,lens}=geom
 const L=rect.left-cam.cx,R=rect.right-cam.cx,T=rect.top-cam.cy,B=rect.bottom-cam.cy
 const f=cam.focal
 let x0=-Infinity,y0=-Infinity,x1=Infinity,y1=Infinity,near=0
 for(const [x,y,d] of points){
   const z=d/f
   x0=Math.max(x0,x+R*z);x1=Math.min(x1,x+L*z)
   y0=Math.max(y0,y+B*z);y1=Math.min(y1,y+T*z)
   near=Math.max(near,z)
 }
 const maxS=Math.min(ceiling,(R-L)/Math.max(.000001,x0-x1),(B-T)/Math.max(.000001,y0-y1),.75/Math.max(.000001,near))
 let s=Math.max(VIEW_EPS,maxS)
 let left=x0-R/s,right=x1-L/s,top=y0-B/s,bottom=y1-T/s
 // Very large cards extend the focal length proportionally to scale.
 // In that regime the feasible interval still shrinks monotonically.
 if(lens*s>f){
   let lo=f/lens,hi=ceiling
   for(let i=0;i<17;i++){
     const at=i?(lo+hi)/2:hi
     let a=-Infinity,b0=Infinity,c=-Infinity,d0=Infinity
     for(const [x,y,d] of points){
       const inv=(1-d/lens)/at
       a=Math.max(a,x-R*inv);b0=Math.min(b0,x-L*inv)
       c=Math.max(c,y-B*inv);d0=Math.min(d0,y-T*inv)
     }
     if(a<=b0&&c<=d0){
       left=a;right=b0;top=c;bottom=d0;s=lo=at
       if(!i)break
     }else hi=at
   }
 }
 const pick=(lo,hi)=>nearest?clamp(0,lo,hi):(lo+hi)/2
 const shiftX=pick(left,right),shiftY=pick(top,bottom)
 const mid=cam.atDepth(cam.cx+shiftX,cam.cy+shiftY)
 return {s,x:bound(mid.x),y:bound(mid.y),cz:bound(mid.z)}
}
function overview(scene=frameMembers(),rooms=viewRooms(),ceiling=1){
 if(!scene)return {x:0,y:0,cz:0,s:1}
 const geometry=frameGeometry(scene,scene.center)
 let best=null
 for(const room of rooms){
   const result=roomFit(geometry,room,ceiling,false)
   if(!best||result.s>best.s)best=result
 }
 return best
}
function cornersInside(points,room){
 return !!points?.length&&points.every(p=>p.x>=room.left-.5&&p.x<=room.right+.5&&p.y>=room.top-.5&&p.y<=room.bottom+.5)
}
function insideRoom(room){
 for(const p of positions.values())if(!cornersInside(p.corners,room))return false
 return positions.size>0
}
// For an automatic adjustment use the smallest pan possible, and shrink only
// if no translation can keep the visible cards together. Never zoom in.
function edgeFrame(base,room,added=null){
 const scene=frameMembers({room,added})
 if(!scene)return null
 const next=roomFit(frameGeometry(scene,base),room,base.s,true)
 if(!prefs().autoZoomFloor&&next.s<editFloor())next.s=Math.min(base.s,editFloor())
 if(Math.abs(next.s-base.s)<1e-8)next.s=base.s
 if(!base.three)next.cz=base.cz||0
 return ['x','y','s','cz'].some(k=>Math.abs(next[k]-(base[k]||0))>1e-7)?next:null
}
function fitAfterEdit(added=null){
 if(atlas)return
 const room=editRoom()
 if(added&&added.every(n=>cornersInside(positions.get(n.id)?.corners,room)))return
 const next=edgeFrame(b.view,room,added&&new Set(added.map(n=>n.id)))
 if(!next)return false
 Object.assign(b.view,next);return true
}
function beginEdgeCheck(g){
 // Never pull the user out of a deliberately zoomed-in detail.
 const room=editRoom()
 if(insideRoom(room))g.room=room
}
function followEdge(g){
 if(!g?.room||!g.reframe)return
 g.reframe=false
 // Project just the handle's card in the original camera. Reusing the
 // adjusted camera would alternate between fitting and undoing the fit.
 const n=g.node,cam=g.cam
 const {point,face}=cardPose(n,cam,depth(n))
 const corners=solidBounds(n,cam,face,point,g.w,g.h).corners
 const next=cornersInside(corners,g.room)?null:edgeFrame(g.view,g.room)
 if(next){
   if(g.entry)g.entry.frame=canvasFrame(g.view)
   Object.assign(b.view,next);g.edgeAdjusted=true
 }else if(g.edgeAdjusted){
   Object.assign(b.view,canvasFrame(g.view));g.edgeAdjusted=false
   if(g.entry)delete g.entry.frame
 }
}
// The edit zoom limit is independent from the read-only atlas framing.
function editFloor(){
 return clamp((prefs().minZoom||20)/100,.01,1)
}
// Fit around the actual wheel/pinch anchor, not the centre of the board.
// Project a corner relative to the anchor as (offset + u*s)/(1-d*s/f).
// Each viewport edge gives a bound on 1/s, including distant Z layers.
function zoomFloor(scene,rooms,point){
 const fixed=editFloor()
 if(!prefs().autoZoomFloor)return fixed
 if(scene===undefined)scene=frameMembers()
 if(!scene)return fixed
 const v=b.view,{cam,points}=frameGeometry(scene,v)
 const x=point?.x??cam.cx,y=point?.y??cam.cy
 const dx=x-cam.cx,dy=y-cam.cy
 const targets=(rooms||viewRooms()).filter(r=>x>r.left+8&&x<r.right-8&&y>r.top+8&&y<r.bottom-8)
 // Near a control or the outer edge, keep a small positive zoom range.
 if(!targets.length)targets.push({left:Math.min(0,x-8),right:Math.max(cam.cx*2,x+8),
   top:Math.min(0,y-8),bottom:Math.max(cam.cy*2,y+8)})
 let best=VIEW_EPS
 for(const r of targets){
   let inv=1/fixed
   const L=r.left-cam.cx,R=r.right-cam.cx,T=r.top-cam.cy,B=r.bottom-cam.cy
   for(const [a,b0,d] of points){
     const u=a-dx/v.s,w=b0-dy/v.s,z=d/cam.focal
     inv=Math.max(inv,(u+R*z)/(R-dx),(-u-L*z)/(dx-L),(w+B*z)/(B-dy),(-w-T*z)/(dy-T),z/.75)
   }
   best=Math.max(best,1/inv)
 }
 return best
}
function setViewScale(to,x,y,anchor,initial,minimum,job){
 const v=b.view
 const lower=typeof minimum==='number'?minimum:zoomFloor(undefined,undefined,{x,y})
 v.s=clamp(to,Math.min(initial,lower),3)
 const dest=(job?burstCamera(v,job):cameraForView()).atDepth(x,y)
 translateView(v,v,anchor,dest)
}
function zoomTo(to,x=stage.clientWidth/2,y=stage.clientHeight/2,continuous=false,limit=null){
 if(atlas)return
 const v=b.view
 setViewScale(to,x,y,cameraForView().atDepth(x,y),v.s,limit)
 if(continuous){if(v.three)wheelMotion();requestLayout();deferSave()}else{layout();save()}
}
function fit(orbit=false){
 if(atlas)return
 const v=b.view,scene=frameMembers()
 if(orbit===true&&scene){
   Object.assign(v,scene.center);fitOrbit();return
 }
 Object.assign(v,overview(scene));layout();save()
}

// A wheel burst only changes the camera. Reuse one set of measured sizes,
// the viewport and the zoom floor until input stops or anything else edits the scene.
let zoomBurst=null
function burstCamera(v,job){
 return camera(v,job.width,job.height,false,job.lens*v.s)
}
function releaseFlatLayers(job){
 if(job.scalingCards){
   cards.style.removeProperty('transform')
   cards.classList.remove('scalingPlane')
 }
 if(job.scalingWires){
   wires.style.removeProperty('transform')
   wires.classList.remove('scalingLinks')
   adjustWireCaptions()
 }
}
function stopWheel(redraw=true){
 const job=zoomBurst
 if(!job)return
 zoomBurst=null
 releaseFlatLayers(job)
 cancelAnimationFrame(job.frame)
 clearTimeout(job.idle)
 if(job.changed){
   if(redraw&&job.board===b)layout()
   deferSave()
 }
}
function measureWheel(job){
 const view=b.view,rect=stage.getBoundingClientRect()
 job.left=rect.left;job.top=rect.top
 job.width=stage.clientWidth;job.height=stage.clientHeight
 job.start={...view}
 job.plane=!view.three
 job.index=new Map()
 for(const n of b.items)job.index.set(n.id,n)
 layoutIndex=job.index
 try{
   job.scene=frameMembers()
   job.lens=cameraLens(view)
   job.items=job.scene?.items||[]
   for(const row of job.items)row.el=elements.get(row.n.id)
   job.lines=relations()
   job.minimum=zoomFloor(job.scene,undefined,Number.isFinite(job.clientX)?{x:job.clientX-job.left,y:job.clientY-job.top}:null)
   job.project=job.plane
 }finally{layoutIndex=null}
 job.ready=true
}
// Wheel, pinch and pan share the same affine transform in 2D. The
// compositor moves the existing faces as one layer. Keep full
// precision in the input model and clip at the stage, never at the old view.
function movePlane(job,v,cam,matrix){
 const a=job.start,s=v.s
 if(!job.scalingCards){
   job.scalingCards=true
   cards.classList.add('scalingPlane')
 }
 cards.style.transform=matrix
 const padding=96
 for(const row of job.items){
   const {n,el}=row
   // At 120+ Hz avoid five allocations per visible face per tick.
   // These points belong only to the temporary, orthographic projection.
   const p=row.flatPoint??={back:false,edge:false,inset:0,d:0,corners:[{},{},{},{}]}
   p.dx=(n.x-v.x)*s;p.dy=(n.y-v.y)*s;p.s=s
   const x=p.x=cam.cx+p.dx,y=p.y=cam.cy+p.dy
   let w=row.w*s*.5,h=row.h*s*.5
   const visible=x+w>=-padding&&x-w<=job.width+padding&&y+h>=-padding&&y-h<=job.height+padding
   // Only an entering card needs its local transform. Cards in the original
   // view stay untouched, including their images and editable descendants.
   if(visible&&el.style.visibility==='hidden'){
     if(el._lite||el._parked){
       detailFor(n,el,p,cam,new Map())
       const size=measureFace(n,el)
       row.w=size.w;row.h=size.h;w=size.w*s*.5;h=size.h*s*.5
     }
     const style=el.style
     style.left=cam.cx+'px';style.top=cam.cy+'px'
     style.zIndex=String(planeOrder(n,row.i))
     style.transform='translate(-50%,-50%) translate('+((n.x-a.x)*a.s)+'px,'+((n.y-a.y)*a.s)+'px) scale('+a.s+')'
     style.visibility='visible'
   }
   const c=p.corners
   c[0].x=c[3].x=x-w;c[1].x=c[2].x=x+w
   c[0].y=c[1].y=y-h;c[2].y=c[3].y=y+h
   c[0].s=c[1].s=c[2].s=c[3].s=s
   p.port=selected.has(n.id)?c[1]:null
   positions.set(n.id,p)
 }
}
function paintFlatZoom(job){
 const v=b.view,cam=cameraNow=burstCamera(v,job)
 drawGrid(cam,job.width,job.height)
 const a=job.start,k=v.s/a.s
 const x=(1-k)*cam.cx+(a.x-v.x)*v.s,y=(1-k)*cam.cy+(a.y-v.y)*v.s
 const matrix='matrix('+[k,0,0,k,x,y].join(',')+')'
 const rebase=syncCardLevel(v)||k<.56||k>1.55||Math.abs(x)>job.width*1.5||Math.abs(y)>job.height*1.5
 const shared=!rebase&&(job.items.length>=10||job.contact&&job.items.length>0)&&!editor&&mode==='select'
 if(shared)movePlane(job,v,cam,matrix)
 else{
   if(job.scalingCards)cards.style.removeProperty('transform')
   const rows=projectRows(job,v,cam)
   for(const row of rows)writeProjection(row,cam,v,job.width,job.height,false,rows.length)
 }
 if(!rebase&&(shared||job.lines.length>=8)&&strokeNodes.size&&mode!=='connect'){
   if(!job.scalingWires)wires.classList.add('scalingLinks')
   job.scalingWires=true
   wires.style.transform=matrix
   adjustWireCaptions(a.s,v.s)
 }else{
   if(job.scalingWires){
     wires.style.removeProperty('transform')
     adjustWireCaptions()
   }
   renderLines(cam,job.lines)
 }
 // Re-anchor both layers in one frame on long zooms. Always re-render the
 // precise camera once on release, before subsequent pointer input.
 if(rebase)job.start={...v}
 publishZoom(v.s);refreshOutlines();renderPorts()
}
function wheelTick(job,now){
 if(job!==zoomBurst)return
 job.frame=0
 if(job.board!==b||job.view!==b.view||job.three!==b.view.three||gesture){stopWheel();return}
 if(!job.ready)measureWheel(job)
 const v=b.view,x=job.clientX-job.left,y=job.clientY-job.top
 const elapsed=clamp(now-job.lastFrame,8,64)
 job.lastFrame=now
 job.target=Math.max(job.target,Math.log(Math.min(v.s,job.minimum)))
 const distance=job.target-Math.log(v.s)
 // A high-resolution pad already supplies small steps. Ease the large notches
 // on a mouse, with a short time limit so reversing direction feels immediate.
 const finish=!job.ease||Math.abs(distance)<.001||now-job.time>=96
 const requested=Math.exp(finish?job.target:Math.log(v.s)+distance*(1-Math.exp(-elapsed/22)))
 const prev=v.s,prevX=v.x,prevY=v.y
 const anchor=burstCamera(v,job).atDepth(x,y)
 setViewScale(requested,x,y,anchor,prev,job.minimum,job)
 if(v.s!==prev||v.x!==prevX||v.y!==prevY){
   job.changed=true
   layoutIndex=job.index
   try{
     if(job.plane)paintFlatZoom(job)
     else paintScene(job)
   }finally{layoutIndex=null}
   if(memoStrip)queueMemoPosition()
 }
 if(!finish&&Math.abs(v.s-prev)>1e-10&&Math.abs(Math.log(v.s)-job.target)>.00001)
   job.frame=requestAnimationFrame(t=>wheelTick(job,t))
 else job.target=Math.log(v.s)
}
function handleStageWheel(e){
 e.preventDefault()
 if(gesture?.type==='box')return
 // Only the card under the pointer may consume the wheel. A zoom gesture
 // stays with the camera even if a selected card moves under the cursor.
 const card=e.target.closest('.card')
 if(card&&selected.has(card.dataset.id)&&mode==='select'&&!zoomBurst&&!e.ctrlKey&&!e.metaKey){
   const horizontal=e.target.closest('.dataScroll,.plot')
   if(horizontal&&(e.shiftKey||Math.abs(e.deltaX)>Math.abs(e.deltaY))&&horizontal.scrollWidth>horizontal.clientWidth+1){
     horizontal.scrollLeft+=e.deltaX||e.deltaY;return
   }
   const scroll=e.target.closest('.cardContent')
   if(scroll&&scroll.scrollHeight>scroll.clientHeight+1){scroll.scrollTop+=e.deltaY;return}
 }
 queueWheel(e)
}
function queueWheel(e){
 if(!ready||gesture||!e.deltaY)return
 if(flight)stopFly()
 if(rotationFrame)stopOrbit()
 if((pendingLayout||flatGestureJob)&&!zoomBurst)layout()
 const v=b.view,now=performance.now()
 const amount=e.deltaY*(e.deltaMode===2?innerHeight:e.deltaMode===1?16:1)
 const delta=-clamp(amount,-180,180)*.0018
 let job=zoomBurst
 if(!job||job.board!==b||job.view!==v){
   if(job)stopWheel()
   job=zoomBurst={board:b,view:v,three:v.three,target:Math.log(v.s),lastFrame:now-16,frame:0}
 }
 if(job.dir&&job.dir!==Math.sign(delta))job.target=Math.log(v.s)
 job.dir=Math.sign(delta)
 const min=Math.min(v.s,job.minimum??VIEW_EPS)
 job.target=clamp(job.target+delta,Math.log(min),Math.log(3))
 job.time=now;job.clientX=e.clientX;job.clientY=e.clientY
 job.ease=Math.abs(amount)>=32&&motionAllowed()
 if(!job.frame)job.frame=requestAnimationFrame(t=>wheelTick(job,t))
 clearTimeout(job.idle)
 job.idle=setTimeout(()=>{
   if(job!==zoomBurst)return
   finishWheel()
 },136)
}
// Settle pending input before a click, a drag or the app losing focus.
function finishWheel(){
 const job=zoomBurst
 if(job?.frame){
   cancelAnimationFrame(job.frame)
   wheelTick(job,performance.now()+120)
 }
 stopWheel()
}
for(const event of ['pointerdown','keydown','blur','resize','contextmenu','pagehide']){
 window.addEventListener(event,e=>{
   if(zoomBurst&&!e.target?.closest?.('header,#drawer,#menu,#modal,#layoutInfo'))finishWheel()
 },true)
}
document.addEventListener('visibilitychange',()=>{if(document.hidden)finishWheel()})



// Crop a large face in its own coordinates. The four viewport boundaries
// are linear in homogeneous space, even when the projected face is edge-on.
function faceWindow({w,h,p,face},v){
 const {cx,cy,focal:f}=face
 const plane=planeAt(face,p,v.s,w,h)
 let pts=[[0,0],[w,0],[w,h],[0,h]].map(([x,y])=>{
   if(v.front)return {x,y,u:p.x-cx+(x-w/2)*p.s,t:p.y-cy+(y-h/2)*p.s,k:1}
   const s=plane.screen(x,y)
   return {x,y,u:s.dx,t:s.dy,k:1-s.d/f}
 })
 for(const dist of [a=>a.k-.005,a=>(cx+96)*a.k+a.u,a=>(cx+96)*a.k-a.u,
     a=>(cy+96)*a.k+a.t,a=>(cy+96)*a.k-a.t]){
   if(!pts.length)return null
   const next=[]
   let a=pts[pts.length-1],da=dist(a)
   for(const b of pts){
     const db=dist(b)
     if((da<0)!==(db<0)){
       const part=da/(da-db),q={}
       for(const key of ['x','y','u','t','k'])q[key]=a[key]+(b[key]-a[key])*part
       next.push(q)
     }
     if(db>=0)next.push(b)
     a=b;da=db
   }
   pts=next
 }
 if(!pts.length)return null
 // Round outwards with overscan. Tiny camera movements must not invalidate
 // the image buffer on every frame, nor reveal blank seams at the edges.
 const xs=pts.map(q=>q.x),ys=pts.map(q=>q.y)
 const lo=a=>Math.max(0,Math.floor((Math.min(...a)-8)/192)*192)
 const hi=(a,max)=>Math.min(max,Math.ceil((Math.max(...a)+8)/192)*192)
 return {x:lo(xs),y:lo(ys),r:hi(xs,w),b:hi(ys,h)}
}
// Clip large cards in page coordinates, retaining the source image
// throughout the entire orbit. Never reconstruct it from a scaled bitmap.
function resetLargeFace(el){
 if(el.style.clipPath)el.style.clipPath=''
}
function limitSurface(row,v){
 const {el,n,w,h,p}=row
 // Hysteresis keeps glass and shadows from flickering near the threshold.
 const physical=p.s*Math.min(2,devicePixelRatio||1)
 const big=w*h*physical*physical>(el._large?1450000:2200000)||
   Math.max(w,h)*physical>(el._large?2250:3000)||w*h>4000000
 el._large=big
 el.classList.toggle('largeSurface',big)
 if(!v.three||!big||flatCard(n)||n.type==='group'){resetLargeFace(el);return}
 const bounds=faceWindow(row,v)
 if(!bounds){resetLargeFace(el);return}
 const sides=[bounds.y,w-bounds.r,h-bounds.b,bounds.x]
 const clip=sides.some(a=>a>0)?'inset('+sides.map(a=>(a||-40)+'px').join(' ')+')':''
 if(el.style.clipPath!==clip)el.style.clipPath=clip
 // When the visible patch is well inside the face no part of the shell
 // can be seen. Avoid rasterizing an enormous SVG backing for that case.
 return !p.edge&&sides.every(a=>a>48)
}

// A CSS perspective transform can put every card on its own composited
// layer. Bound the affine error at every corner. A dense sheet in
// either rendering mode uses a subpixel CSS tolerance for small, distant cards
// in both motion and rest. Close-ups always keep perspective.
function thumbnailMatrix({n,el,face,p,w,h},dense){
 if(flatCard(n)||p.edge||p.d>=face.focal*.9)return ''
 const s=p.s,f=face.focal
 const ay=Math.cos(face.tiltX),by=Math.sin(face.tiltX)
 const ax=Math.cos(face.tiltY),bx=Math.sin(face.tiltY)
 const dzX=-ay*bx*s/f,dzY=by*s/f
 const depthSpan=(Math.abs(dzX)*w+Math.abs(dzY)*h)*.5
 if(depthSpan>=1)return ''
 const x=p.x-face.cx,y=p.y-face.cy
 const a=ax*s+x*dzX,b=by*bx*s+y*dzX,c=x*dzY,d=ay*s+y*dzY
 // True screen displacement is L(u,v)/(1-dz). Bound |L| by the
 // two diagonals, then |L/(1-dz)-L| by radius*span/(1-span).
 const radius=Math.max(Math.hypot(a*w+c*h,b*w+d*h),Math.hypot(a*w-c*h,b*w-d*h))*.5
 const compact=dense&&radius<82
 const tolerance=compact?(el._thumbnail?.58:.5)*(devicePixelRatio||1):face.fastRims&&n.type!=='image'&&radius<110?.72:el._smallPhoto ? (el._thumbnail ? .5 : .45) : (el._thumbnail ? .25 : .18)
 if(radius*depthSpan*(devicePixelRatio||1)>tolerance*(1-depthSpan))return ''
 return 'translate(-50%,-50%) matrix('+[a,b,c,d,x,y].join(',')+')'
}
function faceTransform(row,v,dense){
 const {n,el,p,face}=row
 if(!v.three||v.front&&!freeInk(n)){
   el._thumbnail=false
   return 'translate(-50%,-50%) translate('+(p.x-face.cx)+'px,'+(p.y-face.cy)+'px) scale('+p.s+')'
 }
 const thumb=(dense||el._smallPhoto)&&thumbnailMatrix(row,dense)
 el._thumbnail=!!thumb
 return thumb||'translate(-50%,-50%) perspective('+face.focal+'px) translate3d('+p.dx+'px,'+p.dy+'px,'+p.d+'px) rotateX('+face.tiltX+'rad) rotateY('+face.tiltY+'rad) scale('+v.s+')'
}
