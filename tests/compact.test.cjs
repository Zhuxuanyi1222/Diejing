'use strict'
const test=require('node:test')
const assert=require('node:assert/strict')
const vm=require('node:vm')
const {readFileSync}=require('node:fs')
const {join}=require('node:path')
const source=name=>readFileSync(join(__dirname,'../web',name+'.js'),'utf8')

function setup(){
 let id=0
 const elements=new Map()
 const $=q=>{
   if(!elements.has(q))elements.set(q,{setAttribute(key,value){this[key]=value}})
   return elements.get(q)
 }
 const c=vm.createContext({crypto:{randomUUID:()=>String(++id)},structuredClone,window:{addEventListener(){}},
   $,drawer:{offsetWidth:258,offsetHeight:320,querySelectorAll:()=>[]},menu:{},ic:()=>'',
   panel:'',ready:false,innerWidth:1280,innerHeight:720,
   spatialPreview:()=>false,darkMode:()=>false,stopOrbit(){},remember(){},save(){},layout(){},renderCards(){},
   openPanel(key){c.panel=key;c.paintLinePanel()},renderPanel(){c.paintLinePanel()},
   floatAt(left,top){c.position={left,top}}})
 for(const file of ['locale','model','interaction','wires3d'])vm.runInContext(source(file),c,{filename:file+'.js'})
 vm.runInContext(source('app').match(/^const (?:esc|action|btn)=.*$/gm).join('\n'),c)
 c.document={}
 c.b=c.fresh()
 c.here=id=>c.b.items.find(n=>n.id===id)
 const a=c.make('goal',0,0),b=c.make('progress',200,0)
 a.title='<目标>';b.title='"工作量"'
 c.b.items.push(a,b)
 c.b.edges.push({a:a.id,b:b.id,line:{caption:'only inline'}})
 c.key=vm.runInContext('keyOf(relations()[0])',c)
 return c
}

test('line popup exposes all style controls without a duplicate caption field in every locale',()=>{
 const c=setup()
 for(const lang of ['zh-CN','zh-TW','ja','en']){
   c.setLanguage(lang)
   c.openLine(c.key)
   const html=c.drawer.innerHTML
   assert.doesNotMatch(html,/lineCaption|only inline|undefined|<目标>/)
   assert.match(html,/&lt;目标&gt;/)
   assert.match(html,/&quot;工作量&quot;/)
   assert.equal(html.match(/data-a="wireKind"/g).length,2)
   assert.equal(html.match(/data-a="lineStyle"/g).length,10)
   assert.equal(html.match(/data-a="lineStyle"[^>]+aria-pressed="true"/g).length,3)
   for(const key of ['lineWidth','lineColor','lineHex','lineSample','lineWeight'])assert.ok(html.includes('id="'+key+'"'))
   for(const key of ['close','autoLineColor','removeLine','lineDefault'])assert.ok(html.includes('data-a="'+key+'"'))
   for(const [,attributes] of html.matchAll(/<button ([^>]+)>/g)){
     if(attributes.includes('data-a="lineStyle"'))assert.match(attributes,/aria-label="[^"]+"/)
   }
 }
 c.setLine('color','#336699')
 assert.equal(c.$('[data-a=autoLineColor]')['aria-pressed'],'false')
 c.setLine('color','')
 c.setLine('width',4)
 assert.equal(c.$('[data-a=autoLineColor]')['aria-pressed'],'true')
 assert.equal(c.$('#lineWeight').textContent,'4 px')
 c.switchWireKind(true)
 assert.match(c.drawer.innerHTML,/data-kind="linked" aria-pressed="true"/)
 assert.doesNotMatch(c.drawer.innerHTML,/data-a="removeLine"/)
 c.switchWireKind(false)
 assert.equal(c.b.edges[0].line.caption,'only inline')
 c.b.items[1].type='note'
 c.paintLinePanel()
 assert.doesNotMatch(c.drawer.innerHTML,/data-a="wireKind"/)
})

test('pointer-opened line settings fit near the press on desktop and small screens',()=>{
 const c=setup()
 c.openLine(c.key)
 assert.equal(c.position,undefined)
 c.openLine(c.key,{clientX:200,clientY:160})
 assert.deepEqual(c.position,{left:207,top:167})
 c.openLine(c.key,{clientX:1278,clientY:715})
 assert.deepEqual(c.position,{left:1013,top:388})
 c.innerWidth=320;c.innerHeight=640
 c.drawer.offsetWidth=280;c.drawer.offsetHeight=386
 for(const [clientX,clientY] of [[1,1],[160,320],[319,639]]){
   c.openLine(c.key,{clientX,clientY})
   const {left,top}=c.position
   assert.ok(left>=9&&top>=9&&left+c.drawer.offsetWidth<=311&&top+c.drawer.offsetHeight<=631)
 }
})
