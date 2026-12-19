'use strict'
// Only header records are needed for paths, child counts and navigation.
const pendingBranches=new Map()
const boardHeader=id=>id&&data?.boards?.find(t=>t.id===id)
function pathTo(t){
 const entries=[],seen=new Set()
 while(t&&!seen.has(t.id)){entries.push(t);seen.add(t.id);t=boardHeader(t.parentId)}
 return entries.reverse()
}
function branchList(top){
 const byParent=new Map(),seen=new Set(),list=[top]
 for(const header of data.boards){
   if(!byParent.has(header.parentId))byParent.set(header.parentId,[])
   byParent.get(header.parentId).push(header)
 }
 for(const t of list){
   if(seen.has(t.id))continue
   seen.add(t.id)
   for(const sub of byParent.get(t.id)||[])if(!seen.has(sub.id))list.push(sub)
 }
 return list
}
function pathLabel(){
 const chain=pathTo(b),parent=chain.at(-2)
 const up=$('#upBoard')
 if(up.hidden===!!parent)up.hidden=!parent
 up.closest('.documentPill').classList.toggle('nested',!!parent)
 if(parent&&up._parentTitle!==parent.title){
   up._parentTitle=parent.title
   up.title=up.ariaLabel=`${uiText('返回上一级 ·')} `+parent.title
   up.innerHTML=ic('upBoard',17)+'<span>'+esc(parent.title)+'</span>'
 }
 const label=chain.map(t=>t.title).join(' / '),btn=$('#boardname')
 if(btn.title!==label)btn.title=label
}
// The directory reads only titles, parent IDs and counts from the catalog.
// Keep expansion local to this session and never edit stored parent links.
const foldedBoards=new Set()
function directoryRows(headers){
 const byId=new Map(),roots=[],seen=new Set(),ordered=[]
 const nodes=headers.filter(Boolean).map(t=>({t,children:[],parent:null,level:0}))
 for(const node of nodes){
   const key=node.t.id
   if(typeof key==='string'&&key)byId.set(key,byId.has(key)?null:node)
 }
 for(const node of nodes){
   const parent=byId.get(node.t.parentId)
   node.unique=byId.get(node.t.id)===node
   if(parent&&parent!==node)parent.children.push(node)
   else roots.push(node)
 }
 // Iterative traversal also recovers disconnected cycles as separate trees.
 // Only keep child links actually traversed, never a back-edge to an ancestor.
 function walk(root){
   const stack=[[root,null]]
   while(stack.length){
     const [node,parent]=stack.pop()
     if(seen.has(node))continue
     seen.add(node);ordered.push(node)
     node.parent=parent
     if(parent){node.level=parent.level+1;parent.branch=true}
     for(let i=node.children.length-1;i>=0;i--)stack.push([node.children[i],node])
   }
 }
 for(const n of roots)walk(n)
 for(const n of nodes)if(!seen.has(n))walk(n)
 return ordered
}
function directoryMenu(el){
 const rows=directoryRows(data.boards)
 const current=rows.find(n=>n.t===b)||rows.find(n=>n.unique&&n.t.id===b.id)
 for(let n=current?.parent;n;n=n.parent)foldedBoards.delete(n.t.id)
 const entries=rows.map((node,i)=>{
   const {t,level,branch,unique}=node,title=esc(t.title||uiText('未命名画布'))
   const total=Math.max(0,Number(t.items?.length??t.count)||0)
   const fold=branch?`<button class="dirFold" data-fold="${i}" type="button">${ic('right',15)}</button>`:'<i class="dirSpace"></i>'
   const label=title+'，'+total+` ${uiText('项')}`+(level?`${uiText('，第')} `+(level+1)+` ${uiText('层子画布')}`:'')
   const attrs=unique?`data-board="${esc(t.id)}" aria-label="${label}" title="${title}"`:`disabled aria-label="${label}${uiText('，标识异常')}"`
   const link=item('switchBoard',level?'board':'plane',`<span class="ellipsis">${title}</span><small>${total}</small>${node===current?ic('check',15):''}`,attrs+(node===current?' aria-current="page"':''),node===current?'active':'')
   return `<li aria-level="${level+1}" data-depth="${level}" style="--depth:${level}">${fold}${link}</li>`
 }).join('')
 const nested=rows.filter(n=>n.parent).length
 menuAt(el,`<div class="dirHead"><strong>${uiText('画布目录')}</strong><span>${rows.length} ${uiText('个画布 ·')} ${nested} ${uiText('个子画布')}</span>${item('manageBoards','tune',uiText('画布管理'))}</div>
   <ul class="dirList" aria-label="${uiText('画布目录')}">${entries}</ul>
   <div class="dirCreate">${item('board','board',uiText('新建 Board'))}${item('newboard','plus',uiText('新建独立画布'))}</div>
   <div class="dirActions">${item('rename','pen',uiText('重命名当前画布'))}${item('dupboard','copy',uiText('复制当前画布'))}${item('delboard','trash',uiText('删除当前画布'),'','danger')}</div>`)
 menu.classList.add('directory')
 const list=menu.querySelector('.dirList')
 for(const [i,node] of rows.entries()){
   node.li=list.children[i]
   node.button=node.li.querySelector('[data-a=switchBoard]')
   node.toggle=node.li.querySelector('.dirFold')
 }
 function sync(){
   for(const n of rows){
     const p=n.parent
     n.li.hidden=!!p&&(p.li.hidden||foldedBoards.has(p.t.id))
     if(!n.toggle)continue
     const closed=foldedBoards.has(n.t.id)
     n.toggle.setAttribute('aria-expanded',String(!closed))
     n.toggle.title=n.toggle.ariaLabel=(closed?uiText('展开'):uiText('收起'))+'「'+n.t.title+uiText('」的子画布')
   }
 }
 function toggle(n){
   if(!foldedBoards.delete(n.t.id))foldedBoards.add(n.t.id)
   sync()
 }
 list.addEventListener('click',e=>{
   const btn=e.target.closest('.dirFold')
   if(btn){e.stopPropagation();toggle(rows[+btn.dataset.fold])}
 })
 list.addEventListener('keydown',e=>{
   if(e.altKey||e.ctrlKey||e.metaKey)return
   e.stopPropagation()
   if(e.key==='Escape'){menu.hidden=true;clickedMenu='';el.focus();return}
   if(!['ArrowDown','ArrowUp','ArrowLeft','ArrowRight','Home','End'].includes(e.key))return
   e.preventDefault()
   const visible=rows.filter(n=>!n.li.hidden&&n.unique)
   const i=visible.findIndex(n=>n.li.contains(e.target)),n=visible[i]
   if(!n)return
   if(e.key==='ArrowLeft'||e.key==='ArrowRight'){
     const left=e.key==='ArrowLeft'
     if(n.branch&&left!==foldedBoards.has(n.t.id))toggle(n)
     else if(left)n.parent?.button.focus()
     else if(n.branch)visible[i+1]?.button.focus()
     return
   }
   const index=e.key==='Home'?0:e.key==='End'?visible.length-1:i+(e.key==='ArrowUp'?-1:1)
   visible[index]?.button.focus()
 })
 sync()
 const top=clamp(el.getBoundingClientRect().bottom+9,10,Math.max(10,innerHeight-225))
 menu.style.top=top+'px'
 menu.style.setProperty('--menuRoom',Math.max(1,innerHeight-top-10)+'px')
 menu.style.left=clamp(el.getBoundingClientRect().left,10,Math.max(10,innerWidth-menu.offsetWidth-10))+'px'
 menu.scrollTop=0
 current?.li.scrollIntoView({block:'nearest'})
 if(document.activeElement===el)current?.button.focus({preventScroll:true})
}
function boardFace(n){
 const sub=boardHeader(n.childId)
 const total=sub?.count||0
 return `<div class="boardPortal">
   <span class="boardGlyph">${ic('board',29)}</span>
   <div><strong class="write boardTitle" data-write="title" data-hint="${uiText('未命名画布')}" title="${uiText('选择后再点名称编辑')}">${esc(sub?.title||n.title||uiText('未命名画布'))}</strong>
   <small>Board<span>·</span>${sub?total+` ${uiText('项')}`:uiText('未关联')}</small></div>
   <button type="button" class="iconbtn" data-a="openBoard" data-id="${n.id}" aria-label="${uiText('进入子画布')}" title="${uiText('进入子画布')}">${ic('goBoard',18)}</button></div>`+grip
}
function registerBranch(t){
 pendingBranches.set(t.id,t)
 data.boards.push(brief(t))
}
// Titles are edited at the portal. The lightweight directory supplies the
// canonical title even when the linked sheet has never been loaded.
const boardTitle=value=>Array.from(String(value||'').replace(/[\r\n]+/g,' ').trim()).slice(0,120).join('')||uiText('未命名画布')
function updateChildName(n,finished=false,rename=false){
 if(n.type!=='board')return
 const title=rename?titlePool(b,n.id,b.id,n.childId)(n.title,true):boardTitle(n.title),child=boardHeader(n.childId)
 if(child&&child.parentId===b.id)child.title=title
 if(finished)n.title=title
}
function titleFromDirectory(owner){
 const directory=new Map(data.boards.map(t=>[t.id,t.title]))
 for(const n of owner.items)if(n.type==='board'&&directory.has(n.childId))n.title=directory.get(n.childId)
}
function editBoardTitle(n){
 if(!n||n.type!=='board')return
 n.title=boardHeader(n.childId)?.title||n.title
 editHere(n,'title')
 if(editor?.n===n){
   const r=document.createRange(),sel=getSelection()
   r.selectNodeContents(editor.el);sel.removeAllRanges();sel.addRange(r)
   editor.el.ariaLabel=uiText('Board 名称')
 }
}
function createBoardAt(loc){
 if(!canFitCards(b,1))return
 endTyping();dismissContext()
 const child={...fresh(),parentId:b.id}
 nameNewSheet(child)
 registerBranch(child)
 add('board',loc,{title:child.title,childId:child.id})
 editBoardTitle(here([...selected][0]))
}
function renameHeader(){
 endTyping();dismissContext()
 if($('#editBoardName'))return
 const owner=b,button=$('header .doc'),field=document.createElement('input')
 field.id='editBoardName';field.maxLength=120;field.value=b.title
 field.setAttribute('aria-label',uiText('画布名称'));field.enterKeyHint='done';field.spellcheck=false
 const width=button.getBoundingClientRect().width
 field.style.width=Math.max(86,Math.min(228,width+28))+'px'
 button.hidden=true;button.after(field)
 function done(cancel=false){
   if(!field.isConnected)return
   field.onblur=null;field.remove();button.hidden=false
   const title=boardTitle(field.value)
   if(!cancel&&owner===b&&title!==b.title){remember();b.title=titlePool(null,'',b.parentId,b.id)(title,true);setBoardName();save()}
 }
 field.onkeydown=e=>{
   e.stopPropagation()
   if(e.isComposing||e.keyCode===229)return
   if(e.key==='Enter'||e.key==='Escape'){e.preventDefault();done(e.key==='Escape')}
 }
 field.onblur=()=>done();field.focus({preventScroll:true});field.select()
}
async function newIndependentSheet(){
 const sheet=fresh()
 nameNewSheet(sheet)
 if(await activate(sheet,[sheet])&&b.id===sheet.id)renameHeader()
}
function openBoardCard(n){
 if(!n||n.type!=='board')return
 const next=boardHeader(n.childId)
 if(next&&next.parentId===b.id)return activate(next)
 // Never replace a saved link with a blank child on a failed lookup.
 if(next&&!next.parentId&&!pathTo(b).some(t=>t.id===next.id)){
   syncChildren()
   if(next.parentId===b.id)return save().then(ok=>ok&&activate(next))
 }
 if(next){toast(uiText('这张子画布的上级已改变，请从左上角画布目录打开'));return}
 const owner=b
 confirmAction(uiText('未找到关联的子画布'),uiText('原链接会保留。可以先从画布目录或完整备份找回原内容。确定要把此入口改为新的空白 Board 吗？'),()=>{
   if(b!==owner||here(n.id)!==n)return
   const child={...fresh(boardTitle(n.title)),parentId:b.id}
   child.title=titlePool(b,n.id)(child.title,true)
   remember();registerBranch(child)
   n.title=child.title;n.childId=child.id;renderCards();save()
   setTimeout(()=>{if(b===owner&&here(n.id)===n)editBoardTitle(n)},0)
 },uiText('新建空白 Board'))
}

function goParent(){
 const parent=boardHeader(b.parentId)
 if(parent)activate(parent)
 return !!parent
}
// A card is the single parent link. Undo/redo can reattach a detached
// child. Only the explicitly confirmed permanent action destroys saved content.
function syncChildren(){
 const links=new Map()
 for(const n of b.items)if(n.type==='board'&&n.childId)links.set(n.childId,n)
 for(const t of data.boards){
   if(t.parentId===b.id&&!links.has(t.id)){t.parentId=null;nameNewSheet(t)}
   else if(links.has(t.id)&&!t.parentId&&t.id!==b.id&&!pathTo(b).some(a=>a.id===t.id)){t.parentId=b.id;t.title=links.get(t.id).title||t.title}
 }
}
function unlinkChild(parent,id){
 const idsToRemove=id instanceof Set?id:new Set([id])
 const links=parent.items.filter(n=>n.type==='board'&&idsToRemove.has(n.childId))
 if(!links.length)return
 const ids=new Map(links.map(n=>[n.id,n.title||'Board']))
 parent.items=parent.items.filter(n=>!ids.has(n.id))
 parent.edges=parent.edges.filter(e=>!ids.has(e.a)&&!ids.has(e.b))
 if(parent.marks)parent.marks=parent.marks.filter(m=>!ids.has(m.owner))
 for(const n of parent.items){
   if(ids.has(n.inkOwner)){delete n.inkOwner;delete n.inkOffset}
   if(ids.has(n.lastInkOwner))delete n.lastInkOwner
   if(ids.has(n.parent))n.parent=null
   if(ids.has(n.box))n.box=null
   // A packed sheet shares row values with the running editor. Copy only
   // changed references so a failed transaction leaves the live board intact.
   if(n.rows?.some(r=>ids.has(r.ref)||ids.has(r.cardId)))n.rows=n.rows.map(r=>{
     const row={...r}
     if(ids.has(row.cardId))delete row.cardId
     if(ids.has(row.ref))Object.assign(row,{label:ids.get(row.ref),kind:'check',done:false,ref:''})
     return row
   })
 }
 parent._modified=Date.now()
}
// Explicit copy operations are the only time descendants are read together.
// Blob attachments are passed through as handles; no decoding is required.
async function cloneBranch(top,parentId=null){
 const source=branchList(top),ids=new Map(),copies=[],blobs=[]
 for(const header of source){
   const doc=header===b?packSheet(b).doc:await readSheet(header)
   const copy=cloneBoard(doc)
   ids.set(header.id,copy.id)
   const keys=new Set(copy.items.filter(n=>n._lazy).map(n=>n._lazy.key))
   if(keys.size)for(const [key,value] of await handlesFor(header.id,keys)){
     if(!(value instanceof Blob))throw Error(uiText('附件缺失'))
     blobs.push([bodyKey(copy.id,key),value])
   }
   copies.push(copy)
 }
 for(const [i,copy] of copies.entries()){
   copy.parentId=i===0?parentId:ids.get(source[i].parentId)||null
   for(const n of copy.items)if(n.type==='board')n.childId=ids.get(n.childId)||''
 }
 if(!parentId)nameNewSheet(copies[0])
 return {copies,blobs}
}
async function clonePortals(list){
 if(!canFitCards(b,list.filter(countedCard).length))return
 const id=b.id,updates=[]
 try{
   if(!await flushSave())return
   for(const n of list)if(n.type==='board'&&boardHeader(n.childId)){
     const group=await cloneBranch(boardHeader(n.childId),id)
     updates.push([n.id,group])
   }
   if(id!==b.id||list.some(n=>here(n.id)!==n))return
   // Capacity can change while descendants are copied. Never register a
   // detached child if the portal itself can no longer be inserted.
   if(!canFitCards(b,list.filter(countedCard).length))return
   const mapped=new Map(),allocate=titlePool(b)
   for(const [key,{copies,blobs}] of updates){
     copies[0].title=allocate(copies[0].title,true)
     for(const t of copies)registerBranch(t)
     pendingBranchBlobs.set(copies[0].id,blobs)
     mapped.set(key,copies[0])
   }
   duplicate(list,mapped)
 }catch{toast(uiText('无法复制子画布，请检查可用空间'))}
}
const pendingBranchBlobs=new Map()
function stageBranches(pairs){
 const keys=[]
 for(const [id,t] of pendingBranches){
   pairs.push([sheetKey(id),t],...(pendingBranchBlobs.get(id)||[]))
   keys.push(id)
 }
 return keys
}
function commitBranches(keys){
 for(const id of keys){pendingBranches.delete(id);pendingBranchBlobs.delete(id)}
}

// Drag into a child Board or send a selection up one level. A move commits
// the two affected sheets, their attachment handles and the directory in the
// same transaction. Never move just one end of a live reference.
function portalUnder(g,p){
 if(!document.elementsFromPoint||!g.moving?.length)return
 if(!g.boardTargets){
   const moving=new Set(g.moving.map(t=>t.n.id))
   g.boardTargets=new Map()
   for(const n of b.items)if(n.type==='board'&&!moving.has(n.id)&&!moving.has(n.parent)&&n.childId)g.boardTargets.set(n.id,n)
 }
 if(!g.boardTargets.size)return
 const pos=stage.getBoundingClientRect()
 for(const el of document.elementsFromPoint(pos.left+p.x,pos.top+p.y)){
   if(el.matches('article.board')&&g.boardTargets.has(el.dataset.id))return g.boardTargets.get(el.dataset.id)
 }
}
function dropIntoBoard(g,p){
 const card=portalUnder(g,p)
 if(!card)return false
 const target=boardHeader(card.childId)
 if(!target||target.parentId!==b.id)return false
 for(const {n,x,y,shift} of g.moving){n.x=x;n.y=y;n.shift=shift}
 layout()
 moveBranchItems(target)
 return true
}
function crossesSelection(owner,ids){
 const spans=(a,z)=>!!a&&!!z&&ids.has(a)!==ids.has(z)
 if(owner.edges.some(e=>spans(e.a,e.b)))return true
 for(const n of owner.items){
   if(spans(n.id,n.inkOwner)||spans(n.id,n.box)||spans(n.id,n.conditionOf)||
     n.chartLinks?.some(id=>spans(n.id,id))||n.rows.some(r=>spans(n.id,r.ref)||spans(n.id,r.cardId)))return true
 }
 return false
}
async function moveBranchItems(target){
 if(switching||atlas||!target||target===b||!selected.size||fileRead)return
 const moving=selectedItems(true),ids=new Set(moving.map(n=>n.id))
 if(!ids.size||moving.some(n=>n.type==='board'&&n.childId===target.id))return
 if(crossesSelection(b,ids)){toast(uiText('请将互相关联的卡片一起移入，保留现有关系'));return}
 const owner=b
 switching=true
 document.body.setAttribute('data-opening','')
 try{
   stopFly();stopOrbit();endTyping();dismissContext()
   if(!await save())return
   const source=packSheet(owner).doc
   const dest=await readSheet(target)
   if(dest.items.some(n=>ids.has(n.id)))throw Error(uiText('重复项'))
   const items=source.items.filter(n=>ids.has(n.id))
   if(!canFitCards(dest,items.filter(countedCard).length))return
   const keys=new Set(items.filter(n=>n._lazy).map(n=>n._lazy.key))
   const pairs=[]
   if(keys.size)for(const [key,blob] of await handlesFor(owner.id,keys)){
     if(!(blob instanceof Blob))throw Error(uiText('缺少附件'))
     pairs.push([bodyKey(target.id,key),blob])
   }
   // Place the block together beyond the right edge of existing material.
   const size=n=>n.size||n._frame||(['group','pen'].includes(n.type)?n:{w:274,h:175})
   const shown=n=>!n.box&&!n.conditionOf&&!n.inkOwner
   let right=-Infinity,lo=Infinity,hi=-Infinity,top=Infinity,bottom=-Infinity
   for(const n of dest.items)if(shown(n))right=Math.max(right,n.x+size(n).w/2)
   for(const n of items)if(shown(n)){
     const {w,h}=size(n)
     lo=Math.min(lo,n.x-w/2);hi=Math.max(hi,n.x+w/2)
     top=Math.min(top,n.y-h/2);bottom=Math.max(bottom,n.y+h/2)
   }
   if(!Number.isFinite(lo))return
   const cx=Number.isFinite(right)?right+64+(hi-lo)/2:dest.view.x,cy=dest.view.y
   const dx=cx-(lo+hi)/2,dy=cy-(top+bottom)/2
   const children=new Map(),allocate=titlePool(dest)
   for(const n of items){
     delete n.stack2D
     if(n.type==='board')n.title=allocate(boardHeader(n.childId)?.title||n.title,true)
     else nameNewCard(n,allocate)
     n.x=bound(n.x+dx);n.y=bound(n.y+dy)
     if(n.parent&&!ids.has(n.parent))n.parent=null
     if(n.lastInkOwner&&!ids.has(n.lastInkOwner))delete n.lastInkOwner
     if(n.type==='board'&&n.childId)children.set(n.childId,n.title)
     dest.items.push(n)
   }
   source.items=source.items.filter(n=>!ids.has(n.id))
   for(const e of source.edges)if(ids.has(e.a))dest.edges.push(e)
   source.edges=source.edges.filter(e=>!ids.has(e.a))
   for(const mark of source.marks||[])if(ids.has(mark.owner))dest.marks.push(mark)
   source.marks=(source.marks||[]).filter(m=>!ids.has(m.owner))
   dest.view={...dest.view,x:bound(cx),y:bound(cy),s:Math.min(1,Math.max(.18,Math.min((stage.clientWidth-68)/Math.max(hi-lo,1),(stage.clientHeight-138)/Math.max(bottom-top,1))))}
   const activeItem=items.find(shown)
   if(dest.view.three)dest.view.cz=(activeItem.z+(activeItem.shift||0))*dest.view.gap
   source._modified=dest._modified=Date.now()
   const list=data.boards.map(t=>t.id===source.id?source:t.id===dest.id?dest:children.has(t.id)?{...t,parentId:dest.id,title:children.get(t.id)}:t)
   const index=indexFor(list,dest.id)
   pairs.push([sheetKey(dest.id),dest],[sheetKey(source.id),source],[catalogKey,index])
   await putBatch(pairs)
   cancelArchive(owner.id);queueArchive(source);flushArchive()
   showOpenedSheet(index,dest)
   selected=new Set(dest.items.filter(n=>ids.has(n.id)&&visibleItem(n)).map(n=>n.id))
   highlight();toolsState();queueArchive(latestSheet)
   toast(uiText('已移至「')+dest.title+'」')
 }catch{toast(uiText('未能完成移动，请检查画布和本机存储'))}
 finally{switching=false;document.body.removeAttribute('data-opening')}
}
function upItem(){
 return b.parentId?item('toParent','upBoard',uiText('移到上一级')):''
}


// Board deletion is anchored at the linked card or the current path. The
// two entry points share one transaction, independent of which side is open.
function deleteBoardMenu(card=null){
 endTyping();stopOrbit();stopFly();dismissContext()
 const child=card?boardHeader(card.childId):b
 const parent=boardHeader(child?.parentId)
 if(!child||!parent||card&&parent!==b)return false
 const anchor=card?elements.get(card.id):$('header .doc')
 const rect=anchor.getBoundingClientRect()
 const attrs=`data-child="${esc(child.id)}"`
 menuCard=card?.id||'currentBoard';clickedMenu=''
 menu.className='float context boardExit'
 menu.innerHTML=`<div class="menuTitle">${ic('board',17)}<span class="ellipsis">${uiText('删除 Board')}</span>${btn('dismiss','close',uiText('取消'))}</div>`+
   item('unpackBoard','group',uiText('转为分组并移到上一级'),attrs)+
   `<p>${uiText('保留「')}${esc(child.title)}${uiText('」中的内容和子画布。转换后无法撤销。')}</p>`+divider+
   (card?item('detachBoard','plane',uiText('保留为独立画布'),attrs)+deleteBoardItem(card):item('eraseBoard','trash',uiText('永久删除当前画布'),attrs,'danger'))+
   item('dismiss','close',uiText('取消'))
 menu.hidden=false
 positionMenu(card?rect.left+Math.min(48,rect.width/2):rect.left,card?rect.top+Math.min(28,rect.height/2):rect.bottom)
 return true
}
function deleteBoardItem(card,compact=false){
 const child=boardHeader(card.childId)
 if(!child||child.parentId!==b.id||child.id===b.id)return ''
 return item('deleteBoardDirect','trash',compact?uiText('直接删除'):uiText('直接删除 Board'),`aria-label="${uiText('直接删除 Board')}" data-id="${esc(card.id)}" data-child="${esc(child.id)}"`,'danger')
}
function confirmBoardDeletion(cardId,childId){
 const owner=b,child=boardHeader(childId)
 const valid=()=>b===owner&&child&&child!==owner&&child.parentId===owner.id&&
   boardHeader(childId)===child&&here(cardId)?.type==='board'&&here(cardId).childId===childId&&
   owner.items.filter(n=>n.type==='board'&&n.childId===childId).length===1
 if(!valid()){toast(uiText('Board 关联已变化，请重新选择'));return}
 if(fileRead){toast(uiText('请等文件导入完成后再删除'));return}
 const refs=owner.items.some(n=>n.rows?.some(r=>r.ref===cardId))?uiText('引用此 Board 的条件将变为未完成。'):''
 boardRemovalDialog([childId],{title:uiText('直接删除 Board？'),valid,refs})
}
function eraseCurrentBoard(){
 boardRemovalDialog([b.id],{title:uiText('删除当前画布')})
}
function rootLayer(n){
 if(!n?.parent)return n
 let node=n,left=b.items.length
 while(node.parent&&left-->0){
   const next=here(node.parent)
   if(next?.type!=='group'||next===node)break
   node=next
 }
 return node
}
// Follow an arbitrary depth of nested groups in linear time. Contained
// cards keep their module or goal ownership instead of joining the frame.
function familyIds(roots,withContents=false){
 const ids=new Set(roots),byOwner=new Map()
 for(const n of b.items){
   const key=n.parent||(withContents&&(n.box||n.conditionOf||n.inkOwner))
   if(!key)continue
   let children=byOwner.get(key)
   if(!children)byOwner.set(key,children=[])
   children.push(n.id)
 }
 for(const id of ids)for(const sub of byOwner.get(id)||[])ids.add(sub)
 return ids
}
function groupedSize(n){
 const frame=shownSize(n)||n._frame
 if(frame?.w&&frame?.h)return frame
 const chars=n._lazy?.field==='text'?n._lazy.length:n.text?.length||0
 return {w:n.cells?310:300,h:n.type==='image'?448:n.type==='board'?96:n.type==='note'||n.type==='plain'?Math.min(560,132+Math.floor(chars/21)*25):380}
}
function liftAsGroup(parent,child){
 const at=parent.items.findIndex(n=>n.type==='board'&&n.childId===child.id)
 if(at<0)throw Error(uiText('找不到子画布入口'))
 const portal=parent.items[at]
 const used=new Set(parent.items.map(n=>n.id))
 if(child.items.some(n=>used.has(n.id)))child=cloneBoard(child)
 let x0=Infinity,y0=Infinity,x1=-Infinity,y1=-Infinity
 for(const n of child.items){
   if(n.box||n.conditionOf)continue
   const {w,h}=groupedSize(n)
   x0=Math.min(x0,n.x-w/2);x1=Math.max(x1,n.x+w/2)
   y0=Math.min(y0,n.y-h/2-(n.type==='group'?42:0));y1=Math.max(y1,n.y+h/2)
 }
 if(!Number.isFinite(x0))x0=y0=x1=y1=0
 // Preserve the portal ID so incoming/outgoing lines, its note and any
 // ink attached to the portal now belong to the group.
 const group={...make('group',portal.x,portal.y),...portal,type:'group',
   w:Math.max(316,Math.ceil(x1-x0+84)),h:Math.max(182,Math.ceil(y1-y0+90)),
   color:portal.color||1,title:child.title}
 for(const key of ['size','manualSize','childId','_frame','_lazy','folded','internalLinks'])delete group[key]
 const padX=group.w/2+32,padY=group.h/2+58
 let overlaps=false,lastRight=-Infinity
 for(const n of parent.items){
   if(n===portal||n.id===group.parent||n.inkOwner===portal.id||n.box||n.conditionOf)continue
   const {w,h}=groupedSize(n)
   if(Math.abs(n.y-group.y)>h/2+padY)continue
   if(Math.abs(n.x-group.x)<w/2+padX)overlaps=true
   lastRight=Math.max(lastRight,n.x+w/2)
 }
 if(overlaps&&!group.parent&&lastRight+padX+group.w/2<=1e6)group.x=lastRight+padX
 const dx=group.x-(x0+x1)/2,dy=group.y-(y0+y1)/2
 parent.items[at]=group
 const nested=new Map(),allocate=titlePool(parent,group.id,parent.id,child.id)
 nameNewCard(group,allocate)
 for(const n of child.items){
   const moved={...n,x:bound(n.x+dx),y:bound(n.y+dy)}
   if(moved.type==='board'&&moved.childId){
     moved.title=allocate(boardHeader(moved.childId)?.title||moved.title,true)
     nested.set(moved.childId,moved.title)
   }else nameNewCard(moved,allocate)
   if(!n.parent&&!n.box&&!n.conditionOf&&!n.inkOwner)moved.parent=group.id
   delete moved.stack2D
   parent.items.push(moved)
 }
 unfoldLinks(parent,child,portal)
 parent.marks=(parent.marks||[]).concat((child.marks||[]).map(m=>({...m,
   pts:m.pts.map(([x,y,z])=>[bound(x+dx),bound(y+dy),z])})))
 // Focus the result on returning to its parent without changing its orbit.
 const view=parent.view={...parent.view}
 const s=Math.min(1,Math.max(40,stage.clientWidth-84)/group.w,Math.max(40,stage.clientHeight-186)/group.h)
 const layer=parent.items.find(n=>n.id===group.parent)||group
 if(b.id!==parent.id||overlaps||view.s>s||Math.abs(group.x-view.x)*view.s>stage.clientWidth*.3||Math.abs(group.y-view.y)*view.s>stage.clientHeight*.28){
   view.x=group.x;view.y=group.y;view.s=Math.max(VIEW_EPS,s)
   if(view.three)view.cz=(layer.z+(layer.shift||0))*view.gap
 }
 parent._modified=Date.now()
 return {group,nested}
}
async function unpackBoard(id){
 const childHeader=boardHeader(id),parentHeader=boardHeader(childHeader?.parentId)
 if(!childHeader||!parentHeader||childHeader!==b&&parentHeader!==b||switching||fileRead||atlas)return false
 const current=b
 switching=true
 document.body.setAttribute('data-opening','')
 try{
   stopFly();stopOrbit();endTyping();endSheet();cancelHold();cancelBox(gesture)
   if(memoStrip)closeMemo('leave')
   if(zoomBurst)finishWheel()
   if(!await save())return false
   const activeDoc=packSheet(current).doc
   const parent=parentHeader===current?activeDoc:await readSheet(parentHeader)
   const child=childHeader===current?activeDoc:await readSheet(childHeader)
   // The old portal becomes a frame and frees exactly one slot.
   if(!canFitCards(parent,countCards(child)-1))return false
   const {group,nested}=liftAsGroup(parent,child)
   const pairs=[]
   await copySheetParts(child.id,parent.id,child.items,pairs)
   const list=data.boards.filter(t=>t.id!==id).map(t=>{
     if(t.id===parent.id)return parent
     if(t.parentId===id)return {...t,parentId:nested.has(t.id)?parent.id:null,title:nested.get(t.id)||t.title}
     return t
   })
   const index=indexFor(list,parent.id)
   pairs.push([sheetKey(parent.id),parent],[catalogKey,index])
   const deletes=[sheetKey(child.id),stampKey(child.id),fileKey(child.id)]
   if(!forceLocal)deletes.push(partRange(child.id),previewRange(child.id))
   await putBatch(pairs,deletes)
   prunePreviewKeys(child.id)
   cancelArchive(child.id);cancelArchive(parent.id)
   archiveChain=archiveChain.then(()=>discardFile(child.id)).catch(()=>{})
   showOpenedSheet(index,parent)
   pickCard(group);queueArchive(latestSheet)
   toast(uiText('已转为分组，内容已移到上一级'))
   return true
 }catch{
   toast(uiText('转换未完成，请检查本机存储和原始附件'))
   return false
 }finally{switching=false;document.body.removeAttribute('data-opening')}
}


// Resolve only the incoming title. Empty content, body text, form labels
// and the original filename of an attachment are never renumbered.
function titlePool(owner=null,skip='',parentId=owner?.id,skipSheet=''){
 const used=new Set(),next=new Map()
 const reserve=s=>{if(s?.trim())used.add(s.trim().normalize('NFC'))}
 if(parentId!==false)for(const t of data.boards)if(t.id!==skipSheet&&(t.parentId||null)===(parentId||null))reserve(t.title)
 if(owner)for(const n of owner.items){
   if(n.id!==skip&&(!skipSheet||n.childId!==skipSheet)&&n.title&&!n.box&&!n.conditionOf)reserve(n.title)
 }
 return (value,board=false,filename=false)=>{
   const title=board?boardTitle(value):String(value||'')
   let stem=title.trim().normalize('NFC'),ext=''
   if(!stem)return title
   if(!used.has(stem)){reserve(stem);return title}
   if(filename){
     const dot=stem.lastIndexOf('.')
     if(dot>0&&/^\.[\p{L}\d]{1,14}$/u.test(stem.slice(dot))){ext=stem.slice(dot);stem=stem.slice(0,dot)}
   }
   const key=JSON.stringify([stem,ext,board])
   let i=next.get(key)||1,candidate
   do{
     const suffix=String(i++)
     candidate=(board?Array.from(stem).slice(0,120-suffix.length).join(''):stem)+suffix+ext
   }while(used.has(candidate))
   next.set(key,i);reserve(candidate);return candidate
 }
}
function nameNewCard(n,allocate){
 if(n.type!=='board'&&n.title&&!n.conditionOf&&!n.box)n.title=allocate(n.title,false,n.type==='image'||n.type==='file')
}
function nameNewSheet(t){
 const owner=t.parentId===b.id?b:null
 t.title=titlePool(owner,'',t.parentId,t.id)(t.title,true)
}
function nameAdditions(list){
 if(!list.length)return
 const root=titlePool(),byId=new Map(list.map(t=>[t.id,t]))
 for(const t of list)if(!t.parentId)t.title=root(t.title,true)
 for(const t of list){
   const local=titlePool(null,'',false)
   for(const n of t.items){
     const sub=n.type==='board'&&byId.get(n.childId)
     if(sub){sub.title=local(sub.title,true);n.title=sub.title}
     else nameNewCard(n,local)
   }
 }
}


// Cross-boundary edges go to the portal. Keep their hidden endpoints with
// the edge, so unpacking restores the original directions, styles and fanout.
// The tokens are local to each child sheet, not live cross-sheet lookups.
function flatLinks(edges){
 const out=[]
 for(const edge of edges){
   const {parallel,...main}=edge
   out.push(main)
   for(const {reverse,...saved} of parallel||[])out.push({...saved,a:reverse?edge.b:edge.a,b:reverse?edge.a:edge.b})
 }
 return out
}
function bundleLinks(links){
 const unique=new Map()
 for(const e of links){
   if(e.a===e.b)continue
   const key=JSON.stringify([e.a,e.b].sort()),main=unique.get(key)
   if(!main)unique.set(key,e)
   else{
     const {a,b,...saved}=e
     ;(main.parallel??=[]).push({...saved,reverse:a!==main.a})
   }
 }
 return [...unique.values()]
}
function foldLinks(parent,child,portal,ids){
 const item=new Map(child.items.map(n=>[n.id,n])),outside=[]
 for(const e of flatLinks(parent.edges)){
   if(ids.has(e.a)&&ids.has(e.b)){child.edges.push(e);continue}
   for(const side of ['a','b']){
     const hit=item.get(e[side])
     if(!hit)continue
     const key=side==='a'?'pathA':'pathB'
     hit.routeId||=uid()
     e[key]=[hit.routeId,...(e[key]||[])]
     e[side]=portal.id
   }
   if(e.a===e.b){
     const {a,b,...link}=e
     ;(portal.internalLinks??=[]).push(link)
   }else outside.push(e)
 }
 parent.edges=bundleLinks(outside);child.edges=bundleLinks(child.edges)
}
function unfoldLinks(parent,child,portal){
 const ids=new Map(child.items.filter(n=>n.routeId).map(n=>[n.routeId,n.id]))
 const list=flatLinks(parent.edges)
 for(const link of portal.internalLinks||[])list.push({...link,a:portal.id,b:portal.id})
 for(const e of list){
   for(const side of ['a','b']){
     const key=side==='a'?'pathA':'pathB',route=e[key]
     if(e[side]!==portal.id||!route?.length)continue
     e[side]=ids.get(route[0])||portal.id
     if(route.length>1&&e[side]!==portal.id)e[key]=route.slice(1)
     else delete e[key]
   }
 }
 parent.edges=bundleLinks(list.concat(flatLinks(child.edges)))
}
function frameChild(child,group){
 let l=Infinity,r=-Infinity,t=Infinity,d=-Infinity
 for(const n of child.items){
   if(n.box||n.conditionOf)continue
   const {w,h}=groupedSize(n)
   l=Math.min(l,n.x-w/2);r=Math.max(r,n.x+w/2)
   t=Math.min(t,n.y-h/2-(n.type==='group'?42:0));d=Math.max(d,n.y+h/2)
 }
 const ok=Number.isFinite(l)
 Object.assign(child.view,{x:ok?(l+r)/2:group.x,y:ok?(t+d)/2:group.y,grid:b.view.grid,
   s:ok?Math.max(VIEW_EPS,Math.min(1,Math.max(64,stage.clientWidth-84)/Math.max(1,r-l),
    Math.max(64,stage.clientHeight-180)/Math.max(1,d-t))):1})
}
async function copySheetParts(src,dest,items,pairs){
 const refs=new Set()
 for(const n of items)if(n._lazy){
   refs.add(n._lazy.key)
 }
 if(!refs.size)return
 for(const [key,blob] of await handlesFor(src,refs)){
   if(blob instanceof Blob)pairs.push([bodyKey(dest,key),blob])
   else throw Error(uiText('缺少原始附件'))
 }
}
async function groupToBoard(group){
 if(!group||group.type!=='group'||here(group.id)!==group||switching||fileRead||atlas)return false
 stopFly();stopOrbit();endTyping();endSheet();dismissContext();cancelHold();cancelBox(gesture)
 if(memoStrip)closeMemo('leave')
 if(zoomBurst)finishWheel()
 const ids=familyIds([group.id],true)
 ids.delete(group.id)
 for(const n of b.items)if(n.inkOwner===group.id)ids.delete(n.id)
 if(crossesSelection({items:b.items,edges:[]},ids)){
   toast(uiText('请将关联的目标、条件或进度卡一起分组后再转换'))
   return false
 }
 // The group frame is free. Its replacement portal uses one parent
 // slot, offset by all cards (including hidden contents) moved out.
 const child={...fresh(boardTitle(group.title)),parentId:b.id}
 let outgoing=0
 for(const n of b.items)if(ids.has(n.id)&&countedCard(n))outgoing++
 if(!canFitCards(b,1-outgoing)||!canFitCards(child,outgoing))return false
 switching=true
 document.body.setAttribute('data-opening','')
 try{
   if(!await save())return false
   const parent=packSheet(b).doc
   const portal={...group,type:'board',w:620,h:410,childId:child.id}
   for(const k of ['size','manualSize','_frame','_lazy','folded'])delete portal[k]
   const nested=new Set(),kept=[]
   for(const n of parent.items){
     if(n.lastInkOwner&&ids.has(n.lastInkOwner)!==ids.has(n.id))delete n.lastInkOwner
     if(!ids.has(n.id)){kept.push(n.id===group.id?portal:n);continue}
     if(n.parent===group.id)n.parent=null
     if(n.type==='board'&&n.childId)nested.add(n.childId)
     child.items.push(n)
   }
   parent.items=kept
   const siblings=parent.items.filter(n=>n!==portal)
   portal.title=child.title=titlePool({id:parent.id,items:siblings},'',false)(child.title,true)
   child.marks=(parent.marks||[]).filter(m=>ids.has(m.owner))
   parent.marks=(parent.marks||[]).filter(m=>!ids.has(m.owner))
   foldLinks(parent,child,portal,ids);frameChild(child,group)
   parent._modified=child._modified=Date.now()
   const pairs=[]
   await copySheetParts(parent.id,child.id,child.items,pairs)
   const list=data.boards.map(t=>t.id===parent.id?parent:nested.has(t.id)?{...t,parentId:child.id}:t).concat(child)
   const index=indexFor(list,parent.id)
   pairs.push([sheetKey(child.id),child],[sheetKey(parent.id),parent],[catalogKey,index])
   await putBatch(pairs)
   cancelArchive(parent.id)
   // Preserve warm faces of unrelated cards in the current viewport.
   const owner=b,liveById=new Map(b.items.map(n=>[n.id,n]))
   owner.items=parent.items.map(n=>{
     const live=liveById.get(n.id)
     if(n===portal||!live)return n
     if(!n.lastInkOwner)delete live.lastInkOwner
     return live
   })
   owner.edges=parent.edges;owner.marks=parent.marks;owner._modified=parent._modified
   const parts=new Set(parent.items.filter(n=>n._lazy).map(n=>n._lazy.key))
   data=index;setActiveSheet(owner,{parts,doc:parent})
   if(!parts.size)tidyParts(owner.id,parts)
   for(const n of child.items)if(n._lazy&&!parts.has(n._lazy.key)){
     const key=n._lazy.key,entry=retainedPayloads.get(key)
     if(entry){payloadBytes-=entry.bytes;retainedPayloads.delete(key)}
   }
   undoStack=[];redoStack=[];lastField=null;lastTap={time:0}
   selected.clear();mode='select';source='';panel='';active='';filter='all'
   render();pickCard(portal);storageState(true,uiText('已自动保存在本机'))
   queueArchive(child);queueArchive(latestSheet)
   toast(uiText('已转为 Board，原内容保留在子画布中'))
   return true
 }catch{
   toast(uiText('转换未完成，请检查本机存储和原始附件'))
   return false
 }finally{switching=false;document.body.removeAttribute('data-opening')}
}


// Directory operations only need the catalog. Never decode another board's
// images to list it or change its view settings.
function manageBoards(chosen=new Set(),filterText=''){
 if(switching||atlas||!ready)return
 closeWireCaption();endTyping();dismissContext();stopOrbit();stopFly()
 if(panel)closePanel()
 if(mode!=='select')changeMode('select')
 if(modal.open)modal.close()
 const rows=directoryRows(data.boards)
 const titles=rows.map(r=>String(r.t.title||uiText('未命名画布')).toLocaleLowerCase())
 const html=rows.map(({t,level,unique,parent},i)=>{
   const name=esc(t.title||uiText('未命名画布')),parentName=esc(parent?.t.title||'')
   return `<label class="manageRow" style="--level:${Math.min(level,5)}">
     <input type="checkbox" data-row="${i}" ${unique?'':'disabled'} ${unique&&chosen.has(t.id)?'checked':''}>
     ${ic(level?'board':'plane',17)}<span class="manageName"><b class="ellipsis" dir="auto">${name}</b>${parent?`<small class="ellipsis" dir="auto">↳ ${parentName}</small>`:''}</span>
     ${t.id===b.id?`<small class="here">${uiText('当前画布')}</small>`:''}
     <small>${t.view?.three?'3D':'2D'} · ${t.items?.length??t.count??0} ${uiText('项')}</small></label>`
 }).join('')
 showModal(uiText('画布管理'),`<div class="manageBoards">
   <label class="manageSearch">${ic('search',16)}<input type="search" placeholder="${uiText('搜索画布')}" aria-label="${uiText('搜索画布')}" autocomplete="off"></label>
   <div class="spread manageTools"><label><input type="checkbox" id="manageAll"><span></span></label><small aria-live="polite"></small></div>
   <div class="manageList">${html}<p hidden>${uiText('没有匹配的画布')}</p></div>
   <div class="manageActions"><button type="button" class="secondary" id="managePrefs">${ic('tune',17)}${uiText('批量设置')}</button><button type="button" class="secondary danger" id="manageDelete">${ic('trash',17)}${uiText('批量删除')}</button></div>
 </div>`,null,uiText('完成'))
 const search=modal.querySelector('[type=search]'),all=$('#manageAll'),prefsBtn=$('#managePrefs'),del=$('#manageDelete')
 const boxes=[...modal.querySelectorAll('[data-row]')],status=modal.querySelector('.manageTools small')
 const empty=modal.querySelector('.manageList p')
 const update=()=>{
   const term=search.value.trim().toLocaleLowerCase()
   let visible=0,ticked=0
   for(const [i,box] of boxes.entries()){
     const hide=term!==''&&!titles[i].includes(term)
     if(box.parentNode.hidden!==hide)box.parentNode.hidden=hide
     if(hide||box.disabled)continue
     visible++
     if(box.checked)ticked++
   }
   empty.hidden=visible>0;all.disabled=!visible
   all.checked=!!visible&&ticked===visible;all.indeterminate=ticked>0&&ticked<visible
   all.nextElementSibling.textContent=term?uiText('全选搜索结果'):uiText('全选')
   const hidden=chosen.size-ticked
   status.textContent=uiText('已选')+' '+chosen.size+' / '+rows.length+
     (hidden?' · '+uiText('筛选外 {n} 张').replace('{n}',hidden):'')
   prefsBtn.disabled=del.disabled=!chosen.size
 }
 all.onchange=()=>{
   for(const [i,box] of boxes.entries()){
     if(box.disabled||box.parentNode.hidden)continue
     box.checked=all.checked
     if(box.checked)chosen.add(rows[i].t.id)
     else chosen.delete(rows[i].t.id)
   }
   update()
 }
 modal.querySelector('.manageList').onchange=e=>{
   const box=e.target,node=rows[Number(box.dataset.row)]
   if(!node?.unique)return
   if(box.checked)chosen.add(node.t.id)
   else chosen.delete(node.t.id)
   update()
 }
 search.value=filterText;search.oninput=update
 search.onkeydown=e=>{if(e.key==='Enter')e.preventDefault()}
 const back=()=>manageBoards(chosen,search.value)
 prefsBtn.onclick=()=>{if(chosen.size)boardSettingsDialog([...chosen],back)}
 del.onclick=()=>{if(chosen.size)boardRemovalDialog([...chosen],{back})}
 update()
}
function managerBack(back){
 if(!back)return
 const button=modal.querySelector('.actions [data-a=cancel]')
 button.textContent=uiText('返回')
 button.onclick=e=>{e.stopPropagation();back()}
}
function boardSettingsDialog(ids,back){
 const choices=(key,title,options)=>`<label><span>${title}</span><select data-option="${key}"><option value="">${uiText('保持不变')}</option>${options.map(([k,label])=>`<option value="${k}">${label}</option>`).join('')}</select></label>`
 const visible=[['on',uiText('显示')],['off',uiText('隐藏')]]
 modal.close()
 showModal(uiText('批量设置'),`<div class="manageSettings">
   <p class="tiny">${uiText('已选')} ${ids.length}</p>
   ${choices('three',uiText('视图模式'),[['off','2D'],['on','3D']])}
   ${choices('grid',uiText('显示网格'),visible)}
   ${choices('marks',uiText('显示批注卡片'),visible)}
   ${choices('faces',uiText('3D 卡片朝向'),[['front',uiText('卡片始终正对视线')],['backs',uiText('显示卡片背面')],['one',uiText('仅显示正面')]])}
 </div>`,()=>{
   if(apply.disabled)return false
   applyBoardSettings(ids,Object.fromEntries(fields.map(el=>[el.dataset.option,el.value])))
 },uiText('应用设置'))
 const fields=[...modal.querySelectorAll('[data-option]')],apply=modal.querySelector('[type=submit]')
 apply.disabled=true
 for(const el of fields)el.onchange=()=>{apply.disabled=!fields.some(f=>f.value)}
 managerBack(back)
}
function setBoardView(t,changes){
 const v=t.view
 if(['on','off'].includes(changes.three))v.three=changes.three==='on'
 if(['on','off'].includes(changes.grid))v.grid=changes.grid==='on'
 if(['on','off'].includes(changes.marks))t.hideMarks=changes.marks==='off'
 if(['front','backs','one'].includes(changes.faces)){
   v.front=changes.faces==='front';v.backs=changes.faces==='backs'
 }
}
async function applyBoardSettings(ids,changes){
 if(!ready||switching||atlas||!ids?.length)return false
 if(fileRead){toast(uiText('正在保存，请稍后再试'));return false}
 const chosen=new Set(ids),owner=b
 try{
   prepareSheetChange()
   document.body.setAttribute('data-opening','')
   if(!await save())return false
   const index=indexFor(data.boards,b.id)
   const edited=index.boards.filter(t=>chosen.has(t.id))
   if(owner!==b||edited.length!==chosen.size){toast(uiText('画布状态已变化，请重新选择'));return false}
   for(const t of edited)setBoardView(t,changes)
   // readSheet overlays the authoritative catalog view onto each stored
   // body. Publish live changes only after the directory commit succeeds.
   await putBatch([[catalogKey,index]])
   data.time=index.time
   for(const t of data.boards)if(chosen.has(t.id))setBoardView(t,changes)
   if(chosen.has(b.id)){
     if(latestSheet?.id===b.id)setBoardView(latestSheet,changes)
     if(queuedFile?.id===b.id)setBoardView(queuedFile,changes)
     selected.clear();lastField=null;syncViewEffects();render()
   }
   storageState(true,uiText('已自动保存在本机'))
   toast(uiText('已更新 {n} 张画布').replace('{n}',chosen.size))
   return true
 }catch{toast(uiText('画布设置保存失败，请重试'));return false}
 finally{switching=false;document.body.removeAttribute('data-opening')}
}
// Preview the exact deletion set. Any descendants outside that set become
// independent only if their immediate parent was explicitly selected.
function boardRemovalDialog(ids,{title,valid,back,refs=''}={}){
 const owner=b,keep=boardRemovalPlan(ids)
 if(!keep){toast(uiText('画布状态已变化，请重新选择'));return}
 if(fileRead){toast(uiText('请等文件导入完成后再删除'));return}
 const remove=keep.detached.size?boardRemovalPlan(ids,true):keep
 const extra=remove.ids.size-keep.ids.size
 const affected=data.boards.filter(t=>remove.ids.has(t.id))
 const include=extra?`<label class="manageCascade"><input type="checkbox" id="deleteDescendants"><span>${uiText('一并删除下级 Board（含所有层级）')} (+${extra})</span></label>`:''
 if(modal.open)modal.close()
 showModal(title||uiText('批量删除'),`<div class="manageRemoval">
   <p class="removalNames" dir="auto"></p>${include}
   <p class="removalCount" aria-live="polite"></p>
   <p class="tiny">${refs}${uiText('画布内容和自动存档将永久删除，无法撤销。')}</p></div>`,async()=>{
     if(owner!==b||valid&&!valid()){toast(uiText('画布状态已变化，请重新选择'));return}
     const cascade=!!box?.checked
     if(await removeBoardSet(ids,cascade,displayed))toast(uiText('已删除 {n} 张画布').replace('{n}',displayed.ids.size))
   },uiText('永久删除'),true)
 const box=$('#deleteDescendants'),summary=modal.querySelector('.removalCount')
 let displayed
 function refresh(){
   displayed=box?.checked?remove:keep
   modal.querySelector('.removalNames').textContent=affected.filter(t=>displayed.ids.has(t.id))
     .map(t=>t.title||uiText('未命名画布')).join(' · ')
   let text=uiText('将删除 {n} 张画布。').replace('{n}',displayed.ids.size)
   if(displayed.detached.size)text+=' '+uiText('{n} 个 Board 将保留为独立画布。').replace('{n}',displayed.detached.size)
   if(displayed.ids.size===data.boards.length)text+=' '+uiText('将新建一张空白画布。')
   summary.textContent=text
 }
 if(box)box.onchange=refresh
 refresh();managerBack(back)
 modal.querySelector('.actions [data-a=cancel]').focus()
}
