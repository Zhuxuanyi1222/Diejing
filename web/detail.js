'use strict'
// The manual overview is built out of card geometry only. Never parse HTML to
// decide whether it belongs on screen. Keep world, selection and wire
// coordinates the same while a foreground card is resolving.
let heavyScene=false,detailTick=0,detailGeneration=0,detailReads=0
let requests=new Map(),childrenByBox=new Map(),searchJob=0
// Keep recently visited faces on this sheet, independent of the current
// camera. They stay hidden by the normal visibility pass. Eviction is based
// on the number of retained nodes and the size of their stored content.
const lowMemoryViewport=!!navigator.maxTouchPoints||navigator.deviceMemory<=4
const retainedFaces=new Map(),retainedPayloads=new Map()
const faceLimit=lowMemoryViewport?64:112
const faceBudget=(lowMemoryViewport?48:96)*1024*1024
const payloadBudget=(lowMemoryViewport?12:24)*1024*1024
let faceBytes=0,payloadBytes=0,sceneCardCount=0
// Keep the image element (its source and browser cache identity) independent
// of the heavier, decoded pixel and text-face budget. Hidden images are
// culled normally. The browser may discard their decoded pixels under load.
const parkedPictures=new Map(),pictureBudget=(lowMemoryViewport?64:128)*1024*1024
let parkedBytes=0
// Small camera samples survive text atlas rebuilds, back-face changes and
// original eviction. They never enter persistent data, history or export.
const photoSamples=new Map(),sampleJobs=new Map()
const sampleBudget=(lowMemoryViewport?20:32)*1024*1024
let sampleBytes=0,sampleTimer=0
// A single cutoff follows the displayed camera, including interpolated poses.
// Retain mounted faces and image identities. Cold cards only need their bounds.
const CARD_CONTENT_ZOOM=.05
function outlinesOnly(v=framePose||flight?.pose||b?.view){
 return v?.s<CARD_CONTENT_ZOOM
}
function isStroke(n){return n.type==='pen'&&n.kind!=='text'}
function syncCardLevel(v){
 const outline=outlinesOnly(v)
 if(cards.hasAttribute('data-outlines-only')===outline)return false
 cards.toggleAttribute('data-outlines-only',outline)
 if(outline){
   for(const job of requests.values())job.el._wants=false
   requests.clear()
 }else{
   restoreSheetPictures()
   scheduleSamples()
   photoGuard?.batch?.resume?.()
 }
 return !outline
}
function dropSample(n){
 sampleJobs.delete(n)
 const sample=photoSamples.get(n)
 if(!sample)return
 sampleBytes-=sample.width*sample.height*4
 sample.remove();photoSamples.delete(n)
}
function pruneSamples(){
 if(!photoSamples.size&&!sampleJobs.size)return
 const live=new Set(b.items)
 for(const n of sampleJobs.keys())if(!live.has(n)||n.type!=='image'||imageHeld(n))sampleJobs.delete(n)
 for(const n of photoSamples.keys())if(!live.has(n)||n.type!=='image'||imageHeld(n))dropSample(n)
}
function rememberSample(n,pic){
 if(!pic.isConnected||!pic.naturalWidth||!pic.naturalHeight||!pic._source||imageHeld(n)||photoSamples.has(n))return
 const k=Math.min(1,160/Math.max(pic.naturalWidth,pic.naturalHeight))
 const small=sampleCanvas(Math.max(1,Math.round(k*pic.naturalWidth)),Math.max(1,Math.round(k*pic.naturalHeight)))
 const ctx=small.getContext('2d')
 if(!ctx)return
 try{ctx.drawImage(pic,0,0,small.width,small.height)}catch{return}
 storeSample(n,small)
 persistSample(n,small)
}
function sampleCanvas(w,h){
 const small=document.createElement('canvas')
 small.className='pic cachedPhoto';small.setAttribute('aria-hidden','true')
 small.width=w;small.height=h
 return small
}
function storeSample(n,small){
 photoSamples.set(n,small);sampleBytes+=4*small.width*small.height
 while(sampleBytes>sampleBudget||photoSamples.size>512)dropSample(photoSamples.keys().next().value)
}
function scheduleSamples(){
 if(sampleTimer||!sampleJobs.size||outlinesOnly())return
 // No decoding or resizing inside the gesture loop. A photo whose sample
 // isn't ready can be drawn directly from its loaded element in that frame.
 sampleTimer=setTimeout(()=>{
   sampleTimer=0
   if(!sampleJobs.size||outlinesOnly())return
   if(document.hidden||atlas||switching||settling||gesture||cameraMoving()||zoomBurst||controlsBusy()){
     sampleTimer=setTimeout(()=>{sampleTimer=0;scheduleSamples()},120)
     return
   }
   const until=performance.now()+2
   for(const [n,pic] of sampleJobs){
     sampleJobs.delete(n)
     rememberSample(n,pic)
     if(performance.now()>=until)break
   }
   scheduleSamples()
 },16)
}
function photoReady(n,pic){
 const old=photoSamples.get(n)
 if(!pic.naturalWidth||!pic.isConnected||imageHeld(n))return
 if(old){if(old.nextElementSibling===pic)old.remove();return}
 sampleJobs.set(n,pic);scheduleSamples()
}
function photoForMotion(n,el,extent){
 if(imageHeld(n))return null
 const sample=photoSamples.get(n)
 if(sample&&extent<=200)return sample
 const original=el.querySelector('img.pic')
 return original?.complete&&original.naturalWidth?original:sample
}
function clearRetained(){
 clearTimeout(sampleTimer);sampleTimer=0
 photoSamples.clear();sampleJobs.clear();sampleBytes=0
 parkedPictures.clear();parkedBytes=0
 retainedFaces.clear();retainedPayloads.clear()
 faceBytes=payloadBytes=sceneCardCount=0
}
function retainPayload(hit){
 if(!hit?.ref||!hit.value)return
 const key=hit.ref.key,bytes=hit.value.length*(hit.ref.field==='text'?2:1)
 if(bytes>payloadBudget)return
 const old=retainedPayloads.get(key)
 if(old){retainedPayloads.delete(key);payloadBytes-=old.bytes}
 retainedPayloads.set(key,{hit,bytes});payloadBytes+=bytes
 while(payloadBytes>payloadBudget||retainedPayloads.size>180){
   const first=retainedPayloads.keys().next().value
   payloadBytes-=retainedPayloads.get(first).bytes;retainedPayloads.delete(first)
 }
}
function restorePayload(n){
 const ref=n?._lazy
 if(!ref||!written.has(ref.key))return false
 const entry=retainedPayloads.get(ref.key)
 if(!entry||entry.hit.ref.field!==ref.field||entry.hit.value.length!==ref.length)return false
 retainedPayloads.delete(ref.key);payloadBytes-=entry.bytes
 n[ref.field]=entry.hit.value;delete n._lazy
 payloadCache.set(n,{...entry.hit,ref})
 return true
}
function releaseFace(el){
 if(!el._parked)return
 const photo=parkedPictures.get(el)
 if(photo){parkedBytes-=photo.bytes;parkedPictures.delete(el)}
 const entry=retainedFaces.get(el)
 if(entry){faceBytes-=entry.bytes;retainedFaces.delete(el)}
 el._parked=false
}
function keepFace(n,el){
 if(el._parked)return
 // A zoom changes visibility, not image ownership. Avoid repeatedly
 // assigning src when several large originals leave the viewport together.
 if(n.type==='image'||n.type==='module'){
   const photos=el.querySelectorAll('img.pic[src],img[data-box-photo][src]')
   if(photos.length){
     el._parked=true
     if(photoGuard?.total<=photoLimit||photoPinned(n))return
     let bytes=4096+(n.text?.length||0)*2
     for(const pic of photos)bytes+=8192+(pic._source?.length||0)
     parkedPictures.set(el,{bytes,id:n.id});parkedBytes+=bytes
     return
   }
 }
 let bytes=4096+(n.text?.length||0)*2+(n.data?.length||0)
 if(n.cells)bytes+=n.cells.length*(n.cells[0]?.length||0)*500
 retainedFaces.set(el,{bytes,id:n.id});faceBytes+=bytes;el._parked=true
}
function evictFace(entries){
 const el=entries.keys().next().value,n=here(entries.get(el).id)
 releaseFace(el)
 if(n&&elements.get(n.id)===el&&!el._wants&&!el.hidden)shellCard(n,el,frameSize(n,el))
}
function trimFaces(){
 // Evict after processing incoming faces, so swapping between neighbouring
 // viewports does not discard cards about to become visible in this frame.
 while(retainedFaces.size>faceLimit||faceBytes>faceBudget&&retainedFaces.size>1)evictFace(retainedFaces)
 while(parkedPictures.size>256||parkedBytes>pictureBudget)evictFace(parkedPictures)
}
// Card count controls the reminder only, never the faces shown on the canvas.
function enoughCards(){
 return sceneCardCount>=(prefs().crowdReminderAt??30)
}
function inspectScene(){
 syncPhotoGuard()
 if(!outlinesOnly())restoreSheetPictures()
 pruneSamples()
 sceneCardCount=0
 let images=0,chars=0
 childrenByBox=new Map()
 for(const n of b.items){
   if(n.box){
     if(!childrenByBox.has(n.box))childrenByBox.set(n.box,[])
     childrenByBox.get(n.box).push(n)
   }
   if(!n.box&&!n.conditionOf&&n.type!=='pen'&&n.type!=='group')sceneCardCount++
   if(n.type==='image')images++
   if(chars<18000)chars+=(n._lazy?.field==='text'?n._lazy.length:n.text?.length||0)+(n.memo?.length||0)
 }
 heavyScene=b.items.length>=24||images>=3||chars>=18000
}
function clearScene(){
 resetPhotoBatch()
 readingSamples.clear();previewQueue.clear();recoveredPics=new WeakMap()
 resetWirePlane()
 clearRetained()
 resetRenderer()
 ++detailGeneration;++searchJob
 if(detailTick)cancelAnimationFrame(detailTick)
 detailTick=0;detailReads=0;requests.clear();childrenByBox.clear()
 if(pendingLayout){cancelAnimationFrame(pendingLayout);pendingLayout=0}
 waitingPictures=false;heavyScene=false
 for(const el of elements.values()){
   const pic=el.querySelector('img.pic')
   if(pic)pic.onload=pic.onerror=null
 }
 for(const el of portNodes.values())el.remove()
 portNodes.clear();resizeOwner=null
 elements.clear();positions.clear();solids.clear();strokeNodes.clear();litCards.clear()
 cards.replaceChildren();wires.replaceChildren();drawer.replaceChildren()
 menu.hidden=true;menu.replaceChildren();modal.replaceChildren()
 modalCallback=null;contextOrigin=null
 boxObserver?.disconnect()
 selected.clear();pointers.clear();gesture=null;secondTap=null;lineKey='';menuCard=''
 pendingReads=new WeakMap();payloadCache=new WeakMap()
 if(selectionLayer)selectionLayer.hidden=true
 cameraNow=null;lastGrid=''
}
function showBody(n){
 // Keep long 2D paragraphs editable without putting thousands of hidden
 // lines into every scroll container. Full text is restored on entry.
 if(heavyScene&&b.items.length>=12&&!b.view.three&&n.text.length>4096&&!selected.has(n.id)){
   return writable('text',n.text.slice(0,4096)+'…','','bodyText')
 }
 return writable('text',n.text,n.type==='plain'?'输入文字':'点击输入正文','bodyText')
}
function runDetails(){
 if(atlas||detailTick||!requests.size||outlinesOnly())return
 detailTick=requestAnimationFrame(()=>{
   detailTick=0
   if(atlas||outlinesOnly())return
   if(switching||settling||gesture?.moved||flatContact(gesture)||zoomBurst||sphereMoving||flight||controlsBusy()){runDetails();return}
   const generation=detailGeneration
   const jobs=[...requests.values()].sort((a,b)=>a.priority-b.priority)
   for(const {n,el,pic} of jobs){
     // Avoid decoding several multi-megabyte sources on one frame.
     if(detailReads>=(rotationFrame||n.type==='image'&&photoGuard?.risk||n._lazy?.length>1048576?1:3))break
     if(readingSamples.has(n))continue
     requests.delete(n.id)
     if(imageHeld(n)||photoQueued(n)||!el._wants||!el.isConnected||!n._lazy||pic&&!pic.isConnected)continue
     const large=n._lazy.length>1048576
     detailReads++
     materialize(n).then(ok=>{
       if(generation!==detailGeneration)return
       detailReads--
       if(ok&&imageHeld(n))releaseSavedPhoto(n)
       else if(ok&&!atlas){
         if(outlinesOnly()){el._dirty=true;return}
         if(pic?.isConnected&&el._wants&&pic._inBoxView!==false){
           showPhoto(pic,n,el)
         }else if(!pic||!n.box){
           // A read can outlive a module row. Resolve the receiving face
           // by current ownership, not by the element that began the read.
           const host=elements.get(n.box||n.conditionOf||n.id)
           if(host?.isConnected){
             host._dirty=true
             if(host._wants)updateImage()
           }
         }
       }else if(!ok&&el.isConnected)el._readError=true
       runDetails()
     })
     if(large||n.type==='image'&&photoGuard?.risk)break
   }
 })
}
function requestDetail(n,el,score,pic=null){
 if(outlinesOnly()||imageHeld(n)||photoQueued(n)||!n._lazy||el._readError||pendingReads.has(n))return
 requests.set(n.id,{n,el,priority:score,pic})
 loadLocalSample(n,el)
 runDetails()
}
// Both the canvas and the module use the original encoded image. The
// browser only changes its CSS display size. No intermediary codec or canvas.
function showPhoto(pic,n,el){
 if(!pic||atlas||outlinesOnly()||!pic.isConnected||imageHeld(n)||photoQueued(n))return
 if(n._lazy&&!restorePayload(n)){
   const pending=pendingReads.get(n)
   if(pending)pending.then(ok=>{
     if(ok&&pic.isConnected&&el._wants&&pic._inBoxView!==false)showPhoto(pic,n,el)
   })
   else requestDetail(n,el,100,pic)
 }else if(n.data&&pic._source!==n.data){
   if(pic._source)dropSample(n)
   pic._source=n.data;pic.src=n.data
   // When a very large gallery has exhausted the source budget, keep
   // visible pixels in place until the returning original finishes decoding.
   const sample=photoSamples.get(n)
   if(sample&&!pic.dataset.boxPhoto&&(!pic.complete||!pic.naturalWidth))pic.before(sample)
   if(pic.dataset.boxPhoto)boxObserver?.unobserve(pic)
 }
}
// A module row is lazy until its first visit. Retain its image while the
// sheet stays open. The photo guard can still explicitly detach a source.
let boxObserver=null
function fillBoxPhoto(pic){
 const el=pic.closest('.card'),n=here(pic.dataset.boxPhoto)
 if(!el?._wants||!pic.isConnected||!n||n.box!==el.dataset.id)return
 showPhoto(pic,n,el)
}
function detachBox(el){
 if(!boxObserver)return
 for(const pic of el.querySelectorAll('[data-box-photo]'))boxObserver.unobserve(pic)
}
function observeBox(el){
 if(!boxObserver&&typeof IntersectionObserver==='function'){
   boxObserver=new IntersectionObserver(entries=>{
     for(const entry of entries){
       const pic=entry.target
       if(!pic.isConnected||pic._source)continue
       pic._inBoxView=entry.isIntersecting
       if(entry.isIntersecting)fillBoxPhoto(pic)
       else{
         if(requests.get(pic.dataset.boxPhoto)?.pic===pic)requests.delete(pic.dataset.boxPhoto)
       }
     }
   },{rootMargin:'75px'})
 }
 for(const pic of el.querySelectorAll('[data-box-photo]')){
   if(pic._source)continue
   if(boxObserver&&!photoGuard?.allIds.has(pic.dataset.boxPhoto))boxObserver.observe(pic)
   else fillBoxPhoto(pic)
 }
}
function frameSize(n,el){
 const size=shownSize(n),last=el._measured||n._frame
 if(size&&!n.autoText)return size
 const text=n._lazy?.field==='text'?n._lazy.length:(n.text?.length||0)
 const w=size?.w||last?.w||(n.cells?310:n.type==='goal'?300:274)
 const h=last?.h||(n.type==='image'?200:n.type==='plain'||n.type==='note'?
   Math.min(542,(n.type==='note'?98:54)+Math.floor(text/24)*23):n.type==='goal'?275:172)
 return {w,h}
}
function shellCard(n,el,size){
 releaseFace(el)
 const key=size.w+'/'+size.h
 if(el._lite&&el._boxKey===key&&el._liteOwner===n)return
 el._liteOwner=n
 el._stamp=null;el._geometry=null
 el._lite=true;el._boxKey=key
 if(n.type==='module')detachBox(el)
 const pic=el.querySelector('img.pic')
 if(pic){pic.onload=pic.onerror=null;pic.removeAttribute('src')}
 const scroller=el.querySelector('.cardContent')
 if(scroller)el._detailY=scroller.scrollTop
 el._rear=null;el._last=null;el._faceTitle=names[n.type]
 el._dirty=true
 el.setAttribute('data-silhouette','')
 el.ariaLabel=names[n.type]||'卡片'
 el.classList.remove('hasMemo','onBack','edgeOn','largeSurface')
 delete el.dataset.side;el.style.clipPath=''
 el.replaceChildren()
 if(el===resizeOwner)el.innerHTML=grip
 if(n.type==='image'&&!outlinesOnly()&&!imageHeld(n)&&!el.hidden){
   const sample=photoSamples.get(n)
   if(sample)el.prepend(sample)
 }
 el.style.width=size.w+'px';el.style.height=size.h+'px'
 // Only release a body if an immutable copy is known to be on disk.
 const hit=payloadCache.get(n)
 if(hit&&hit.value===n[hit.ref.field]&&written.has(hit.ref.key)&&!n.conditionOf&&!selected.has(n.id)){
   retainPayload(hit);n._lazy=hit.ref;n[hit.ref.field]='';payloadCache.delete(n)
 }
}
function sampleSufficient(n,size,p){
 if(n.type!=='image'||!n._lazy||imageHeld(n)||photoPinned(n)||selected.has(n.id)||b.marks?.length)return false
 const sample=photoSamples.get(n)
 return !!sample&&Math.max(size.w,size.h)*p.s*(devicePixelRatio||1)<=Math.max(sample.width,sample.height)
}
function detailFor(n,el,p,cam,memo){
 if(editor?.n===n){releaseFace(el);return}
 const size=frameSize(n,el),w=cam.cx,h=cam.cy
 const x=Math.abs(p.x-w),y=Math.abs(p.y-h)
 const ink=isStroke(n)
 if(!ink&&outlinesOnly()){
   el._wants=false
   if(!el._last)shellCard(n,el,size)
   return
 }
 const pad=el._lite?96:180
 const flat=!b.view.three||cam.frontPlane||b.view.front
 const radius=flat?0:Math.hypot(size.w,size.h)*.65*p.s
 const outside=x>w+pad+(flat?size.w*p.s/2:radius)||y>h+pad+(flat?size.h*p.s/2:radius)||p.d>=cam.focal*.9
 const canSkip=!ink&&!photoPinned(n)&&n.id!==active&&!el._forceDetail&&!(b.marks?.length)
 if(canSkip&&heavyScene&&outside){
   el._wants=false
   if(el._lite||!el._last)shellCard(n,el,size)
   else keepFace(n,el)
   return
 }
 releaseFace(el);el._wants=true
 // At a distant zoom an evicted full-resolution image can stay backed by
 // its sample. Request the original as soon as it adds detail or is pinned.
 if(!el._forceDetail&&sampleSufficient(n,size,p)){
   shellCard(n,el,size)
   const sample=photoSamples.get(n)
   if(sample.parentElement!==el)el.prepend(sample)
   presentFace(n,el,p);return
 }
 if(n._lazy&&!imageHeld(n)&&n.type!=='file'&&!restorePayload(n)){
   // A visible cached preview can appear while the startup batch reads
   // originals in order. Never queue a second original for the same card.
   if(!outside&&photoQueued(n)&&photoGuard.batch.startup)loadLocalSample(n,el)
   else requestDetail(n,el,x*x+y*y)
   shellCard(n,el,size)
   if(n.type==='image')presentFace(n,el,p)
   return
 }
 if(n.type==='module'&&!n.folded){
   if(!el._dirty&&!el._lite)for(const pic of el.querySelectorAll('img[data-box-photo]:not([src])')){
     if(pic._inBoxView===true||!boxObserver)fillBoxPhoto(pic)
   }
   for(const child of childrenByBox.get(n.id)||[]){
     if(child._lazy?.field==='text'&&child.openInBox)requestDetail(child,el,x*x+y*y+100)
   }
 }
 if(el._lite||el._dirty){
   el._lite=false;el._liteOwner=null;el._dirty=false;el.removeAttribute('data-silhouette')
   paintCardDetail(n,el,memo,shownSize(n))
 }
 presentFace(n,el,p)
}
function revealBody(n,editing=false){
 const el=elements.get(n.id)
 if(!el)return
 el._readError=false
 if(el._lite){
   if(b.view.three&&positions.get(n.id)?.back)showCardFront(n,false)
   focusOn(n,Math.max(1,b.view.s))
 }
 if(editing){
   releaseFace(el)
   el._dirty=true;el._forceDetail=true
   paintCardDetail(n,el,new Map(),shownSize(n))
   el._lite=false;el.removeAttribute('data-silhouette');el._forceDetail=false
 }
}
async function openDetail(n,task){
 const owner=b
 if(n&&await materialize(n,owner)&&owner===b&&here(n.id)===n)task()
}
function findInBodies(query){
 const token=++searchJob,term=query.toLowerCase().trim()
 if(!term)return
 const owner=b,more=new Set()
 const items=b.items.filter(n=>!n.conditionOf&&n._lazy?.field==='text')
 if(!items.length)return
 setTimeout(async()=>{
   for(const n of items){
     if(token!==searchJob||b!==owner||panel!=='search')return
     try{
       const text=n._lazy?(await readPart(owner.id,n._lazy)).value:n.text
       if(text.toLowerCase().includes(term))more.add(n.id)
     }catch{}
   }
   if(token===searchJob&&owner===b&&panel==='search'&&$('#query')?.value===query)$('#results').innerHTML=results(query,more)
 },180)
}

