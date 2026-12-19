from boards import start,wait,sync_playwright
from pathlib import Path
import sys,math
def exercise(pw,m):
 p=start(pw,m,390 if m else 1220,844 if m else 800)
 ev=p.evaluate
 errors=[]
 p.on('pageerror',lambda e:errors.append(str(e)))
 def tap(sel):
  a=p.locator(sel).first
  if m:a.tap()
  else:a.click()
 def drag(x,y,dx,dy):
  if m:
   s=p.context.new_cdp_session(p)
   for k in range(10):
    t='Start' if not k else 'End' if k==9 else 'Move'
    s.send('Input.dispatchTouchEvent',{'type':'touch'+t,'touchPoints':[] if k==9 else [{'x':x+dx*k/8,'y':y+dy*k/8,'id':1}]})
    p.wait_for_timeout(16)
  else:
   p.mouse.move(x,y);p.mouse.down();p.mouse.move(x+dx,y+dy,steps=7);p.mouse.up()
  p.wait_for_timeout(80)
 ev("""m=>{
 Object.assign(data.prefs,{motion:true,motionRate:1.5,snap:false});applyPrefs()
 b.items=[Object.assign(make('note',-198,-30),{title:'A',text:'A',z:.8,manualLayer:true}),Object.assign(make('note',207,85),{title:'B',text:'B',z:-.7,manualLayer:true})]
 b.edges=[{a:b.items[0].id,b:b.items[1].id,line:{color:'#993399'}}]
 Object.assign(b.view,{x:23,y:-5,s:m?.39:1.12,yaw:-.61,pitch:.41,cz:34})
 render()
 window.rectangles=()=>b.items.flatMap(n=>{const r=elements.get(n.id).getBoundingClientRect();return [r.x,r.y,r.width,r.height]})
 window.frames=[]
 const old=projectCamera
 projectCamera=function(v,...a){old(v,...a);frames.push([performance.now(),v._blend,v.yaw,v.x,v.y,v.s,rectangles()])}
 }""",m)
 initial=ev("rectangles()")
 assert ev("!$('[data-a=snapView]')&&!$('#angle')&&$('#orbitPod').hidden")
 tap('#flip')
 wait(p,'!flight&&b.view.three')
 frames=ev('frames')
 print('frames',len(frames),[round(a[1],2) for a in frames])
 assert len(frames)>=4 and frames[0][1]==0 and frames[-1][1]>.80
 assert max(abs(x-y) for x,y in zip(initial,frames[0][-1]))<.2,(initial,frames[0])
 for ts,k,yaw,x,y,s,_ in frames:
  assert [x,y]==[23,-5] and abs(s-(.39 if m else 1.12))<.0001
 assert ev("!!$('.wire3D')&&!$('#orbitPod').hidden&&$$('#orbitHud button').length===1&&!$('#angle')")
 orb=p.locator('#sphere').bounding_box();play=p.locator('[data-a=spin]').bounding_box()
 assert play['y']>=orb['y']+orb['height']-1 and abs(play['x']+play['width']/2-orb['x']-orb['width']/2)<2
 ev("frames.length=0")
 tap('#flip');wait(p,'!flight&&!b.view.three')
 assert ev("frames.length>3&&!!$('.flatWire')&&!$('.wire3D')&&$('#orbitPod').hidden")
 assert ev('rectangles()')==initial
 ev("Object.assign(b.view,{yaw:0,pitch:0});data.prefs.motion=false;applyPrefs()")
 tap('#flip')
 assert ev("b.view.three&&cameraNow.frontPlane&&!flight")
 assert ev('rectangles()')==initial,(initial,ev('rectangles()'))
 tap('article.note')
 wait(p,"!!$('#selection [data-a=depthDrag]')")
 r=p.locator('[data-a=depthDrag]').bounding_box()
 print('Z handle',r)
 if 'android' in sys.argv[1] and m:p.screenshot(path='qa104p15/flat.png',scale='css')
 initial_xyz=ev('[b.items[0].x,b.items[0].y,depth(b.items[0]),depth(b.items[1])]')
 drag(r['x']+r['width']/2,r['y']+r['height']/2,0,-61)
 xyz=ev('[b.items[0].x,b.items[0].y,depth(b.items[0]),depth(b.items[1])]')
 assert xyz[:2]==initial_xyz[:2] and xyz[2]>initial_xyz[2]+20 and xyz[3]==initial_xyz[3],(xyz,initial_xyz)
 assert ev('rectangles()')==initial
 ev("historyStep()")
 assert abs(ev('depth(b.items[0])')-initial_xyz[2])<.001
 ev("historyStep(false);changeMode('select');layout()")
 assert abs(ev('depth(b.items[0])')-xyz[2])<.001
 drag(orb['x']+orb['width']/2,orb['y']+orb['height']/2,-22,-13)
 assert abs(ev("b.view.yaw"))>.3
 tap('[data-a=spin]');wait(p,'!!rotationFrame')
 p.wait_for_timeout(110)
 tap('[data-a=spin]');wait(p,'!rotationFrame')
 ev("Object.assign(b.view,{yaw:Math.PI,pitch:0});layout()")
 assert ev("$$('.onBack .backPanel').length===2")
 ev("Object.assign(b.view,{yaw:-.6,pitch:.4});layout();data.prefs.motion=true;applyPrefs();frames.length=0;switchView()")
 wait(p,"frames.length>=3")
 diff=ev("""()=>{const a=rectangles();switchView();const r=rectangles();return Math.max(...r.map((v,i)=>Math.abs(v-a[i])))}""")
 assert diff<.1,diff
 wait(p,"!flight&&b.view.three")
 if 'android' in sys.argv[1] and m:p.screenshot(path='qa104p15/view.png',scale='css')
 assert not errors,errors
 assert ev('flushSave()')
 p.reload();wait(p,"ready&&positions.size===2")
 assert abs(ev('depth(b.items[0])')-xyz[2])<.001
 p.context.browser.close()
 print("PASS orbit, single button, projection, free Z, history, reload, two-way transition and reversal",m)
with sync_playwright() as pw:
 for m in (True,False):exercise(pw,m)

