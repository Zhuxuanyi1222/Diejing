'use strict'
// v1 contained every board in a single structured clone. Keep the same DB
// to permit an atomic, one-time conversion with no schema upgrade race.
const shelf='workspace',catalogKey='v2:catalog',sheetKey=id=>'v2:board:'+id
const bodyPrefix=id=>'v2:part:'+id+':',bodyKey=(id,k)=>bodyPrefix(id)+k
const fileKey=id=>'v2:auto:'+id
const stampKey=id=>'v2:stamp:'+id
const safeFile=id=>'board-'+encodeURIComponent(id)+'.json'
let saving=Promise.resolve(true),switching=false,saveTimer=0,lastContent='',latestSheet=null
let pendingReads=new WeakMap(),payloadCache=new WeakMap(),written=new Set()
const brief=t=>({id:t.id,parentId:t.parentId||null,count:t.items?.length??t.count??0,title:t.title,view:{...t.view},hideMarks:!!t.hideMarks})
const indexFor=(list,focus)=>({format:2,boards:list.map(brief),active:focus,time:Date.now(),prefs:data.prefs,localFace:data.localFace})
function openDB(){
 return new Promise((resolve,reject)=>{
   const req=indexedDB.open('diejing.workspace',1)
   req.onupgradeneeded=()=>req.result.createObjectStore(shelf)
   req.onerror=req.onblocked=()=>reject(req.error)
   req.onsuccess=()=>resolve(req.result)
 })
}
function readEntry(key){
 if(forceLocal)return Promise.resolve(JSON.parse(localStorage.getItem('diejing.'+key)||'null'))
 return new Promise((resolve,reject)=>{
   const req=db.transaction(shelf).objectStore(shelf).get(key)
   req.onsuccess=()=>resolve(req.result)
   req.onerror=()=>reject(req.error)
 })
}
function putBatch(pairs,remove=[]){
 if(forceLocal){
   // A cross-sheet conversion may need more space for the new group. If
   // storage fills up, roll back any partially written local fallback data.
   const old=new Map()
   try{
     if(remove.length||pairs.some(([key])=>key.startsWith('v2:board:')&&key!==sheetKey(b?.id))){
       for(const key of [...pairs.map(row=>row[0]),...remove])old.set('diejing.'+key,localStorage.getItem('diejing.'+key))
     }
     for(const [key,value] of pairs)localStorage.setItem('diejing.'+key,JSON.stringify(value))
     for(const key of remove)localStorage.removeItem('diejing.'+key)
     return Promise.resolve()
   }catch(e){
     for(const [key,value] of old)if(value===null)localStorage.removeItem(key)
     for(const [key,value] of old)if(value!==null)localStorage.setItem(key,value)
     return Promise.reject(e)
   }
 }
 return new Promise((resolve,reject)=>{
   const tx=db.transaction(shelf,'readwrite'),store=tx.objectStore(shelf)
   tx.oncomplete=()=>resolve()
   tx.onabort=()=>reject(tx.error||new Error(uiText('保存中断')))
   try{
     for(const [key,value] of pairs)store.put(value,key)
     for(const key of remove)store.delete(key)
   }catch(e){tx.abort();reject(e)}
 })
}
function partRange(id){
 const prefix=bodyPrefix(id)
 return IDBKeyRange.bound(prefix,prefix+'\uffff')
}
// Each immutable body is a JSON string literal in a Blob. Backups can concatenate
// its handle without reading the original photo or allocating a base64 copy.
function splitPart(n){
 const field=n.type==='image'||n.type==='file'?'data':
   (n.type==='note'||n.type==='plain')&&!n.conditionOf&&n.text?.length>=2048?'text':''
 if(!field||!n[field])return
 const value=n[field]
 let hit=payloadCache.get(n)
 if(hit?.value===value&&hit.ref.field===field)return hit
 const ref={key:uid(),field,length:value.length}
 if(field==='text'){
    ref.head=value.trimStart().slice(0,55).split('\n',1)[0]
    ref.chars=characterCount(value)
 }
 const blob=new Blob([JSON.stringify(value)],{type:'application/json'})
 hit={ref,value,blob}
 payloadCache.set(n,hit)
 return hit
}
function packSheet(t,known=written){
 const pairs=[],parts=new Set()
 const items=t.items.map(n=>{
   const row={...n}
   const el=t===b&&elements.get(n.id)
   if(!n.size&&el?._measured&&!n.autoText)row._frame=el._measured
   if(!forceLocal){
     if(!row._lazy){
       const hit=splitPart(n)
       if(hit){
         row._lazy=hit.ref
         row[hit.ref.field]=''
         if(!known.has(hit.ref.key))pairs.push([bodyKey(t.id,hit.ref.key),hit.blob])
       }
     }
     if(row._lazy)parts.add(row._lazy.key)
   }
   return row
 })
 // Board view settings live in the small directory as well, so resetting all
 // views never needs to fetch, edit or decode the other boards.
 const doc={...t,view:{...t.view},items}
 return {doc,pairs,parts}
}
function withBrief(doc,header){
 if(!doc||doc.id!==header.id||!Array.isArray(doc.items))throw Error(uiText('画布文件缺失'))
 return retireAutoLayers({...doc,...brief(header)})
}
async function readSheet(header){
 if(header.items)return header
 return withBrief(await readEntry(sheetKey(header.id)),header)
}
async function readPart(id,ref){
 const blob=await readEntry(bodyKey(id,ref.key))
 if(!(blob instanceof Blob))throw Error(uiText('附件缺失'))
 const value=JSON.parse(await blob.text())
 if(typeof value!=='string'||value.length!==ref.length)throw Error(uiText('内容不完整'))
 return {value,blob,ref}
}
async function materialize(n,owner=b){
 const ref=n?._lazy
 if(!ref)return true
 if(owner===b&&restorePayload(n))return true
 let task=pendingReads.get(n)
 if(!task){
   task=readPart(owner.id,ref).then(hit=>{
     if(owner!==b||n._lazy!==ref)return false
     n[ref.field]=hit.value
     delete n._lazy
     payloadCache.set(n,hit)
     return true
   }).catch(()=>{if(owner===b)toast(uiText('无法读取这张卡片的内容，请检查存储空间'));return false})
     .finally(()=>pendingReads.delete(n))
   pendingReads.set(n,task)
 }
 return task
}
// Reclaim unreachable bodies on the next open, after undo history has expired.
// Only keys from this board are inspected, never the values.
function tidyParts(id,keep){
 if(forceLocal)return
 try{
   const store=db.transaction(shelf,'readwrite').objectStore(shelf)
   prunePreviewStore(store,id,keep)
   const req=store.openKeyCursor(partRange(id)),prefix=bodyPrefix(id)
   req.onsuccess=()=>{
     const c=req.result
     if(!c)return
     // Original part keys are immutable. Prior derived rasters are not referenced.
     if(!keep.has(c.key.slice(prefix.length)))store.delete(c.key)
     c.continue()
   }
 }catch{}
}
function setActiveSheet(board,plan,cold=false){
 enterPhotoGuard(board,cold)
 b=board;data.active=b.id
 data.boards=data.boards.map(t=>t.id===b.id?b:brief(t))
 titleFromDirectory(b)
 written=plan?.parts||new Set(b.items.filter(n=>n._lazy).map(n=>n._lazy.key))
 latestSheet=plan?.doc||{...b,view:{...b.view},items:b.items.map(n=>({...n}))}
 const {view,_modified,...body}=latestSheet
 lastContent=data.format===2?JSON.stringify(body):''
 retireAutoLayers(b)
 if(written.size||!plan)tidyParts(b.id,new Set(written))
}
async function convertOld(old){
 if(old.boards.length>1||old.boards[0].items.length>32){
   storageState(false,uiText('正在拆分旧版数据…'))
   toast(uiText('首次升级，正在为每张画布建立独立存储…'))
   await new Promise(resolve=>setTimeout(resolve,32))
 }
 const jobs=[]
 for(const board of old.boards){
   for(const n of board.items)migrateNote(n)
   const plan=packSheet(board,new Set())
   jobs.push(...plan.pairs,[sheetKey(board.id),plan.doc])
 }
 const index={format:2,time:old.time||Date.now(),active:old.active||old.boards[0].id,
   boards:old.boards.map(brief),prefs:old.prefs,localFace:old.localFace}
 jobs.push([catalogKey,index])
 await putBatch(jobs,forceLocal?[]:['main'])
 try{localStorage.removeItem('diejing.backup')}catch{}
 clearTimeout(toastTimeout);$('#toast').hidden=true
 return index
}
async function load(){
 try{
   try{db=await openDB();initPreviewIndex()}catch{forceLocal=true}
   let index=await readEntry(catalogKey)
   const local=JSON.parse(localStorage.getItem('diejing.'+catalogKey)||'null')
   if(local?.boards?.length&&(!index||local.time>index.time)){
     if(!forceLocal){
       const old={...local,boards:local.boards.map(t=>withBrief(JSON.parse(localStorage.getItem('diejing.'+sheetKey(t.id))),t))}
       index=await convertOld(old)
     }else index=local
   }
   if(!index){
     let old=forceLocal?null:await readEntry('main')
     const fallback=JSON.parse(localStorage.getItem('diejing.backup')||'null')
     if(fallback&&(!old||fallback.time>old.time))old=fallback
     if(old?.boards?.length)index=await convertOld(old)
   }
   if(index){
     const header=index.boards.find(t=>t.id===index.active)||index.boards[0]
     data=index
     if(data.prefs&&!data.prefs.snapDefaultOn)data.prefs.snap=true
     setActiveSheet(await readSheet(header),null,true)
   }else{
     const initial=fresh()
     data={boards:[initial],active:initial.id}
     setActiveSheet(initial,null,true)
   }
   ready=true;applyPrefs()
   // Cold launch only. Opening a Board or resuming the window keeps its cache.
   const batch=prefs().loadPhotosOnStartup&&preparePhotoBatch(photoGuard,true)
   render()
   if(batch)runPhotoBatch(photoGuard,batch)
   if(index){
     storageState(true,uiText('已自动保存在本机'))
     checkArchive(b.id)
   }else save()
 }catch(e){
   ready=false
   storageState(false,uiText('未能打开本机画布'))
   showModal(uiText('画布未能打开'),`<p>${uiText('请确认设备有可用空间，关闭其他叠境窗口后重试。为保护原有数据，已暂停写入。')}</p>`,()=>location.reload(),uiText('重试'))
 }
}
function deferSave(){
 clearTimeout(saveTimer)
 saveTimer=setTimeout(save,240)
}
function flushSave(){if(saveTimer)save();return saving}
function save(){
 if(preparingFlight)return saving
 clearTimeout(saveTimer);saveTimer=0
 if(!ready||!b)return saving
 const seq=++writeSeq,id=b.id
 layoutIndex=new Map(b.items.map(n=>[n.id,n]))
 try{syncInk()}finally{layoutIndex=null}
 const plan=packSheet(b)
 syncChildren()
 const dir=indexFor(data.boards,id)
 data.time=dir.time
 // Pan, zoom and orbit normally need only one small index write. Never
 // serialize original image strings or a different board on this path.
 const {view,_modified,...body}=plan.doc
 const signature=JSON.stringify(body)
 const changed=signature!==lastContent||plan.pairs.length>0
 if(changed){b._modified=plan.doc._modified=dir.time;lastContent=signature}
 const pairs=changed?[...plan.pairs,[sheetKey(id),plan.doc]]:[]
 const added=stageBranches(pairs)
 pairs.push([catalogKey,dir])
 latestSheet=plan.doc
 saving=putBatch(pairs).then(()=>{
   commitBranches(added)
   if(b.id!==id)return true
   for(const k of plan.parts)written.add(k)
   if(seq===writeSeq)for(const n of b.items){
     const hit=payloadCache.get(n)
     if(n.type!=='image'||!hit||!written.has(hit.ref.key)||n.data!==hit.value)continue
     // A visible module row uses the same original and the same limit.
     // Saving a camera movement must not invalidate the source of the row.
     if(!imageHeld(n))continue
     n._lazy=hit.ref;n.data='';payloadCache.delete(n)
   }
   if(seq===writeSeq){
     lastContent=signature
     storageState(true,uiText('已自动保存在本机'))
     if(prefs().autoFile!==false)queueArchive(plan.doc,changed)
     else cancelArchive(id)
   }
   return true
 },()=>{
   if(seq===writeSeq){
     lastContent=''
     storageState(false,uiText('自动保存失败，请导出备份'))
     toast(uiText('本机保存失败，请检查可用空间或导出备份'))
   }
   return false
 })
 return saving
}
function leavePage(){flushSave();flushArchive()}
window.addEventListener('pagehide',leavePage)
document.addEventListener('visibilitychange',()=>{if(document.hidden)leavePage()})


// A board file is a regular, portable v1 archive. It can be saved while its
// card bodies are cold. IndexedDB returns handles for Blobs, not their bytes.
function handlesFor(id,refs){
 const out=new Map()
 if(!refs.size)return Promise.resolve(out)
 return new Promise((resolve,reject)=>{
   const tx=db.transaction(shelf),store=tx.objectStore(shelf)
   for(const key of refs){
     const req=store.get(bodyKey(id,key))
     req.onsuccess=()=>out.set(key,req.result)
   }
   tx.onabort=()=>reject(tx.error)
   tx.oncomplete=()=>resolve(out)
 })
}
async function boardFile(sheets,name){
 const chunks=['{"app":"diejing","version":1,"boards":[']
 for(const [i,doc] of sheets.entries()){
   if(i)chunks.push(',')
   const {items,_modified,...meta}=doc
   const refs=new Set(items.filter(n=>n._lazy).map(n=>n._lazy.key))
   const handles=await handlesFor(doc.id,refs)
   chunks.push(JSON.stringify(meta).slice(0,-1),',"items":[')
   let block=''
   for(const [j,n] of items.entries()){
     const {_lazy:ref,_frame,...item}=n
     if(j)block+=','
     if(!ref){block+=JSON.stringify(item);continue}
     const payload=handles.get(ref.key)
     if(!(payload instanceof Blob))throw Error(uiText('缺少附件'))
     delete item[ref.field]
     block+=JSON.stringify(item).slice(0,-1)+','+JSON.stringify(ref.field)+':'
     chunks.push(block,payload)
     block='}'
   }
   chunks.push(block,']}')
 }
 chunks.push(']}')
 return new File(chunks,name,{type:'application/json'})
}
function exportName(title){
 const s=String(title).replace(/[\\/:*?"<>|\x00-\x1f]/g,'_').slice(0,56)||uiText('画布')
 return uiText('叠境-')+s+'.json'
}
async function exportSheets(currentOnly=false){
 try{
   // Export is also the recovery path after a quota or disk write error.
   await flushSave()
   const sheets=[]
   for(const t of currentOnly?branchList(b):data.boards)sheets.push(t.id===b.id?b:await readSheet(t))
   const file=await boardFile(sheets,currentOnly?exportName(b.title):uiText('叠境-')+new Date().toISOString().slice(0,10)+'.json')
   await deliverFile(file)
 }catch{toast(uiText('未能完整导出，请检查本机存储后重试'))}
}
let archiveTimer=0,queuedFile=null,archiveChain=Promise.resolve(),fileStatus='',archiveStart=0,queuedEdit=false
function fileNote(message){
 fileStatus=message
 const note=$('#fileStatus')
 if(note)note.textContent=message
}
function stampFile(time){
 return `${uiText('最近保存于')} `+new Date(time).toLocaleString(uiLocale,{hour12:false})
}
async function fileFolder(){
 if(!navigator.storage?.getDirectory)return null
 const root=await navigator.storage.getDirectory()
 return root.getDirectoryHandle('Diejing-Autosave',{create:true})
}
async function storedFile(id){
 let first=null,second=null
 try{
   const folder=await fileFolder()
   if(folder)first=await (await folder.getFileHandle(safeFile(id))).getFile()
 }catch{}
 if(!forceLocal)second=await readEntry(fileKey(id))
 if(!first?.size)return second
 return second?.lastModified>first.lastModified?second:first
}
async function saveFile(id,file){
 let writer=null
 try{
   const folder=await fileFolder()
   if(!folder)throw Error()
   const handle=await folder.getFileHandle(safeFile(id),{create:true})
   writer=await handle.createWritable()
   await writer.write(file)
   await writer.close()
   return
 }catch{
   if(writer)try{await writer.abort()}catch{}
 }
 // Older WebViews can persist a File as a single IndexedDB value.
 if(forceLocal)throw Error(uiText('无法写入文件'))
 await putBatch([[fileKey(id),file]])
}
async function discardFiles(ids){
 let folder
 try{folder=await fileFolder()}catch{}
 const keys=[]
 for(const id of ids){
   if(folder)try{await folder.removeEntry(safeFile(id))}catch{}
   keys.push(fileKey(id),stampKey(id))
 }
 // An archive already in flight at commit can have written these again.
 await putBatch([],keys)
}
function discardFile(id){return discardFiles([id])}
function cancelArchive(id){
 if(queuedFile?.id===id){clearTimeout(archiveTimer);archiveStart=0;archiveTimer=0;queuedFile=null;queuedEdit=false}
}
function flushArchive(){
 if(!queuedFile)return archiveChain
 const doc=queuedFile,id=doc.id
 cancelArchive(id)
 archiveChain=archiveChain.then(async()=>{
   const file=await boardFile([doc],exportName(doc.title))
   await saveFile(id,file)
   await putBatch([[stampKey(id),file.lastModified]])
   if(b.id===id&&!queuedFile)fileNote(stampFile(file.lastModified))
 }).catch(()=>{if(b.id===id)fileNote(uiText('自动存档失败，请检查可用空间或导出当前画布'))})
 return archiveChain
}
function queueArchive(doc,changed=true,edited=true){
 if(prefs().autoFile===false)return
 if(!changed){if(queuedFile?.id===doc.id)queuedFile=doc;return}
 if(queuedFile&&queuedFile.id!==doc.id)flushArchive()
 queuedFile=doc;queuedEdit=queuedEdit||edited
 if(!archiveStart)archiveStart=Date.now()
 clearTimeout(archiveTimer)
 fileNote(uiText('正在等待写入自动存档…'))
 if(document.hidden)flushArchive()
 else archiveTimer=setTimeout(flushArchive,Math.max(0,Math.min(2000,12000-(Date.now()-archiveStart))))
}
async function checkArchive(id){
 fileNote('')
 if(prefs().autoFile===false)return
 try{
   // Only read a timestamp on open. The actual backup is opened exclusively
   // by an explicit restore, never by switching boards or viewing status.
   const time=await readEntry(stampKey(id))
   if(switching||id!==b.id||queuedFile||prefs().autoFile===false)return
   if(time)fileNote(stampFile(time))
   if(!time||time<(b._modified||0))queueArchive(latestSheet,true,false)
 }catch{if(id===b.id)fileNote(uiText('无法读取自动存档'))}
}
async function restoreArchive(){
 const id=b.id
 try{
   const file=await storedFile(id)
   if(b.id!==id)return
   if(!file?.size){toast(uiText('还没有自动存档'));return}
   showModal(uiText('从自动存档恢复'),`<p>${esc(stampFile(file.lastModified))}${uiText('。将恢复为新画布。子画布优先使用各自的本机存档，已有画布保留。')}</p>`,async()=>{
     try{
       if(b.id===id)await restoreBoardArchive(file,b)
     }catch{toast(uiText('未能读取自动存档'))}
   },uiText('恢复为新画布'))
 }catch{toast(uiText('无法读取自动存档'))}
}
async function duplicateSheet(){
 const owner=b
 try{
   if(!await flushSave())return
   const {copies,blobs}=await cloneBranch(owner)
   if(owner===b)await activate(copies[0],copies,'',blobs)
 }catch{toast(uiText('无法复制画布，请检查可用空间'))}
}
// The directory is sufficient to preview a deletion. Traversing a Set also
// visits newly appended children without recursion or counting overlaps twice.
function boardRemovalPlan(ids,cascade=false){
 if(typeof ids?.[Symbol.iterator]!=='function'||!data?.boards)return null
 const selected=new Set(typeof ids==='string'?[ids]:ids)
 if(!selected.size)return null
 const known=new Set(),children=new Map(),detached=new Set()
 for(const t of data.boards){
   if(!t||typeof t.id!=='string'||!t.id||known.has(t.id))return null
   known.add(t.id)
   if(!t.parentId)continue
   if(!children.has(t.parentId))children.set(t.parentId,[])
   children.get(t.parentId).push(t.id)
 }
 for(const id of selected){
   if(!known.has(id))return null
   for(const child of children.get(id)||[]){
     if(cascade)selected.add(child)
     else if(!selected.has(child))detached.add(child)
   }
 }
 return {ids:selected,detached}
}
function sameBoardRemoval(a,c){
 const same=(x,y)=>x&&typeof y?.has==='function'&&x.size===y.size&&[...x].every(id=>y.has(id))
 return !!a&&!!c&&same(a.ids,c.ids)&&same(a.detached,c.detached)
}
function prepareSheetChange(){
 closeWireCaption()
 switching=true
 stopFly();stopOrbit();cancelBox(gesture);endSheet();endTyping()
 if(memoStrip)closeMemo('leave')
 if(zoomBurst)finishWheel()
 cancelHold()
}
async function removeBoardSet(ids,cascade=false,expectedPlan=null,preferred=''){
 const stale=()=>{toast(uiText('画布状态已变化，请重新选择'));return false}
 if(fileRead){toast(uiText('请等文件导入完成后再删除'));return false}
 if(!ready||!b||switching||atlas)return stale()
 const selection=typeof ids!=='string'&&typeof ids?.[Symbol.iterator]==='function'?[...ids]:ids
 const plan=boardRemovalPlan(selection,cascade)
 if(!plan||expectedPlan&&!sameBoardRemoval(plan,expectedPlan))return stale()
 const old=b,removed=plan.ids,stay=!removed.has(old.id)
 let committed=false
 try{
   prepareSheetChange()
   document.body.setAttribute('data-opening','')
   // Save any outstanding edits and new portals before reading other sheets.
   if(!await save()){toast(uiText('当前画布尚未保存，请先导出备份'));return false}
   const seq=writeSeq
   if(old!==b||!data.boards.includes(old)||!sameBoardRemoval(plan,boardRemovalPlan(selection,cascade)))return stale()
   const parents=new Set(),deletes=[],kept=new Map(),ancestors=new Map()
   for(const t of data.boards){
     if(removed.has(t.id)){
       ancestors.set(t.id,t.parentId)
       if(t.parentId&&!removed.has(t.parentId))parents.add(t.parentId)
       deletes.push(sheetKey(t.id),fileKey(t.id),stampKey(t.id))
       if(!forceLocal)deletes.push(partRange(t.id),previewRange(t.id))
     }else{
       const header=brief(t)
       if(plan.detached.has(t.id))header.parentId=null
       kept.set(t.id,header)
     }
   }
   // Stay on the current canvas whenever possible, then prefer a surviving
   // ancestor. With no canvases left the replacement belongs to this commit.
   const pairs=[],updated=new Map()
   let target=stay?kept.get(old.id):kept.get(preferred)
   if(!target){
     let id=old.id
     for(let depth=0;depth<ancestors.size&&ancestors.has(id);depth++)id=ancestors.get(id)
     target=kept.get(id)||kept.values().next().value
   }
   if(!target){
     target=fresh()
     kept.set(target.id,target)
     pairs.push([sheetKey(target.id),target])
   }
   // Only read parents with changed portals and the next active sheet.
   // Work only on copies until the complete storage transaction succeeds.
   for(const id of parents){
     const header=kept.get(id)
     if(!header)continue
     const doc=id===old.id?packSheet(old).doc:await readSheet(header)
     doc.parentId=header.parentId
     unlinkChild(doc,removed)
     updated.set(id,doc)
     Object.assign(header,brief(doc))
     pairs.push([sheetKey(id),doc])
   }
   const board=stay?old:updated.get(target.id)||await readSheet(target)
   if(b!==old||seq!==writeSeq||fileRead||!sameBoardRemoval(plan,boardRemovalPlan(selection,cascade)))return stale()
   const index=indexFor([...kept.values()],board.id)
   pairs.push([catalogKey,index])
   await putBatch(pairs,deletes)
   committed=true
   for(const id of removed){
     cancelArchive(id);prunePreviewKeys(id);foldedBoards.delete(id)
     storeSafePref(photoPrefKey(id),null)
   }
   archiveChain=archiveChain.then(()=>discardFiles(removed)).catch(()=>{})
   if(stay){
     unlinkChild(old,removed)
     for(const stack of [undoStack,redoStack])for(const entry of stack)unlinkChild(entry,removed)
     old.parentId=target.parentId
     data=index;data.boards=data.boards.map(t=>t.id===old.id?old:t)
     latestSheet=updated.get(old.id)||{...latestSheet,parentId:old.parentId}
     const {view,_modified,...body}=latestSheet
     lastContent=JSON.stringify(body)
     lastField=null;selected.clear();active='';changeMode('select');render()
   }else showOpenedSheet(index,board)
   // Refresh archives only for surviving parents whose links changed.
   for(const doc of updated.values())queueArchive(doc)
   return true
 }catch{
   toast(committed?uiText('已删除，请重新打开画布'):uiText('删除失败，原画布已保留'))
   return false
 }finally{switching=false;document.body.removeAttribute('data-opening')}
}
async function activate(target,additions=[],removeId='',extraPairs=[]){
 if(!target||switching)return false
 if(removeId){
   if(removeId!==b.id&&(target!==b||boardHeader(removeId)?.parentId!==b.id||
      b.items.filter(n=>n.type==='board'&&n.childId===removeId).length!==1))return false
   return removeBoardSet([removeId],false,null,target.id)
 }
 if(target.id===b.id)return false
 const old=b
 try{
   prepareSheetChange()
   document.body.setAttribute('data-opening','')
   if(!await flushSave()){toast(uiText('当前画布尚未保存，请先导出备份'));return false}
   if(!queuedEdit)cancelArchive(old.id)
   else flushArchive()
   nameAdditions(additions)
   const list=data.boards.map(brief).concat(additions.map(brief))
   const pairs=extraPairs.slice()
   let board=null
   for(const next of additions){
     const plan=packSheet(next,new Set())
     pairs.push(...plan.pairs,[sheetKey(next.id),plan.doc])
     if(next.id===target.id)board=plan.doc
   }
   if(!board)board=await readSheet(target)
   const index=indexFor(list,board.id)
   pairs.push([catalogKey,index])
   await putBatch(pairs)
   showOpenedSheet(index,board)
   return true
 }catch{
   toast(old===b?uiText('未能打开画布，当前画布已保留'):uiText('画布显示失败，请重新打开'))
   return false
 }finally{switching=false;document.body.removeAttribute('data-opening')}
}
function removeSheet(){return removeBoardSet([b.id])}

function showOpenedSheet(index,board){
   rememberSheetPictures(index)
   clearScene()
   revisit=true
   data=index;setActiveSheet(board)
   undoStack=[];redoStack=[];lastField=null;lastTap={time:0}
   selected.clear();mode='select';source='';panel='';active='';filter='all'
   render();storageState(true,uiText('已自动保存在本机'))
   checkArchive(board.id)
}
