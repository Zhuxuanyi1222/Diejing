'use strict'
const test=require('node:test')
const assert=require('node:assert/strict')
const {webcrypto}=require('node:crypto')
const vm=require('node:vm')
const {readFileSync}=require('node:fs')
const {join}=require('node:path')
const source=name=>readFileSync(join(__dirname,'..','web',name),'utf8')
const noop=()=>{}

// A small in-memory fixture for the editor's actual markup, selectors and
// delegated events. No browser, storage, timer or third-party DOM is required.
function fixture(document){
 class Element {
   constructor(tag,attrs={},parent=null){
     this.tagName=tag.toUpperCase();this.attrs=attrs;this.parentElement=parent
     this.value=attrs.value||'';this.type=attrs.type;this.children=[];this.events={};this.dataset={}
     this.disabled='disabled' in attrs;this.hidden='hidden' in attrs;this.checked='checked' in attrs
     this.style={};this.scrollHeight=80;this.scrollTop=this.scrollLeft=this.offsetLeft=0
     for(const [k,v] of Object.entries(attrs))if(k.startsWith('data-'))this.dataset[k.slice(5)]=v
     const classes=new Set((attrs.class||'').split(' '))
     this.classList={add:k=>classes.add(k),remove:k=>classes.delete(k),contains:k=>classes.has(k),
       toggle:(k,on)=>on?classes.add(k):classes.delete(k)}
   }
   set innerHTML(html){
     this.html=html;this.children=[]
     const stack=[this]
     for(const [,close,tag,raw] of html.matchAll(/<(\/?)([a-z0-9]+)\b([^>]*)>/gi)){
       if(close){stack.pop();continue}
       const attrs=Object.fromEntries(Array.from(raw.matchAll(/([\w-]+)(?:="([^"]*)")?/g),m=>[m[1],m[2]??'']))
       const parent=stack.at(-1),el=new Element(tag,attrs,parent)
       parent.children.push(el)
       if(tag!=='input')stack.push(el)
     }
   }
   get innerHTML(){return this.html}
   setAttribute(k,v){this.attrs[k]=v}
   matches(q){
     if(q.endsWith(':last-child'))return this===this.parentElement.children.at(-1)&&this.matches(q.split(':')[0])
     if(q.startsWith('.'))return this.classList.contains(q.slice(1))
     if(q.startsWith('[')){
       const [k,v]=q.slice(1,-1).replaceAll('"','').split('=')
       return k in this.attrs&&(v===undefined||v===this.attrs[k])
     }
     return this.tagName===q.toUpperCase()
   }
   closest(q){return this.matches(q)?this:this.parentElement?.closest(q)}
   querySelectorAll(q){
     const [part,rest]=q.split(' ')
     const result=this.children.flatMap(el=>el.matches(part)?[el,...el.querySelectorAll(part)]:el.querySelectorAll(part))
     return rest?result.flatMap(el=>el.querySelectorAll(rest)):result
   }
   querySelector(q){return this.querySelectorAll(q)[0]}
   addEventListener(k,f){this.events[k]=f}
   removeEventListener(k){delete this.events[k]}
   emit(k,extra={}){
     const event={target:this,stopPropagation(){this.stopped=true},preventDefault(){this.blocked=true},...extra}
     for(let el=this;el&&!event.stopped;el=el.parentElement)el.events[k]?.(event)
     return event
   }
   focus(){document.activeElement=this}
   blur(){document.activeElement=null;this.emit('change')}
   setSelectionRange(){}
   scrollIntoView(){}
   select(){}
   showModal(){this.open=true}
   close(){this.open=false;document.activeElement=null;this.emit('close')}
 }
 return new Element('dialog')
}
function setup(){
 const document={},modal=fixture(document),history=[]
 const c=vm.createContext({crypto:webcrypto,uiText:s=>s,bindLanguage:f=>f(),modal,document,
   mode:'select',modalCallback:null,endTyping:noop,stopOrbit:noop,stopFly:noop,dismissContext:noop,
   cancelHold:noop,pickCard:noop,titlePool:noop,nameNewCard:noop,toolsState:noop,ic:()=>'',action:()=>'',
   spatialPreview:()=>false,renderCards:noop,saves:0,deferred:0,save:()=>c.saves++,deferSave:()=>c.deferred++,
   remember:()=>history.push({...c.n}),here:id=>c.b.items.find(t=>t.id===id)})
 const run=s=>vm.runInContext(s,c)
 run(source('model.js'))
 run(source('app.js').match(/^const esc=.*$/m)[0])
 const cards=source('cards.js'),start=cards.indexOf('// Dialogue entries')
 assert.notEqual(start,-1)
 run(cards.slice(start))
 c.b=c.fresh();c.n=c.make('dialogue',0,0);c.b.items.push(c.n)
 const open=()=>c.openDialogue(c.n),find=q=>modal.querySelector(q)
 const input=(text,selector='textarea')=>{
   const field=find(selector);field.focus();field.value=text
   field.emit(selector==='textarea'?'input':'change')
 }
 const button=(key,id,side)=>modal.querySelectorAll('[data-talk]').find(el=>el.dataset.talk===key&&
   (id==null||id===(el.dataset.key||el.closest('[data-person]')?.dataset.person))&&el.dataset.side===side)
 const click=(...args)=>{
   const el=button(...args);assert.ok(el,'missing button '+args.join(' '));el.emit('click')
 }
 open()
 return {c,n:c.n,modal,open,find,input,click,button,history}
}

test('role manager adds left and right speakers, renames both and controls name visibility',()=>{
 const {c,n,find,input,click,button}=setup()
 assert.equal(find('.talkToggle input').checked,false)
 const [a,b]=n.speakers
 click('people')
 input('阿明','[data-name="'+a.id+'"]');input('我','[data-name="'+b.id+'"]')
 click('add',null,'left');click('add',null,'right')
 const [,,third,fourth]=n.speakers
 assert.deepEqual(Array.from(n.speakers,s=>s.name),['阿明','我','C','D'])
 click('side',fourth.id,'left')
 assert.deepEqual(Array.from(n.speakers,s=>s.side),['left','right','left','left'])
 click('people')
 click('choose',third.id);input('问题');click('send')
 assert.equal(n.speakerId,b.id)
 input('回答');click('send')
 assert.equal(n.speakerId,third.id)
 assert.equal(find('.talkLog').querySelectorAll('.talkName').length,0)
 assert.equal(find('.talkLog').querySelectorAll('.left').length,1)
 assert.equal(find('.talkLog').querySelectorAll('.right').length,1)
 click('people')
 assert.ok(button('remove',third.id).disabled)
 click('remove',fourth.id)
 assert.equal(n.speakers.length,3)
 const toggle=find('.talkToggle input')
 toggle.checked=true;toggle.emit('change')
 input('新名字 <甲>','[data-name="'+third.id+'"]')
 click('people')
 assert.equal(find('.talkLog').querySelectorAll('.talkName').length,2)
 assert.match(c.dialogueCard(n),/新名字 &lt;甲&gt;/)
 assert.match(c.dialogueCard(n),/我/)
 assert.ok(c.dialogueMatches(n,'新名字'))
})

test('clicking a bubble edits text and authorship, reorders and deletes without losing the draft',()=>{
 const {n,find,input,click,button,history}=setup()
 input('第一句');click('send');input('第二句');click('send')
 const [first,second]=n.messages
 input('草稿')
 button('edit',first.id).querySelector('.talkBubble').emit('click')
 assert.equal(find('textarea').value,'第一句')
 assert.ok(button('up').disabled)
 click('down');assert.ok(button('down').disabled)
 click('up');click('down')
 click('choose',n.speakers[1].id);input('改为右侧');click('send')
 assert.equal(find('textarea').value,'草稿')
 assert.equal(n.messages[0].id,second.id)
 assert.equal(n.messages[1].speakerId,n.speakers[1].id)
 assert.equal(n.messages[1].text,'改为右侧')
 assert.equal(history.at(-1).messages[1].text,'第一句')
 click('edit',second.id);input('取消这个修改');click('cancel')
 assert.equal(n.messages[0].text,'第二句')
 click('edit',second.id);click('delete')
 assert.equal(n.messages.length,1)
 assert.equal(find('textarea').value,'草稿')
})

test('Enter sends, IME and Shift+Enter do not, closing preserves both edits and unfinished text',()=>{
 const {c,n,modal,open,find,input,click}=setup()
 const key=extra=>find('textarea').emit('keydown',{key:'Enter',...extra})
 input(' \n');click('send')
 input('多行\n测试')
 key({shiftKey:true});key({isComposing:true});key({keyCode:229})
 assert.equal(n.messages.length,0)
 assert.ok(key().blocked)
 assert.equal(n.messages[0].text,'多行\n测试')
 input('对话标题','.talkTitle');input('未发出')
 click('edit',n.messages[0].id);input('修改后');click('done')
 assert.equal(modal.open,false)
 assert.equal(n.messages[0].text,'修改后')
 assert.equal(n.dialogueDraft,'未发出')
 assert.equal(c.saves,1)
 open()
 assert.equal(find('textarea').value,'未发出')
 assert.equal(find('.talkTitle').value,'对话标题')
 input('另一份草稿');modal.close()
 assert.equal(n.dialogueDraft,'另一份草稿')
 assert.equal(c.saves,2)
 open();click('send');key({key:'Escape'})
 assert.equal(n.messages[1].text,'另一份草稿')
 assert.equal(n.dialogueDraft,undefined)
 assert.equal(modal.open,false)
})

test('long conversations page backwards and closing stale editors does not save the wrong board',()=>{
 const {c,n,modal,open,find,click,input}=setup()
 modal.close()
 for(let i=0;i<92;i++)c.saveDialogueMessage(n,n.speakerId,'line '+i)
 open()
 assert.equal(find('.talkLog').querySelectorAll('.talkRow').length,80)
 click('earlier')
 assert.equal(find('.talkLog').querySelectorAll('.talkRow').length,92)
 assert.equal((c.dialogueCard(n).match(/class="talkRow /g)||[]).length,6)
 input('last draft')
 c.b=c.fresh();click('send');modal.close()
 assert.equal(c.saves,0)
 assert.equal(n.messages.length,92)
})
