'use strict'
const test = require('node:test')
const assert = require('node:assert/strict')
const vm = require('node:vm')
const { readFileSync, existsSync } = require('node:fs')
const { join } = require('node:path')
const { webcrypto } = require('node:crypto')
const { Blob, File } = require('node:buffer')

// Android replaces some, but not all, of the web assets. Load exactly the
// scripts referenced by each shell, in the order used by that shell.
function harness(android) {
  function read(name) {
    const variant = join(__dirname, '..', 'android-web', name)
    return readFileSync(android && existsSync(variant) ? variant : join(__dirname, '..', 'web', name), 'utf8')
  }
  const nodes = new Map()
  const noop = () => {}
  function get(selector) {
    if (!nodes.has(selector)) nodes.set(selector, element())
    return nodes.get(selector)
  }
  function element() {
    return {
      style: { setProperty:noop, removeProperty:noop },
      classList: { contains:()=>false, toggle:noop, add:noop, remove:noop },
      clientHeight:770, clientWidth:1220, offsetWidth:283, offsetHeight:182,
      innerHTML:'', childNodes:[], children:[], dataset:{}, matches:()=>false,
      focus:noop, select:noop, blur:noop, remove:noop, replaceChildren:noop, append:noop, appendChild:noop, addEventListener:noop, removeEventListener:noop,
      toggleAttribute:noop, setAttribute:noop, getAttribute:()=>null, insertAdjacentHTML:noop, contains:()=>false,
      querySelectorAll:()=>[], querySelector:get, getContext:()=>({}),
      getBoundingClientRect:()=>({left:0,top:0,width:1024,height:780})
    }
  }
  const document = {...element(), getElementById:id=>get('#'+id), createElement:element,
    createElementNS:element, body:element(), documentElement:element(), fonts:{}}
  const context = vm.createContext({
    document, console, structuredClone, AbortController, crypto:webcrypto, navigator:{language:'zh-CN'},
    innerHeight:780, innerWidth:1220, devicePixelRatio:1, performance,
    localStorage:{getItem:()=>null,setItem:noop}, matchMedia:()=>({...element(),matches:false}),
    ResizeObserver:class{observe(){}}, setTimeout:noop, clearTimeout:noop,
    requestAnimationFrame:noop, cancelAnimationFrame:noop, addEventListener:noop, removeEventListener:noop,
    URL, Blob, File, TextEncoder, Image:class{}
  })
  context.window = context
  const run = (source,filename='regression') => vm.runInContext(source, context, {filename})
  const html = read('index.html')
  for (const [,name] of html.matchAll(/<script src="([^"]+)"/g)) {
    const script = read(name)
    if (name === 'app.js') assert.match(script, /setupConditions\(\);load\(\)/)
    run(name === 'app.js' ? script.replace('setupConditions();load()', 'setupConditions()') : script, name)
  }
  // Keep actions, history, cards, menus, metrics and JSON export real. Do not
  // open storage or depend on camera placement, rendering or a native save dialog.
  run("data={prefs:appearance({})};b=fresh();data.boards=[b];ready=true")
  run("for(const name of ['render','renderCards','save','renderPanel','revealNew','pickCard','animateEntry','editHere','endTyping','changeMode','openPanel','stopOrbit','snapCard','separateCards','positionMenu','attachToGroup'])window[name]=()=>{}")
  run("newPoint=()=>({x:10,y:20});flushSave=async()=>true;deliverFile=file=>{window.exported=file}")
  return {run, get, html}
}

function createCards(run) {
  run("doAction('progress');doAction('goal');doAction('goal');const [meterCard,goalCard,secondGoal]=b.items")
  run("const toggle=goal=>doAction('toggleMeterGoal',{dataset:{id:meterCard.id,goal:goal.id}})")
  run("const step=steps=>doAction('setMeterStep',{dataset:{id:meterCard.id,steps:String(steps)}})")
  run("const slider={dataset:{id:meterCard.id,meter:'-1'},style:{setProperty(){}},setAttribute(){},nextElementSibling:{}}")
  run("function drag(tick){slider.value=String(tick);changeInput(slider,false)}")
}


function wireContacts(android){
  const {run}=harness(android)
  run(`
    const cardsForWire=[make('goal',0,0),make('progress',250,0),make('note',500,0)]
    b.items.push(...cardsForWire)
    b.edges.push({a:b.items[0].id,b:b.items[1].id,line:{}},
                 {a:b.items[1].id,b:b.items[2].id,line:{caption:'旧说明'}})
    const wireKeys=relations().map(keyOf)
    // Drive the real contact, timer, context menu and inline editor paths.
    // Keep clocks deterministic, and supply only the viewport and DOM plumbing.
    let now=1000,hold,canvasHit='',onContextMenu
    performance={now:()=>now}
    setTimeout=(fn,ms)=>{if(ms===460)hold=fn}
    stage.addEventListener=(type,fn)=>{if(type==='contextmenu')onContextMenu=fn}
    attachControls()
    menu.hidden=true;cameraNow=null;pendingLayout=0;settling=false
    requestLayout=()=>{};cameraForView=()=>({})
    denseWireAt=()=>canvasHit
    openPanel=key=>{panel=key;paintLinePanel()}
    closePanel=()=>{panel='';lineKey=''}
    toolsState=()=>{}
    document.querySelector('body>header').getBoundingClientRect=()=>({bottom:50})
    const tap=(index,{kind='mouse',x=115,y=160,button=0,holdDown=false,dense=false,cancel=false,wait=80}={})=>{
      now+=wait
      const key=wireKeys[index],wire=!!key&&!dense
      canvasHit=dense?key:''
      const target={
        dataset:wire?{wire:key,a:'lineEditor'}:{},
        closest:q=>wire&&(q==='[data-wire]'||q==='#wires'||q.includes('[data-a]'))?target:null
      }
      const event={type:'pointerdown',target,pointerId:29,pointerType:kind,button,clientX:x,clientY:y,preventDefault(){}}
      startContact(event)
      if(holdDown){now+=460;hold()}
      endPointer({...event,type:cancel?'pointercancel':'pointerup'})
      if(button===2&&!b.view.three)onContextMenu({...event,type:'contextmenu'})
      // A browser compatibility click following pointerup is not a second tap.
      if(wire&&!cancel&&!button)doAction('lineEditor',target)
      return wireCaptionEditor?.key||panel||''
    }
  `)
  return run
}

function near(actual,expected) {
  assert.ok(Math.abs(actual-expected)<1e-12, actual+' should equal '+expected)
}

for (const android of [false,true]) {
  const platform = android ? 'Android' : 'Windows'
  test(platform+' keeps the original goal board, toolbar, insert menu and card face', () => {
    const {run,get,html} = harness(android)
    assert.equal(run('typeof appBack'), android?'function':'undefined')
    assert.match(html, /<title>叠境 · 目标画布<\/title>/)
    assert.match(html, /目标总览/)
    assert.equal(run('names.goal'), '目标')
    assert.equal(run('names.clue'), undefined)
    assert.equal(run('b.items.length'), 0)
    assert.match(run("glassSetting({glass:true,material:'clear'})"), /高透明玻璃/)
    for (const width of [320,390,768,1280]) {
      get('#area').clientWidth = width
      const {visible,size,available} = run('toolPlan(prefs())')
      assert.ok(size*visible.length<=available)
      if (width>=768) assert.deepEqual([...visible], ['plain','note','list','image','pen','board','module','dialogue','goal','insert'])
      const menu = run('insertItems()')
      for (const key of ['progress','group','link','file','table']) {
        assert.ok(!visible.includes(key))
        assert.equal(menu.split('data-a="'+key+'"').length, 2)
      }
    }
    createCards(run)
    assert.match(run("cardBody(make('plain',0,0))"), /class="dragTag"/)
    const face = run('cardBody(meterCard)')
    assert.doesNotMatch(face, /data-a="(?:check|linkMeterGoal|meterSteps)"/)
    assert.match(face, /max="100" step="0.1"/)
    run('drag(42.7);changeInput(slider,true)')
    assert.equal(run('meterCard.progress'), 42.7)
    assert.equal(run('meterCard.segments'), undefined)
    assert.match(run('cardBody(meterCard)'), /42\.7%/)
  })

  test(platform+' exposes meter actions only on the meter and drags in integer stops', () => {
    const {run} = harness(android)
    createCards(run)
    const goalMenu = run('cardMenu(goalCard,20,20);menu.innerHTML')
    assert.doesNotMatch(goalMenu, /data-a="(?:linkMeterGoal|meterSteps)"/)
    const meterMenu = run('cardMenu(meterCard,20,20);menu.innerHTML')
    for (const key of ['linkMeterGoal','meterSteps','chooseCondition']) {
      assert.equal(meterMenu.split('data-a="'+key+'"').length, 2, key)
    }
    const options = run("doAction('meterSteps',{dataset:{id:meterCard.id}});menu.innerHTML")
    assert.deepEqual([...options.matchAll(/data-steps="(\d+)"/g)].map(m=>Number(m[1])), [0,3,4,5,100])
    for (const count of [3,4,5,100]) {
      run('step('+count+')')
      assert.equal(run('meterCard.segments'), count)
      const face = run('cardBody(meterCard)')
      assert.ok(face.includes('max="'+count+'"'))
      assert.match(face, /step="1"/)
      for (const tick of [0,1,count-1,count]) {
        run('drag('+tick+')')
        near(run('meterCard.progress'),100*tick/count)
        assert.equal(run('slider.nextElementSibling.textContent'), run('ratioStr('+tick+'/'+count+')'))
      }
      run('changeInput(slider,true)')
    }
    run('step(7)')
    assert.equal(run('meterCard.segments'),100)
    run('step(0);drag(4.2);changeInput(slider,true)')
    assert.equal(run('meterCard.segments'),undefined)
    assert.equal(run('meterCard.progress'),4.2)
    run('historyStep();historyStep()')
    assert.equal(run('b.items[0].segments'),100)
    assert.equal(run('b.items[0].progress'),100)
    run('historyStep(false);historyStep(false)')
    assert.equal(run('b.items[0].progress'),4.2)
  })

  test(platform+' updates several goals while dragging and preserves links in clones and backups', async () => {
    const {run} = harness(android)
    createCards(run)
    const goalChoices = run("doAction('linkMeterGoal',{dataset:{id:meterCard.id}});menu.innerHTML")
    for (const id of run('[goalCard.id,secondGoal.id]')) assert.ok(goalChoices.includes('data-goal="'+id+'"'))
    run('meterCard.progress=42.7;toggle(goalCard);toggle(secondGoal)')
    near(run('metrics(b,goalCard).value'),.427)
    near(run('metrics(b,secondGoal).value'),.427)
    assert.ok(run('!meterCard.conditionOf'))
    run("secondGoal.rows.push({...row('check'),done:true,weight:2})")
    run("doAction('goal');const parentGoal=b.items[3];parentGoal.rows.push({...row('ref'),ref:goalCard.id})")
    run('step(3)')
    near(run('meterCard.progress'),100/3)
    // Mount separate goal rings to check live repaint *before* the change
    // event. Recomputing metrics alone would not catch stale on-screen values.
    run("for(const goal of [goalCard,secondGoal,parentGoal]){const ring={},tile={};elements.set(goal.id,{ring,tile,classList:{toggle(){}},querySelector:q=>q==='.readout'?ring:tile})}")
    for (const tick of [0,1,2,3,2]) {
      run('drag('+tick+')')
      for (const goal of ['goalCard','parentGoal']) {
        near(run('metrics(b,'+goal+').value'), tick/3)
        assert.equal(run('metrics(b,'+goal+').complete'),tick===3)
      }
      near(run('metrics(b,secondGoal).value'), (2+tick/3)/3)
      for (const goal of ['goalCard','secondGoal','parentGoal']) {
        assert.equal(run('elements.get('+goal+'.id).ring.outerHTML'),run('donut(metrics(b,'+goal+'))'))
        const row=run('elements.get('+goal+'.id).tile.outerHTML')
        if(goal==='parentGoal')assert.equal(row,run('rowHtml(metrics(b,parentGoal).parts[0],0,parentGoal)'))
        else assert.equal(row,undefined,'an independent meter must not create a visible goal row')
      }
    }
    run('changeInput(slider,true)')
    run('const cloned=cloneBoard(b)')
    await run('exportData()')
    const json = await run('exported.text()')
    const backup = JSON.parse(json)
    assert.equal(backup.app, 'diejing')
    assert.equal(backup.version, 1)
    run('const restored=imported('+JSON.stringify(backup)+')[0]')
    for (const name of ['cloned','restored']) {
      const [meter,first,second,parent] = run(name+'.items')
      assert.notEqual(meter.id,run('meterCard.id'))
      assert.equal(meter.segments,3)
      assert.equal(first.rows[0].ref,meter.id)
      assert.equal(second.rows[0].ref,meter.id)
      assert.equal(parent.rows[0].ref,first.id)
      near(run('metrics('+name+','+name+'.items[3]).value'),2/3)
      near(run('metrics('+name+','+name+'.items[2]).value'),8/9)
    }
    run('toggle(goalCard);drag(1)')
    assert.equal(run('goalCard.rows.length'),0)
    assert.equal(run('metrics(b,parentGoal).value'),0)
    near(run('metrics(b,secondGoal).value'),7/9)
    near(run('metrics(cloned,cloned.items[3]).value'),2/3)
    run('changeInput(slider,true);toggle(secondGoal)')
    assert.equal(run('secondGoal.rows.length'),1)
    assert.equal(run('metrics(b,secondGoal).value'),1)
    near(run('meterCard.progress'),100/3)
  })
}

test('linking then packing a meter reuses the weighted condition and preserves its label', () => {
  const {run}=harness()
  createCards(run)
  run(`step(3);drag(2);changeInput(slider,true);toggle(goalCard);toggle(secondGoal)
       const linked=goalCard.rows[0]
       linked.weight=4;linked.line={caption:'工作量'}
       addConditionCard(goalCard,meterCard);syncConditions()`)
  assert.equal(run('goalCard.rows.length'),1)
  assert.equal(run('goalCard.rows[0]===linked'),true)
  assert.equal(run('linked.kind'),'number')
  assert.equal(run('linked.total'),3)
  assert.equal(run('linked.now'),2)
  assert.equal(run('linked.line.caption'),'工作量')
  assert.equal(run('linked.weight'),4)
  near(run('metrics(b,secondGoal).value'),2/3)
  run('linked.now=1;syncConditions()')
  near(run('metrics(b,secondGoal).value'),1/3)
  run('conditionPosition=()=>{};releaseCondition(goalCard,linked)')
  assert.equal(run('meterCard.conditionOf'),null)
  assert.equal(run('meterCard.segments'),3)
  near(run('meterCard.progress'),100/3)
})

test('a progress card can create its first goal, and associations survive localized menus', () => {
  const {run}=harness(true)
  run(`doAction('progress');const meter=b.items[0];meter.progress=50
       doAction('newMeterGoal',{dataset:{id:meter.id}})
       const newGoal=b.items[1]`)
  assert.equal(run('newGoal.type'),'goal')
  assert.equal(run('newGoal.rows[0].ref===meter.id'),true)
  near(run('metrics(b,newGoal).value'),.5)
  for(const lang of ['en','ja','zh-TW','zh-CN']){
    run('setLanguage('+JSON.stringify(lang)+')')
    const menu=run('meterMenu(meter)')
    assert.ok(menu.includes(run("uiText('关联目标')")))
    assert.ok(menu.includes(run("uiText('拖动步长')")))
    assert.ok(run("relatedChoices(newGoal,0).some(([key])=>key===meter.id)"))
    assert.equal(run("metrics(b,newGoal).value"),.5)
  }
})

for (const android of [false,true]) {
  const platform=android?'Android':'Windows'
  test(platform+' goal actions are on the context menu and do not change checklist commands',()=>{
    const {run}=harness(android)
    createCards(run)
    run("const checklist=make('list',0,0);b.items.push(checklist);const argsFor=c=>({dataset:{id:c.id}})")
    const face=run("cardBody(goalCard)")
    assert.doesNotMatch(face,/data-a="(numericProgress|newTask)"/)
    assert.doesNotMatch(face,/data-a="(?:details|chooseCondition)"|class="miniActions"/)
    const controls=run('cardMenu(goalCard,25,25);menu.innerHTML')
    assert.match(controls,/data-a="details"/)
    assert.match(controls,/data-a="chooseCondition"/)
    assert.match(run('cardBody(checklist)'),/data-a="newTask"/)
    for (const locale of ['zh-CN','en','ja','zh-TW']) {
      run('setLanguage('+JSON.stringify(locale)+')')
      const popup=run('cardMenu(goalCard,25,25);menu.innerHTML')
      for(const [act,label] of [['numericProgress','添加数值条件'],['newTask','添加必要条件']]){
        const button=popup.split('data-a="'+act+'"')
        assert.equal(button.length,2)
        const html=button[1].split('</button>')[0]
        assert.ok(html.includes(run("uiText('"+label+"')")))
        assert.ok(html.includes(run('goalCard.id')))
      }
      assert.doesNotMatch(run('cardMenu(checklist,25,25);menu.innerHTML'),/data-a="(?:numericProgress|newTask)"/)
    }
    run("doAction('numericProgress',argsFor(goalCard));doAction('newTask',argsFor(goalCard))")
    assert.equal(run("goalCard.rows.map(r=>r.kind).join(',')"),'number,check')
    assert.equal(run('secondGoal.rows.length'),0)
    assert.doesNotMatch(run('cardBody(goalCard)'),/data-a="(numericProgress|newTask)"/)
    assert.match(run('cardMenu(goalCard,25,25);menu.innerHTML'),/data-a="numericProgress"/)
    run('historyStep()')
    assert.equal(run('here(goalCard.id).rows.length'),1)
    run('historyStep(false)')
    assert.equal(run('here(goalCard.id).rows.length'),2)
  })
  test(platform+' six-dot handles follow card selection without reserving a text column',()=>{
    const {run,html}=harness(android)
    assert.ok(html.includes('href="features.css"'))
    const css=readFileSync(join(__dirname,'..','web','features.css'),'utf8')
    const rows=readFileSync(join(__dirname,'..','web','conditions.css'),'utf8')
    assert.match(css,/\.card:not\(\.chosen\) :is\(\.dragTag,\.conditionHandle\)\{display:none\}/)
    assert.match(css,/:is\(\.ctitle,\.caption\)>\.dragTag,[^{]*\.plain \.inside>\.dragTag\{\s*position:absolute/)
    assert.match(rows,/\.conditionTile button\.conditionHandle\{\s*position:absolute;right:100%/)
    assert.doesNotMatch(rows,/grid-template-columns:\s*\d+px\s+minmax\(/)
    assert.doesNotMatch(css,/\.card\.image:is\(\.chosen,:hover\) \.imageDrag/)
    run(`const textCard=make('plain',0,0),other=make('note',0,0)
         b.items.push(textCard,other)
         for(const n of b.items)elements.set(n.id,{classList:new Set()})
         renderPorts=()=>{}
         selected.add(textCard.id);highlight(true)`)
    assert.equal(run("elements.get(textCard.id).classList.has('chosen')"),true)
    assert.equal(run("elements.get(other.id).classList.has('chosen')"),false)
    run("for(const e of elements.values())e.classList.remove=e.classList.delete;selected.clear();highlight(true)")
    assert.equal(run("elements.get(textCard.id).classList.has('chosen')"),false)
  })
}

for (const android of [false,true]) {
  const platform=android?'Android':'Windows'
  test(platform+' links an unnamed meter or list in either direction without duplicating conditions',async()=>{
    const {run}=harness(android)
    createCards(run)
    run(`const list=make('list',15,18)
      list.rows.push({...row(),done:true},row())
      b.items.push(list)
      meterCard.title='track one';meterCard.progress=25
      const pickType=(a,c,kind)=>doAction('createWire',{dataset:{id:a.id,other:c.id,kind}})
      const changeType=kind=>doAction('wireKind',{dataset:{kind}})
      toast=()=>{}
      connect(meterCard.id,goalCard.id,true,{x:85,y:75})`)
    assert.match(run('menu.innerHTML'), /data-kind="plain"/)
    assert.match(run('menu.innerHTML'), /data-kind="linked"/)
    run(`pickType(meterCard,goalCard,'plain')
         b.edges[0].line.caption='第一期'
         b.edges[0].line.color='#accdee'
         openLine(keyOf(relations()[0]))
         paintLinePanel()`)
    assert.equal(run('goalCard.rows.length'),0)
    assert.match(run('drawer.innerHTML'),/普通关系线/)
    assert.match(run('drawer.innerHTML'),/关联关系线/)
    run("changeType('linked')")
    assert.equal(run('b.edges.length'),0)
    assert.equal(run('selectedLine().ref'),true)
    assert.equal(run('goalCard.rows.length'),1)
    assert.equal(run('selectedLine().obj.line.caption'),'第一期')
    assert.equal(run('selectedLine().obj.line.color'),'#accdee')
    assert.equal(run('selectedLine().obj.line.direction'),'reverse')
    near(run('metrics(b,goalCard).value'),.25)
    assert.doesNotMatch(run('cardBody(goalCard)'),/track one|conditionTile|miniActions/)
    assert.match(run('cardBody(goalCard)'),/25%/)
    assert.doesNotMatch(run('previewInBox(goalCard)'),/track one/)
    assert.match(run('conditionHTML(goalCard)'),/track one/)
    run(`goalCard.rows[0].weight=3
         changeType('plain')
         changeType('plain')`)
    assert.equal(run('goalCard.rows.length'),0)
    assert.equal(run('b.edges.length'),1)
    assert.equal(run('selectedLine().obj.line.caption'),'第一期')
    run(`changeType('linked')
         connect(goalCard.id,list.id,true)
         pickType(goalCard,list,'linked')
         pickType(list,goalCard,'linked')`)
    assert.equal(run('b.edges.length'),0)
    assert.equal(run('goalCard.rows.length'),2)
    assert.equal(run('goalCard.rows[0].weight'),3)
    assert.equal(run('goalCard.rows[1].ref===list.id'),true)
    assert.match(run('cardBody(goalCard)'),/data-ordinal="1"/)
    assert.doesNotMatch(run('cardBody(goalCard)'),/data-ordinal="0"/)
    near(run('metrics(b,goalCard).value'),.3125)
    run('list.rows[1].done=true')
    near(run('metrics(b,goalCard).value'),.4375)
    await run('exportData()')
    const json=await run('exported.text()')
    run('const copy109=imported('+json+')[0]')
    near(run('metrics(copy109,copy109.items[1]).value'),.4375)
    assert.equal(run('copy109.items[1].rows[0].line.caption'),'第一期')
    assert.equal(run('copy109.items[1].rows[1].ref===copy109.items[3].id'),true)
  })
  test(platform+' only a nearby second tap on the same wire or caption starts inline editing',()=>{
    const run=wireContacts(android)
    assert.equal(run('tap(0)'),'')
    assert.equal(run('tap(1)'),'')
    assert.equal(run("tap(1,{kind:'touch'})"),'')
    assert.equal(run("tap(1,{kind:'touch',x:220})"),'')
    assert.equal(run("tap(1,{kind:'touch',x:220,wait:500})"),'')
    assert.equal(run("tap(1,{kind:'touch',x:222})"),run('wireKeys[1]'))
    assert.equal(run('wireCaptionEditor.field.value'),'旧说明')
    run("wireCaptionEditor.field.value='双击更新';wireCaptionEditor.field.onblur()")
    assert.equal(run('b.edges[1].line.caption'),'双击更新')
    assert.equal(run('tap(0)'),'')
    assert.equal(run('tap(0)'),run('wireKeys[0]'))
    assert.equal(run('wireCaptionEditor.field.value'),'')
    run("closeWireCaption('cancel');b.view.three=true")
    assert.equal(run('tap(0,{dense:true})'),'')
    assert.equal(run('tap(0,{dense:true})'),run('wireKeys[0]'))
  })
  test(platform+' a blank tap or cancellation breaks a wire double tap without adding a text card',()=>{
    const run=wireContacts(android)
    for(const gesture of ['tap(0)','tap(-1)','tap(0)','tap(0,{cancel:true})','tap(0)','tap(-1)']){
      assert.equal(run(gesture),'')
      assert.equal(run('b.items.length'),3)
    }
    run('tap(-1)')
    assert.equal(run('b.items.length'),4)
    assert.equal(run('b.items[3].type'),'plain')
  })
  test(platform+' wire right-click, touch hold and menu commands open settings without editing',()=>{
    const run=wireContacts(android)
    assert.equal(run('tap(0);tap(0,{button:2})'),'line')
    assert.equal(run('selectedLine().obj===b.edges[0]'),true)
    assert.doesNotMatch(run('drawer.innerHTML'),/lineCaption|关系说明/)
    assert.equal(run("tap(-1);tap(1,{kind:'touch',holdDown:true})"),'line')
    assert.equal(run('selectedLine().obj===b.edges[1]'),true)
    assert.equal(run('tap(-1)'),'')
    assert.equal(run("b.view.three=true;tap(0,{button:2,dense:true})"),'line')
    assert.equal(run('selectedLine().obj===b.edges[0]'),true)
    run("doAction('lineEditor',{dataset:{wire:wireKeys[1]},closest:()=>null})")
    assert.equal(run('selectedLine().obj===b.edges[1]'),true)
    assert.equal(run('wireCaptionEditor'),null)
  })
}

for (const android of [false,true]) {
  test((android?'Android':'Windows')+' tapping the second card leaves the relation type picker open',()=>{
    const {run}=harness(android)
    createCards(run)
    run(`const target=goalCard, sourceCard=meterCard
         mode='connect';source=sourceCard.id
         flatContact=()=>false;clearHover=()=>{};pendingLayout=0;settling=false
         gesture={type:'wire',id:27,node:target,moved:false,aux:false}
         pointers.set(27,{x:120,y:80})
         endPointer({pointerId:27,type:'pointerup',pointerType:'mouse',button:0,clientX:120,clientY:80})`)
    assert.equal(run('blockClick'),true)
    assert.equal(run('menu.hidden'),false)
    assert.match(run('menu.innerHTML'),/data-kind="linked"/)
    assert.equal(run('b.edges.length+goalCard.rows.length'),0)
  })
}

for(const android of [false,true]){
 const platform=android?'Android':'Windows'
 test(platform+' dialogue creation, actions, search, preview and whole-card history interoperate',()=>{
  const {run}=harness(android)
  run(`
    let opened=null
    openDialogue=n=>{opened=n}
    doAction('dialogue')
    const talk=b.items[0]
  `)
  assert.ok(run("opened===talk&&talk.type==='dialogue'&&talk.speakers.length===2&&!talk.showNames"))
  run(`
    talk.title='案情梳理'
    talk.speakers[0].name='小林'
    saveDialogueMessage(talk,talk.speakers[0].id,'第一部分')
    for(let i=1;i<9;i++)saveDialogueMessage(talk,talk.speakers[i%2].id,'进度 '+i)
    talk.dialogueDraft='明天'
  `)
  const body=run('cardBody(talk)')
  assert.match(body,/data-a="editDialogue"/)
  assert.match(body,/进度 8/)
  assert.doesNotMatch(body,/第一部分|小林|明天/)
  assert.match(run('previewInBox(talk)'),/进度 8/)
  assert.match(run("results('第一部分')"),/案情梳理/)
  assert.match(run("results('小林')"),/案情梳理/)
  assert.match(run('cardEditActions(talk,"")'),/editDialogue/)
  run("opened=null;doAction('editDialogue',{dataset:{id:talk.id}})")
  assert.ok(run('opened===talk'))
  run("remember();saveDialogueMessage(talk,talk.speakers[1].id,'最后一句');historyStep()")
  assert.equal(run('b.items[0].messages.length'),9)
  run("historyStep(false);selected.add(b.items[0].id);toolsState=()=>{};highlight=()=>{};duplicate()")
  assert.equal(run('b.items.length'),2)
  assert.ok(run('b.items[1].messages.length===10&&b.items[0].messages!==b.items[1].messages'))
  assert.equal(run("imported(JSON.parse(JSON.stringify({app:'diejing',version:1,boards:[b]})))[0].items[0].dialogueDraft"),'明天')
 })
 test(platform+' restored pressure strokes stay grouped with individual color and width on export',()=>{
  const {run}=harness(android)
  run(`
    const drawing=inkCard('pen',[[430,25],[470,31]],4,'',[.1,.9])
    drawing.textColor='#fcac09'
    const marker=inkCard('marker',[[-420,60],[-310,64]],20)
    marker.textColor='#105cb9';appendInk(drawing,marker)
    b.items.push(drawing)
    const recovered=imported(JSON.parse(JSON.stringify({app:'diejing',version:1,boards:[b]})))[0].items[0]
  `)
  assert.equal(run('inkStrokes(recovered).length'),2)
  assert.equal(run('recovered.inkParts[0].textColor'),'#105cb9')
  assert.equal(run('recovered.inkParts[0].line'),20)
  assert.equal(run('recovered.pressures[1]'),.9)
  assert.match(run('penBody(recovered)'),/data-ink-index="1"/)
 })
}
