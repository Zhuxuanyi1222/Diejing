
'use strict'
// Extrude a rounded face in its local negative Z direction. Vertices use the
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
// for a single rounded rim while the camera moves; preserve the face and text.
function lightRim(points,radius){
 const count=points.length
 if(count<3)return ''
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

function faces3D(cam,p,w,h,r,thickness,scale,moving){
 const ax=Math.cos(cam.tiltY),bx=Math.sin(cam.tiltY),ay=Math.cos(cam.tiltX),by=Math.sin(cam.tiltX)
 const lines=[[],[],[],[],[],[]],front=[],back=[]
 const point=(u,v,z)=>{
   const dx=(ax*u+bx*z)*scale,rz=(-bx*u+ax*z)*scale
   const k=cam.focal/Math.max(1,cam.focal-p.d-by*v*scale-ay*rz)
   return [cam.cx+(p.dx+dx)*k,cam.cy+(p.dy+ay*v*scale-by*rz)*k]
 }
 for(const k of moving?rimMoving:rimFull){
   const u=k.x*(w/2-r)+r*k.c,v=k.y*(h/2-r)+r*k.s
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
 const v=b.view
 const visible=v.three&&!flatCard(n)&&p&&p.d<cam.focal*.9
 if(!visible){const svg=solids.get(n.id);if(svg)svg.style.display='none';return}
 const svg=shellFor(n.id)
 svg.style.display='';svg.style.zIndex=order-1
 svg.classList.toggle('frame',n.type==='group'||n.type==='module')
 const r=Math.min(15,w/2,h/2)
 const t=cardThickness(n)
 const moving=cameraMoving()
 const simple=!!(moving&&prefs().performance3D&&cam.doubleSided)
 svg.classList.toggle('simpleRim',simple)
 if(simple){
   svg.children[0].setAttribute('d',lightRim(positions.get(n.id).corners,r*p.s))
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
 return !!(b?.view.three&&(sphereMoving||flight||rotationFrame||wheelEnd||zoomBurst||
   gesture?.type==='pinch'||gesture?.moved&&['rotate','pan'].includes(gesture.type)))
}
function wheelMotion(){
 clearTimeout(wheelEnd)
 wheelEnd=setTimeout(()=>{wheelEnd=0;requestLayout()},115)
}
const ballRings=Array.from({length:3},(_,axis)=>Array.from({length:53},(_,j)=>{
 const a=j*Math.PI/26,s=Math.sin(a),c=Math.cos(a)
 return axis===0?[0,s,c]:axis===1?[s,0,c]:[c,s,0]
}))
function sphereSurface(size,dark){
 const bg=document.createElement('canvas')
 bg.width=bg.height=size
 const ctx=bg.getContext('2d')
 ctx.scale(size/100,size/100)
 const grad=ctx.createRadialGradient(34,28,3,48,50,50)
 grad.addColorStop(0,dark?'#585f70':'#fff');grad.addColorStop(.8,dark?'#282d39':'#e4e9f1');grad.addColorStop(1,dark?'#191b23':'#c8d0de')
 ctx.beginPath();ctx.arc(50,50,45,0,Math.PI*2)
 ctx.fillStyle=grad;ctx.fill();ctx.lineWidth=1.1;ctx.strokeStyle=dark?'#767e91':'#a7b2c4';ctx.stroke()
 return bg
}
function drawSphere(edit=false){
 const ball=$('#sphere')
 if(!ball||(!b?.view.three&&!edit))return
 const side=ball.clientWidth
 if(!side)return
 const dark=darkMode(),v=b.view
 const dpr=Math.min(prefs().performance3D&&v.three?1.5:3,window.devicePixelRatio||1)
 const size=Math.round(side*dpr*(+ball.style.zoom||1))
 const signature=[size,v.yaw,v.pitch,dark].join('/')
 if(ball._pose===signature)return
 ball._pose=signature
 if(ball.width!==size||ball.height!==size)ball.width=ball.height=size
 if(!ball._surface||ball._surface.width!==size||ball._dark!==dark){
   ball._surface=sphereSurface(size,dark);ball._dark=dark
 }
 const c=ball.getContext('2d')
 c.setTransform(size/100,0,0,size/100,0,0);c.clearRect(0,0,100,100)
 c.drawImage(ball._surface,0,0,100,100)
 const circle=(x,y,r,color,stroke,line=1)=>{c.beginPath();c.arc(x,y,r,0,Math.PI*2);c.fillStyle=color;c.fill();c.lineWidth=line;c.strokeStyle=stroke;c.stroke()}
 const ca=Math.cos(v.yaw),sa=Math.sin(v.yaw),cb=Math.cos(v.pitch),sb=Math.sin(v.pitch)
 const project=(x,y,z)=>{
   const d=ca*z-sa*x
   return [50+(ca*x+sa*z)*38,50+(cb*y-sb*d)*38,sb*y+cb*d]
 }
 // Two strokes for the back and front hemispheres, instead of one per segment.
 const rings=ballRings.map(ring=>ring.map(p=>project(p[0],p[1],p[2])))
 c.lineWidth=.95;c.strokeStyle=dark?'#e2edff':'#596989'
 for(const front of [false,true]){
   c.globalAlpha=front?.34:.10;c.beginPath()
   for(const ring of rings){
     let pen=false
     for(let i=1;i<ring.length;i++){
       const a=ring[i-1],z=ring[i]
       if((a[2]+z[2]>=0)!==front){pen=false;continue}
       if(!pen)c.moveTo(a[0],a[1])
       c.lineTo(z[0],z[1]);pen=true
     }
   }
   c.stroke()
 }
 c.globalAlpha=1
 axisDots=[]
 for(let i=0;i<3;i++)for(const sign of [-1,1]){
   const pos=[0,0,0];pos[i]=sign
   const [x,y,z]=project(...pos);axisDots.push({x,y,z,sign,i})
 }
 axisDots.sort((a,b)=>a.z-b.z)
 for(const a of axisDots){
   const {i,x,y,z,sign}=a
   const color=axisColors[i],back=z<-.025
   c.lineWidth=sign===1?2.2:1.3;c.strokeStyle=color;c.globalAlpha=back?.45:1
   c.beginPath();c.moveTo(50,50);c.lineTo(x,y);c.stroke();c.globalAlpha=1
   circle(x,y,sign===1?9:5,sign===1?color:dark?'#292d37':'white',color,1.2)
   if(sign===1){c.font='bold 12px sans-serif';c.fillStyle='#fff';c.textAlign='center';c.textBaseline='middle';c.fillText('XYZ'[i],x,y+.4)}
 }
}
function setupSphere(){
 const ball=$('#sphere')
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
     glide(()=>{Object.assign(b.view,{yaw,pitch});fit()})
   }
   if(start.moved){sphereMoving=false;requestLayout();deferSave()}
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
 return (b.view._blend??1)*prefs().thickness*(n.type==='pen'?.42:n.type==='group'?.5:1)
}
// The camera can sit between the two planes. In that interval only the rim
// is visible. Use the world's Z coordinate, not a hard-coded yaw threshold.
function cardPose(n,cam,z){
 // Annotations stay above the cards without generating shells of their own.
 const host=b.view.three&&inkHost(n)
 if(host)return inkOnFace(n,host,cam)
 if(flatCard(n)){
   const point=cam.project(n.x,n.y,z)
   point.back=false;point.edge=false;point.inset=0
   return {point,face:cam}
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

// Count Unicode code points, including line breaks. This is a render-time
// budget, never a limit on the text stored in the model or the export.
function characterCount(value){
 if(!value)return 0
 if(!/[\uD800-\uDBFF]/.test(value))return value.length
 let count=0
 for(const char of value)count++
 return count
}
function longTextCount(value){
 if(!b?.view.three||!value||value.length<=prefs().textLimit3D)return 0
 const count=characterCount(value)
 return count>prefs().textLimit3D?count:0
}
// Keep a large collection of rows out of the projected DOM as well. The
// progress calculation still uses the original rows, including references.
function largeBlockCount(n){
 if(!b.view.three)return 0
 let total=0
 if(n.cells){
   for(const [i,cells] of n.cells.entries()){
     for(const cell of cells)total+=characterCount(cell)
     const ref=!cells[0]?.trim()&&chartSource(n,i)
     if(ref)total+=characterCount(titleOf(ref))
   }
 }else if(n.type==='list'||n.type==='goal'){
   for(const r of n.rows){
     const ref=r.kind==='ref'&&here(r.ref)
     total+=characterCount(ref?surfaceTitle(ref):r.label)+characterCount(r.unit)
   }
 }
 return total>prefs().textLimit3D?total:0
}
function surfaceTitle(n){
 if(!b.view.three)return titleOf(n)
 if(n.type==='plain'||n.type==='pen'&&n.kind==='text'){
   if(longTextCount(n.text))return n.type==='plain'?'文本卡片':'文字批注'
 }
 if(longTextCount(n.title)||n.type==='link'&&!n.title.trim()&&longTextCount(n.url))return names[n.type]
 if(n.type==='list'&&!n.title.trim()&&largeBlockCount(n))return names.list
 return titleOf(n)
}
function foldedText(count){
 return `<span class="textFold" title="长文本已隐藏，选中后再点可在 2D 查看全文" aria-label="${count} 字，在 2D 查看全文">${ic('hidden',16)}<span>${count.toLocaleString('zh-CN')} 字</span><i>2D 查看</i></span>`
}
function openFullCard(n,childId=''){
 if(!b.view.three)return
 stopOrbit();stopFly();endTyping()
 const v=b.view
 v.three=false;v.x=n.x;v.y=n.y;v.s=1
 renderCards();pickCard(n)
 const el=elements.get(n.id)
 if(el){
   v.s=Math.min(1,Math.max(VIEW_EPS,(stage.clientWidth-42)/el.offsetWidth),
     Math.max(VIEW_EPS,(stage.clientHeight-132)/Math.min(600,el.offsetHeight)))
   const scroller=el.querySelector('.cardContent')
   // Reveal the start of the text, even on an exceptionally tall card or
   // a note several rows down inside a collection.
   let top=0
   if(scroller){
     scroller.scrollTop=0
     if(childId){
       const child=[...scroller.querySelectorAll('.boxToggle')].find(el=>el.dataset.id===childId)
       if(child){
         const rect=child.getBoundingClientRect(),viewport=scroller.getBoundingClientRect()
         const scale=viewport.height/scroller.offsetHeight||1
         scroller.scrollTop=(rect.top-viewport.top)/scale-8
         top=Math.max(0,(rect.top-viewport.top)/scale-scroller.scrollTop-8)
       }
     }
   }
   const spare=Math.max(0,el.offsetHeight-(stage.clientHeight-220)/v.s)
   if(spare)v.y+=Math.min(spare,top)-spare/2
 }
 layout();save()
}


function backHTML(n,title){
 const kind=names[n.type]||'卡片'
 const label=n.type==='pen'&&n.kind!=='text'?'':title
 const stats=n.type==='goal'||n.type==='list'?metrics(b,n):null
 const ratio=stats&&stats.parts.length?stats.value:n.type==='progress'?(n.progress||0)/100:null
 const meter=ratio===null?'':`<div class="backMeter"><i><b style="width:${100*ratio}%"></b></i><span>${ratioStr(ratio)}</span></div>`
 return `<div class="backHead">${ic(n.type,16)}<span>${esc(kind)}</span><small>背面</small></div>
 <div class="backCenter"><svg class="emblem" aria-hidden="true" viewBox="0 0 48 44"><path d="M3 14 24 3l21 11-21 11ZM3 22l21 11 21-11M3 30l21 11 21-11"/></svg><strong>${esc(label)}</strong></div>${meter}`
}
function presentFace(n,el,p){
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
   rear.title='选中后再次点击，转到正面'
   el.append(rear);el._rear=rear
 }
 if(!el.dataset.side||rear._stamp!==el._last||rear._title!==el._faceTitle){
   el.dataset.side='back'
   rear.innerHTML=backHTML(n,el._faceTitle);rear._stamp=el._last;rear._title=el._faceTitle
   el.ariaLabel=el._faceTitle+' · 背面'
 }
}
function showCardFront(n,animate=true){
 stopOrbit();stopFly()
 const turn=()=>{b.view.yaw=0;b.view.pitch=0;focusOn(n,Math.min(1,b.view.s))}
 if(animate)glide(turn);else turn()
}

// The visual face changes during a turn. Keep the picking and wire origin on
// the volume's midplane and project the outer boundary of both rectangles.
function solidBounds(n,cam,face,p,w,h){
 const a=boundsFor(n,face,p,w,h)
 if(selected.has(n.id))p.port=a[1]
 if(!cam.doubleSided||flatCard(n)){p.corners=a;return p}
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
 return {...center,back:p.back,edge:p.edge,inset:p.inset,surface:p,corners,port:p.port}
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
function frameMembers(){
 syncInk()
 const items=[]
 let x0=Infinity,y0=Infinity,z0=Infinity,x1=-Infinity,y1=-Infinity,z1=-Infinity,radius=0
 for(const [i,n] of b.items.entries()){
   if(!visibleItem(n))continue
   const el=elements.get(n.id)
   if(!el)continue
   const w=el.offsetWidth,z=depth(n)
   const h=!b.view.three&&el._folded?(el._planeHeight||el.offsetHeight):el.offsetHeight
   const top=n.type==='group'?44:0
   const thick=b.view.three&&backsOn(b.view)&&!flatCard(n)?cardThickness(n):0
   x0=Math.min(x0,n.x-w/2);x1=Math.max(x1,n.x+w/2)
   y0=Math.min(y0,n.y-h/2-top);y1=Math.max(y1,n.y+h/2)
   z0=Math.min(z0,z-thick);z1=Math.max(z1,z)
   if(b.view.three&&!freeInk(n)&&(n.type==='group'||n.size||n.inkOwner))radius=Math.max(radius,Math.hypot(w,h)/2)
   items.push({i,n,w,h,z,top,thick})
 }
 if(!items.length)return null
 return {items,radius,x0,y0,x1,y1,center:{x:(x0+x1)/2,y:(y0+y1)/2,cz:(z0+z1)/2}}
}
// Work in stage coordinates. Its top already excludes the app header.
function viewRooms(avoidBall=true){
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
 if(!avoidBall||!b.view.three||$('#orbitPod').hidden)return [room]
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
function frameGeometry(scene,base){
 const v=b.view,cam=camera({...v,...base,s:1},stage.clientWidth,stage.clientHeight)
 const points=[]
 if(!v.three){
   points.push([scene.x0-base.x,scene.y0-base.y,0],[scene.x1-base.x,scene.y1-base.y,0])
 }else{
   const ax=Math.cos(cam.tiltY),bx=Math.sin(cam.tiltY),ay=Math.cos(cam.tiltX),by=Math.sin(cam.tiltX)
   for(const {n,w,h,z,thick,top} of scene.items){
     const host=inkHost(n)
     if(host){
       const {point,face}=inkOnFace(n,host,cam)
       const plane=planeAt(face,point,1,0,0)
       for(const x of [-w/2,w/2])for(const y of [-h/2,h/2]){
         const c=plane.screen(x,y)
         points.push([c.dx,c.dy,c.d])
       }
       continue
     }
     const flat=flatCard(n)||v.front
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
function overview(scene=frameMembers(),rooms=viewRooms()){
 if(!scene)return {x:0,y:0,cz:0,s:1}
 const geometry=frameGeometry(scene,scene.center)
 let best=null
 for(const room of rooms){
   const result=roomFit(geometry,room,1,false)
   if(!best||result.s>best.s)best=result
 }
 return best
}
function insideRoom(room){
 for(const p of positions.values())for(const v of p.corners){
   if(v.x<room.left-.5||v.x>room.right+.5||v.y<room.top-.5||v.y>room.bottom+.5)return false
 }
 return positions.size>0
}
function beginEdgeCheck(g){
 // Never pull the user out of a deliberately zoomed-in detail.
 const room=viewRooms(false)[0]
 if(insideRoom(room))g.room=room
}
function followEdge(g){
 if(!g?.room||!g.reframe)return
 g.reframe=false
 const scene=frameMembers()
 if(!scene)return
 const next=roomFit(frameGeometry(scene,g.view),g.room,g.view.s,true)
 if(Math.abs(next.s-g.view.s)<1e-8)next.s=g.view.s
 if(g.entry){
   // Undo must not move the camera if this edit never affected it.
   if(['x','y','s','cz'].some(k=>Math.abs(next[k]-(g.view[k]||0))>1e-7))g.entry.frame=canvasFrame(g.view)
   else delete g.entry.frame
 }
 Object.assign(b.view,next)
}
// All user zoom paths share the same floor. Above it, the wheel or pinch
// remains anchored on the pointer. At the limit, fully frame the board.
function setViewScale(to,x,y,anchor,initial,minimum,job){
 const v=b.view
 const limit=to<initial-1e-8&&to<=1.35?(minimum||overview()):null
 if(limit&&to<=limit.s+1e-8){
   // After a deletion or a turn, zooming out must never enlarge a card.
   const s=Math.min(initial,limit.s)
   if(Math.abs(v.s-s)<1e-8&&(!positions.size||(job?job.inBounds:viewRooms().some(insideRoom))))return
   Object.assign(v,limit,{s})
   return
 }
 v.s=clamp(to,VIEW_EPS,3)
 translateView(v,v,anchor,(job?burstCamera(v,job):cameraForView()).atDepth(x,y))
 if(limit&&limit.s<1&&to<limit.s*1.35){
   // Converge to the overview over the last part of an off-centre gesture,
   // avoiding a sudden jump from the wheel or pinch anchor at the floor.
   const start=Math.min(initial,limit.s*1.35)
   const part=clamp((start-to)/(start-limit.s),0,1)
   for(const k of ['x','y','cz'])v[k]=(v[k]||0)*(1-part)+limit[k]*part
 }
}
function zoomTo(to,x=stage.clientWidth/2,y=stage.clientHeight/2,continuous=false){
 const v=b.view
 setViewScale(to,x,y,cameraForView().atDepth(x,y),v.s)
 if(continuous){if(v.three)wheelMotion();requestLayout();deferSave()}else{layout();save()}
}
function fit(orbit=false){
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
function stopWheel(redraw=true){
 const job=zoomBurst
 if(!job)return
 zoomBurst=null
 cancelAnimationFrame(job.frame)
 clearTimeout(job.idle)
 if(job.plane){
   stage.classList.remove('wheelPlane')
   cards.style.removeProperty('transform')
   wires.style.removeProperty('transform')
 }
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
   job.base=burstCamera(view,job)
   job.rooms=viewRooms()
   job.fit=overview(job.scene,job.rooms)
   job.inBounds=job.rooms.some(insideRoom)
 }finally{layoutIndex=null}
 job.ready=true
}
// All elements of a flat board have the same change of transform. Keep its
// two layers intact and materialize any previously culled cards as they enter.
function paintFlatZoom(job){
 const v=b.view,a=job.start,k=v.s/a.s
 const cam=cameraNow=burstCamera(v,job)
 const x=(1-k)*cam.cx+(a.x-v.x)*v.s,y=(1-k)*cam.cy+(a.y-v.y)*v.s
 const matrix='matrix('+k+',0,0,'+k+','+x+','+y+')'
 if(!job.painted){
   stage.classList.add('wheelPlane')
   for(const row of job.items)row.offscreen=row.el.style.visibility==='hidden'
   job.painted=true
 }
 cards.style.transform=matrix;wires.style.transform=matrix
 for(const row of job.items){
   const {n,w,h,el}=row
   const pt=cam.project(n.x,n.y,0),hw=w*pt.s/2,hh=h*pt.s/2
   const l=pt.x-hw,r=pt.x+hw,t=pt.y-hh,d=pt.y+hh
   const outside=r< -96||l>job.width+96||d< -96||t>job.height+96
   if(row.offscreen!==outside){
     el.style.visibility=outside?'hidden':'visible'
     if(!outside){
       const orig=job.base.project(n.x,n.y,0)
       el.style.left=cam.cx+'px';el.style.top=cam.cy+'px'
       el.style.zIndex=String(flatCard(n)?3000000+2*row.i:n.type==='group'?2:320000+2*row.i)
       el.style.transform='translate(-50%,-50%) translate('+orig.dx+'px,'+orig.dy+'px) scale('+a.s+')'
     }
     row.offscreen=outside
   }
   pt.corners=[{x:l,y:t},{x:r,y:t,s:pt.s},{x:r,y:d},{x:l,y:d}]
   pt.back=pt.edge=false;pt.port=pt.corners[1]
   positions.set(n.id,pt)
 }
 const label=v.s<.01?'<1%':Math.round(v.s*100)+'%'
 if(job.label!==label){$('#percent').textContent=label;job.label=label}
 drawGrid(cam,job.width,job.height)
 if(mode==='connect')previewWire()
 refreshOutlines();renderPorts()
}
function wheelTick(job,now){
 if(job!==zoomBurst)return
 job.frame=0
 if(job.board!==b||job.view!==b.view||job.three!==b.view.three||gesture){stopWheel();return}
 if(!job.ready)measureWheel(job)
 const v=b.view,x=job.clientX-job.left,y=job.clientY-job.top
 const elapsed=clamp(now-job.lastFrame,8,64)
 job.lastFrame=now
 const distance=job.target-Math.log(v.s)
 // A high-resolution pad already supplies small steps. Ease the large notches
 // on a mouse, with a short time limit so reversing direction feels immediate.
 const finish=!job.ease||Math.abs(distance)<.001||now-job.time>=96
 const requested=Math.exp(finish?job.target:Math.log(v.s)+distance*(1-Math.exp(-elapsed/22)))
 const prev=v.s,prevX=v.x,prevY=v.y
 const anchor=burstCamera(v,job).atDepth(x,y)
 setViewScale(requested,x,y,anchor,prev,job.fit,job)
 if(v.s!==prev||v.x!==prevX||v.y!==prevY){
   job.changed=true
   layoutIndex=job.index
   try{
     if(job.plane)paintFlatZoom(job)
     else paintScene(job)
   }finally{layoutIndex=null}
   if(memoStrip)queueMemoPosition()
   job.inBounds=job.fit.s>=v.s&&job.rooms.some(insideRoom)
 }
 if(!finish&&Math.abs(v.s-prev)>1e-10&&Math.abs(Math.log(v.s)-job.target)>.00001)
   job.frame=requestAnimationFrame(t=>wheelTick(job,t))
 else job.target=Math.log(v.s)
}
function queueWheel(e){
 if(!ready||gesture||!e.deltaY)return
 if(flight)stopFly()
 if(rotationFrame)stopOrbit()
 if(pendingLayout)layout()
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
 const min=job.fit?Math.min(v.s,job.fit.s):VIEW_EPS
 job.target=clamp(job.target+delta,Math.log(min),Math.log(3))
 job.time=now;job.clientX=e.clientX;job.clientY=e.clientY
 job.ease=Math.abs(amount)>=32&&motionAllowed()
 if(!job.frame)job.frame=requestAnimationFrame(t=>wheelTick(job,t))
 clearTimeout(job.idle)
 job.idle=setTimeout(()=>{if(job===zoomBurst)finishWheel()},136)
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
 window.addEventListener(event,finishWheel,true)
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
function measurePicture(row){
 const {el,n}=row
 if(!n.size||Math.max(row.w,row.h)<1400||!n.data||/^data:image\/(gif|webp|apng|svg)/i.test(n.data))return
 const pic=el.querySelector('img.pic')
 if(!pic?.naturalWidth||!pic.complete)return
 const box=pic.parentElement
 const w=pic.clientWidth,h=pic.clientHeight
 if(!w||!h)return
 const left=pic.offsetLeft,top=pic.offsetTop
 const x=el.clientLeft+box.offsetLeft+left+pic.clientLeft-box.scrollLeft
 const y=el.clientTop+box.offsetTop+top+pic.clientTop-box.scrollTop
 row.picture={pic,left,top,w,h,x,y,bw:pic.offsetWidth,bh:pic.offsetHeight}
}
function clearPicture(el){
 const prev=el._window
 if(!prev)return
 prev.pic.classList.remove('tiled')
 prev.wrap.remove();prev.canvas.width=0
 el._window=null
}
function resetLargeFace(el){
 if(el.style.clipPath)el.style.clipPath=''
 if(el._window)clearPicture(el)
}
function drawPictureWindow(el,m,bounds){
 const {pic,w,h,x,y,left,top,bw,bh}=m
 const sw=pic.naturalWidth,sh=pic.naturalHeight
 const scale=Math.min(w/sw,h/sh),mx=(w-sw*scale)/2,my=(h-sh*scale)/2
 const x0=Math.max(0,bounds.x-x-mx),y0=Math.max(0,bounds.y-y-my)
 const x1=Math.min(sw*scale,bounds.r-x-mx),y1=Math.min(sh*scale,bounds.b-y-my)
 const width=x1-x0,height=y1-y0
 let old=el._window
 if(old&&old.pic!==pic){clearPicture(el);old=null}
 const key=[x0,y0,width,height,left,top,bw,bh,sw,sh].join('/')
 if(old&&old.key===key&&old.source===pic._source)return
 // Never resize a canvas already presented on screen. Swap in a fully painted
 // buffer, retaining the source image node for input, export and 2D viewing.
 const wrap=document.createElement('div'),canvas=document.createElement('canvas')
 wrap.className='imageWindow';wrap.setAttribute('aria-hidden','true')
 Object.assign(wrap.style,{top:top+'px',left:left+'px',width:bw+'px',height:bh+'px'})
 if(width>0&&height>0){
   const factor=Math.min(1/scale,2048/Math.max(width,height),Math.sqrt(2600000/(width*height)))
   canvas.width=Math.max(1,Math.round(width*factor));canvas.height=Math.max(1,Math.round(height*factor))
   Object.assign(canvas.style,{left:mx+x0+'px',top:my+y0+'px',width:width+'px',height:height+'px'})
   const ctx=canvas.getContext('2d')
   if(!ctx){clearPicture(el);return}
   try{ctx.drawImage(pic,x0/scale,y0/scale,width/scale,height/scale,0,0,canvas.width,canvas.height)}
   catch{clearPicture(el);return}
   wrap.append(canvas)
 }
 if(old){old.wrap.replaceWith(wrap);old.canvas.width=0}
 else pic.after(wrap)
 el._window={key,pic,source:pic._source,canvas,wrap}
 pic.classList.add('tiled')
}
function limitSurface(row,v){
 const {el,n,w,h,p,picture}=row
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
 if(picture&&!p.back&&!p.edge&&Math.max(w,h)>=1400)drawPictureWindow(el,picture,bounds)
 else if(el._window)clearPicture(el)
 // When the visible patch is well inside the face no part of the shell
 // can be seen. Avoid rasterizing an enormous SVG backing for that case.
 return !p.edge&&sides.every(a=>a>48)
}

// A CSS perspective transform can put every thumbnail on its own composited
// layer. For a distant face use the derivative at its centre only when the
// maximum displacement anywhere on the face is below 1/4 device pixel.
function thumbnailMatrix({n,el,face,p,w,h}){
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
 const tolerance=el._thumbnail ? .25 : .18
 if(radius*depthSpan*(devicePixelRatio||1)>tolerance*(1-depthSpan))return ''
 return 'translate(-50%,-50%) matrix('+[a,b,c,d,x,y].join(',')+')'
}
function faceTransform(row,v,dense){
 const {n,el,p,face}=row
 if(!v.three||v.front||freeInk(n)){
   el._thumbnail=false
   return 'translate(-50%,-50%) translate('+(p.x-face.cx)+'px,'+(p.y-face.cy)+'px) scale('+p.s+')'
 }
 const thumb=dense&&thumbnailMatrix(row)
 el._thumbnail=!!thumb
 return thumb||'translate(-50%,-50%) perspective('+face.focal+'px) translate3d('+p.dx+'px,'+p.dy+'px,'+p.d+'px) rotateX('+face.tiltX+'rad) rotateY('+face.tiltY+'rad) scale('+v.s+')'
}
