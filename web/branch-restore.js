'use strict'
// Automatic archives are independent files. Explicit recovery follows only
// the portal IDs saved in the requested file. Opening a board never runs this.
async function readArchiveSheet(file,id){
 const bodies=[],segments=[]
 // boardFile writes base64 attachments as literal ASCII JSON strings. Keep
 // their original quoted byte ranges as immutable Blobs instead of creating
 // a new, potentially very large base64 string while recovering the tree.
 if(!forceLocal&&file.size>65536){
   const key=',"data":',prefix=key+'"data:',scan=new TextDecoder('iso-8859-1')
   let cursor=0,keep=0,start=-1,head='',mime=''
   while(cursor<file.size){
     const end=Math.min(cursor+524288,file.size)
     // Single-byte decoding makes string offsets identical to byte offsets.
     const chunk=scan.decode(await file.slice(cursor,end).arrayBuffer())
     let i=0
     while(i<chunk.length){
       if(start<0){
         const at=chunk.indexOf(prefix,i)
         if(at<0){
           // Preserve a possible partial key at the chunk boundary.
           i=end===file.size?chunk.length:Math.max(i,chunk.length-prefix.length+1)
           break
         }
         start=cursor+at+key.length // opening quote of the JSON value
         head=mime=''
         i=at+key.length+1
       }
       const close=chunk.indexOf('"',i)
       let piece=chunk.slice(i,close<0?chunk.length:close)
       if(!mime){
         const comma=piece.indexOf(',')
         head+=comma<0?piece:piece.slice(0,comma+1)
         if(head.length>256)throw Error(uiText('附件格式错误'))
         if(comma>=0){
           if(!/^data:[\w.+/-]*;base64,$/i.test(head))throw Error(uiText('附件格式错误'))
           mime=head
         }
         piece=comma<0?'':piece.slice(comma+1)
       }
       if(!/^[\w+/=]*$/.test(piece))throw Error(uiText('附件格式错误'))
       if(close<0){i=chunk.length;break}
       const stop=cursor+close+1
       if(!mime)throw Error(uiText('附件格式错误'))
       const token=mime+'AA'+bodies.length
       segments.push(file.slice(keep,start),JSON.stringify(token))
       bodies.push({token,blob:file.slice(start,stop,'application/json')})
       i=close+1;keep=stop;start=-1
     }
     cursor+=i
   }
   if(start>=0)throw Error(uiText('附件不完整'))
   if(bodies.length){segments.push(file.slice(keep));file=new Blob(segments)}
 }
 const raw=JSON.parse(await file.text()),source=raw?.boards?.[0]
 if(raw?.boards?.length!==1||source?.id!==id)throw Error(uiText('画布存档不匹配'))
 const [copy]=imported(raw),pairs=[]
 let index=0
 for(const [i,n] of copy.items.entries()){
   // imported() normally resolves links inside a single combined export.
   // Here each original link is resolved by the traversal below.
   if(n.type==='board')n.childId=source.items[i].childId||''
   if(n.type!=='image'&&n.type!=='file')continue
   const pixels=source.items[i]._pixelCount
   if(n.type==='image'&&Number.isSafeInteger(pixels)&&pixels>0)n._pixelCount=pixels
   if(!bodies.length)continue
   const entry=bodies[index++]
   if(entry?.token!==n.data)throw Error(uiText('附件索引不匹配'))
   n.data=''
   n._lazy={key:uid(),field:'data',length:entry.blob.size-2}
   pairs.push([bodyKey(copy.id,n._lazy.key),entry.blob])
 }
 if(index!==bodies.length)throw Error(uiText('附件数量不匹配'))
 return {copy,pairs,parentId:source.parentId}
}
async function restoredChild(id,parentId,header){
 // A child might never have had its own backup (e.g. automatic files
 // disabled). Its current sheet and immutable bodies are an independent
 // fallback. No file names or titles are used to guess relationships.
 try{
   const file=await storedFile(id)
   if(file?.size){
     const saved=await readArchiveSheet(file,id)
     if(saved.parentId===parentId)return saved
   }
 }catch{}
 // Older local archives can still refer to subsequently detached children.
 // A matching archive is safe to copy. Never use a different live branch.
 if(header?.parentId!==parentId)throw Error(uiText('找不到匹配的子画布'))
 const copy=cloneBoard(await readSheet(header)),pairs=[]
 const keys=new Set(copy.items.filter(n=>n._lazy).map(n=>n._lazy.key))
 const values=await handlesFor(id,keys)
 for(const key of keys){
   const blob=values.get(key)
   if(!(blob instanceof Blob))throw Error(uiText('缺少附件'))
   pairs.push([bodyKey(copy.id,key),blob])
 }
 return {copy,pairs,live:true}
}
async function restoreBoardArchive(file,owner=b){
 if(owner!==b||switching||!await flushSave()||owner!==b)return false
 const root=await readArchiveSheet(file,owner.id)
 const queue=[{id:owner.id,copy:root.copy}],seen=new Set([owner.id])
 const directory=new Map(data.boards.map(t=>[t.id,t]))
 const sheets=[root.copy],blobs=root.pairs
 let missed=0,live=0
 root.copy.title+=` ${uiText('· 恢复')}`
 for(const parent of queue){
   for(const portal of parent.copy.items){
     if(portal.type!=='board')continue
     const id=portal.childId,header=directory.get(id)
     portal.childId=''
     if(typeof id!=='string'||!id||seen.has(id)){missed++;continue}
     if(b!==owner||switching)return false
     seen.add(id)
     let child
     try{child=await restoredChild(id,parent.id,header)}
     catch{missed++;continue}
     if(child.live)live++
     child.copy.parentId=parent.copy.id
     portal.childId=child.copy.id
     portal.title=child.copy.title
     queue.push({id,copy:child.copy})
     sheets.push(child.copy)
     for(const pair of child.pairs)blobs.push(pair)
   }
 }
 if(owner!==b||switching)return false
 if(!await activate(root.copy,sheets,'',blobs))return false
 if(missed)toast(uiText('已恢复可用内容，')+missed+` ${uiText('个子画布无法关联，原画布已保留')}`)
 else if(live)toast(`${uiText('已恢复画布，其中')} `+live+` ${uiText('个子画布使用本机现有内容')}`)
 else if(sheets.length>1)toast(`${uiText('已恢复画布和')} `+(sheets.length-1)+` ${uiText('个子画布')}`)
 return true
}
