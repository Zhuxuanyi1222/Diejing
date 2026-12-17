"""Offline checks for persistent controls while a busy canvas moves.

Pass the web root as argv[1]. Add --baseline to report instability without
requiring the older build to meet the new invariants. No FPS or host timing
thresholds are used.
"""
import json
import os
import sys
from playwright.sync_api import sync_playwright

import canvas


EXERCISE = r"""async mobile=>{
  const check=(condition,message)=>{if(!condition)throw Error(message)}
  const tick=()=>new Promise(resolve=>requestAnimationFrame(resolve))
  const openFrame=async()=>{await tick();await tick()}
  // Entering 3D used to change the material of the entire UI in both cases.
  Object.assign(data.prefs,{theme:mobile?'dark':'light',material:mobile?'clear':'frost',
      motion:true,motionRate:1,autoFile:false,dockGuard:false,glass:true,
      glass3D:mobile,performance3D:mobile,contrast:false,cardGlass:true})
  applyPrefs()
  Object.assign(b.view,{three:false,yaw:-.53,pitch:.29,cz:0,gap:71,x:0,y:0,
      s:mobile?.18:.41,front:false,backs:true})
  const c=document.createElement('canvas')
  c.width=640;c.height=400
  const ctx=c.getContext('2d')
  for(let i=0;i<120;i++){
    const n=make(i%6?'note':'image',(i%12-5.5)*282,((i/12|0)-4.5)*182)
    n.size={w:255,h:151};n.z=i%5-2
    if(n.type==='image'){
      ctx.fillStyle='hsl('+i*11+' 71% 49%)';ctx.fillRect(0,0,640,400)
      n.data=c.toDataURL()
    }else{n.title='卡片 '+i;n.text='正文 '.repeat(26)}
    b.items.push(n)
    if(i%6===2)b.edges.push({a:b.items[i-1].id,b:n.id})
  }
  render()
  await document.fonts.ready
  await Promise.all($$('img.pic').map(el=>el.decode()))
  check(await save(),'could not save scene')
  await openFrame()
  check(positions.size===120&&$$('img.pic').length>0,'empty fixture')

  const header=$('header'),zoom=$('#zoomtools'),historyEl=$('#history'),picker=$('#selection')
  const surfaces={board:$('header .documentPill'),actions:$('header .end'),
      toolbar,selection:picker,history:historyEl,zoom,flip:$('#flip')}
  const rect=el=>{const r=el.getBoundingClientRect();return [r.left,r.top,r.width,r.height]}
  const delta=(one,two)=>Math.max(...one.map((x,i)=>Math.abs(x-two[i])))
  const visible=el=>{
    const r=rect(el),style=getComputedStyle(el)
    return el.isConnected&&r[2]>0&&r[3]>0&&style.visibility==='visible'&&
      +style.opacity>.99&&r[0]+r[2]>0&&r[1]+r[3]>0&&r[0]<innerWidth&&r[1]<innerHeight
  }
  const anchored=new Map()
  for(const [key,el] of Object.entries(surfaces)){
    if(el===picker)continue
    check(visible(el),'missing '+key)
    anchored.set(key,rect(el))
  }
  anchored.set('selection',anchored.get('toolbar'))
  const controls=[header,toolbar,historyEl,zoom].flatMap(root=>
    [...root.querySelectorAll('button')].map(button=>({
      root,button,icon:button.querySelector('ui-icon'),box:visible(button)?rect(button):null
    })))
  check(controls.filter(c=>c.icon).length>=12,'missing button icons')
  let focus,phase='setup',samples=0,maxShift=0,percentUpdates=0,allowedWrites=0
  const changed=new Set(),filtered=new Set(),failures=new Set(),drifts={},writes={},unexpected={}
  const materials={}
  function inspect(key,el){
    const pos=delta(anchored.get(key),rect(el))
    if(!visible(el))failures.add(key+' hidden at '+phase)
    maxShift=Math.max(maxShift,pos)
    if(pos>.2)drifts[key]=Math.max(pos,drifts[key]||0)
    const signature=[]
    for(const pseudo of [null,'::before','::after']){
      const style=getComputedStyle(el,pseudo)
      if(pseudo&&['none','normal'].includes(style.content))continue
      const filter=style.backdropFilter||style.webkitBackdropFilter||'none'
      if(filter!=='none')filtered.add(key+(pseudo||'')+' '+filter)
      signature.push([style.backgroundColor,style.backgroundImage,filter])
    }
    if(!materials[key])materials[key]=signature
    if(JSON.stringify(materials[key])!==JSON.stringify(signature))changed.add(key)
  }
  function sample(){
    samples++
    if(document.activeElement!==focus)failures.add('focus lost at '+phase)
    const selecting=selected.size===1
    if(visible(toolbar)===visible(picker)||visible(picker)!==selecting)
      failures.add('incorrect dock visibility at '+phase)
    for(const [key,el] of Object.entries(surfaces)){
      if(el===toolbar&&selecting||el===picker&&!selecting)continue
      inspect(key,el)
    }
    for(const {root,button,icon,box} of controls){
      const key=button.dataset.a
      if(!button.isConnected||!root.contains(button)||button.querySelector('ui-icon')!==icon)
        failures.add('recreated control '+key)
      if(!box||root===toolbar&&selecting)continue
      if(!visible(button))failures.add('hidden button '+key+' at '+phase)
      const d=delta(box,rect(button))
      if(d>.2)drifts[key]=Math.max(d,drifts[key]||0)
      maxShift=Math.max(maxShift,d)
    }
  }
  function focusOnControl(el){
    focus=el;el.focus({preventScroll:true})
    check(document.activeElement===el,'unable to focus control')
  }
  function record(name,records){
    for(const m of records){
      const el=m.target.nodeType===3?m.target.parentElement:m.target
      if(!el)continue
      if(el.id==='percent'&&m.type!=='attributes'&&
         [...m.addedNodes,...m.removedNodes].every(n=>n.nodeType===3)){
        percentUpdates++;continue
      }
      const attr=m.attributeName||m.type
      const item=name+'.'+attr
      writes[item]=(writes[item]||0)+1
      const selecting=['select','deselect','add','undo','redo'].includes(phase)
      // Visibility swaps intentionally replace the creation dock with the
      // selection dock. History changes disabled; the view switch changes glyph.
      if((name==='toolbar'&&el===toolbar&&attr==='hidden'&&selecting)||
         (name==='selection'&&selecting)||
         (name==='history'&&attr==='disabled'&&['add','undo','redo'].includes(phase))||
         (name==='flip'&&phase==='flip')){
        allowedWrites++;continue
      }
      const label=phase+'/'+item
      unexpected[label]=(unexpected[label]||0)+1
    }
  }
  const observers=[]
  for(const [name,root] of Object.entries({header,toolbar,history:historyEl,
      zoom:$('#viewtools'),selection:picker,flip:surfaces.flip})){
    const observer=new MutationObserver(records=>record(name,records))
    observer.observe(root,{subtree:true,childList:true,attributes:true,characterData:true})
    observers.push([name,observer])
  }
  function next(name){
    for(const [zone,observer] of observers)record(zone,observer.takeRecords())
    phase=name
  }
  const step=async()=>{await tick();sample()}
  async function refresh(){
    next('refresh')
    for(let i=0;i<32;i++)toolsState()
    sample();await step()
  }
  const box=stage.getBoundingClientRect(),cx=box.left+box.width*.44,cy=box.top+box.height*.42
  const input=(type,x,y,id=81)=>({type,pointerType:mobile?'touch':'mouse',button:mobile?0:1,
    direct:true,pointerId:id,clientX:x,clientY:y,target:stage,preventDefault(){}})
  async function pan(){
    next('pan')
    const start=b.view.x
    startContact(input('pointerdown',cx,cy))
    check(gesture?.type==='pan','pan did not begin')
    for(let i=1;i<=16;i++){
      moveContact(input('pointermove',cx+7*i,cy+32*Math.sin(i*.35)))
      await step()
    }
    endPointer(input('pointerup',cx+112,cy))
    await step()
    check(!gesture&&b.view.x!==start,'pan did not move')
  }
  async function zoomView(){
    next('zoom')
    const start=b.view.s
    if(mobile){
      startContact(input('pointerdown',cx-60,cy))
      startContact(input('pointerdown',cx+60,cy,82))
      check(gesture?.type==='pinch','missing pinch')
      for(let i=1;i<=10;i++){
        moveContact(input('pointermove',cx-60-i*3,cy))
        moveContact(input('pointermove',cx+60+i*3,cy,82))
        await step()
      }
      endPointer(input('pointerup',cx-90,cy))
      endPointer(input('pointerup',cx+90,cy,82))
    }else{
      for(let i=0;i<12;i++){
        stage.dispatchEvent(new WheelEvent('wheel',{clientX:cx,clientY:cy,deltaY:-19,
            bubbles:true,cancelable:true}))
        await step()
      }
      finishWheel()
    }
    await step()
    check(!gesture&&b.view.s>start+.005,'zoom did not move')
  }
  async function flip(){
    next('flip')
    const was=b.view.three
    switchView();sample()
    while(flight)await step()
    await flushSave();await step()
    check(b.view.three!==was,'view did not change')
  }

  focusOnControl(toolbar.querySelector('[data-a=plain]'));sample()
  await refresh();await pan();await zoomView()
  await flip();await refresh();await zoomView();await flip()
  focusOnControl(surfaces.actions.querySelector('[data-a=preferences]'))
  next('select');pickCard(b.items[65]);sample();await step()
  const selectedButton=picker.querySelector('[data-a=cardMenu]')
  const selectedIcon=selectedButton.querySelector('ui-icon')
  focusOnControl(selectedButton)
  await refresh();await flip()
  next('select')
  for(const n of [b.items[64],b.items[63],b.items[65]]){
    pickCard(n);sample()
    if(selectedButton.querySelector('ui-icon')!==selectedIcon)failures.add('recreated selection icon')
  }
  await step();await flip()
  focusOnControl(zoom.querySelector('[data-a=in]'))
  next('deselect');changeMode('select');sample();await step()
  next('add');doAction('note');sample();await step()
  check(b.items.length===121&&selected.size===1&&!historyEl.querySelector('[data-a=undo]').disabled,'add failed')
  await refresh()
  next('undo');historyStep();sample();await step()
  check(b.items.length===120&&!historyEl.querySelector('[data-a=redo]').disabled,'undo failed')
  next('redo');historyStep(false);sample();await step()
  check(b.items.length===121,'redo failed')
  await flushSave();await step()
  await refresh()
  next('done')
  for(const [,observer] of observers)observer.disconnect()
  return {samples,maxShift,drifts,visibilityOrIdentity:[...failures],backdrops:[...filtered],
    changedSurfaces:[...changed],initialColors:Object.fromEntries(Object.entries(materials).map(([k,v])=>[k,v[0][0]])),
    percentUpdates,writes,allowedWrites,unexpected}
}"""


def exercise(browser,mobile):
    width,height=(390,844) if mobile else (1280,800)
    ctx=browser.new_context(viewport={'width':width,'height':height},
        device_scale_factor=2 if mobile else 1,is_mobile=mobile,has_touch=mobile,
        reduced_motion='no-preference',offline=True,service_workers='block')
    ctx.route('**/*',canvas.route)
    page=ctx.new_page()
    errors=[]
    page.on('pageerror',lambda exc:errors.append(str(exc)))
    page.goto(canvas.ORIGIN+'/index.html')
    canvas.wait_ready(page)
    result=page.evaluate(EXERCISE,mobile)
    print('CHROME',json.dumps({'mobile':mobile,**result},sort_keys=True),flush=True)
    assert not errors,errors
    assert result['percentUpdates']>0 and result['samples']>45
    ctx.close()
    return result


if __name__=='__main__':
    print('ROOT',canvas.WEB,flush=True)
    with sync_playwright() as pw:
        browser=pw.chromium.launch(headless=True,executable_path=os.environ.get('CHROMIUM'),
            args=['--no-sandbox','--disable-dev-shm-usage'])
        results=[exercise(browser,mobile) for mobile in (False,True)]
        browser.close()
    if '--baseline' not in sys.argv:
        for report in results:
            for key in ['drifts','visibilityOrIdentity','backdrops','changedSurfaces','unexpected']:
                assert not report[key],(key,report[key])
        print('PASS stable controls, icons, surfaces, bounds, focus and expected writes only')
