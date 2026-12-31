'use strict'
const test=require('node:test')
const assert=require('node:assert/strict')
const vm=require('node:vm')
const {readFileSync}=require('node:fs')
const {join}=require('node:path')
const {webcrypto}=require('node:crypto')
const {File,Blob}=require('node:buffer')

function setup(){
 const c=vm.createContext({
   crypto:webcrypto,structuredClone,File,Blob,bindLanguage:f=>f(),uiText:x=>x,
   window:{addEventListener(){}},document:{addEventListener(){}},elements:new Map(),forceLocal:false
 })
 for(const file of ['model.js','vault.js']){
   vm.runInContext(readFileSync(join(__dirname,'..','web',file),'utf8'),c,{filename:file})
 }
 c.b=c.fresh()
 c.n=c.make('dialogue',12,-32)
 c.b.items.push(c.n)
 return c
}

test('dialogue starts with two independent, unnamed-in-view roles and no example text',()=>{
 const c=setup(),{n}=c
 const second=c.make('dialogue',0,0)
 assert.equal(c.titleOf(n),'对话')
 n.title='  剧本  '
 assert.equal(c.titleOf(n),'剧本')
 assert.equal(n.showNames,false)
 assert.equal(n.messages.length,0)
 assert.equal(c.dialogueSpeaker(n),n.speakers[0])
 assert.deepEqual(Array.from(n.speakers,s=>[s.name,s.side]),[['A','left'],['B','right']])
 assert.notEqual(n.speakers[0].id,second.speakers[0].id)
 const initial=n.speakers
 const third=c.addSpeaker(n),fourth=c.addSpeaker(n,'left')
 assert.equal(third.name,'C')
 assert.equal(fourth.name,'D')
 assert.equal(fourth.side,'left')
 assert.equal(c.dialogueSpeaker(n),fourth)
 assert.equal(initial.length,2)
 assert.equal(second.speakers.length,2)
 for(let i=4;i<26;i++)c.addSpeaker(n,'right')
 assert.equal(c.addSpeaker(n).name,'AA')
 assert.equal(c.addSpeaker(n,'center'),false)
})

test('changing speakers and editing, moving and deleting lines preserve history snapshots',()=>{
 const c=setup(),{n}=c,[a,b]=n.speakers
 assert.equal(c.saveDialogueMessage(n,a.id,'  \n'),false)
 assert.equal(c.saveDialogueMessage(n,'missing','xxx'),false)
 const first=c.saveDialogueMessage(n,a.id,'第一句')
 const second=c.saveDialogueMessage(n,b.id,'第二句')
 const third=c.saveDialogueMessage(n,b.id,'第三句')
 const history={...n}
 assert.equal(c.saveDialogueMessage(n,a.id,'x','unknown'),false)
 const edit=c.saveDialogueMessage(n,b.id,'改写后的第一句',first.id)
 assert.equal(edit.id,first.id)
 assert.equal(edit.speakerId,b.id)
 assert.equal(n.messages.length,3)
 assert.equal(n.messages[0],edit)
 assert.equal(history.messages[0].text,'第一句')
 assert.equal(history.messages[0].speakerId,a.id)
 const beforeMove={...n}
 assert.equal(c.moveDialogueMessage(n,first.id,-1),false)
 assert.equal(c.moveDialogueMessage(n,second.id,0),false)
 assert.equal(c.moveDialogueMessage(n,'missing',1),false)
 assert.equal(c.moveDialogueMessage(n,first.id,2),true)
 assert.deepEqual(Array.from(n.messages,m=>m.id),[second.id,third.id,first.id])
 assert.equal(beforeMove.messages[0],edit)
 assert.equal(c.deleteDialogueMessage(n,third.id),true)
 assert.equal(c.deleteDialogueMessage(n,third.id),false)
 assert.equal(history.messages.length,3)
 assert.equal(n.messages.length,2)
 assert.equal(c.removeSpeaker(n,b.id),false)
 assert.equal(c.removeSpeaker(n,a.id),true)
 assert.equal(c.dialogueSpeaker(n),b)
 assert.equal(c.removeSpeaker(n,b.id),false)
 const other=setup()
 assert.equal(other.removeSpeaker(other.n,other.n.speakers[1].id),true)
 assert.equal(other.removeSpeaker(other.n,other.n.speakerId),false)
})

test('dialogue local storage, board duplication and backup preserve roles and multiline text',async()=>{
 const c=setup(),{n,b}=c
 const third=c.addSpeaker(n)
 const text='  你好\n👋 こんにちは\n<a href="#">literal markup</a>  '
 c.saveDialogueMessage(n,third.id,text)
 const beforeChanges=c.packSheet(b).doc.items[0]
 n.speakers=n.speakers.map(s=>s.id===third.id?{...s,name:'夏 · 夏🌙',side:'right'}:s)
 n.showNames=true
 n.title='场景 1'
 c.saveDialogueMessage(n,n.speakers[0].id,'second')
 assert.equal(beforeChanges.messages.length,1)
 assert.equal(beforeChanges.speakers[2].side,'left')
 const backup=JSON.parse(await (await c.boardFile([b],'dialogue.json')).text())
 for(const board of [c.cloneBoard(b),c.imported(backup)[0]]){
   const copy=board.items[0]
   assert.notEqual(copy.id,n.id)
   assert.equal(copy.title,n.title)
   assert.equal(copy.showNames,true)
   assert.equal(copy.messages[0].text,text)
   assert.equal(c.dialogueSpeaker(copy,copy.messages[0].speakerId).name,'夏 · 夏🌙')
   assert.equal(c.dialogueSpeaker(copy).side,'right')
   assert.notEqual(copy.messages,n.messages)
   assert.notEqual(copy.speakers[0],n.speakers[0])
   assert.notEqual(copy.messages[0],n.messages[0])
   c.deleteDialogueMessage(copy,copy.messages[0].id)
   assert.equal(n.messages.length,2)
 }
})

test('dialogue backup validates references and never imports unknown record fields',()=>{
 const c=setup(),{n,b}=c
 c.saveDialogueMessage(n,n.speakerId,'one')
 const raw={app:'diejing',version:1,boards:[b]}
 const load=edit=>{
   const value=structuredClone(raw);edit(value.boards[0].items[0]);return c.imported(value)[0].items[0]
 }
 for(const mutate of [
   t=>t.speakers.push({...t.speakers[0]}),
   t=>t.messages.push({...t.messages[0]}),
   t=>t.speakers[0].side='middle',
   t=>t.speakers[1].id='a" onclick="x',
   t=>t.messages[0].speakerId='missing',
   t=>t.messages[0].text={foo:'bar'},
   t=>t.messages[0].text=' ',
   t=>t.speakers=null
 ])assert.throws(()=>load(mutate))
 const copy=load(t=>{
   t.speakerId='missing';t.showNames='true'
   t.speakers[0].unknown=true;t.messages[0].unknown='hidden'
 })
 assert.equal(copy.speakerId,copy.speakers[0].id)
 assert.equal(copy.showNames,false)
 assert.equal(copy.messages[0].unknown,undefined)
 assert.equal(copy.speakers[0].unknown,undefined)
})
