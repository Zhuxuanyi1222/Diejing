'use strict'
// The source is always the immutable attachment in the board's own store.
// A missing, stale or unreadable preview must never prevent that source loading.
const previewPrefix=id=>'v2:preview:'+id+':'
const previewKey=(id,key)=>previewPrefix(id)+key
const previewRange=id=>IDBKeyRange.bound(previewPrefix(id),previewPrefix(id)+'\uffff')
const previewKeys=new Set(),writingSamples=new Set(),readingSamples=new Map()
const previewCount=512,previewMax=65536
const recentImages=new Map(),recentSamples=new Map()
const recentLimit=(lowMemoryViewport?64:128)*1024*1024
let recentBytes=0,recentPixels=0,revisit=false
let recoveredPics=new WeakMap()
function initPreviewIndex(){
 if(forceLocal||!db)return
 try{
   const store=db.transaction(shelf).objectStore(shelf)
   const req=store.getAllKeys(IDBKeyRange.bound('v2:preview:','v2:preview:\uffff'))
   req.onsuccess=()=>{for(const key of req.result)previewKeys.add(key)}
 }catch{}
}
function discardRecent(key){
 const item=recentImages.get(key)
 if(item){recentBytes-=item.bytes;recentImages.delete(key)}
 const small=recentSamples.get(key)
 if(small){recentPixels-=small.width*small.height;recentSamples.delete(key)}
}
function prunePreviewKeys(id,keep){
 const prefix=previewPrefix(id)
 const stale=key=>key.startsWith(prefix)&&!keep?.has(key.slice(prefix.length))
 for(const key of previewKeys)if(stale(key))previewKeys.delete(key)
 for(const key of recentImages.keys())if(stale(key))discardRecent(key)
 for(const key of recentSamples.keys())if(stale(key))discardRecent(key)
}
// The existing board transaction removes derivatives atomically with the
// original. A late encoder also checks the source key in its own transaction.
function prunePreviewStore(store,id,keep){
 const prefix=previewPrefix(id),req=store.openKeyCursor(previewRange(id))
 req.onsuccess=()=>{
   const cur=req.result
   if(!cur)return
   if(!keep.has(cur.key.slice(prefix.length)))store.delete(cur.key)
   cur.continue()
 }
 prunePreviewKeys(id,keep)
}
function persistSample(n,small){
 const hit=payloadCache.get(n)
 if(forceLocal||!db||!hit||hit.value!==n.data||!small.toBlob)return
 const id=b.id,ref=hit.ref.key,key=previewKey(id,ref)
 if(previewKeys.has(key)||writingSamples.has(key))return
 writingSamples.add(key)
 const done=()=>writingSamples.delete(key)
 try{
   small.toBlob(blob=>{
     if(!blob||blob.size>previewMax){done();return}
     try{
       const tx=db.transaction(shelf,'readwrite'),store=tx.objectStore(shelf)
       let added=false,removed=[]
       tx.onabort=done
       tx.oncomplete=()=>{
         if(added){
           for(const old of removed)previewKeys.delete(old)
           previewKeys.add(key)
         }
         done()
       }
       const req=store.getKey(bodyKey(id,ref))
       req.onsuccess=()=>{
         if(!req.result)return
         // At most 32 MiB of compressed previews. Use a separate transaction
         // so cache quota or codec failures cannot abort a board save.
         for(const old of previewKeys){
           if(previewKeys.size-removed.length<previewCount)break
           store.delete(old);removed.push(old)
         }
         store.put(blob,key);added=true
       }
     }catch{done()}
   },'image/webp',.88)
 }catch{done()}
}
// Keep storage and bitmap decoding bounded even if the entire board is
// visible. The original load queue resumes when a preview is unavailable.
const previewQueue=new Map()
let decodingPreviews=0
function pumpPreviews(){
 while(decodingPreviews<6&&previewQueue.size){
   const [n,work]=previewQueue.entries().next().value
   previewQueue.delete(n)
   decodingPreviews++
   work().finally(()=>{decodingPreviews--;pumpPreviews()})
 }
}
function loadLocalSample(n,el){
 const ref=n._lazy
 if(outlinesOnly()||n.type!=='image'||!ref||!previewKeys.size||forceLocal||n.box||photoSamples.has(n)||
    imageHeld(n)||readingSamples.has(n)||typeof createImageBitmap!=='function')return
 const id=b.id,key=previewKey(id,ref.key)
 if(!previewKeys.has(key))return
 const generation=detailGeneration
 const current=()=>generation===detailGeneration&&!outlinesOnly()&&b.id===id&&n._lazy===ref&&!imageHeld(n)&&
    el.isConnected&&el._wants&&elements.get(n.id)===el&&here(n.id)===n
 readingSamples.set(n,ref)
 previewQueue.set(n,()=>Promise.resolve().then(()=>current()?readEntry(key):null).then(async blob=>{
   if(!current())return
   if(!(blob instanceof Blob)||!blob.size||blob.size>previewMax)throw Error()
   const frame=await createImageBitmap(blob)
   try{
     if(!current()||!el._lite||photoSamples.has(n))return
     if(!frame.width||!frame.height||frame.width>160||frame.height>160)throw Error()
     const small=sampleCanvas(frame.width,frame.height)
     small.getContext('2d').drawImage(frame,0,0)
     storeSample(n,small)
     el.prepend(small)
     const p=positions.get(n.id)
     if(p)presentFace(n,el,p.surface||p)
     // On return, a distant card already has enough pixels for this zoom.
     // Cold opens can still hydrate visible originals in the background.
     if(revisit&&p&&sampleSufficient(n,frameSize(n,el),p.surface||p))requests.delete(n.id)
     previewKeys.delete(key);previewKeys.add(key)
   }finally{frame.close()}
 }).catch(()=>{previewKeys.delete(key)}).finally(()=>{
   if(readingSamples.get(n)===ref)readingSamples.delete(n)
   if(generation===detailGeneration)runDetails()
 }))
 pumpPreviews()
}
// Only retain the picture node itself, never an old card, event listener,
// board or undo stack. Immutable part IDs survive moves and prevent stale
// images being associated with a recycled card ID.
function rememberSheetPictures(index){
 if(forceLocal||!index.boards.some(t=>t.id===b.id))return
 const pics=new Map()
 for(const pic of cards.querySelectorAll('img.pic[src],img[data-box-photo][src]')){
   const id=pic.dataset.boxPhoto||pic.closest('.card')?.dataset.id
   if(id&&pic.complete&&pic.naturalWidth)pics.set(id,pic)
 }
 for(const n of b.items){
   if(n.type!=='image'||imageHeld(n))continue
   const hit=payloadCache.get(n),ref=n._lazy||hit?.ref
   if(!ref||!written.has(ref.key))continue
   const key=previewKey(b.id,ref.key)
   // A sheet visited solely below the content threshold never claimed its cached pixels.
   if(!hit&&!photoSamples.has(n))continue
   discardRecent(key)
   const small=photoSamples.get(n)
   if(small){
     small.remove()
     recentSamples.set(key,small);recentPixels+=small.width*small.height
   }
   const pic=pics.get(n.id)||recoveredPics.get(n)
   if(!pic||!hit||hit.value!==n.data||pic._source!==n.data)continue
   const bytes=hit.value.length+8192
   if(bytes>recentLimit)continue
   boxObserver?.unobserve(pic)
   pic.onload=pic.onerror=null
   pic.remove()
   recentImages.set(key,{hit,pic,bytes});recentBytes+=bytes
 }
 while(recentImages.size>192||recentBytes>recentLimit){
   const key=recentImages.keys().next().value
   recentBytes-=recentImages.get(key).bytes;recentImages.delete(key)
 }
 while(recentSamples.size>384||recentPixels>sampleBudget/4){
   const key=recentSamples.keys().next().value,small=recentSamples.get(key)
   recentPixels-=small.width*small.height;recentSamples.delete(key)
 }
}
function restoreSheetPictures(){
 if(!recentImages.size&&!recentSamples.size)return
 for(const n of b.items){
   const ref=n._lazy
   if(!ref||n.type!=='image')continue
   const key=previewKey(b.id,ref.key),entry=recentImages.get(key),sample=recentSamples.get(key)
   if(!entry&&!sample)continue
   discardRecent(key)
   if(imageHeld(n)||!written.has(ref.key))continue
   if(sample)storeSample(n,sample)
   if(!entry||entry.hit.value.length!==ref.length||ref.field!=='data')continue
   n.data=entry.hit.value;delete n._lazy
   payloadCache.set(n,{...entry.hit,ref})
   recoveredPics.set(n,entry.pic)
 }
}
function takeRecovered(n){
 const pic=recoveredPics.get(n)
 if(!pic)return null
 recoveredPics.delete(n)
 if(imageHeld(n)||pic._source!==n.data)return null
 delete pic._inBoxView
 if(n.box)pic.dataset.boxPhoto=n.id
 else{delete pic.dataset.boxPhoto;pic.className='pic'}
 return pic
}
