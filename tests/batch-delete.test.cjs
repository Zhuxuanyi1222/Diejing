'use strict'
const test=require('node:test')
const assert=require('node:assert/strict')
const {join}=require('node:path')
const {readFileSync}=require('node:fs')
const vm=require('node:vm')

// Exercise the shipped localStorage fallback, including its transaction rollback.
// Stub the rendering and native boundaries. The directory, sheets, save, history
// pruning, archive queue and deletion plan are the app's implementations.
function store(active='a'){
 const records=new Map(),messages=[],pruned=[],files=[],noop=()=>{}
 const localStorage={
   getItem:key=>records.get(key)??null,setItem:(key,value)=>records.set(key,value),
   removeItem:key=>records.delete(key)
 }
 const c=vm.createContext({
   crypto:{randomUUID:()=> 'blank'},structuredClone,Blob,File:require('node:buffer').File,
   window:{addEventListener:noop},document:{addEventListener:noop,body:{setAttribute:noop,removeAttribute:noop}},
   clearTimeout:noop,setTimeout:noop,uiText:s=>s,bindLanguage:fn=>fn(),$ :()=>null,
   localStorage,navigator:{},forceLocal:true,b:null,ready:true,fileRead:false,atlas:false,preparingFlight:false,
   writeSeq:0,layoutIndex:null,elements:new Map(),selected:new Set(),gesture:null,zoomBurst:false,memoStrip:null,
   closeWireCaption:noop,stopFly:noop,stopOrbit:noop,cancelBox:noop,endSheet:noop,endTyping:noop,cancelHold:noop,
   storageState:noop,changeMode:noop,render:noop,syncInk:noop,rememberSheetPictures:noop,clearScene:noop,
   enterPhotoGuard:noop,photoPrefKey:id=>'paused.'+id,storeSafePref:k=>records.delete(k),
   toast:s=>messages.push(s),prunePreviewKeys:id=>pruned.push(id),currentId:active,
   folder:{removeEntry:name=>files.push(name)},prefs:()=>c.data.prefs,
   undoStack:[],redoStack:[],lastField:null,active:'',source:'',panel:'',mode:'select',filter:'all',lastTap:{},revisit:false
 })
 const run=s=>vm.runInContext(s,c)
 for(const f of ['model','tree','vault']){
   vm.runInContext(readFileSync(join(__dirname,'..','web',f+'.js'),'utf8'),c,{filename:f+'.js'})
 }
 run(`
   fileFolder=async()=>folder
   const docs=Object.entries({a:null,b:'a',c:'b',d:'c',e:'a',f:null,g:'f',h:'g'}).map(([id,parentId])=>({
     ...fresh(id),id,parentId,items:[{...make('note',0,0),id:'note-'+id,text:id+' retained'}]
   }))
   for(const doc of docs){
     const parent=docs.find(t=>t.id===doc.parentId)
     if(parent){
       const id='to-'+doc.id
       parent.items.push({...make('board',0,0),id,childId:doc.id,title:doc.title})
       parent.items[0].rows.push({...row('ref'),ref:id})
       parent.edges.push({a:parent.items[0].id,b:id})
       parent.marks.push({owner:id})
     }
     foldedBoards.add(doc.id)
     localStorage.setItem(photoPrefKey(doc.id),'1')
   }
   data={prefs:{autoFile:false}}
   data=indexFor(docs,currentId)
   setActiveSheet(docs.find(t=>t.id===currentId))
   undoStack.push(structuredClone(b));redoStack.push(structuredClone(b))
   putBatch([[catalogKey,indexFor(data.boards,currentId)],...docs.flatMap(t=>[
      [sheetKey(t.id),t],[stampKey(t.id),90],[fileKey(t.id),{stamp:90}]
   ])])
 `)
 return {c,run,messages,records,pruned,files,read:id=>run('readEntry(sheetKey('+JSON.stringify(id)+'))')}
}
const sorted=set=>Array.from(set).sort()
test('deletion preview is iterative, handles overlapping choices and rejects stale/ambiguous selections',()=>{
 const {c,run}=store()
 const ids=['b','c','g','g']
 const plan=c.boardRemovalPlan(ids)
 assert.deepEqual(sorted(plan.ids),['b','c','g'])
 assert.deepEqual(sorted(plan.detached),['d','h'])
 assert.deepEqual(sorted(c.boardRemovalPlan(ids,true).ids),['b','c','d','g','h'])
 assert.equal(c.boardRemovalPlan(ids,true).detached.size,0)
 assert.equal(c.boardRemovalPlan([]),null)
 assert.equal(c.boardRemovalPlan(['a','unknown']),null)
 assert.equal(c.boardRemovalPlan(null),null)
 run('data.boards.push({...b})')
 assert.equal(c.boardRemovalPlan(['a']),null)
 run("data.boards=Array.from({length:20000},(_,i)=>({id:'n'+i,parentId:i?'n'+(i-1):null}))")
 assert.equal(c.boardRemovalPlan(['n0','n882'],true).ids.size,20000)
})
test('deleting in several branches preserves surviving descendants and cleans links, history and archives',async()=>{
 const {c,run,read,pruned,files,records}=store()
 const ids=['b','e','g'],plan=c.boardRemovalPlan(ids)
 const old=c.b
 assert.equal(await c.removeBoardSet(ids,false,plan),true)
 await run('archiveChain')
 assert.equal(c.b,old)
 assert.deepEqual(sorted(pruned),ids)
 assert.deepEqual(sorted(files),ids.map(id=>'board-'+id+'.json'))
 for(const id of ids){
   for(const key of ['diejing.v2:board:','diejing.v2:stamp:','diejing.v2:auto:','paused.']){
     assert.equal(records.has(key+id),false)
   }
   assert.equal(run('foldedBoards.has("'+id+'")'),false)
 }
 const index=await run('readEntry(catalogKey)')
 assert.deepEqual(Array.from(index.boards,t=>t.id),['a','c','d','f','h'])
 assert.equal(index.active,'a')
 for(const id of ['c','h'])assert.equal(index.boards.find(t=>t.id===id).parentId,null)
 assert.equal(index.boards.find(t=>t.id==='d').parentId,'c')
 assert.equal((await read('d')).items[0].text,'d retained')
 for(const doc of [c.b,...c.undoStack,...c.redoStack,await read('a'),await read('f')]){
   assert.equal(doc.items.length,1)
   assert.equal(doc.edges.length+doc.marks.length,0)
   assert.ok(doc.items[0].rows.every(r=>r.kind==='check'&&!r.done&&!r.ref))
 }
 assert.equal(await run("activate(boardHeader('c'))"),true)
 assert.equal(c.b.parentId,null)
 assert.equal(c.b.items[1].childId,'d')
})
test('cascade chooses the nearest surviving ancestor and removes only selected branches',async()=>{
 const {c,read,run}=store('d')
 const ids=['b','c','g']
 const plan=c.boardRemovalPlan(ids,true)
 assert.equal(await c.removeBoardSet(ids,true,plan),true)
 await run('archiveChain')
 assert.equal(c.b.id,'a')
 assert.equal(c.b.items[1].childId,'e')
 assert.equal(c.b.items.length,2)
 assert.equal(c.undoStack.length+c.redoStack.length,0)
 assert.deepEqual(Array.from(c.data.boards,t=>t.id),['a','e','f'])
 for(const id of plan.ids)assert.equal(await read(id),null)
 assert.equal((await read('f')).items.length,1)
})
test('active child can survive as an independent board and deleting all leaves a persisted blank',async()=>{
 const {c,run,read}=store('b')
 const owner=c.b
 assert.equal(await c.removeBoardSet(['a']),true)
 assert.equal(c.b,owner)
 assert.equal(c.b.parentId,null)
 assert.equal(c.b.items[1].childId,'c')
 assert.equal(await c.removeBoardSet(c.data.boards.map(t=>t.id),true),true)
 await run('archiveChain')
 assert.equal(c.data.boards.length,1)
 assert.equal(c.b.id,'blank')
 assert.equal(c.b.items.length,0)
 assert.equal((await read('blank')).id,'blank')
 assert.equal((await run('readEntry(catalogKey)')).active,'blank')
})
test('a changed preview, busy import or corrupt retained parent cannot remove any canvases',async()=>{
 const {c,run,records,pruned}=store()
 const plan=c.boardRemovalPlan(['b'],true)
 run("boardHeader('d').parentId='f'")
 assert.equal(await c.removeBoardSet(['b'],true,plan),false)
 c.fileRead=true
 assert.equal(await c.removeBoardSet(['b']),false)
 c.fileRead=false
 records.delete('diejing.v2:board:f')
 assert.equal(await c.removeBoardSet(['b','g']),false)
 assert.equal(c.data.boards.length,8)
 assert.equal(c.b.items.length,3)
 assert.equal(pruned.length,0)
 assert.equal(run('switching'),false)
})
test('storage failure rolls back every parent and leaves live references, history and files intact',async()=>{
 const {c,run,read,files,pruned,messages}=store()
 const put=c.localStorage.setItem
 let attempted=false
 c.localStorage.setItem=(key,value)=>{
   if(key==='diejing.v2:catalog'&&JSON.parse(value).boards.length<8){
     attempted=true;throw Error('full')
   }
   put(key,value)
 }
 assert.equal(await c.removeBoardSet(['b','g'],true),false)
 await run('archiveChain')
 assert.equal(attempted,true)
 assert.equal(messages.at(-1),'删除失败，原画布已保留')
 assert.equal(files.length+pruned.length,0)
 for(const doc of [c.b,...c.undoStack,...c.redoStack,await read('a'),await read('f')]){
   assert.ok(doc.items[0].rows.every(r=>r.kind==='ref'&&r.ref))
   assert.ok(doc.edges.length>0)
 }
 assert.equal((await run('readEntry(catalogKey)')).boards.length,8)
 assert.equal((await read('c')).id,'c')
 assert.equal(run('switching'),false)
})
test('deletes attachment and preview ranges atomically and clears late archives after their writer finishes',async()=>{
 const {c,run,files}=store()
 run(`
   forceLocal=false
   const transactions=[]
   IDBKeyRange={bound:(lo,hi)=>[lo,hi]}
   previewRange=id=>['preview:'+id,'end']
   putBatch=async(pairs,remove=[])=>{transactions.push({pairs,remove})}
   let finishOld
   archiveChain=new Promise(resolve=>finishOld=resolve)
 `)
 assert.equal(await c.removeBoardSet(['b'],true),true)
 assert.equal(files.length,0)
 assert.equal(run("transactions.filter(tx=>tx.remove.includes(sheetKey('b'))).length"),1)
 run("const commit=transactions.find(tx=>tx.remove.includes(sheetKey('b')))")
 for(const id of ['b','c','d']){
   assert.equal(run("commit.remove.some(k=>k[0]==='v2:part:"+id+":')"),true)
   assert.equal(run("commit.remove.some(k=>k[0]==='preview:"+id+"')"),true)
 }
 assert.equal(run("commit.pairs.some(([k])=>k===sheetKey('a'))&&commit.pairs.some(([k])=>k===catalogKey)"),true)
 await run('finishOld();archiveChain')
 assert.equal(files.length,3)
 assert.equal(run("transactions.at(-1).remove.includes(fileKey('c'))"),true)
})
test('single portal and current-board deletions retain child boards by default',async()=>{
 const a=store()
 assert.equal(await a.run("activate(b,[],'b')"),true)
 assert.equal(a.c.b.id,'a')
 assert.equal(a.run("boardHeader('c').parentId"),null)
 assert.equal(a.run("boardHeader('d').parentId"),'c')
 const child=store('b')
 assert.equal(await child.c.removeSheet(),true)
 assert.equal(child.c.b.id,'a')
 assert.equal(child.run("boardHeader('c').parentId"),null)
 assert.equal(child.c.b.items.length,2)
})
test('automatic archives for modified parents contain only surviving portals',async()=>{
 const {c,run}=store()
 run(`
    data.prefs.autoFile=true
    const newFiles=new Map()
    saveFile=async (id,file)=>newFiles.set(id,JSON.parse(await file.text()).boards[0])
 `)
 assert.equal(await c.removeBoardSet(['b','g']),true)
 await run('flushArchive()')
 assert.equal(run("newFiles.get('a').items[1].childId"),'e')
 assert.equal(run("newFiles.get('f').items.length"),1)
 assert.equal(run("newFiles.size"),2)
})

// Supply only the modal controls and listen to the real selection, confirmation
// and settings handlers. Keep the storage transaction and board navigation real.
function manager(active){
 const app=store(active),{c}=app
 let nodes,rows,fields
 const get=key=>nodes.get(key)
 Object.assign(c,{
   modal:{open:false,close(){this.open=false},querySelector:get,
     querySelectorAll:key=>key==='[data-row]'?rows:fields},
   showModal(title,html,submit){
     c.modal.open=true
     c.submit=submit
     nodes=new Map(['[type=search]','#manageAll','#managePrefs','#manageDelete','.manageTools small',
       '.manageList','.manageList p','.removalNames','.removalCount','[type=submit]','.actions [data-a=cancel]']
       .map(key=>[key,{nextElementSibling:{},focus(){this.focused=true}}]))
     if(html.includes('id="deleteDescendants"'))nodes.set('#deleteDescendants',{checked:false})
     rows=Array.from(html.matchAll(/data-row="(\d+)"([^>]*)>/g),([,row,rest])=>({
       dataset:{row},parentNode:{hidden:false},checked:rest.includes('checked'),disabled:rest.includes('disabled')
     }))
     fields=Array.from(html.matchAll(/data-option="(\w+)"/g),([,option])=>({dataset:{option},value:''}))
   },
   $:get,here:id=>c.b.items.find(t=>t.id===id),ic:()=>'',esc:s=>s,dismissContext(){},syncViewEffects(){}
 })
 return {...app,get}
}
test('portal, current, batch and leaf confirmation dialogs commit exactly the displayed names and counts',async()=>{
 for(const [mode,target,cascade,expected] of [
   ['current','b',false,'b'],['current','b',true,'bcd'],
   ['portal','a',false,'b'],['portal','a',true,'bcd'],
   ['batch','b',false,'bg'],['batch','b',true,'bcdgh'],['leaf','d',false,'d']
 ]){
   const {c,get,messages}=manager(target)
   if(mode==='portal')c.confirmBoardDeletion('to-b','b')
   else if(mode==='batch')c.boardRemovalDialog(['b','g'])
   else c.eraseCurrentBoard()
   const box=get('#deleteDescendants')
   assert.equal(!!box,mode!=='leaf')
   assert.equal(get('.actions [data-a=cancel]').focused,true)
   if(box)assert.equal(box.checked,false)
   if(cascade){box.checked=true;box.onchange()}
   assert.equal(get('.removalNames').textContent,[...expected].join(' · '))
   assert.ok(get('.removalCount').textContent.includes('将删除 '+expected.length+' 张画布。'))
   assert.equal(c.data.boards.length,8)
   await c.submit()
   assert.deepEqual(Array.from(c.data.boards,t=>t.id),[...'abcdefgh'].filter(id=>!expected.includes(id)))
   assert.equal(messages.at(-1),'已删除 '+expected.length+' 张画布')
 }
})
test('filtered select-all reports hidden selections and returning from confirmation preserves the filter',()=>{
 const {c,get}=manager()
 c.manageBoards(new Set(['a','b','c','d','e']),'g')
 assert.match(get('.manageTools small').textContent,/筛选外 5 张/)
 const toggle=get('#manageAll')
 toggle.checked=true;toggle.onchange()
 assert.equal(get('.manageTools small').textContent,'已选 6 / 8 · 筛选外 5 张')
 get('#manageDelete').onclick()
 assert.equal(get('.removalNames').textContent,'a · b · c · d · e · g')
 const box=get('#deleteDescendants')
 box.checked=true;box.onchange()
 assert.equal(get('.removalNames').textContent,'a · b · c · d · e · g · h')
 get('.actions [data-a=cancel]').onclick({stopPropagation(){}})
 assert.equal(get('[type=search]').value,'g')
 assert.equal(get('#manageAll').checked,true)
 assert.equal(c.data.boards.length,8)
})
test('batch settings persist through navigation and leave unselected canvas views unchanged',async()=>{
 const {c,get,run}=manager()
 c.manageBoards(new Set(['a','g']))
 get('#managePrefs').onclick()
 assert.equal(get('[type=submit]').disabled,true)
 const actual=c.applyBoardSettings
 let pending
 c.applyBoardSettings=(...args)=>pending=actual(...args)
 for(const el of c.modal.querySelectorAll('[data-option]')){
   el.value={three:'on',grid:'off',marks:'off',faces:'front'}[el.dataset.option]
   el.onchange()
 }
 assert.equal(get('[type=submit]').disabled,false)
 c.submit()
 assert.equal(await pending,true)
 for(const id of ['a','g','f','a']){
   if(c.b.id!==id)assert.equal(await run("activate(boardHeader('"+id+"'))"),true)
   const changed=id!=='f'
   assert.equal(c.b.view.three,changed)
   assert.equal(c.b.view.grid,!changed)
   assert.equal(c.b.hideMarks,changed)
   assert.equal(c.b.view.front,changed)
   assert.equal(c.b.view.backs,!changed)
 }
})
test('failed batch settings commit preserves active and saved views',async()=>{
 const {c,run,messages}=manager()
 const put=c.localStorage.setItem
 let attempted=false
 c.localStorage.setItem=(key,value)=>{
   if(key==='diejing.v2:catalog'&&JSON.parse(value).boards.some(t=>t.view.three)){
     attempted=true;throw Error('full')
   }
   put(key,value)
 }
 assert.equal(await c.applyBoardSettings(['a','g'],{three:'on',marks:'off'}),false)
 assert.equal(attempted,true)
 assert.equal(messages.at(-1),'画布设置保存失败，请重试')
 assert.equal(run('switching'),false)
 const saved=await run('readEntry(catalogKey)')
 for(const doc of [c.b,...c.data.boards,...saved.boards]){
   assert.equal(doc.view.three,false)
   assert.ok(!doc.hideMarks)
 }
})
