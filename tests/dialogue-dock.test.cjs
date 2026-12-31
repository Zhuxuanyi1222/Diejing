'use strict'
const assert=require('node:assert/strict')
const test=require('node:test')
const vm=require('node:vm')
const {readFileSync}=require('node:fs')
const {join}=require('node:path')
const source=path=>readFileSync(join(__dirname,'..',path),'utf8')

function dock(dir) {
  const app=source(dir+'/app.js'),controls=source('web/controls.js'),cards=source('web/cards.js')
  const area={clientWidth:1280,clientHeight:800},state={order:[],tools:{progress:true,table:true}}
  const context=vm.createContext({
    document:{querySelectorAll:()=>[]},$:()=>area,prefs:()=>state,zoneStyle:()=>state.style||{},
    clamp:(x,lo,hi)=>Math.min(hi,Math.max(lo,x)),item:(a,k,title,extra='')=>`<button data-a="${a}" ${extra}>${title}</button>`,
    divider:'',names:{board:'Board',dialogue:'对话'},uiText:s=>s
  })
  const run=s=>vm.runInContext(s,context)
  run(source('web/icons.js'))
  run(app.match(/^const toolsList=.*$/m)[0])
  run(controls.slice(controls.indexOf('const extraToolDefaults='),controls.indexOf('function toolOrderSettings(')))
  run(cards.match(/^function insertItems\([^]*?^}/m)[0])
  const plan=()=>run('toolPlan(prefs())')
  return {app,area,state,plan,run}
}
for (const shell of ['web','android-web']) {
  test(shell+' dialogue and Board are reachable once across dock and Insert',()=>{
    const {app,area,state,plan,run}=dock(shell)
    assert.match(run("ic('dialogue',22)"),/data-img="dialogue"/)
    assert.match(source('web/toolbar.css'),/ui-icon\[data-img="dialogue"\]/)
    assert.match(app,/\[[^\n]*'dialogue'[^\n]*\]\.includes\(act\)\)return add\(act,loc\)/)
    assert.match(app,/\[[^\n]*'dialogue'[^\n]*\]\.includes\(el.dataset.a\)/)
    for(const width of [212,280,320,360,375,390,412,600,768,1024,1440]) {
      area.clientWidth=width
      for(const hidden of [false,true]) {
        state.tools.dialogue=hidden
        const {order,visible,overflow,size,available}=plan()
        assert.equal(new Set(order).size,order.length)
        assert.ok(size*visible.length<=available)
        if(width>=320&&!hidden){
          assert.ok(visible.includes('dialogue'))
          for(const k of ['goal','pen','board','insert'])assert.ok(visible.includes(k),width+' '+k)
        }
        if(hidden)assert.ok(overflow.includes('dialogue'))
        for(const key of ['board','dialogue']){
          const inMenu=run('insertItems()').split('data-a="'+key+'"').length-1
          assert.equal(Number(visible.includes(key))+inMenu,1)
          assert.equal(run('insertItems(true)').split('data-type="'+key+'"').length-1,1)
        }
      }
    }
  })
  test(shell+' upgrades the old order without overriding future customizations',()=>{
    const {area,state,plan}=dock(shell)
    area.clientWidth=360
    const old=['image','list','board','pen','goal','module','plain','note','insert','progress','table']
    state.order=old
    assert.deepEqual([...plan().order].filter(k=>k!=='dialogue'),old)
    assert.ok(plan().visible.includes('dialogue'))
    state.order=[...old,'dialogue']
    assert.deepEqual([...plan().order],state.order)
    assert.ok(plan().overflow.includes('dialogue'))
    state.order=['dialogue',...old]
    state.style={axis:'column',size:125};area.clientHeight=490
    assert.ok(plan().visible.includes('dialogue'))
  })
}
