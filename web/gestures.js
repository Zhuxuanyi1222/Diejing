
'use strict'
// Touch pressure often describes a finger's contact area. Only a known pen
// can vary brush width. A zero force on lift should preserve the last width.
function inkSample(p,e){
 if(e.pointerType==='pen'&&Number.isFinite(e.pressure)&&e.pressure>0)p.pressure=Math.min(1,e.pressure)
 return p
}
// Mobile WebView can cancel a captured pointer when a nested overflow area scrolls.
// Use one stream per contact. Never rely on setPointerCapture for a finger.
function attachContacts(surface,start,move,end){
 const nativeTouch=typeof window.TouchEvent!=='undefined'&&('ontouchstart' in window||navigator.maxTouchPoints>0)
 const owned=new Map(),pending=new Map()
 let penId=null
 const palms=new Set()
 const cancel=e=>{if(e.cancelable)e.preventDefault()}
 function resetContacts(){
   penId=null
   palms.clear();pending.clear();owned.clear()
   for(const id of Array.from(pointers.keys()))end({type:'pointercancel',pointerId:id})
 }
 function beginPen(e){
   // Give the pen ownership even if a palm landed first. A native TouchEvent
   // for this same tip must not turn a stroke into a pinch.
   resetContacts()
   if(menuCard==='inkPalette'||menuCard==='shapes')dismissContext()
   start(e)
   if(pointers.has(e.pointerId))penId=e.pointerId
 }
 function movePen(e){
   if(gesture?.type==='draw'&&['pen','marker'].includes(gesture.brush)&&e.getCoalescedEvents){
     let samples
     try{samples=e.getCoalescedEvents()}catch{} // Unsupported on some local WebViews.
     for(let i=0;i<samples?.length;i++){
       const p=samples[i]
       if(i===samples.length-1&&p.clientX===e.clientX&&p.clientY===e.clientY&&p.pressure===e.pressure)break
       move({pointerId:e.pointerId,pointerType:'pen',type:'pointermove',clientX:p.clientX,clientY:p.clientY,pressure:p.pressure})
     }
   }
   move(e)
 }
 function onPointer(fn){
   return e=>{
     if(penId!==null&&!pointers.has(penId))penId=null
     if(penId!==null){
       if(e.pointerId!==penId){
         if(fn===start)cancel(e)
         return
       }
       if(fn===move)movePen(e)
       else if(fn===end){penId=null;end(e)}
       return
     }
     if(fn===start&&e.pointerType==='pen'&&mode==='pen'&&e.button<=0){
       beginPen(e);return
     }
     // Some Android drivers only send PointerEvents. Keep the initial
     // contact until native touchstart takes over, or the pointer moves.
     if(e.pointerType==='touch'&&nativeTouch){
       if(fn===start){pending.set(e.pointerId,e);return}
       const down=pending.get(e.pointerId)
       if(down){
         pending.delete(e.pointerId)
         if(e.type==='pointercancel')return
         start(down)
       }
       if(!pointers.has(e.pointerId))return
     }
     fn(e)
   }
 }
 // A palm can land on Done, Undo or a slider outside the stage. Cancel
 // that touch at capture time and consume its delayed compatibility click.
 function rejectPalm(e){
   if(penId!==null&&!pointers.has(penId))penId=null
   if(e.type==='pointerdown'){
     palms.delete(e.pointerId)
     if(penId===null||e.pointerType!=='touch')return
     if(palms.size>=16)palms.clear()
     palms.add(e.pointerId)
   }else if(e.type==='click'){
     if(!palms.delete(e.pointerId)&&!(penId!==null&&e.pointerType==='touch'))return
   }else if(penId===null)return
   cancel(e);e.stopImmediatePropagation()
 }
 window.addEventListener('pointerdown',rejectPalm,true)
 window.addEventListener('click',rejectPalm,true)
 if(nativeTouch)window.addEventListener('touchstart',rejectPalm,{capture:true,passive:false})
 surface.addEventListener('lostpointercapture',e=>{
   if(e.target===surface&&e.pointerId===penId){resetContacts();return}
   const g=gesture
   if(g?.type==='box'&&g.id===e.pointerId&&pointers.has(e.pointerId))cancelBox(g)
 })
 surface.addEventListener('pointerdown',onPointer(start))
 window.addEventListener('pointermove',onPointer(move))
 window.addEventListener('pointerup',onPointer(end))
 window.addEventListener('pointercancel',onPointer(end))
 window.addEventListener('blur',resetContacts)
 if(!nativeTouch)return
 function touch(e){
   const down=e.type==='touchstart',moved=e.type==='touchmove',aborted=e.type==='touchcancel'
   if(down)pending.clear()
   const changed=Array.from(e.changedTouches)
   const hasStylus=down&&mode==='pen'&&changed.some(t=>t.touchType==='stylus')
   for(const t of changed){
     const id='finger'+t.identifier
     const pen=id===penId||mode==='pen'&&t.touchType==='stylus'
     if(penId!==null&&id!==penId||hasStylus&&!pen){cancel(e);continue}
     if(down){
       const target=t.target.closest?t.target:t.target.parentElement
       if(!surface.contains(target)||!ready||document.body.classList.contains('customizing'))continue
       if(mode==='select'&&!owned.size&&!target.closest('[data-wire]')&&target.closest('button,a,input,select,textarea,[contenteditable=true],[contenteditable="plaintext-only"],[data-a]'))continue
       if(!pen&&owned.size>=2)continue
       owned.set(id,target)
       if(editor&&!editor.el.contains(target))finishInline()
       stopOrbit();stopFly()
     }
     if(!owned.has(id))continue
     cancel(e)
     const contact={pointerType:pen?'pen':'touch',pressure:pen?t.force:undefined,
       direct:true,pointerId:id,button:0,buttons:down||moved?1:0,clientX:t.clientX,clientY:t.clientY,
       target:owned.get(id),type:down?'pointerdown':moved?'pointermove':aborted?'pointercancel':'pointerup',preventDefault:()=>cancel(e)}
     if(down&&pen){
       beginPen(contact)
       if(penId===id)owned.set(id,contact.target)
     }
     else if(down)start(contact)
     else if(moved)move(contact)
     else{
       if(!aborted&&gesture&&gesture.type!=='pinch'&&gesture.id===id&&distance(localPoint(contact),gesture.start)>6)move(contact)
       if(id===penId)penId=null
       owned.delete(id);end(contact)
     }
   }
 }
 for(const name of ['touchstart','touchmove','touchend','touchcancel'])surface.addEventListener(name,touch,{capture:true,passive:false})
}

// The content cutoff also applies in 2D. Input follows the displayed 3D
// projection independently, including view switches at an unchanged scale.
function syncPreviewInput(locked){
 if(cards.inert===locked)return
 if(locked){
   cancelHold();dismissContext();lastTap={time:0};secondTap=null
   if(editor)finishInline(false,true)
   if(memoStrip)closeMemo('leave')
   closeWireCaption()
   if(panel==='edit'||panel==='line')closePanel(false)
   if(mode!=='select'){
     mode='select';source='';wirePoint=null;$('#stroke').replaceChildren()
     highlight()
   }
   wireFocus=''
 }
 cards.inert=locked
 $('#area').toggleAttribute('data-preview-only',locked)
 if(wirePlane)wirePlane.layer.inert=locked
 if(!customLayout)toolsState()
}
// A selection is actionable in the overview without enabling direct card hits.
const previewActions=new Set(['undo','redo','in','out','resetzoom','fit','spin','flip','stop','close','cancel','dismiss',
 'boards','manageBoards','switchBoard','upBoard','newboard','rename','dupboard','delboard','eraseBoard','dismissBoard',
 'search','overview','filter','moreEntries','preferences','photoSettings','help','storage','export','exportOne',
 'finishUI','editReset'])
function previewAllows(act,el){
 if(previewActions.has(act))return true
 if(act==='duplicate'||act==='delete')return selected.size>0&&!panel&&!gesture&&!customLayout
 if(['detachBoard','deleteBoardDirect','unpackBoard'].includes(act))return !!el?.closest('#menu.boardExit')
 return panel==='preferences'&&el&&drawer.contains(el)&&!['image','file','byDepth'].includes(act)
}

// A marquee never changes the board or camera. Hit-test projected bounds once
// per frame, keeping the live preview separate from the committed selection.
let selectionLayer=null
const bulkLimit=2
function boxPoint(g,e){
 if(g.screen!==cameraNow){
   g.screen=cameraNow
   const rect=stage.getBoundingClientRect()
   g.left=rect.left;g.top=rect.top
 }
 return {x:e.clientX-g.left,y:e.clientY-g.top}
}
function boxBounds(g){
 if(g.projection===cameraNow&&g.bounds)return g.bounds
 g.projection=cameraNow
 const bounds=g.bounds=[]
 for(const [id,p] of positions){
   const pts=p.corners
   if(p.inkAway||p.d>=cameraNow.focal*.9||!pts.length)continue
   let left=Infinity,top=Infinity,right=-Infinity,bottom=-Infinity
   for(const q of pts){
     if(q.x<left)left=q.x
     if(q.x>right)right=q.x
     if(q.y<top)top=q.y
     if(q.y>bottom)bottom=q.y
   }
   if(right<0||bottom<0||left>cameraNow.cx*2||top>cameraNow.cy*2)continue
   // Separating axes of the convex projected face. Rectangle axes are
   // already covered by the bounding box. Cache all other axes once.
   const axes=[]
   for(let i=0;i<pts.length;i++){
     const q=pts[i],next=pts[(i+1)%pts.length],x=q.y-next.y,y=next.x-q.x
     if(Math.abs(x)<1e-7||Math.abs(y)<1e-7)continue
     let lo=Infinity,hi=-Infinity
     for(const pt of pts){const a=x*pt.x+y*pt.y;lo=Math.min(lo,a);hi=Math.max(hi,a)}
     axes.push({x,y,lo,hi})
   }
   bounds.push({id,left,top,right,bottom,axes})
 }
 return bounds
}
function boxHits(g,p,preview){
 const w=cameraNow.cx*2,h=cameraNow.cy*2
 const l=clamp(Math.min(g.start.x,p.x),0,w),r=clamp(Math.max(g.start.x,p.x),0,w)
 const t=clamp(Math.min(g.start.y,p.y),0,h),d=clamp(Math.max(g.start.y,p.y),0,h)
 const result=new Set(g.initial)
 scan:for(const a of boxBounds(g)){
   if(a.left>r||a.right<l||a.top>d||a.bottom<t)continue
   if(!(a.left>=l&&a.right<=r&&a.top>=t&&a.bottom<=d)){
     for(const {x,y,lo,hi} of a.axes){
       if(x*(x>0?r:l)+y*(y>0?d:t)<lo-1e-6||x*(x>0?l:r)+y*(y>0?t:d)>hi+1e-6)continue scan
     }
   }
   result.add(a.id)
 }
 if(preview){
   const rect=$('#marquee')
   rect.style.transform='translate3d('+l+'px,'+t+'px,0)'
   rect.style.width=Math.max(1,r-l)+'px';rect.style.height=Math.max(1,d-t)+'px'
   rect.hidden=false
 }
 return result
}
// Draw all projected silhouettes on one screen-sized overlay. No card styles,
// content, glass surfaces or extruded side faces need to be rasterized again.
function drawOutlines(ids,append=false){
 if(!ids||!ids.size&&!ids.length||!cameraNow){
   if(selectionLayer)selectionLayer.hidden=true
   return
 }
 if(!selectionLayer){
   selectionLayer=document.createElement('canvas')
   selectionLayer.id='selectionLayer'
   selectionLayer.setAttribute('aria-hidden','true')
   stage.insertBefore(selectionLayer,$('#marquee'))
 }
 const c=selectionLayer,w=cameraNow.cx*2,h=cameraNow.cy*2
 if(!w||!h)return
 const d=Math.min(devicePixelRatio||1,2,3072/Math.max(w,h))
 const width=Math.round(w*d),height=Math.round(h*d)
 if(c.width!==width||c.height!==height){c.width=width;c.height=height}
 c.hidden=false
 const ctx=c.getContext('2d')
 ctx.setTransform(d,0,0,d,0,0)
 if(!append)ctx.clearRect(0,0,w,h)
 ctx.lineWidth=prefs().contrast?2.5:1.5
 ctx.lineJoin='round';ctx.strokeStyle=themeInk()
 ctx.beginPath()
 for(const id of ids){
   const p=positions.get(id)
   if(!p||p.inkAway||p.d>=cameraNow.focal*.9||!p.corners.length)continue
   if(elements.get(id)?.style.visibility==='hidden'&&!p.edge)continue
   const pts=p.corners
   ctx.moveTo(pts[0].x,pts[0].y)
   for(let i=1;i<pts.length;i++)ctx.lineTo(pts[i].x,pts[i].y)
   ctx.closePath()
 }
 ctx.stroke()
}
function refreshOutlines(){
 if(gesture?.type==='box'&&gesture.moved){
   if(gesture.latest)queueBox(gesture,gesture.latest)
   return
 }
 drawOutlines(selected.size>=bulkLimit?selected:null)
}
function queueBox(g,p){
 if(!g.latest)renderPorts()
 g.latest=p
 if(g.frame)return
 g.frame=requestAnimationFrame(()=>{
   g.frame=0
   if(g!==gesture||g.type!=='box')return
   if(!g.preview){
     // Suppress the old handles only once. Keep the old selection for cancel.
     for(const id of litCards)elements.get(id)?.classList.remove('chosen')
   }
   const previous=g.projection===cameraNow?g.preview:null
   g.drawn=g.latest
   g.preview=boxHits(g,g.drawn,true)
   // A growing rectangle can append only the newly touched outlines.
   // On contraction, reversal or a camera change redraw the selection layer.
   if(previous?.size&&g.preview.size>=previous.size){
     const added=[]
     for(const id of g.preview)if(!previous.has(id))added.push(id)
     if(added.length===g.preview.size-previous.size){
       if(added.length)drawOutlines(added,true)
       return
     }
   }
   drawOutlines(g.preview)
 })
}
function cancelBox(g,keepContact=false){
 if(g?.type!=='box')return
 cancelAnimationFrame(g.frame)
 $('#marquee').hidden=true
 gesture=null
 if(!keepContact)pointers.delete(g.id)
 if(g.preview)highlight()
 else renderPorts()
 flushPictures()
}
function selectAllCards(){
 if(!ready||switching||atlas||customLayout||spatialPreview())return
 if(gesture?.type==='box')cancelBox(gesture)
 if(gesture)return
 dismissContext();endTyping();stopFly();stopOrbit();cancelHold()
 if(mode!=='select'||panel||source)changeMode('select')
 const oldIndex=layoutIndex
 layoutIndex=new Map(b.items.map(n=>[n.id,n]))
 try{selected=new Set(b.items.filter(visibleItem).map(n=>n.id))}finally{layoutIndex=oldIndex}
 lastField=null;secondTap=null;lastTap={time:0}
 highlight();toolsState()
 if(!selected.size)toast(uiText('当前画布没有可选卡片'))
}
function commitBox(g,p){
 $('#marquee').hidden=true;lastTap={time:0};secondTap=null
 cancelAnimationFrame(g.frame)
 // A pointerup may arrive between display frames, or without a final move.
 const exact=g.preview&&g.projection===cameraNow&&p.x===g.drawn.x&&p.y===g.drawn.y
 selected=exact?g.preview:boxHits(g,p,false)
 lastField=null
 const fast=!panel&&mode==='select'&&!customLayout&&selected.size>=bulkLimit
 if(panel)closePanel(false)
 else highlight(exact&&selected.size>=bulkLimit)
 if(fast)showMultiSelection()
 else toolsState()
 flushPictures()
}
