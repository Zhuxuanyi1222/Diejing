from pathlib import Path
from boards import start,wait,sync_playwright
import sys
def run(pw,m):
 p=start(pw,m,390 if m else 1280,844)
 ev=p.evaluate
 errors=[]
 p.on('pageerror',lambda e:errors.append(str(e)))
 def tap(locator):
  el=p.locator(locator).first
  if m:el.tap()
  else:el.click()
 def drag(dx,dy):
  el=p.locator('#selection [data-a=depthDrag]')
  r=el.bounding_box()
  x=r['x']+r['width']/2;y=r['y']+r['height']/2
  if m:
   client=p.context.new_cdp_session(p)
   for i in range(10):
    k='Start' if not i else 'End' if i==9 else 'Move'
    client.send('Input.dispatchTouchEvent',{'type':'touch'+k,'touchPoints':[] if k=='End' else [{'x':x+dx*i/8,'y':y+dy*i/8,'id':1}]})
   client.detach()
  else:
   p.mouse.move(x,y);p.mouse.down();p.mouse.move(x+dx,y+dy,steps=6);p.mouse.up()
  p.wait_for_timeout(80)
 assert ev('prefs().performanceGlobal&&prefs().performance2D&&prefs().performance3D')
 ev("""()=>{
   Object.assign(data.prefs,{cardGlass:true,autoFile:false,dockGuard:false,motion:true,motionRate:1.75})
   Object.assign(b.view,{three:false,s:1,yaw:-.52,pitch:.27})
   b.items=[Object.assign(make('note',0,0),{size:{w:208,h:156}})]
   applyPrefs();render()
   window.samples=()=>['.documentPill','header .end','#toolbar','#history','#zoomtools','#flip','#drawer','#stage','#dots'].map(k=>{
     const q=getComputedStyle($(k))
     return [k,q.borderRadius,q.boxShadow,q.background,q.backdropFilter,q.transitionDuration,q.maskImage]
   })
   openPanel('preferences')
 }""")
 p.wait_for_timeout(420)
 before=ev("samples()")
 ev("setPref('performance2D')")
 p.wait_for_timeout(400)
 after=ev("samples()")
 assert before==after,[(l,r) for l,r in zip(before,after) if l!=r]
 assert ev("motionAllowed()&&prefs().motion&&getComputedStyle($('.card')).borderRadius==='0px'&&document.documentElement.dataset.uiGlass==='false'")
 if m and 'android' in ' '.join(sys.argv[1:]) and Path('screenshots').is_dir():p.screenshot(path='screenshots/prefs.png',scale='css')
 ev("setPref('performanceGlobal')")
 assert ev("!prefs().performanceGlobal&&!fast2D()&&!fast3D()&&!prefs().performance2D&&!prefs().performance3D")
 tap('[data-key=performanceGlobal]')
 assert ev("prefs().performanceGlobal&&fast2D()&&fast3D()&&prefs().performance2D&&prefs().performance3D")
 assert ev("!$('[data-key=performanceGlobal]').disabled&&$('[data-key=performanceGlobal]').getAttribute('aria-checked')==='true'&&!$('[data-key=performance2D],[data-key=performance3D]')")
 tap('#drawer #panelFoot [data-a=close]')
 p.wait_for_timeout(280)
 assert ev('flushSave()')
 p.reload();wait(p,"ready&&prefs().performanceGlobal&&prefs().performance2D&&prefs().performance3D")
 if m and 'android' in ' '.join(sys.argv[1:]) and Path('screenshots').is_dir():p.screenshot(path='screenshots/plane.png',scale='css')
 assert ev("()=>{switchView();return !!flight&&motionAllowed()}")
 wait(p,"!flight&&b.view.three&&document.documentElement.dataset.performance3d==='true'")
 ev("setPref('performanceGlobal')")
 assert ev("!prefs().performanceGlobal&&!fast2D()&&!fast3D()&&document.documentElement.dataset.performance3d==='false'&&document.documentElement.dataset.cardGlass==='false'")
 assert ev("()=>{switchView();return !!flight&&motionAllowed()}")
 wait(p,'!flight&&!b.view.three')
 print('PASS performance toggle, persistence, old switch ignored, matching interface styles and active transitions',m,flush=True)
 ev("""()=>{
   data.prefs.minZoom=45;data.prefs.autoZoomFloor=false
   b.items=[[-5800,-1600],[5200,1900],[-3400,1850],[4800,-1470]].map(([x,y],i)=>Object.assign(make('note',x,y),{z:i-2,size:{w:250,h:164}}))
   window.itemsState=()=>JSON.stringify(b.items.map(n=>[n.x,n.y,n.z,n.shift]))
   window.fitReady=()=>!flight&&!atlas&&sameFit()&&viewRooms().some(room=>insideRoom(room))
   window.frameNow=()=>[b.view.s,b.view.x,b.view.y,b.view.yaw,b.view.pitch]
   applyPrefs();render()
 }""")
 items=ev('itemsState()')
 key='#zoomtools [data-a=fit]'
 for three in (False,True):
  ev("three=>{Object.assign(b.view,{three,s:1,x:240,y:-117,cz:0});render()}",three)
  tap(key)
  wait(p,"!flight&&!atlas&&sameFit()")
  assert ev("fitReady()&&b.view.s<.45&&prefs().minZoom===45&&!$('body>main').inert"),ev("[frameNow(),viewRooms(),[...positions.values()].map(p=>p.corners.map(t=>[t.x,t.y]))]")
  assert ev('itemsState()')==items
  pose=ev('frameNow()')
  tap(key)
  wait(p,"!!atlas&&!!$('#leaveAtlas')&&$('body>main').inert")
  tap('#leaveAtlas')
  assert ev('frameNow()')==pose
  assert ev("!atlas&&!fitted&&!fitButton.hasAttribute('data-preview-ready')")
  tap(key)
  wait(p,"sameFit()&&!flight")
  ev('zoomTo(b.view.s*1.4)')
  assert ev('!fitted&&b.view.s<.45')
  tap(key);tap(key);wait(p,"!!atlas&&!flight")
  tap('#leaveAtlas')
  ev('zoomTo(1);zoomTo(.01)')
  assert ev("Math.abs(b.view.s-.45)<1e-7&&!atlas")
 print('PASS fit under floor, editable view, preserved poses, re-arm and quick taps',m,flush=True)
 ev("""()=>{
   Object.assign(b.view,{three:true,yaw:-.32,pitch:.21,x:0,y:0,cz:0,s:1})
   b.items=[Object.assign(make('note',0,0),{z:.4,size:{w:212,h:161}})]
   undoStack.length=0;redoStack.length=0;render();pickCard(b.items[0])
   window.depthState=()=>[b.items[0].x,b.items[0].y,b.items[0].z+(b.items[0].shift||0),undoStack.length]
 }""")
 assert ev("$('#selection [data-a=depthDrag]').getAttribute('aria-orientation')==='horizontal'")
 a=ev('depthState()')
 drag(0,-55)
 assert ev('depthState()')==a
 drag(58,-6)
 c=ev('depthState()')
 assert c[:2]==a[:2] and c[2]>a[2] and c[3]==1,(a,c)
 drag(-42,1)
 d=ev('depthState()')
 assert d[2]<c[2] and d[3]==2 and d[:2]==a[:2],d
 ev('historyStep()')
 assert ev('depthState()')==c
 ev('historyStep()')
 assert ev('depthState()')==a
 print('PASS horizontal Z only and undo',m,flush=True)
 assert not errors,errors
 p.context.browser.close()
with sync_playwright() as pw:
 for mobile in (True,False):run(pw,mobile)
