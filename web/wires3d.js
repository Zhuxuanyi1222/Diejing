
'use strict'
// Flat SVG strokes in both views. Only the endpoints depend on the projected
// hulls. Keep nodes (including the keyboard hit target) stable during orbit.
const strokeNodes=new Map()
function renderLines(cam,links,drag=null){
 const moving=cameraMoving()||gesture?.type==='move'&&gesture.moved
 links=links||relations()
 if(viewNow().three&&links.length>=32&&paintWirePlane(cam,links,moving,drag)){
   if(mode==='connect')previewWire()
   return
 }
 resetWirePlane()
 const seen=new Set()
 let serial=0
 for(const t of links){
   const p=wirePosition(t.a),q=wirePosition(t.b)
   if(!p||!q||p===q||p.d>=cam.focal*.9||q.d>=cam.focal*.9)continue
   const id='edge'+serial++
   let entry=strokeNodes.get(id)
   // The common half-plane includes the maximum elbow detour and arrows.
   // Keep the same hit target for a line returning in the next frame.
   if(cam.wheel3D&&(p.outside&q.outside)){
     if(entry){
       seen.add(id)
       if(!entry.g.style.display)entry.g.style.display='none'
     }
     continue
   }
   const k=keyOf(t),l=styleOf(t)
   l.scale=viewNow().s
   l.width=Math.max(.45,l.width*l.scale)
   const path=edgePath(p,q,l)
   const selected=panel==='line'&&k===lineKey
   const signature=[k,l.pattern,l.direction,l.color,selected].join('|')
   if(!entry||entry.signature!==signature){
     const g=document.createElementNS(wires.namespaceURI,'g')
     g.setAttribute('class','flatWire')
     const halo=selected?'<path fill="none" stroke="'+l.color+'" stroke-linecap="round" opacity=".14"/>':''
     g.innerHTML=halo+paintStroke(path,l,id,esc(k))
     if(entry)entry.g.replaceWith(g)
     else wires.append(g)
     entry={signature,g,hit:g.lastElementChild,body:g.lastElementChild.previousElementSibling,
       cap:g.querySelector('marker'),halo:selected?g.firstElementChild:null}
     strokeNodes.set(id,entry)
   }
   seen.add(id)
   const {g,body,hit,cap,halo}=entry
   if(g.style.display)g.style.removeProperty('display')
   g.classList.toggle('movingWire',moving)
   if(entry.path!==path){
     body.setAttribute('d',path);hit.setAttribute('d',path)
     halo?.setAttribute('d',path);entry.path=path
   }
   if(entry.w!==l.width||entry.scale!==l.scale){
     const {size,space}=strokeMetrics(l)
     cap.setAttribute('markerWidth',size);cap.setAttribute('markerHeight',size)
     body.setAttribute('stroke-width',l.width)
     body.setAttribute('stroke-dasharray',space)
     hit.setAttribute('stroke-width',Math.max(finePointer()?9:20,l.width+7))
     halo?.setAttribute('stroke-width',l.width+9)
     entry.w=l.width;entry.scale=l.scale
   }
 }
 for(const [id,entry] of strokeNodes){
   if(!seen.has(id)){entry.g.remove();strokeNodes.delete(id)}
 }
 if(mode==='connect')previewWire()
}
function strokeMetrics(l){
 const w=l.width,k=l.scale||1
 const space=l.pattern==='dash'?`${w*3+4*k} ${w+5*k}`:l.pattern==='dot'?`0.1 ${w*1.6+4*k}`:'none'
 return {size:9*k+w*1.35,space}
}

// The dense 3D layer contains no per-edge DOM. The active scene owns the
// projections. The canvas only retains this frame's visible routes for input.
let wirePlane=null,wireFocus='',hitContext=null
const wireStyles=new WeakMap()
function canvasLayer(id,before){
 const layer=document.createElement('canvas')
 layer.id=id;layer.className='depthRaster'
 layer.hidden=true
 const ctx=layer.getContext('2d')
 if(!ctx)return null
 stage.insertBefore(layer,before)
 return {layer,ctx,items:[]}
}
function beginLayer(plane,cam,maxDpr,maxPixels){
 const w=2*cam.cx,h=2*cam.cy
 if(!(w>0&&h>0))return false
 const d=Math.min(devicePixelRatio||1,maxDpr,3072/Math.max(w,h),Math.sqrt(maxPixels/(w*h)))
 const width=Math.max(1,Math.round(w*d)),height=Math.max(1,Math.round(h*d))
 const {ctx,layer}=plane
 if(layer.width!==width)layer.width=width
 if(layer.height!==height)layer.height=height
 if(layer.hidden)layer.hidden=false
 plane.dx=width/w;plane.dy=height/h
 ctx.setTransform(plane.dx,0,0,plane.dy,0,0)
 ctx.clearRect(0,0,w,h)
 return true
}
function releaseLayer(plane){
 if(!plane||plane.layer.hidden)return
 plane.layer.hidden=true;plane.items.length=0
 plane.layer.width=plane.layer.height=1
}
function resetWirePlane(){
 releaseLayer(wirePlane);wireFocus=''
}
function traceRoute(c,a){
 c.moveTo(a[0],a[1])
 if(a[8]===2)c.bezierCurveTo(a[2],a[3],a[4],a[5],a[6],a[7])
 else{
   if(a[8]){c.lineTo(a[2],a[3]);c.lineTo(a[4],a[5])}
   c.lineTo(a[6],a[7])
 }
}
function addHead(c,a,start,size){
 const i=start?0:6,x=a[i],y=a[i+1],step=start?2:-2
 let j=i+step
 while(j>0&&j<6&&x===a[j]&&y===a[j+1])j+=step
 const dx=x-a[j],dy=y-a[j+1],len=Math.sqrt(dx*dx+dy*dy)
 if(len<1e-6)return
 const k=size/(12*len),u=dx*k,v=dy*k
 c.moveTo(x,y)
 c.lineTo(x-11*u+6*v,y-11*v-6*u)
 c.lineTo(x-8.3*u,y-8.3*v)
 c.lineTo(x-11*u-6*v,y-11*v+6*u)
 c.closePath()
}
function wireGroup(t,dark){
 const e=t.obj,prev=wireStyles.get(e)
 if(prev&&prev.raw===e.line&&prev.dark===dark&&prev.ref===t.ref&&prev.a===t.a&&prev.b===t.b)return prev
 const l=styleOf(t)
 const entry={raw:e.line,a:t.a,b:t.b,ref:t.ref,dark,l,key:keyOf(t),base:l.width,group:[l.color,l.width,l.pattern,l.direction].join(':')}
 wireStyles.set(e,entry)
 return entry
}
function paintRoutes(ctx,list,l,selected,fast){
 const w=l.width,s=l.scale
 ctx.strokeStyle=ctx.fillStyle=l.color
 if(selected){
   ctx.setLineDash([]);ctx.globalAlpha=.15;ctx.lineWidth=w+9
   ctx.beginPath();traceRoute(ctx,list[0].points);ctx.stroke()
   ctx.globalAlpha=1
 }
 ctx.lineWidth=w
 ctx.setLineDash(fast||l.pattern==='solid'?[]:l.pattern==='dash'?[3*w+4*s,w+5*s]:[.1,1.6*w+4*s])
 // Long, overlapping paths become expensive to tessellate in one stroke.
 const start=l.direction==='both'||l.direction==='reverse',end=l.direction==='both'||l.direction==='forward'
 const size=9*s+w*1.35
 for(let i=0;i<list.length;i+=32){
   const stop=Math.min(i+32,list.length)
   ctx.beginPath()
   for(let j=i;j<stop;j++)traceRoute(ctx,list[j].points)
   ctx.stroke()
   if(!start&&!end)continue
   ctx.beginPath()
   for(let j=i;j<stop;j++){
     const a=list[j].points
     if(start)addHead(ctx,a,true,size)
     if(end)addHead(ctx,a,false,size)
   }
   ctx.fill()
 }
}
function paintWirePlane(cam,lines,moving,drag){
 if(!wirePlane){
   wirePlane=canvasLayer('depthLinks',wires)
   if(!wirePlane)return false
   const el=wirePlane.layer
   el.tabIndex=0;el.setAttribute('role','group')
   el.setAttribute('aria-label','关系线。用方向键选择，按回车编辑。')
   el.addEventListener('keydown',navigateWires)
   el.addEventListener('blur',()=>{if(wireFocus){wireFocus='';requestLayout()}})
 }
 const plane=wirePlane
 if(!beginLayer(plane,cam,moving?1:2,moving?1250000:2800000))return false
 if(strokeNodes.size){wires.replaceChildren();strokeNodes.clear()}
 const {layer,ctx}=plane,index=currentScene().index
 const fast=moving&&lines.length>=240
 const endpoint=id=>{
   const node=index.get(id)
   const owner=index.get(node?.conditionOf)||node
   return owner?.box||owner?.id
 }
 // The fixed paths and hit records survive only for this drag. A new
 // scene, lens, theme, projection or interaction always paints afresh.
 if(drag&&lines.length>=64){
   const focus=panel==='line'?lineKey:wireFocus,dark=darkMode()
   let cache=drag.wires
   if(!cache||cache.focus!==focus||cache.dark!==dark||cache.bg.width!==layer.width||cache.bg.height!==layer.height){
     const bg=document.createElement('canvas')
     bg.width=layer.width;bg.height=layer.height
     const target=bg.getContext('2d')
     if(!target)return drawRoutes(plane,cam,lines,endpoint,fast,0)
     const fixed=[],live=[]
     for(const t of lines){
       if(drag.ids.has(endpoint(t.a))||drag.ids.has(endpoint(t.b))||keyOf(t)===focus)live.push(t)
       else fixed.push(t)
     }
     drawRoutes(plane,cam,fixed,endpoint,fast,0)
     target.drawImage(layer,0,0)
     cache=drag.wires={bg,focus,dark,live,count:plane.items.length}
   }else{
     ctx.setTransform(1,0,0,1,0,0);ctx.drawImage(cache.bg,0,0)
     ctx.setTransform(plane.dx,0,0,plane.dy,0,0)
   }
   return drawRoutes(plane,cam,cache.live,endpoint,fast,cache.count)
 }
 return drawRoutes(plane,cam,lines,endpoint,fast,0)
}
function drawRoutes(plane,cam,lines,endpoint,fast,count){
 const {ctx,items}=plane,scale=viewNow().s,dark=darkMode()
 const fine=finePointer(),groups=new Map()
 const anchor=id=>positions.get(endpoint(id))
 const right=2*cam.cx,bottom=2*cam.cy,pad=24*scale+12
 let selected
 // At speed omit only the dash pattern of very dense bundles. Selection,
 // exact routes, arrows and the settled original styles stay intact.
 const focus=panel==='line'?lineKey:wireFocus
 for(const t of lines){
   const p=anchor(t.a),q=anchor(t.b)
   if(!p||!q||p===q||p.inkAway||q.inkAway||p.d>=cam.focal*.9||q.d>=cam.focal*.9||(p.outside&q.outside))continue
   const entry=wireGroup(t,dark),l=entry.l
   l.scale=scale;l.width=Math.max(.45,entry.base*scale)
   const item=items[count]??={points:new Float64Array(9)}
   const a=edgePath(p,q,l,item.points)
   const loX=Math.min(a[0],a[2],a[4],a[6]),hiX=Math.max(a[0],a[2],a[4],a[6])
   const loY=Math.min(a[1],a[3],a[5],a[7]),hiY=Math.max(a[1],a[3],a[5],a[7])
   if(hiX< -pad||hiY< -pad||loX>right+pad||loY>bottom+pad)continue
   const hit=Math.max(fine?9:20,l.width+7)
   item.x0=loX-hit/2;item.y0=loY-hit/2;item.x1=hiX+hit/2;item.y1=hiY+hit/2
   item.hit=hit;item.key=entry.key;item.style=l;count++
   if(focus===item.key){selected=item;continue}
   let group=groups.get(entry.group)
   if(!group)groups.set(entry.group,group=[])
   group.push(item)
 }
 items.length=count
 ctx.lineCap='round';ctx.lineJoin='round'
 for(const list of groups.values())paintRoutes(ctx,list,list[0].style,false,fast)
 if(selected)paintRoutes(ctx,[selected],selected.style,true,false)
 return true
}
// Hit testing is performed only on input, in CSS pixels, against precisely
// the path drawn above. Never rasterize a transparent copy per line.
function denseWireAt(p){
 if(!wirePlane||wirePlane.layer.hidden||mode!=='select'||heldSpace||atlas)return ''
 const items=wirePlane.items
 // Prefer the visible stroke over the wider touch padding of its neighbours.
 let nearest='',distance=Infinity
 for(let i=items.length-1;i>=0;i--){
   const item=items[i]
   if(p.x<item.x0||p.x>item.x1||p.y<item.y0||p.y>item.y1)continue
   if(!hitContext){
     const tiny=document.createElement('canvas')
     tiny.width=tiny.height=1;hitContext=tiny.getContext('2d')
   }
   hitContext.beginPath();traceRoute(hitContext,item.points)
   hitContext.lineWidth=Math.min(item.hit,distance)
   if(!hitContext.isPointInStroke(p.x,p.y))continue
   nearest=item.key
   let lo=0,hi=hitContext.lineWidth
   while(hi-lo>.5){
     hitContext.lineWidth=(lo+hi)/2
     if(hitContext.isPointInStroke(p.x,p.y))hi=hitContext.lineWidth
     else lo=hitContext.lineWidth
   }
   if(hi<=Math.max(1,item.style.width))break
   distance=hi
 }
 return nearest
}
function navigateWires(e){
 const items=wirePlane.items
 if(!items.length||!['ArrowLeft','ArrowUp','ArrowRight','ArrowDown','Enter',' '].includes(e.key))return
 e.preventDefault();e.stopPropagation()
 const i=items.findIndex(o=>o.key===wireFocus)
 if(e.key==='Enter'||e.key===' '){openLine(items[Math.max(i,0)].key);return}
 const delta=e.key==='ArrowLeft'||e.key==='ArrowUp'?-1:1
 const next=i<0?(delta>0?0:items.length-1):(i+delta+items.length)%items.length
 wireFocus=items[next].key
 wirePlane.layer.setAttribute('aria-label','第 '+(next+1)+' 条关系线，共 '+items.length+' 条，回车编辑')
 requestLayout()
}
