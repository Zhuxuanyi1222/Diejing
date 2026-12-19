
'use strict'
// Flat SVG strokes in both views. Only the endpoints depend on the projected
// hulls. Keep nodes (including the keyboard hit target) stable during orbit.
const strokeNodes=new Map()
// Measure at 100% once. Scale the entire caption, including its hit area,
// with the board. Limit enlargement at close range in both renderers.
const captionFont='500 14px system-ui, sans-serif',captionHalfHeight=14,captionRadius=7
const captionScale=zoom=>Math.min(zoom,1.5)
// A 2D gesture transforms the entire SVG between projections. Compensate
// only for the cap, using one shared style rather than visiting each label.
function adjustWireCaptions(start=1,zoom=1){
 const layer=wires.lastElementChild
 if(!layer?.classList.contains('wireCaptions'))return
 const ratio=(captionScale(zoom)/zoom)/(captionScale(start)/start)
 if((layer._adjust??1)===ratio)return
 if(ratio===1)layer.style.removeProperty('--wire-adjust')
 else layer.style.setProperty('--wire-adjust','scale('+ratio+')')
 layer._adjust=ratio
}
let captionRuler=null
function captionHalfWidth(text,ctx){
 if(!ctx){
   if(!captionRuler){
     const ruler=document.createElement('canvas')
     ruler.width=ruler.height=1
     captionRuler=ruler.getContext('2d')
     if(captionRuler)captionRuler.font=captionFont
   }
   ctx=captionRuler
 }
 const width=ctx?ctx.measureText(text).width:text.length*14
 return Math.max(16,Math.ceil(width/2)+9)
}
// Retain the complete text on the edge. Only abbreviate the visible preview.
function captionPreview(value){
 let count=0,preview=''
 for(const ch of value){
   if(++count>20)return preview+'…'
   preview+=ch
 }
 return preview
}
function positionCaption(entry,l,key,layer){
 if(!l.caption||l.scale<CARD_CONTENT_ZOOM){
   if(!entry.caption)return
   entry.caption?.remove();entry.caption=null
   entry.hit.setAttribute('aria-label',uiText('编辑关系线'))
   return
 }
 if(!entry.caption){
   const svg=tag=>document.createElementNS(wires.namespaceURI,tag)
   const label=svg('g'),box=svg('rect'),text=svg('text')
   label.setAttribute('class','wireCaption')
   label.setAttribute('data-wire',key)
   label.setAttribute('data-a','lineEditor')
   box.setAttribute('y',.5-captionHalfHeight)
   box.setAttribute('height',captionHalfHeight*2-1)
   box.setAttribute('rx',captionRadius)
   text.style.font=captionFont
   text.setAttribute('text-anchor','middle')
   text.setAttribute('dominant-baseline','central')
   label.append(box,text);layer.append(label);entry.caption=label
 }
 const label=entry.caption
 if(label._value!==l.caption){
   const preview=captionPreview(l.caption),half=captionHalfWidth(preview)
   label.firstElementChild.setAttribute('x',.5-half)
   label.firstElementChild.setAttribute('width',2*half-1)
   label.lastElementChild.textContent=preview
   label._value=l.caption
   entry.hit.setAttribute('aria-label',uiText('编辑关系线')+' '+l.caption)
 }
 const scale=captionScale(l.scale)
 if(label._x!==l.mx||label._y!==l.my||label._scale!==scale){
   label.setAttribute('transform',`translate(${l.mx} ${l.my}) scale(${scale})`)
   label._x=l.mx;label._y=l.my;label._scale=scale
 }
}
// Use the last painted route, even before a caption exists. A 2D wheel
// burst may have moved the whole SVG layer since that projection.
function wireCaptionAnchor(key){
 if(wirePlane&&!wirePlane.layer.hidden){
   const item=wirePlane.items.find(item=>item.key===key)
   return item?{x:item.mx,y:item.my}:null
 }
 for(const entry of strokeNodes.values()){
   if(entry.key!==key||entry.g.style.display==='none')continue
   const x=entry.mx,y=entry.my
   if(!wires.style.transform)return {x,y}
   const matrix=new DOMMatrixReadOnly(wires.style.transform)
   return {x:x*matrix.a+y*matrix.c+matrix.e,y:x*matrix.b+y*matrix.d+matrix.f}
 }
 return null
}
function renderLines(cam,links,drag=null){
 const moving=cameraMoving()||gesture?.type==='move'&&gesture.moved
 links=links||relations()
 if(viewNow().three&&links.length>=32&&paintWirePlane(cam,links,moving,drag)){
   if(mode==='connect')previewWire()
   return
 }
 resetWirePlane()
 const seen=new Set()
 // A later line must not cross, or steal clicks from, an earlier caption.
 let labels=wires.lastElementChild
 if(!labels?.classList.contains('wireCaptions'))labels=null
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
       if(entry.caption)entry.caption.style.display='none'
     }
     continue
   }
   const k=keyOf(t),l=styleOf(t)
   l.scale=viewNow().s
   l.width=Math.max(.45,l.width*l.scale)
   const path=edgePath(p,q,l,null,l)
   const selected=panel==='line'&&k===lineKey
   const signature=[k,l.pattern,l.direction,l.color,selected].join('|')
   if(!entry||entry.signature!==signature){
     const g=document.createElementNS(wires.namespaceURI,'g')
     g.setAttribute('class','flatWire')
     const halo=selected?'<path fill="none" stroke="'+l.color+'" stroke-linecap="round" opacity=".14"/>':''
     g.innerHTML=halo+paintStroke(path,l,id,esc(k))
     if(entry){entry.caption?.remove();entry.g.replaceWith(g)}
     else wires.insertBefore(g,labels)
     entry={signature,key:k,g,hit:g.lastElementChild,body:g.lastElementChild.previousElementSibling,
       cap:g.querySelector('marker'),halo:selected?g.firstElementChild:null}
     strokeNodes.set(id,entry)
   }
   seen.add(id)
   const {g,body,hit,cap,halo}=entry
   entry.mx=l.mx;entry.my=l.my
   if(l.caption&&l.scale>=CARD_CONTENT_ZOOM||entry.caption){
     if(!labels){
       labels=document.createElementNS(wires.namespaceURI,'g')
       labels.setAttribute('class','wireCaptions');wires.append(labels)
     }
     positionCaption(entry,l,k,labels)
     if(entry.caption?.style.display)entry.caption.style.removeProperty('display')
   }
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
   if(!seen.has(id)){entry.caption?.remove();entry.g.remove();strokeNodes.delete(id)}
 }
 if(labels&&!labels.firstElementChild)labels.remove()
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
 if(l.caption)entry.preview=captionPreview(l.caption)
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
   el.inert=spatialPreview();el.tabIndex=0;el.setAttribute('role','group')
   el.setAttribute('aria-label',uiText('关系线。用方向键选择，按回车编辑。'))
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
   const focus=panel==='line'?lineKey:wireFocus,dark=darkMode(),scale=viewNow().s
   let cache=drag.wires
   if(!cache||cache.focus!==focus||cache.dark!==dark||cache.scale!==scale||cache.bg.width!==layer.width||cache.bg.height!==layer.height){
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
     cache=drag.wires={bg,focus,dark,scale,live,count:plane.items.length}
   }else{
     ctx.setTransform(1,0,0,1,0,0);ctx.drawImage(cache.bg,0,0)
     ctx.setTransform(plane.dx,0,0,plane.dy,0,0)
   }
   return drawRoutes(plane,cam,cache.live,endpoint,fast,cache.count)
 }
 return drawRoutes(plane,cam,lines,endpoint,fast,0)
}
// Labels share the dense wire bitmap and drag cache. Measure each preview
// once per style entry, with no layout reads or per-edge DOM in this mode.
function paintCaptions(ctx,labels,dark,scale){
 const contrast=document.documentElement?.dataset.contrast==='true'
 const ink=contrast?(dark?'#fff':'#000'):(dark?'#f7f8fd':'#171b23')
 const panel=dark?(contrast?'#0b0b0c':'#262626'):'#fff'
 ctx.save();ctx.scale(scale,scale)
 ctx.setLineDash([]);ctx.lineWidth=1
 ctx.strokeStyle=contrast?ink:dark?'#585858':'#bcbcbc'
 ctx.font=captionFont
 ctx.textAlign='center';ctx.textBaseline='middle'
 for(const item of labels){
   const entry=item.caption
   const half=entry.half??=captionHalfWidth(entry.preview,ctx)
   const mx=item.mx/scale,my=item.my/scale
   const x=mx-half+.5,y=my-captionHalfHeight+.5,w=2*half-1,h=2*captionHalfHeight-1
   ctx.fillStyle=panel;ctx.beginPath()
   if(ctx.roundRect)ctx.roundRect(x,y,w,h,captionRadius)
   else{
     // Older WebViews lack roundRect.
     ctx.moveTo(x+captionRadius,y)
     ctx.arcTo(x+w,y,x+w,y+h,captionRadius);ctx.arcTo(x+w,y+h,x,y+h,captionRadius)
     ctx.arcTo(x,y+h,x,y,captionRadius);ctx.arcTo(x,y,x+w,y,captionRadius)
     ctx.closePath()
   }
   ctx.fill();ctx.stroke()
   ctx.fillStyle=ink
   ctx.fillText(entry.preview,mx,my)
 }
 ctx.restore()
}
function drawRoutes(plane,cam,lines,endpoint,fast,count){
 const {ctx,items}=plane,scale=viewNow().s,dark=darkMode()
 const zoom=plane.captionScale=captionScale(scale)
 const fine=finePointer(),groups=new Map()
 const anchor=id=>positions.get(endpoint(id))
 const right=2*cam.cx,bottom=2*cam.cy,pad=24*scale+12
 let selected,labels
 if(!count)plane.hasCaptions=false
 // At speed omit only the dash pattern of very dense bundles. Selection,
 // exact routes, arrows and the settled original styles stay intact.
 const focus=panel==='line'?lineKey:wireFocus
 for(const t of lines){
   const p=anchor(t.a),q=anchor(t.b)
   if(!p||!q||p===q||p.inkAway||q.inkAway||p.d>=cam.focal*.9||q.d>=cam.focal*.9||(p.outside&q.outside))continue
   const entry=wireGroup(t,dark),l=entry.l
   l.scale=scale;l.width=Math.max(.45,entry.base*scale)
   const item=items[count]??={points:new Float64Array(9)}
   const caption=entry.preview&&scale>=CARD_CONTENT_ZOOM&&(!fast||entry.key===focus)
   const a=edgePath(p,q,l,item.points,item)
   const loX=Math.min(a[0],a[2],a[4],a[6]),hiX=Math.max(a[0],a[2],a[4],a[6])
   const loY=Math.min(a[1],a[3],a[5],a[7]),hiY=Math.max(a[1],a[3],a[5],a[7])
   const showCaption=caption&&item.mx>=-240*zoom&&item.mx<=right+240*zoom&&item.my>=-captionHalfHeight*zoom&&item.my<=bottom+captionHalfHeight*zoom
   if(!showCaption&&(hiX< -pad||hiY< -pad||loX>right+pad||loY>bottom+pad))continue
   const hit=Math.max(fine?9:20,l.width+7)
   item.x0=loX-hit/2;item.y0=loY-hit/2;item.x1=hiX+hit/2;item.y1=hiY+hit/2
   item.hit=hit;item.key=entry.key;item.style=l;count++
   item.caption=null
   if(showCaption){
     item.caption=entry
     ;(labels??=[]).push(item)
   }
   if(focus===item.key){selected=item;continue}
   let group=groups.get(entry.group)
   if(!group)groups.set(entry.group,group=[])
   group.push(item)
 }
 items.length=count
 ctx.lineCap='round';ctx.lineJoin='round'
 for(const list of groups.values())paintRoutes(ctx,list,list[0].style,false,fast)
 if(selected)paintRoutes(ctx,[selected],selected.style,true,false)
 if(labels){plane.hasCaptions=true;paintCaptions(ctx,labels,dark,zoom)}
 return true
}
// Hit testing is performed only on input, in CSS pixels, against precisely
// the path drawn above. Never rasterize a transparent copy per line.
function denseWireAt(p){
 if(!wirePlane||wirePlane.layer.hidden||mode!=='select'||heldSpace||atlas)return ''
 const items=wirePlane.items,zoom=wirePlane.captionScale
 if(wirePlane.hasCaptions)for(let i=items.length-1;i>=0;i--){
   const item=items[i],caption=item.caption
   if(caption&&Math.abs(p.x-item.mx)<=caption.half*zoom&&Math.abs(p.y-item.my)<=captionHalfHeight*zoom)return item.key
 }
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
 if(spatialPreview())return
 const items=wirePlane.items
 if(!items.length||!['ArrowLeft','ArrowUp','ArrowRight','ArrowDown','Enter','F2',' '].includes(e.key))return
 e.preventDefault();e.stopPropagation()
 const i=items.findIndex(o=>o.key===wireFocus)
 if(e.key==='F2'){editWireCaption(items[Math.max(i,0)].key);return}
 if(e.key==='Enter'||e.key===' '){openLine(items[Math.max(i,0)].key);return}
 const delta=e.key==='ArrowLeft'||e.key==='ArrowUp'?-1:1
 const next=i<0?(delta>0?0:items.length-1):(i+delta+items.length)%items.length
 wireFocus=items[next].key
 wirePlane.layer.setAttribute('aria-label',`${uiText('第')} `+(next+1)+` ${uiText('条关系线，共')} `+items.length+` ${uiText('条，回车编辑')}`)
 requestLayout()
}
