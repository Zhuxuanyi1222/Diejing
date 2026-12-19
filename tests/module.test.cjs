'use strict'
const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm')
const {readFileSync,existsSync}=require('node:fs'),{join}=require('node:path')
const {webcrypto}=require('node:crypto'),{Blob,File}=require('node:buffer')

// Load each shell's real card menus, action dispatcher and import/cancel handlers.
// Simulate the file picker and decoder without accessing user files.
function workspace(android){
 const read=name=>{
   const variant=join(__dirname,'..','android-web',name)
   return readFileSync(android&&existsSync(variant)?variant:join(__dirname,'..','web',name),'utf8')
 }
 const nodes=new Map(),noop=()=>{}
 function get(q){if(!nodes.has(q))nodes.set(q,element());return nodes.get(q)}
 function element(){
   return {
     style:{setProperty:noop,removeProperty:noop},classList:{contains:()=>false,toggle:noop,add:noop,remove:noop},
     clientHeight:770,clientWidth:1220,offsetWidth:283,offsetHeight:182,innerHTML:'',childNodes:[],children:[],dataset:{},
     click(){this.clicks=(this.clicks||0)+1},addEventListener(type,fn){this['on'+type]=fn},removeEventListener:noop,
     append:noop,appendChild:noop,insertAdjacentHTML:noop,setAttribute:noop,toggleAttribute:noop,getAttribute:()=>null,
     querySelectorAll:()=>[],querySelector:get,getContext:()=>({}),matches:()=>false,contains:()=>false,
     getBoundingClientRect:()=>({x:0,y:0,left:0,top:0,width:1024,height:780})
   }
 }
 const document={...element(),getElementById:id=>get('#'+id),createElement:element,createElementNS:element,
   body:element(),documentElement:element(),fonts:{}}
 const ctx=vm.createContext({document,navigator:{language:'zh-CN'},crypto:webcrypto,structuredClone,console,
   innerHeight:780,innerWidth:1220,devicePixelRatio:1,performance,localStorage:{getItem:()=>null,setItem:noop},
   matchMedia:()=>({...element(),matches:false}),ResizeObserver:class{observe(){}},setTimeout:noop,clearTimeout:noop,
   requestAnimationFrame:noop,cancelAnimationFrame:noop,addEventListener:noop,removeEventListener:noop,
   URL,Blob,File,TextEncoder,Image:class{}})
 ctx.window=ctx
 const run=(source,filename='module')=>vm.runInContext(source,ctx,{filename})
 for(const [,name] of read('index.html').matchAll(/<script src="([^"]+)"/g)){
   run(read(name).replace('setupConditions();load()','setupConditions()'),name)
 }
 run(`data={prefs:appearance({})};b=fresh();data.boards=[b];ready=true
   for(const name of ['save','pickCard','endTyping','changeMode','stopOrbit','positionMenu',
     'snapCard','separateCards','revealNew','attachToGroup','layout'])window[name]=()=>{}
   renderCards=inspectScene
   newPoint=()=>({x:0,y:0})
   measureImport=async(f,m,item)=>{item.data='data:image/png;base64,AA=='}
   const first=make('module',0,0),box=make('module',200,0),card=make('plain',400,0)
   b.items.push(first,box,card);elements.set(box.id,document.createElement('article'))
   const photo={name:'one.png',type:'image/png',size:1}
   const openBoxMenu=()=>{cardMenu(box,10,20);return menu.innerHTML}
   const select=act=>doAction(act,{dataset:{id:box.id}})
 `)
 return {run,picker:get('#upload')}
}

for(const android of [false,true]){
 const platform=android?'Android':'Windows'
 test(platform+' moves both module commands to its context menu and keeps existing row controls',()=>{
   const {run}=workspace(android)
   for(const folded of [true,false]){
     const face=run('box.folded='+folded+';cardBody(box)')
     assert.doesNotMatch(face,/chooseIn|importIn|收纳卡片|导入图片|miniActions/)
     assert.match(face,/data-a="foldBox"/)
     const menu=run('openBoxMenu()')
     for(const [act,label] of [['chooseIn','收纳卡片'],['importIn','导入图片']]){
       const buttons=menu.match(new RegExp('<button[^>]*data-a="'+act+'"[^>]*>.*?</button>','g'))
       assert.equal(buttons?.length,1)
       assert.ok(buttons[0].includes('data-id="'+run('box.id')+'"')&&buttons[0].includes(label))
     }
   }
   const ordinary=run('cardMenu(card,10,20);menu.innerHTML')
   assert.match(ordinary,/data-a="moveIn"/)
   assert.doesNotMatch(ordinary,/chooseIn|importIn/)
   const choices=run('openBoxMenu();select("chooseIn");menu.innerHTML')
   assert.ok(choices.includes('data-id="'+run('card.id')+'" data-box="'+run('box.id')+'"'))
   run('doAction("stow",{dataset:{id:card.id,box:box.id}})')
   assert.equal(run('card.box'),run('box.id'))
   const face=run('cardBody(box)')
   for(const act of ['peekBox','peekAll','takeOut'])assert.ok(face.includes('data-a="'+act+'"'))
   assert.doesNotMatch(face,/chooseIn|importIn/)
 })
 test(platform+' menu import targets the clicked module and cancellation clears the destination',async()=>{
   const {run,picker}=workspace(android)
   run('openBoxMenu();select("importIn")')
   assert.equal(picker.clicks,1);assert.equal(picker.accept,'image/*')
   await run('addFiles([photo])')
   assert.equal(run('b.items.at(-1).type'),'image')
   assert.equal(run('b.items.at(-1).box'),run('box.id'))
   assert.equal(run('pendingBox'),null)
   run('openBoxMenu();select("importIn")')
   assert.equal(picker.clicks,2)
   picker.oncancel()
   assert.equal(run('pendingBox'),null)
   assert.equal(run('requestPicture'),false)
   await run('add("image");addFiles([photo])')
   assert.equal(run('b.items.length'),5)
   assert.equal(run('b.items.at(-1).type'),'image')
   assert.ok(!run('b.items.at(-1).box'))
 })
}
