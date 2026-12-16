
'use strict'
// Flat SVG strokes in both views. Only the endpoints depend on the projected
// hulls. Keep nodes (including the keyboard hit target) stable during orbit.
const strokeNodes=new Map()
function renderLines(cam){
 const seen=new Set(),moving=cameraMoving()
 let serial=0
 for(const t of relations()){
   const p=wirePosition(t.a),q=wirePosition(t.b)
   if(!p||!q||p===q||p.d>=cam.focal*.9||q.d>=cam.focal*.9)continue
   const k=keyOf(t),id='edge'+serial++,l=styleOf(t)
   l.scale=Math.sqrt(p.s*q.s)
   l.width=Math.max(.45,l.width*l.scale)
   const path=edgePath(p,q,l)
   const selected=panel==='line'&&k===lineKey
   const signature=[k,l.pattern,l.direction,l.color,selected].join('|')
   let entry=strokeNodes.get(id)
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
