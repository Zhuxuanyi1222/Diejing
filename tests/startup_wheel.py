"""Cold-start photo loading, cancellation and selection-aware wheel input."""
from boards import start,wait,sync_playwright

def run(pw,m):
 p=start(pw,m,410 if m else 1180,844)
 ev=p.evaluate
 errors=[]
 p.on('pageerror',lambda err:errors.append(str(err)))
 def hit(selector):
  btn=p.locator(selector).first
  btn.tap() if m else btn.click()
  p.wait_for_timeout(80)
 def settings():
  ev("settingPage='look';openPanel('preferences')")
  hit('[data-a=prefTab][data-page=canvas]')
 key='[data-key=loadPhotosOnStartup]'
 assert ev("prefs().loadPhotosOnStartup===true")
 ev("""async()=>{
   Object.assign(data.prefs,{motion:false,autoFile:false,minZoom:1,dockGuard:false,imagePlaceholders:true})
   applyPrefs()
   const c=document.createElement('canvas');c.width=80;c.height=44
   const mod=Object.assign(make('module',420,0),{folded:true})
   const ctx=c.getContext('2d')
   b.items=Array.from({length:28},(_,i)=>{
     ctx.fillStyle='hsl('+i*12+' 67% 55%)';ctx.fillRect(0,0,80,44)
     const n=Object.assign(make('image',i*2500,0),{title:'图片'+i,size:{w:285,h:164},data:c.toDataURL()})
     if(i>24)n.box=mod.id
     return n
   })
   b.items.push(mod)
   Object.assign(b.view,{x:0,y:0,cz:0,s:1,three:false,yaw:0,pitch:0})
   render();await save();await flushSave()
 }""")
 p.add_init_script("""(()=>{
   window.reads=[];window.batches=0
   const get=IDBObjectStore.prototype.get
   IDBObjectStore.prototype.get=function(k){if(String(k).startsWith('v2:part:'))reads.push(k);return get.apply(this,arguments)}
   document.addEventListener('DOMContentLoaded',()=>{
     const run=runPhotoBatch
     runPhotoBatch=(...a)=>{batches++;return run(...a)}
   })
 })()""")
 p.reload()
 all_done="ready&&!photoGuard.batch&&photoGuard.result==='已载入 28 张图片。'&&b.items.filter(n=>n.type==='image'&&n.data).length===28"
 wait(p,all_done)
 assert ev("reads.length===28&&new Set(reads).size===28&&photoGuard.allIds.size===28&&!photoGuard.blocked.size&&b.items[28].folded&&batches===1"),ev("[reads.length,batches,photoGuard.result]")
 assert ev("$$('img.pic').length===25&&$$('img.pic').every(pic=>pic.naturalWidth===80)")
 ev("""()=>{for(let i=0;i<4;i++){render();switchView();document.dispatchEvent(new Event('visibilitychange'))}}""")
 assert ev("batches===1&&reads.length===28")
 ev("window.parentId=b.id;window.nextSheet=fresh('另一个画布')")
 assert ev('activate(nextSheet,[nextSheet])')
 assert ev("activate(boardHeader(parentId))")
 wait(p,"!switching&&photoGuard.blocked.size===8")
 assert ev("!photoGuard.batch&&batches===1")
 settings()
 assert p.locator(key).get_attribute("aria-checked")=="true"
 hit(key)
 assert ev("!prefs().loadPhotosOnStartup")
 assert ev("flushSave()")
 p.reload()
 wait(p,'ready&&photoGuard.blocked.size===8')
 p.wait_for_timeout(250)
 assert ev("!prefs().loadPhotosOnStartup&&!batches&&!photoGuard.batch&&reads.length<20&&b.items[27]._lazy")
 settings()
 assert p.locator(key).get_attribute("aria-checked")=="false"
 hit('[data-a=loadAllPhotos]')
 wait(p,all_done)
 assert ev('batches===1&&!prefs().loadPhotosOnStartup')
 hit(key)
 assert ev("prefs().loadPhotosOnStartup&&batches===1")
 ev("closePanel();b.view.s=.1999;switchView();layout();save()")
 assert ev("flushSave()")
 p.reload()
 wait(p,"ready&&b.view.three&&!!photoGuard.batch?.resume")
 p.wait_for_timeout(180)
 assert ev("batches===1&&!reads.length&&photoGuard.batch.done===0&&$('#photoStatus').textContent.includes('20%')")
 ev("b.view.s=.20;layout()")
 wait(p,all_done)
 assert ev("batches===1&&reads.length===28")
 ev("b.view.s=.03;layout();save()")
 assert ev('flushSave()')
 p.reload()
 wait(p,"ready&&!!photoGuard.batch?.resume")
 ev("updatePictureAccess('pausePhotos');b.view.s=.6;layout()")
 p.wait_for_timeout(180)
 assert ev("photoGuard.hold&&!reads.length&&!photoGuard.batch&&!$('img.pic')")
 ev("updatePictureAccess('loadAllPhotos')")
 wait(p,all_done)
 assert ev("!photoGuard.hold&&batches===2")
 print("PASS automatic startup, offscreen, folded, opt-out, one-click, switch, 20%, pause and resume",m,flush=True)
 for three in (False,True):
  ev("""three=>{
    clearScene();enterPhotoGuard(b)
    Object.assign(b.view,{s:1,x:0,y:0,cz:0,yaw:three?.09:0,pitch:0,three})
    const a=Object.assign(make('note',0,0),{text:'第一行\\n'.repeat(100),size:{w:250,h:165}})
    const z=make('note',510,0)
    b.items=[a,z];b.edges=[];render()
    window.atCard=()=>$('.card.note .cardContent')
  }""",three)
  for selection in ('none','other','own','ctrl'):
   ev("""sel=>{selected.clear();if(sel!=='none')pickCard(b.items[sel==='other'?1:0]);atCard().scrollTop=0;b.view.s=1;b.view.x=b.view.y=0;layout()}""",selection)
   p.locator('.card.note .cardContent').first.hover()
   if selection=='ctrl':p.keyboard.down('Control')
   p.mouse.wheel(0,75)
   if selection=='ctrl':p.keyboard.up('Control')
   p.wait_for_timeout(225)
   status=ev("[b.view.s,atCard().scrollTop]")
   if selection=='own':assert status[0]==1 and status[1]>0,status
   else:assert status[0]<1 and status[1]==0,(selection,status)
  ev("""()=>{
    selected.clear();b.view.s=1
    const t=Object.assign(make('table',0,0),{size:{w:240,h:205},cells:[Array(14).fill('列名')]})
    b.items=[t];render()
    window.horiz=$('.dataScroll')
    window.tryShift=()=>horiz.dispatchEvent(new WheelEvent('wheel',{shiftKey:true,deltaY:80,bubbles:true,cancelable:true,clientX:innerWidth/2,clientY:innerHeight/2}))
    tryShift()
  }""")
  p.wait_for_timeout(210)
  assert ev("horiz.scrollWidth>horiz.clientWidth+1&&b.view.s<1&&horiz.scrollLeft===0")
  ev("pickCard(b.items[0]);b.view.s=1;layout();tryShift()")
  assert ev("horiz.scrollLeft>0&&b.view.s===1&&!zoomBurst")
  print('PASS wheel on unselected, selected, other selection, Ctrl and horizontal table',m,three,flush=True)
 assert not errors,errors
 p.context.browser.close()
with sync_playwright() as pw:
 for m in (False,True):run(pw,m)
