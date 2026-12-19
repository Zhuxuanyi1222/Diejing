'use strict'
// Exercise the actual editor with a small synthetic viewport and focus model.
const test=require('node:test')
const assert=require('node:assert/strict')
const {readFileSync}=require('node:fs')
const {join}=require('node:path')
const vm=require('node:vm')
function setup(){
 const events=()=>new EventTarget(),frames=new Map()
 const win=events(),stage=events(),doc=events()
 let seq=0,field=null
 win.visualViewport=Object.assign(events(),{width:500,height:420,offsetLeft:0,offsetTop:0})
 stage.getBoundingClientRect=()=>({left:30,top:40})
 doc.body={append(node){field=node}}
 doc.createElement=type=>({
   type,style:{},offsetHeight:28,setAttribute(k,v){this[k]=v},
   focus(){doc.activeElement=this},select(){this.selected=true},
   blur(){if(doc.activeElement===this){doc.activeElement=null;this.onblur()}},
   remove(){this.removed=true}
 })
 const noop=()=>{}
 const ctx=vm.createContext({
   crypto:{randomUUID:()=>String(++seq)},AbortController,
   window:win,stage,ready:true,panel:'',atlas:false,switching:false,modal:{open:false},
   menu:{classList:{contains:()=>false}},gesture:null,cameraNow:{},spatialPreview:()=>false,
   stopFly:noop,endTyping:noop,requestAnimationFrame:fn=>{frames.set(++seq,fn);return seq},
   cancelAnimationFrame:id=>frames.delete(id),
   dense:false,history:[],paints:0,saves:0,queued:0,
   remember:()=>ctx.history.push(ctx.relations()[0].obj.line),
   requestLayout:()=>ctx.queued++,
   busyCanvas:()=>ctx.dense,save:()=>ctx.saves++
 })
 const run=s=>vm.runInContext(s,ctx)
 for(const f of ['locale','model','interaction','wires3d']){
   run(readFileSync(join(__dirname,'../web',f+'.js'),'utf8'))
 }
 ctx.document=doc
 ctx.renderLines=()=>ctx.paints++
 ctx.b=ctx.fresh()
 ctx.b.items=[ctx.make('note',0,0),ctx.make('note',250,0)]
 ctx.here=id=>ctx.b.items.find(n=>n.id===id)
 const [a,b]=ctx.b.items,edge={a:a.id,b:b.id,line:{width:5,pattern:'dot'}}
 ctx.b.edges.push(edge)
 ctx.wireCaptionAnchor=()=>ctx.anchor
 ctx.anchor={x:220,y:160}
 const open=()=>ctx.editWireCaption(run('keyOf(relations()[0])'))
 const press=(key,extra={})=>field.onkeydown({key,stopPropagation:noop,preventDefault:noop,...extra})
 const flush=()=>{const jobs=[...frames.values()];frames.clear();for(const fn of jobs)fn()}
 return {ctx,run,open,edge,press,flush,get field(){return field}}
}
test('inline caption draft waits for IME, submits once and preserves line style and history',()=>{
 const s=setup(),{ctx,open,edge,press}=s
 assert.equal(open(),true)
 const f=s.field
 assert.ok(f.selected)
 assert.equal(f['aria-label'],'关系说明')
 assert.equal(parseFloat(f.style.left)+parseFloat(f.style.width)/2,250)
 assert.equal(parseFloat(f.style.top)+14,200)
 f.value=' 核验记录 '
 f.oncompositionstart();press('Enter');press('Escape')
 assert.equal(ctx.saves,0)
 f.oncompositionend()
 press('Enter',{keyCode:229});press('Enter',{isComposing:true})
 assert.equal(edge.line.caption,undefined)
 press('Enter')
 assert.equal(ctx.saves,1)
 assert.equal(ctx.paints,1)
 assert.equal(ctx.history.length,1)
 assert.equal(ctx.history[0].caption,undefined)
 assert.equal(edge.line.caption,'核验记录')
 assert.equal(edge.line.pattern,'dot')
 assert.equal(edge.line.width,5)
 assert.equal(ctx.closeWireCaption(),false)
 open();assert.equal(s.field.value,'核验记录')
 s.field.value='草稿';press('Escape')
 assert.equal(edge.line.caption,'核验记录')
 assert.equal(ctx.saves,1)
 open();s.field.value='';s.field.blur()
 assert.equal(edge.line.caption,undefined)
 assert.equal(ctx.saves,2)
 open();s.field.value='   ';s.field.blur()
 assert.equal(ctx.saves,2)
})
test('clamps editor to the keyboard viewport, centers missing anchors, and commits outside',()=>{
 const s=setup(),{ctx,open,flush}=s
 ctx.anchor=null;open()
 const f=s.field,v=ctx.window.visualViewport
 assert.equal(parseFloat(f.style.top)+14,210)
 ctx.anchor={x:800,y:730}
 v.width=220;v.height=150;v.offsetTop=20
 v.dispatchEvent(new Event('resize'));flush()
 assert.ok(parseFloat(f.style.left)+parseFloat(f.style.width)<=212)
 assert.ok(parseFloat(f.style.top)+28<=162)
 f.value='线索'
 ctx.stage.dispatchEvent(new Event('wheel'))
 assert.ok(f.removed)
 assert.equal(ctx.saves,1)
 open();s.field.value='其他';ctx.document.dispatchEvent(new Event('pointerdown'))
 assert.equal(ctx.saves,2)
 assert.equal(ctx.closeWireCaption(),false)
})
test('dense 3D redraw invalidates wire caches and edits ref captions independently',()=>{
 const s=setup(),{ctx,run,open,edge}=s
 ctx.dense=true;ctx.gesture={spatialDrag:{wires:{}}}
 run('wireStyles.set(b.edges[0],{})')
 open();s.field.value='佐证';assert.ok(ctx.closeWireCaption())
 assert.equal(run('wireStyles.has(b.edges[0])'),false)
 assert.equal(ctx.gesture.spatialDrag.wires,null)
 assert.equal(ctx.queued,1)
 assert.equal(ctx.paints,0)
 const row={...ctx.row('ref','保留条件名'),ref:edge.b}
 ctx.b.edges=[];ctx.b.items[0].rows=[row]
 open();s.field.value='说明';s.field.onbeforeinput({inputType:'insertLineBreak',preventDefault(){}})
 assert.equal(row.line.caption,'说明')
 assert.equal(row.label,'保留条件名')
})
test('stale edge, changed board and missing keys never capture an unrelated edit',()=>{
 const s=setup(),{ctx,open,edge}=s
 assert.equal(ctx.editWireCaption('missing'),false)
 open();s.field.value='旧内容';ctx.b.edges[0]={...edge}
 assert.ok(ctx.closeWireCaption());assert.equal(ctx.saves,0)
 open();s.field.value='切换前';ctx.b=ctx.fresh();s.field.blur()
 assert.equal(ctx.saves,0)
 assert.equal(edge.line.caption,undefined)
})
