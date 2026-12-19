'use strict'
const test=require('node:test')
const assert=require('node:assert/strict')
const vm=require('node:vm')
const {readFileSync}=require('node:fs')
const {join}=require('node:path')
const source=f=>readFileSync(join(__dirname,'../web',f+'.js'),'utf8')

function element(){
 return {style:{},classList:{toggle(){},contains(){return false}},setAttribute(k,v){this[k]=v},remove(){this.removed=true},append(){},querySelectorAll:()=>[]}
}
function setup(){
 let seq=0
 const ids=new Map(),$=q=>{if(!ids.has(q))ids.set(q,element());return ids.get(q)}
 const c=vm.createContext({crypto:{randomUUID:()=>String(++seq)},structuredClone,Blob,File:require('node:buffer').File,window:{addEventListener(){}},
   $,drawer:element(),menu:element(),wires:element(),positions:new Map(),panel:'',
   ic:()=>'',btn:()=>'',action:()=>'',
   stopOrbit(){},openPanel(key){c.panel=key;c.paintLinePanel()},closePanel(){c.panel=''},
   ready:true,switching:false,modal:{open:false},gesture:null,AbortController,
   innerWidth:800,innerHeight:600,stopFly(){},endTyping(){},toolsState(){},requestLayout(){},
   stage:{addEventListener(){},getBoundingClientRect:()=>({left:0,top:0})},
   remember(){},save(){},layout(){},cameraNow:null,darkMode:()=>false,themeInk:()=>'black',
   mode:'select',heldSpace:false,atlas:false,finePointer:()=>true,CARD_CONTENT_ZOOM:.2})
 for(const f of ['locale','model','interaction','wires3d'])vm.runInContext(source(f),c,{filename:f+'.js'})
 vm.runInContext(source('app').match(/^const esc=.*$/m)[0],c)
 c.document={createElementNS:element,addEventListener(){},body:{append(field){c.input=field}},
   createElement:()=>({...element(),focus(){},select(){},blur(){this.onblur()}})}
 const vault=source('vault')
 vm.runInContext(vault.slice(vault.indexOf('function handlesFor'),vault.indexOf('function exportName')),c)
 c.b=c.fresh()
 c.here=id=>c.b.items.find(n=>n.id===id)
 c.viewNow=()=>c.b.view
 c.spatialPreview=()=>c.b.view.three&&c.b.view.s<.2
 c.b.items.push(c.make('note',0,0),c.make('plain',200,0))
 return c
}

function writeCaption(c,key,value){
 assert.equal(c.editWireCaption(key),true)
 const field=c.input
 assert.equal(field.id,'wireCaptionEditor')
 field.value=value
 field.onkeydown({key:'Enter',stopPropagation(){},preventDefault(){}})
 assert.equal(field.removed,true)
}

test('editing and clearing a relationship, preserving text through style reset and backup',async()=>{
 const c=setup(),[a,b]=c.b.items
 c.connect(a.id,b.id)
 assert.equal(c.panel,'line');assert.equal(c.b.edges.length,1)
 c.connect(b.id,a.id);assert.equal(c.b.edges.length,1)
 const edge=c.b.edges[0],first=edge.line,key='l:'+a.id+':'+b.id
 const type=s=>writeCaption(c,key,s)
 type(' 目击\n "A" <b> ')
 assert.equal(edge.line.caption,'目击  "A" <b>')
 assert.equal(first.caption,undefined)
 c.openLine(key)
 assert.doesNotMatch(c.drawer.innerHTML,/lineCaption|关系说明|目击/)
 c.setLine('width',5);c.setLine()
 assert.equal(edge.line.width,undefined);assert.equal(edge.line.caption,'目击  "A" <b>')
 const file=await c.boardFile([c.b],'board.json')
 const imported=c.imported(JSON.parse(await file.text()))[0]
 assert.equal(imported.edges[0].line.caption,edge.line.caption)
 assert.equal(c.cloneBoard(imported).edges[0].line.caption,edge.line.caption)
 type(' ');assert.equal(edge.line.caption,undefined)
})
test('reference edge caption and task label survive independently',()=>{
 const c=setup(),[a,b]=c.b.items
 a.type='goal';b.type='list'
 a.rows=[{...c.row('ref','condition'),ref:b.id}]
 c.connect(a.id,b.id)
 writeCaption(c,'r:'+a.id+':'+b.id,'佐证')
 assert.equal(c.b.edges.length,0)
 const row=c.imported({app:'diejing',version:1,boards:[c.b]})[0].items[0].rows[0]
 assert.equal(row.label,'condition');assert.equal(row.line.caption,'佐证')
})

function point(x,y){
 return {x,y,d:0,corners:[{x:x-20,y:y-20},{x:x+20,y:y-20},{x:x+20,y:y+20},{x:x-20,y:y+20}]}
}
function svgNode(ns,tag='svg'){
 const children=[]
 const node={
   ...element(),tag,children,
   style:{removeProperty(k){delete this[k]},setProperty(k,v){this[k]=v}},
   get firstElementChild(){return children[0]},get lastElementChild(){return children.at(-1)},
   insertBefore(child,before){
     child.parent=this
     children.splice(before?children.indexOf(before):children.length,0,child)
   },
   remove(){const list=this.parent.children;list.splice(list.indexOf(this),1)},
   replaceWith(child){this.parent.insertBefore(child,this);this.remove()},
   append(...nodes){for(const n of nodes)this.insertBefore(n,null)},
   querySelector:()=>element(),
   set innerHTML(value){
     // The last two paths in paintStroke are the visible line and its hit area.
     assert.match(value,/class="wireHit"/)
     const body=element();this.append(body,{...element(),previousElementSibling:body})
   }
 }
 node.classList.contains=k=>node.class===k
 return node
}
test('SVG labels stay centred, padded, and above later lines in 2D and 3D without remeasuring on zoom',()=>{
 const c=setup(),[a,b]=c.b.items,key='l:'+a.id+':'+b.id
 const line={},measurements=[]
 c.b.edges=[{a:a.id,b:b.id,line}]
 c.positions.set(a.id,point(50,20));c.positions.set(b.id,point(250,120))
 const ruler={measureText(text){measurements.push([this.font,text]);return {width:120}}}
 Object.assign(c,{wires:svgNode(),gesture:null,cameraMoving:()=>false})
 c.document.createElementNS=svgNode
 c.document.createElement=()=>({getContext:()=>ruler})
 const render=()=>c.renderLines({focal:1000,wheel3D:c.b.view.three})
 render()
 assert.deepEqual({...c.wireCaptionAnchor(key)},{x:150,y:70})
 assert.equal(c.wireCaptionAnchor('missing'),null)
 line.caption='<script>'
 const other=c.make('note',100,200)
 c.b.items.push(other);c.positions.set(other.id,point(100,200))
 c.b.edges.push({a:a.id,b:other.id,line:{}})
 for(const [route,scale,three] of [['straight',.2,false],['curve',1,false],['curve',.5,true],['elbow',3,true]]){
   c.b.view.three=three;c.b.view.s=scale;line.route=route
   render()
   const layer=c.wires.lastElementChild,label=layer.firstElementChild
   assert.equal(layer.class,'wireCaptions')
   assert.equal(label.transform,`translate(150 70) scale(${Math.min(scale,1.5)})`)
   assert.equal(label['data-wire'],key);assert.equal(label['data-a'],'lineEditor')
   const [rect,text]=label.children
   assert.equal(rect.tag,'rect');assert.equal(text.tag,'text')
   assert.deepEqual([rect.x,rect.y,rect.width,rect.height,rect.rx],[-68.5,-13.5,137,27,7])
   assert.equal(text.textContent,'<script>')
   assert.equal(text.style.font,'500 14px system-ui, sans-serif')
   assert.equal(text['text-anchor'],'middle');assert.equal(text['dominant-baseline'],'central')
 }
 assert.deepEqual(measurements,[['500 14px system-ui, sans-serif','<script>']])
 c.b.view.s=1
 c.positions.set(a.id,point(100,100));c.positions.set(b.id,point(120,100))
 render()
 assert.equal(c.wires.lastElementChild.firstElementChild.transform,'translate(110 21) scale(1)')
 assert.deepEqual({...c.wireCaptionAnchor(key)},{x:110,y:21})
 c.positions.get(a.id).outside=c.positions.get(b.id).outside=1;render()
 assert.equal(c.wireCaptionAnchor(key),null)
 assert.equal(c.wires.lastElementChild.firstElementChild.style.display,'none')
 c.b.view.three=false;render()
 assert.equal(c.wires.lastElementChild.firstElementChild.style.display,undefined)
 c.wires.style.transform='matrix(1.5,0,0,1.5,-7,10)'
 c.DOMMatrixReadOnly=class{constructor(){Object.assign(this,{a:1.5,b:0,c:0,d:1.5,e:-7,f:10})}}
 assert.deepEqual({...c.wireCaptionAnchor(key)},{x:158,y:41.5})
 c.wires.style.transform='';c.b.view.s=.199;render()
 assert.equal(c.wires.children.length,2)
 c.b.view.s=1;line.caption='';render()
 assert.equal(c.wires.children.length,2)
 assert.deepEqual({...c.wireCaptionAnchor(key)},{x:110,y:21})
 c.b.edges=[];render()
 assert.equal(c.wireCaptionAnchor(key),null)
})
test('flat zoom compensates the layer only when crossing or exceeding the caption cap',()=>{
 const c=setup(),layer=svgNode()
 c.wires=svgNode();layer.class='wireCaptions';c.wires.append(layer)
 c.adjustWireCaptions(1,.5)
 assert.equal(layer.style['--wire-adjust'],undefined)
 c.adjustWireCaptions(1.25,2)
 assert.equal(layer.style['--wire-adjust'],'scale(0.75)')
 c.adjustWireCaptions(2,3)
 assert.equal(layer.style['--wire-adjust'],'scale('+(2/3)+')')
 c.adjustWireCaptions(2,1.25)
 assert.equal(layer.style['--wire-adjust'],'scale('+(4/3)+')')
 c.adjustWireCaptions()
 assert.equal(layer.style['--wire-adjust'],undefined)
})
test('dense 3D scales the box and hit area together through zoom, motion, theme changes and clearing',()=>{
 const c=setup(),[a,b]=c.b.items,painted=[],boxes=[],fonts=[],key='l:'+a.id+':'+b.id
 c.positions.set(a.id,point(100,100));c.positions.set(b.id,point(400,100))
 let zoom=1
 const ctx=new Proxy({measureText(){fonts.push(this.font);return {width:120}},
   save(){assert.equal(zoom,1)},scale(x,y){assert.equal(x,y);zoom=x},restore(){zoom=1},
   roundRect(...args){boxes.push([this.fillStyle,this.strokeStyle,...[this.lineWidth,...args].map(n=>+(n*zoom).toFixed(3))])},
   fillText(text,x,y){painted.push([this.fillStyle,text,x*zoom,y*zoom])},
   isPointInStroke(){return false}},{
   get:(obj,key)=>obj[key]||(()=>{})})
 const plane={items:[],ctx,dx:2,dy:2,layer:{hidden:false}}
 c.document.createElement=()=>({getContext:()=>ctx})
 c.b.view.three=true
 c.b.edges=[{a:a.id,b:b.id,line:{}}]
 vm.runInContext('wirePlane=plane',Object.assign(c,{plane}))
 const render=(fast=false)=>c.drawRoutes(plane,{cx:250,cy:200,focal:1000},c.relations(),id=>id,fast,0)
 render()
 assert.deepEqual({...c.wireCaptionAnchor(key)},{x:250,y:100})
 assert.equal(c.wireCaptionAnchor('missing'),null)
 c.b.edges[0].line={caption:'身份待核实',pattern:'dash'}
 render()
 assert.deepEqual(boxes[0],['#fff','#bcbcbc',1,181.5,86.5,137,27,7])
 assert.deepEqual(painted[0],['#171b23','身份待核实',250,100])
 assert.equal(c.denseWireAt({x:318,y:110}),key)
 assert.equal(c.denseWireAt({x:250,y:113}),key)
 assert.equal(c.denseWireAt({x:250,y:115}),'')
 c.b.view.s=.2;render()
 assert.deepEqual(boxes[1],['#fff','#bcbcbc',.2,236.3,97.3,27.4,5.4,1.4])
 assert.deepEqual(painted[1],painted[0]);assert.equal(zoom,1)
 assert.deepEqual(fonts,['500 14px system-ui, sans-serif'])
 assert.equal(c.denseWireAt({x:263,y:102}),key)
 assert.equal(c.denseWireAt({x:264,y:102}),'')
 assert.equal(c.denseWireAt({x:250,y:103}),'')
 assert.equal(c.denseWireAt({x:318,y:110}),'')
 render(true);assert.equal(plane.hasCaptions,false)
 assert.equal(c.denseWireAt({x:318,y:110}),'')
 assert.deepEqual({...c.wireCaptionAnchor(key)},{x:250,y:100})
 c.darkMode=()=>true;c.b.view.s=3;render()
 assert.deepEqual(boxes[2],['#262626','#585858',1.5,147.25,79.75,205.5,40.5,10.5])
 assert.equal(c.denseWireAt({x:353,y:120}),key)
 assert.equal(c.denseWireAt({x:354,y:120}),'')
 assert.equal(painted[2][0],'#f7f8fd')
 c.b.view.s=.15;render();assert.equal(plane.hasCaptions,false)
 c.b.view.s=1;c.b.edges[0].line={};c.positions.set(b.id,point(120,100));render()
 assert.equal(plane.items[0].caption,null);assert.equal(painted.length,3)
 assert.deepEqual({...c.wireCaptionAnchor(key)},{x:110,y:21})
})
test('dense drag cache reuses caption measurements, invalidates the bitmap on zoom and drops hidden hits',()=>{
 const c=setup(),[a,b]=c.b.items
 const index=new Map(c.b.items.map(n=>[n.id,n])),drag={ids:new Set([b.id])}
 c.positions.set(a.id,point(100,100))
 c.positions.set(b.id,point(400,300))
 c.b.view.three=true
 c.b.edges=[{a:a.id,b:b.id,line:{caption:'拖动'}}]
 for(let i=0;i<63;i++){
   const id='fixed'+i
   index.set(id,{id});c.positions.set(id,point(400,100+i))
   c.b.edges.push({a:a.id,b:id,line:i===0?{caption:'固定'}:{}})
 }
 let measures=0,zoom=1
 const draws=[]
 const ctx=new Proxy({measureText(){measures++;return {width:120}},
   scale(x){zoom=x},restore(){zoom=1},
   fillText(text){draws.push([text,zoom])},isPointInStroke(){return false}
 },{get:(obj,key)=>obj[key]||(()=>{})})
 c.document.createElement=()=>({getContext:()=>ctx})
 const plane={items:[],ctx,layer:{hidden:false}},lines=c.relations()
 Object.assign(c,{plane,currentScene:()=>({index}),devicePixelRatio:2})
 vm.runInContext('wirePlane=plane',c)
 const render=()=>c.paintWirePlane({cx:250,cy:200,focal:1000},lines,true,drag)
 render();render()
 assert.deepEqual(draws,[['固定',1],['拖动',1],['拖动',1]])
 assert.equal(c.denseWireAt({x:318,y:110}),'l:'+a.id+':fixed0')
 c.b.view.s=.5;render()
 assert.deepEqual(draws.slice(3),[['固定',.5],['拖动',.5]])
 assert.equal(c.denseWireAt({x:318,y:110}),'')
 assert.equal(c.denseWireAt({x:280,y:106}),'l:'+a.id+':fixed0')
 assert.equal(measures,2)
 c.b.view.s=.19;render()
 assert.equal(draws.length,5);assert.equal(plane.hasCaptions,false)
 assert.equal(c.denseWireAt({x:280,y:106}),'')
})
