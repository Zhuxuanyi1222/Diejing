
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
function faces3D(cam,p,w,h,r,thickness,scale){
 const ax=Math.cos(cam.tiltY),bx=Math.sin(cam.tiltY),ay=Math.cos(cam.tiltX),by=Math.sin(cam.tiltX)
 const lines=[[],[],[],[],[],[]],front=[],back=[]
 const point=(u,v,z)=>{
   const dx=(ax*u+bx*z)*scale,rz=(-bx*u+ax*z)*scale
   const k=cam.focal/Math.max(1,cam.focal-p.d-by*v*scale-ay*rz)
   return [cam.cx+(p.dx+dx)*k,cam.cy+(p.dy+ay*v*scale-by*rz)*k]
 }
 for(let i=0;i<4;i++){
   const x=(i===0||i===3?1:-1)*(w/2-r),y=(i<2?1:-1)*(h/2-r)
   for(let j=0;j<=4;j++){
     const angle=(i+j/4)*Math.PI*.5,u=x+r*Math.cos(angle),v=y+r*Math.sin(angle)
     front.push(point(u,v,0));back.push(point(u,v,-thickness))
   }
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
function paintSolid(n,el,cam,p,order){
 const v=b.view
 const visible=v.three&&visibleItem(n)&&p&&p.d<cam.focal*.88
 if(!visible){const svg=solids.get(n.id);if(svg)svg.style.display='none';return}
 const svg=shellFor(n.id)
 svg.style.display='';svg.style.zIndex=order-1
 svg.classList.toggle('frame',n.type==='group'||n.type==='module')
 const w=el.offsetWidth,h=el.offsetHeight,r=Math.min(n.type==='pen'?7:15,w/2,h/2)
 const t=cardThickness(n)
 const paths=faces3D(cam,p,w,h,r,t,v.s)
 if(p.edge||document.documentElement.dataset.cardGlass==='true')paths[0]=''
 for(let i=0;i<paths.length;i++)if(svg.children[i].getAttribute('d')!==paths[i])svg.children[i].setAttribute('d',paths[i])
}
function clearSolid(id){solids.get(id)?.remove();solids.delete(id)}
const axisColors=['#e86e63','#41ac92','#5197ed']
let axisDots=[],sphereFrame
function axisProjection(a,x,y,z){
 const ca=Math.cos(a.yaw),sa=Math.sin(a.yaw),cb=Math.cos(a.pitch),sb=Math.sin(a.pitch)
 const d=ca*z-sa*x
 return [ca*x+sa*z,cb*y-sb*d,sb*y+cb*d]
}
function drawSphere(edit=false){
 const ball=$('#sphere')
 if(!ball||ball.hidden||(!b?.view.three&&!edit)||!ball.clientWidth)return
 const side=ball.clientWidth,dpr=Math.min(3,window.devicePixelRatio||1),size=Math.round(side*dpr)
 if(ball.width!==size){ball.width=ball.height=size}
 const c=ball.getContext('2d'),v=b.view,dark=darkMode()
 c.setTransform(size/100,0,0,size/100,0,0);c.clearRect(0,0,100,100)
 const circle=(x,y,r,color,stroke,line=1)=>{c.beginPath();c.arc(x,y,r,0,Math.PI*2);if(color){c.fillStyle=color;c.fill()}if(stroke){c.lineWidth=line;c.strokeStyle=stroke;c.stroke()}}
 const grad=c.createRadialGradient(34,28,3,48,50,50)
 grad.addColorStop(0,dark?'#585f70':'#fff');grad.addColorStop(.8,dark?'#282d39':'#e4e9f1');grad.addColorStop(1,dark?'#191b23':'#c8d0de')
 circle(50,50,45,grad,dark?'#767e91':'#a7b2c4',1.1)
 const project=(x,y,z)=>{const [u,w,d]=axisProjection(v,x,y,z);return [50+u*38,50+w*38,d]}
 for(let axis=0;axis<3;axis++){
   for(let j=0;j<52;j++){
     const point=k=>{const a=k*Math.PI/26,s=Math.sin(a),co=Math.cos(a);return axis===0?project(0,s,co):axis===1?project(s,0,co):project(co,s,0)}
     const [x,y,z]=point(j),[u,w]=point(j+1)
     c.globalAlpha=z<0?.10:.34;c.lineWidth=.95;c.strokeStyle=dark?'#e2edff':'#596989'
     c.beginPath();c.moveTo(x,y);c.lineTo(u,w);c.stroke()
   }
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
   if(customLayout||e.button!==0||!ready)return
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
   if(!sphereFrame)sphereFrame=requestAnimationFrame(()=>{sphereFrame=null;layout()})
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
   start=null;save()
 }
 ball.onpointerup=ball.onpointercancel=ball.onlostpointercapture=finish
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
 return prefs().thickness*(n.type==='pen'?.42:n.type==='group'?.5:1)
}
// The camera can sit between the two planes. In that interval only the rim
// is visible. Use the world's Z coordinate, not a hard-coded yaw threshold.
function cardPose(n,cam,z){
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
function backHTML(n){
 const kind=names[n.type]||'卡片'
 const label=n.type==='pen'&&n.kind!=='text'?'':titleOf(n)
 const stats=n.type==='goal'||n.type==='list'?metrics(b,n):null
 const ratio=stats&&stats.parts.length?stats.value:n.type==='progress'?(n.progress||0)/100:null
 const meter=ratio===null?'':`<div class="backMeter"><i><b style="width:${100*ratio}%"></b></i><span>${ratioStr(ratio)}</span></div>`
 return `<div class="backHead">${ic(n.type,16)}<span>${esc(kind)}</span><small>背面</small></div>
 <div class="backCenter"><svg class="emblem" aria-hidden="true" viewBox="0 0 48 44"><path d="M3 14 24 3l21 11-21 11ZM3 22l21 11 21-11M3 30l21 11 21-11"/></svg><strong>${esc(label)}</strong></div>${meter}`
}
function presentFace(n,el,p){
 el.classList.toggle('onBack',p.back)
 el.classList.toggle('edgeOn',p.edge)
 if(!p.back){
   if(el.dataset.side){delete el.dataset.side;el.ariaLabel=titleOf(n)}
   return
 }
 let rear=el.querySelector('.backPanel')
 if(!rear){
   rear=document.createElement('div');rear.className='backPanel'
   rear.title='选中后再次点击，转到正面'
   el.append(rear)
 }
 if(!el.dataset.side||rear._stamp!==el._last||rear._title!==n.title){
   el.dataset.side='back'
   rear.innerHTML=backHTML(n);rear._stamp=el._last;rear._title=n.title
   el.ariaLabel=titleOf(n)+' · 背面'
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
 if(!cam.doubleSided){p.corners=a;return p}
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
 return {...center,back:p.back,edge:p.edge,inset:p.inset,surface:p,corners}
}
