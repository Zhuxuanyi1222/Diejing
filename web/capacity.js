'use strict'
// Capacity is a limit on additions. Never trim a sheet on read, edit, or restore.
// A portal counts once. Its child sheet has a separate allowance.
const countedCard=n=>n.type!=='group'&&n.type!=='pen'
function countCards(board){
 let count=0
 for(const n of board.items)if(countedCard(n))count++
 return count
}
function capValue(raw){
 return Math.round(val(raw,1,10000,150))
}
function canFitCards(board,extra=1){
 if(extra<=0)return true
 const used=countCards(board),limit=capValue(prefs().cardCapacity)
 if(used+extra<=limit)return true
 toast('「'+Array.from(board.title||uiText('画布')).slice(0,18).join('')+`${uiText('」上限')} `+limit+` ${uiText('张，还可添加')} `+Math.max(0,limit-used)+` ${uiText('张。可在设置 → 画布调整。')}`)
 return false
}
function capLabel(){
 const limit=capValue(prefs().cardCapacity),used=countCards(b)
 return `${uiText('当前画布')} `+used+' / '+limit+` ${uiText('张。')}`+(used>limit?`${uiText('已超出')} `+(used-limit)+` ${uiText('张，原有内容已保留。')}`:used===limit?uiText('已达上限，可移出卡片或调高上限。'):`${uiText('还可添加')} `+(limit-used)+` ${uiText('张。')}`)
}
// Imported originals are stored one by one. Only immutable references enter
// the undo snapshot. If a batch is interrupted, tidyParts reclaims orphaned
// data on the next open. The board itself is committed as a single edit.
async function stageImportedImage(n,owner){
 if(!n.data||forceLocal)return
 const hit=splitPart(n)
 if(!hit)return
 if(owner!==b||switching)throw Error(uiText('画布已切换'))
 await putBatch([[bodyKey(owner.id,hit.ref.key),hit.blob]])
 if(owner!==b)throw Error(uiText('画布已切换'))
 written.add(hit.ref.key)
 n._lazy=hit.ref;n.data=''
 payloadCache.delete(n)
}

// The safety policy belongs to a single active sheet. It only gates automatic
// reads, never export, migration, moving a card or explicitly opening one image.
let photoGuard=null,bootTimer=0
const photoPrefKey=id=>'diejing.images.paused.'+id
const photoPendingKey='diejing.opening.photos'
function safePref(k){try{return localStorage.getItem(k)}catch{return null}}
function storeSafePref(k,v){
 try{if(v==null)localStorage.removeItem(k);else localStorage.setItem(k,v)}catch{}
}
// Storage order, never draw order or viewport visibility, determines the first
// twenty. Moving an image into a module on this sheet does not buy a new slot.
const photoLimit=20
function photoPinned(n){
 return !!(photoGuard?.id===b.id&&(photoGuard.allIds.has(n.id)||photoGuard.hosts.has(n.id)))
}
function photoQueued(n){
 return !!(n.type==='image'&&photoGuard?.batch?.remaining.has(n.id))
}
function resetPhotoBatch(){
 const g=photoGuard
 if(!g)return
 g.batch?.resume?.()
 g.batch=null;g.result='';g.allIds.clear();g.hosts.clear()
}
function overflowPhoto(n){
 return n?.type==='image'&&photoGuard?.id===b.id&&photoGuard.blocked.has(n.id)
}
function imageHeld(n){
 const g=photoGuard
 return n?.type==='image'&&g?.id===b.id&&(g.blocked.has(n.id)||g.hold&&!g.allow.has(n.id))
}
function resumable(n){return imageHeld(n)&&!overflowPhoto(n)}
function markLoading(){
 const id=b.id
 clearTimeout(bootTimer);storeSafePref(photoPendingKey,id)
 bootTimer=setTimeout(()=>{
   if(safePref(photoPendingKey)===id)storeSafePref(photoPendingKey,null)
 },6500)
}
window.addEventListener('pagehide',()=>{
 if(photoGuard&&safePref(photoPendingKey)===photoGuard.id)storeSafePref(photoPendingKey,null)
})
function enterPhotoGuard(board,cold=false){
 const pending=safePref(photoPendingKey)
 if(pending&&cold)storeSafePref(photoPrefKey(pending),'1')
 clearTimeout(bootTimer)
 storeSafePref(photoPendingKey,null)
 photoGuard={id:board.id,hold:false,blocked:new Set(),allow:new Set(),total:0,left:0,initialized:false,risk:false,allIds:new Set(),hosts:new Set(),batch:null,result:''}
 const hasPhotos=board.items.some(n=>n.type==='image')
 if(hasPhotos&&safePref(photoPrefKey(board.id))==='1'){
   photoGuard.hold=true
   storeSafePref(photoPrefKey(board.id),'1')
 }
}
function syncPhotoGuard(){
 const g=photoGuard
 if(!g||g.id!==b.id)return
 const prior=g.blocked,blocked=new Set(),eligible=new Set()
 const limited=prefs().imagePlaceholders
 let bytes=0,pixels=0,order=0
 g.hosts.clear()
 for(const n of b.items)if(n.type==='image'){
   order++
   const pinned=g.allIds.has(n.id)
   if(limited&&order>photoLimit&&!pinned){blocked.add(n.id);continue}
   if(pinned&&n.box)g.hosts.add(n.box)
   eligible.add(n.id)
   bytes+=n._lazy?.length||n.data?.length||0
   pixels+=Number(n._pixelCount)||0
 }
 for(const id of g.allIds)if(!eligible.has(id))g.allIds.delete(id)
 if(g.total!==order||g.allIds.size!==order)g.result=''
 g.blocked=blocked
 for(const id of g.allow)if(!eligible.has(id))g.allow.delete(id)
 const total=eligible.size+blocked.size
 // A manual or recovery pause is independent of the optional count limit.
 g.risk=bytes>=16*1024*1024||pixels>=32000000
 if(!g.initialized&&total&&!g.hold)markLoading()
 g.initialized=true;g.total=total
 g.left=g.hold?eligible.size-g.allow.size:0
 if(!g.left&&g.hold){
   g.hold=false;g.allow.clear();storeSafePref(photoPrefKey(g.id),null)
 }
 for(const [key,job] of requests)if(imageHeld(job.n)||photoQueued(job.n))requests.delete(key)
 if(g.hold||blocked.size||prior.size){
   for(const pic of cards.querySelectorAll('img[data-box-photo]')){
     const id=pic.dataset.boxPhoto
     if(!eligible.has(id)||g.hold&&!g.allow.has(id)){
       if(boxObserver)boxObserver.unobserve(pic)
       pic.onload=pic.onerror=null;pic._source=null;pic.removeAttribute('src')
       const host=pic.closest('.card')
       if(host){host._dirty=true;host._last=null}
     }
   }
 }
 refreshPhotoStatus(g)
}
function photoSummary(g){
 if(!g?.total)return uiText('当前画布暂无图片。')
 if(g.batch&&outlinesOnly())return `${uiText('已暂停载入，放大到')} ${CARD_CONTENT_LABEL} ${uiText('后继续。')}`
 if(g.batch)return `${uiText('正在载入')} `+g.batch.done+' / '+g.batch.total+` ${uiText('张图片')}`
 const state=[`${uiText('当前画布共')} `+g.total+` ${uiText('张图片')}`]
 if(g.left)state.push(g.left+` ${uiText('张已暂停')}`)
 if(g.blocked.size)state.push(g.blocked.size+` ${uiText('张占位')}`)
 return g.result||state.join('，')+'。'
}
function refreshPhotoStatus(g){
 const chip=$('#photoStatus'),status=$('#photoProgress')
 if(chip){
   const pending=g.left+g.blocked.size
   setUiHidden(chip,!pending&&!g.batch)
   const text=g.batch&&outlinesOnly()?`${uiText('放大到')} ${CARD_CONTENT_LABEL} ${uiText('继续载入')}`:g.batch?`${uiText('载入中')} `+g.batch.done+' / '+g.batch.total:g.left?`${uiText('已暂停')} `+g.left+` ${uiText('张图片')}`:g.blocked.size+` ${uiText('张图片占位')}`
   if(chip.lastElementChild.textContent!==text)chip.lastElementChild.textContent=text
   chip.setAttribute('aria-label',text+uiText('，查看图片加载设置'))
 }
 if(status)status.textContent=photoSummary(g)
}
function pausedPicture(n,kind='pic'){
 const h=Math.max(48,(n._frame?.h||200)-16-(prefs().imageNames?52:0))
 const style=kind==='pic'&&!n.size?'style="height:'+Math.min(h,6000)+'px"':''
 if(overflowPhoto(n)){
   const hint=uiText('仅显示本画布的前 20 张图片，原图已保留')
   if(kind==='boxThumb')return '<span class="boxThumb holdThumb overflowPhoto" aria-label="'+hint+'">'+ic('image',16)+'</span>'
   return '<div class="photoHold overflowPhoto '+kind+'" '+style+' title="'+hint+'">'+ic('image',22)+`<span>${uiText('图片占位')}</span></div>`
 }
 if(kind==='boxThumb')return `<span class="boxThumb holdThumb" aria-label="${uiText('图片已暂停')}">`+ic('image',16)+'</span>'
 return `<div class="photoHold ${kind}" ${style}>${ic('image',22)}<button type="button" data-a="showOriginal" data-id="${esc(n.id)}" title="${uiText('载入这张图片的原图')}">${uiText('载入原图')}</button></div>`
}
function photoSettings(toggle){
 const g=photoGuard
 const button=(key,name,disabled=false)=>`<button type="button" class="settingAction" data-a="${key}" ${disabled?'disabled':''}>${name}</button>`
 const tip=prefs().imagePlaceholders?uiText('按导入顺序显示前 20 张，其余显示占位框。启动时载入全部图片或手动一键载入会临时跳过此限制。'):uiText('按需显示原图，不限制显示张数。开启后，第 21 张起显示占位框。')
 return `<div class="photoControls"><h3>${uiText('图片加载')}</h3>
 ${toggle('loadPhotosOnStartup',uiText('启动时载入所有图片'),prefs().loadPhotosOnStartup)}
 <p class="tiny spatialHelp">${uiText('下次启动时，自动载入当前画布的所有图片，包括视野外和收纳中的图片。关闭后按需载入。缩放低于')} ${CARD_CONTENT_LABEL} ${uiText('时暂停载入。')}</p>
 ${toggle('imagePlaceholders',uiText('图像占位'),prefs().imagePlaceholders)}
 <p class="tiny spatialHelp">${tip}</p>
 <p id="photoProgress" class="tiny" role="status">${photoSummary(g)}</p>
 <div class="settingsGrid">
 ${button('loadAllPhotos',g?.batch?uiText('正在载入…'):uiText('一键载入所有图片'),!g?.total||!!g.batch)}
 ${g&&g.total>g.left+g.blocked.size?button('pausePhotos',uiText('暂停全部图片')):''}
 ${g?.left?button('morePhotos',`${uiText('载入')} `+Math.min(6,g.left)+` ${uiText('张原图')}`):''}
 ${g?.left?button('exportOne',uiText('导出画布备份')):''}</div>
 ${g?.total?`<p class="tiny">${uiText('一键载入会临时取消本画布的图片占位和暂停状态。')}</p>`:''}</div>`
}
function capacitySettings(toggle){
 return `<label class="stepBlock"><span>${uiText('每张画布卡片上限')}</span><span class="stepField"><input id="cardCapacity" type="number" inputmode="numeric" min="1" max="10000" step="1" aria-label="${uiText('每张画布卡片上限')}" value="${prefs().cardCapacity}">${uiText('张')}</span></label>
 <p class="tiny" id="capacityStatus" role="status">${capLabel()}</p>
 <p class="tiny">${uiText('每张画布独立计数，默认 150 张。图片、收纳内容和 Board 计入上限，分组框和批注不计。')}</p>${photoSettings(toggle)}`
}
// Claim the originals before the initial render, so the ordinary viewport
// queue cannot start a second load. A recovery or manual pause takes priority.
function preparePhotoBatch(g,startup=false){
 if(g.batch||startup&&g.hold)return
 const list=b.items.filter(n=>n.type==='image')
 if(!list.length)return
 g.hold=false;g.allow.clear();g.result=''
 storeSafePref(photoPrefKey(g.id),null)
 g.allIds=new Set(list.map(n=>n.id))
 return g.batch={startup,list,remaining:new Set(g.allIds),total:list.length,done:0,failed:0,skipped:0}
}
function loadAllPhotos(g){
 const batch=preparePhotoBatch(g)
 if(!batch)return
 markLoading()
 renderCards()
 if(panel==='preferences')renderPanel(true)
 return runPhotoBatch(g,batch)
}
async function runPhotoBatch(g,batch){
 const owner=b,{list}=batch
 const distance=n=>{
   const p=positions.get(n.box||n.id)
   return p&&cameraNow?Math.hypot(p.x-cameraNow.cx,p.y-cameraNow.cy):Infinity
 }
 list.sort((a,c)=>distance(a)-distance(c))
 const current=()=>photoGuard===g&&g.batch===batch&&owner===b
 const frame=()=>new Promise(resolve=>requestAnimationFrame(resolve))
 // Keep an explicit batch pending without a polling loop while zoomed out.
 const waitForZoom=()=>new Promise(resolve=>{
   batch.resume=()=>{batch.resume=null;resolve()}
   refreshPhotoStatus(g)
 })
 let last=performance.now()
 try{
   for(const item of list){
     // Give input, the overview and board navigation priority over decoding.
     while(current()&&(outlinesOnly()||atlas||switching||flight||gesture?.moved||flatContact(gesture)||zoomBurst||sphereMoving||panelPriority())){
       if(outlinesOnly())await waitForZoom()
       else await frame()
     }
     if(!current())return
     const id=item.id
     let n=currentScene().index.get(id)
     try{
       if(n?.type!=='image'||imageHeld(n)){batch.skipped++;continue}
       const ok=await materialize(n,owner)
       while(current()&&(outlinesOnly()||panelPriority())){
         if(outlinesOnly())await waitForZoom()
         else await frame()
       }
       if(!current()){
         if(owner===b&&imageHeld(n))releaseSavedPhoto(n)
         return
       }
       if(currentScene().index.get(id)!==n){batch.skipped++;continue}
       if(!ok||!n.data)throw Error(uiText('无法读取图片'))
       batch.remaining.delete(id)
       const el=elements.get(n.box||id)
       if(!n.box&&el&&!el.hidden&&positions.has(id)&&!atlas){
         el._readError=false
         const p=positions.get(id)
         detailFor(n,el,p.surface||p,cameraNow,new Map())
       }
       let pic=n.box?el?.querySelector('img[data-box-photo="'+CSS.escape(id)+'"]'):el?.querySelector('img.pic')
       if(pic&&!atlas){
         showPhoto(pic,n,el)
         if(!pic.complete||!pic.naturalWidth)await pic.decode()
       }else{
         // Folded modules have no image node. Validate their data without
         // changing the user's fold state or manufacturing a thumbnail.
         pic=new Image()
         pic.src=n.data
         await pic.decode()
       }
     }catch{
       if(!current()){
         if(owner===b&&imageHeld(n))releaseSavedPhoto(n)
         return
       }
       if(currentScene().index.get(id)!==n)batch.skipped++
       else{
         batch.failed++
         const el=elements.get(id)
         if(el&&n?._lazy)el._readError=true
       }
     }finally{
       batch.remaining.delete(id);batch.done++
     }
     if(!current())return
     if(performance.now()-last>8||batch.done%6===0){
       refreshPhotoStatus(g)
       await frame()
       last=performance.now()
     }
   }
 }finally{
   if(current()){
     g.batch=null
     const count=batch.done-batch.failed-batch.skipped
     g.result=batch.failed?`${uiText('已载入')} `+count+` ${uiText('张，')}`+batch.failed+` ${uiText('张载入失败，可重试。')}`:`${uiText('已载入')} `+count+` ${uiText('张图片。')}`
     if(!atlas&&!switching)requestLayout()
     refreshPhotoStatus(g)
     // A late batch completion must not replace a focused settings page.
     if(panel==='preferences'){
       const button=drawer.querySelector('[data-a=loadAllPhotos]')
       if(button){button.disabled=!g.total;button.textContent=uiText('一键载入所有图片')}
     }else if(!switching&&(!batch.startup||batch.failed))toast(g.result)
   }
 }
}
function releaseSavedPhoto(n){
 const hit=payloadCache.get(n)
 if(hit&&hit.value===n.data&&written.has(hit.ref.key)){
   n._lazy=hit.ref;n.data='';payloadCache.delete(n)
 }
}
function updatePictureAccess(act,id){
 const g=photoGuard
 if(!g||g.id!==b.id)return
 if(act==='loadAllPhotos')return loadAllPhotos(g)
 if(act==='pausePhotos'){
   resetPhotoBatch()
   g.hold=true;g.allow.clear()
   storeSafePref(photoPrefKey(b.id),'1')
   for(const n of b.items)if(n.type==='image')releaseSavedPhoto(n)
   retainedPayloads.clear();payloadBytes=0
 }else{
   const candidates=act==='showOriginal'?[here(id)].filter(resumable):b.items.filter(resumable)
   if(!candidates.length)return
   if(act!=='showOriginal'){
     // Visible parents and the nearest card centres go first.
     const score=n=>{
       const p=positions.get(n.box||n.id)
       return p?Math.hypot(p.x-cameraNow.cx,p.y-cameraNow.cy):Infinity
     }
     candidates.sort((a,c)=>score(a)-score(c))
   }
   for(const n of candidates.slice(0,6))g.allow.add(n.id)
   markLoading()
 }
 renderCards()
 if(panel==='preferences')renderPanel(true)
}
function handleProtection(act,d){
 if(act==='photoSettings'){
   settingPage='canvas';openPanel('preferences')
   return true
 }
 if(!['loadAllPhotos','pausePhotos','showOriginal','morePhotos'].includes(act))return false
 updatePictureAccess(act,d.id)
 return true
}

