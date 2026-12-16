'use strict'
// Run with jsdom installed. All dimensions and animation timing are local to jsdom.
const fs=require('node:fs'),assert=require('node:assert/strict'),vm=require('node:vm')
const {JSDOM}=require('jsdom')
const asset=name=>fs.readFileSync(__dirname+'/../web/'+name,'utf8')
const dom=new JSDOM(asset('index.html'),{url:'https://local.invalid/',runScripts:'outside-only',pretendToBeVisual:true})
const w=dom.window,doc=w.document,noop=()=>{},errors=[]
const run=code=>vm.runInContext(code,dom.getInternalVMContext(),{filename:'motioncheck.vm.js'})
w.HTMLCanvasElement.prototype.getContext=()=>new Proxy({},{get:()=>()=>({addColorStop:noop})})
Object.assign(w,{matchMedia:()=>({matches:false}),ResizeObserver:class{observe(){}},innerHeight:900,innerWidth:1280})
w.addEventListener('error',e=>errors.push(e.error))
doc.elementsFromPoint=()=>[]
const drawer=doc.querySelector('#drawer'),header=doc.querySelector('body>header')
const head=()=>w.innerWidth<=700?65:84
const panelHeight=()=>Math.min(w.innerHeight-head()-22,({look:444,layout:629,type:590,files:370,canvas:610})[drawer.querySelector('.prefTabs [aria-pressed=true]')?.dataset.page]||302)
const panelWidth=()=>Math.min(w.innerWidth-20,drawer.querySelector('.prefTabs')?408:430)
const proto=w.HTMLElement.prototype
for(const [name,get] of Object.entries({clientHeight:()=>w.innerHeight-head(),clientWidth:()=>w.innerWidth,offsetWidth:()=>255,offsetHeight:()=>145})){
 Object.defineProperty(proto,name,{get})
 Object.defineProperty(drawer,name,{get:()=>drawer.hidden?0:name.endsWith('Width')?panelWidth():panelHeight()})
}
header.getBoundingClientRect=()=>new w.DOMRect(0,0,w.innerWidth,head())
drawer.getBoundingClientRect=()=>new w.DOMRect(parseFloat(drawer.style.left)||0,parseFloat(drawer.style.top)||0,drawer.offsetWidth,drawer.offsetHeight)
proto.scrollIntoView=noop

// Expose both completion APIs, with explicit finish/cancel to test reentrant opens.
const played=[]
proto.animate=function(frames,options){
 const a=new w.EventTarget()
 let resolve,reject
 a.finished=new Promise((ok,fail)=>{resolve=ok;reject=fail})
 a.finished.catch(noop)
 a.playState='running';a.target=this;a.frames=frames;a.duration=Number(options?.duration??options)
 a.effect={target:this,getKeyframes:()=>frames}
 for(const event of ['finish','cancel'])a[event]=()=>{
   if(a.playState!=='running')return
   a.playState=event==='finish'?'finished':'idle'
   if(event==='finish')resolve(a)
   else reject(new w.DOMException('Cancelled','AbortError'))
   const ev=new w.Event(event)
   a.dispatchEvent(ev);a['on'+event]?.(ev)
 }
 played.push(a);return a
}
proto.getAnimations=function({subtree=false}={}){
 return played.filter(a=>a.playState==='running'&&(this===a.target||subtree&&this.contains(a.target)))
}
const frame=()=>new Promise(r=>w.requestAnimationFrame(r))
async function settle(){
 for(let i=0;i<6;i++){
   await frame()
   const live=played.filter(a=>a.playState==='running')
   if(!live.length)return
   for(const a of live)a.finish()
 }
 assert.fail('Animations did not settle')
}
async function transition(code,expected=true){
 const before=played.length
 run(code);await settle()
 const changes=played.slice(before).filter(a=>a.duration>0&&a.frames&&Object.keys(a.frames).length)
 assert.equal(changes.length>0,expected,code+' should '+(expected?'animate':'apply immediately'))
}
function upperRight(){
 const r=drawer.getBoundingClientRect(),gap=w.innerWidth-r.right
 assert(!drawer.hidden&&r.width>0&&r.height>0)
 assert(gap>=0&&gap<=36&&r.left>=0,'drawer must open at right edge, gap='+gap)
 assert(r.top>=head()-2&&r.top<=head()+32&&r.bottom<=w.innerHeight,'drawer must open just below header, top='+r.top)
}
const tab=page=>'doAction("prefTab",drawer.querySelector(".prefTabs [data-page='+page+']"))'
function active(page){
 assert.equal(drawer.querySelector('.prefTabs [aria-pressed=true]')?.dataset.page,page)
 assert(drawer.querySelector('section[data-page='+page+']:not([hidden])'))
}
function palette(theme){
 run('setPref("theme","'+theme+'")')
 const root=doc.documentElement,styles=w.getComputedStyle(root)
 assert.equal(root.dataset.theme,theme)
 assert.equal(w.localStorage.getItem('diejing.theme'),theme)
 assert.equal(drawer.querySelector('.sampleTheme[aria-pressed=true]').dataset.value,theme)
 function rgb(key){
   let value=styles.getPropertyValue(key).trim()
   for(let i=0;i<4&&value.startsWith('var(');i++)value=styles.getPropertyValue(value.slice(4,-1)).trim()
   assert(/^#[0-9a-f]{3,8}$/i.test(value),key+' missing or unsupported: '+value)
   let hex=value.slice(1)
   if(hex.length<=4)hex=hex.split('').map(s=>s+s).join('')
   return [0,2,4].map(i=>parseInt(hex.slice(i,i+2),16))
 }
 const [r,g,b]=rgb('--toggle')
 assert(g<=Math.max(r,b)+8,theme+' enabled switch looks green')
 const [red,green,blue]=rgb('--surface')
 assert(blue<=Math.min(red,green)+4,theme+' 2D surface looks blue')
 assert.equal(red>127,theme==='light')
 const tint=styles.getPropertyValue('--paperTint').trim()
 if(tint&&tint!=='transparent'){
   const [r,g,b]=rgb('--paperTint')
   assert(b<=Math.min(r,g)+4,theme+' 2D overlay looks blue')
 }
}
async function test(){
 for(const tag of doc.querySelectorAll('script[src]'))run(asset(tag.getAttribute('src')))
 await new Promise(r=>setImmediate(r))
 assert(run('ready && prefs().motion'))
 await transition('openPanel("preferences")')
 upperRight();active('look')
 const h=drawer.offsetHeight
 await transition(tab('layout'));upperRight();active('layout')
 assert.notEqual(drawer.offsetHeight,h)
 await transition(tab('files'));active('files');upperRight()
 await transition('closePanel()')
 assert(drawer.hidden&&!run('panel'))
 await transition('openPanel("preferences")')
 run('closePanel();openPanel("preferences")')
 await settle()
 assert.equal(run('panel'),'preferences');upperRight()
 assert.equal(doc.querySelectorAll('#drawer').length,1)
 run(tab('look'));await settle()
 run('setPref("motion")')
 assert.equal(doc.documentElement.dataset.motion,'false')
 await settle()
 await transition(tab('canvas'),false);active('canvas')
 await transition('closePanel()',false);assert(drawer.hidden)
 Object.assign(w,{innerHeight:824,innerWidth:390})
 await transition('openPanel("preferences")',false);upperRight()
 await transition(tab('look'),false);active('look')
 const css=doc.createElement('style');css.textContent=asset('interface.css');doc.head.append(css)
 palette('dark');palette('light')
 run('setPref("motion")');await settle()
 assert.equal(doc.documentElement.dataset.motion,'true')
 await transition('closePanel()');assert(drawer.hidden)
 assert.deepEqual(errors,[])
 console.log('PASS drawer anchor, animated page changes, close/reopen, motion off/on, phone layout and light/dark colors')
}
test().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>w.close())
