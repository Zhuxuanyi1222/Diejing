
'use strict'
// Mobile WebView can cancel a captured pointer when a nested overflow area scrolls.
// Use one stream per contact. Never rely on setPointerCapture for a finger.
function attachContacts(surface,start,move,end){
 const nativeTouch=typeof window.TouchEvent!=='undefined'&&('ontouchstart' in window||navigator.maxTouchPoints>0)
 const owned=new Map(),pending=new Map()
 // Some Android input drivers only dispatch PointerEvents even when TouchEvent exists.
 // Keep their initial contact until a matching touchstart takes ownership.
 function onPointer(fn){
   return e=>{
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
 surface.addEventListener('pointerdown',onPointer(start))
 window.addEventListener('pointermove',onPointer(move))
 window.addEventListener('pointerup',onPointer(end))
 window.addEventListener('pointercancel',onPointer(end))
 if(!nativeTouch)return
 const cancel=e=>{if(e.cancelable)e.preventDefault()}
 function touch(e){
   const down=e.type==='touchstart',moved=e.type==='touchmove',aborted=e.type==='touchcancel'
   if(down)pending.clear()
   for(const t of Array.from(e.changedTouches)){
     const id='finger'+t.identifier
     if(down){
       const target=t.target.closest?t.target:t.target.parentElement
       if(!surface.contains(target)||!ready||document.body.classList.contains('customizing'))continue
       if(mode==='select'&&!owned.size&&target.closest('button,a,input,select,textarea,[contenteditable=true],[contenteditable="plaintext-only"],[data-a]'))continue
       if(owned.size>=2)continue
       owned.set(id,target)
       if(editor&&!editor.el.contains(target))finishInline()
       stopOrbit();stopFly()
     }
     if(!owned.has(id))continue
     cancel(e)
     const contact={pointerType:'touch',direct:true,pointerId:id,button:0,buttons:1,clientX:t.clientX,clientY:t.clientY,
       target:owned.get(id),type:down?'pointerdown':moved?'pointermove':aborted?'pointercancel':'pointerup',preventDefault:()=>cancel(e)}
     if(down)start(contact)
     else if(moved)move(contact)
     else{
       if(!aborted&&gesture&&gesture.type!=='pinch'&&gesture.id===id&&distance(localPoint(contact),gesture.start)>6)move(contact)
       owned.delete(id);end(contact)
     }
   }
 }
 for(const name of ['touchstart','touchmove','touchend','touchcancel'])surface.addEventListener(name,touch,{capture:true,passive:false})
 window.addEventListener('blur',()=>{
   pending.clear();owned.clear()
   for(const id of Array.from(pointers.keys()))end({type:'pointercancel',pointerId:id})
 })
}
