from boards import start,wait,sync_playwright
from pathlib import Path
import sys
def exercise(pw,m):
 p=start(pw,m,390 if m else 1200,844 if m else 780)
 ev=p.evaluate
 errors=[]
 p.on('pageerror', lambda e:errors.append(str(e)))
 def tap(sel):
  a=p.locator(sel).first
  if m:a.tap()
  else:a.click()
  p.wait_for_timeout(85)
 ev("""Object.assign(data.prefs,{motion:false,dockGuard:false});applyPrefs()
 b.items=[Object.assign(make('note',-210,0),{title:'One',text:'A',z:1,manualLayer:true}),Object.assign(make('note',220,20),{title:'Two',text:'B',z:-1,manualLayer:true})]
 b.edges=[{a:b.items[0].id,b:b.items[1].id,line:{color:'#993399'}}]
 Object.assign(b.view,{x:23,y:-5,s:.72});render()""")
 state=ev('[b.view.x,b.view.y,b.view.s]')
 assert ev("!!$('.flatWire')")
 tap('#flip')
 print(ev("[b.view, $('#orbitHud').outerHTML.slice(0,130),positions.size]"),errors)
 file='qa104p14/'+('phone' if m else 'desk')
 p.screenshot(path=file+'.png',scale='css')
 assert ev("b.view.three&&!$('#orbitHud').hidden&&!$('#orbitPod').hidden&&!!$('.wire3D')&&!$('.flatWire')&&$$('#orbitHud [data-a=snapView]').length===4")
 assert ev("""(()=>{const a=$('#orbitHud').getBoundingClientRect(),b=$('#sphere').getBoundingClientRect();return a.left>=0&&a.right<=innerWidth&&(a.right<b.left||a.bottom<b.top)})()""")
 for key,yaw,pitch in [('正',0,0),('侧',90,0),('背',180,0),('俯',0,90)]:
  tap('#orbitHud [title="'+key+'视"]')
  assert ev('Math.round(b.view.yaw*180/Math.PI+360)%360')==yaw,ev('b.view')
  assert ev('Math.round(b.view.pitch*180/Math.PI)')==pitch,ev('b.view')
  if yaw==180:
   assert ev("$$('.onBack .backPanel').length===2")
   p.screenshot(path=file+'-back.png',scale='css')
 tap('#orbitHud [data-a=reset3]')
 assert ev("b.view.yaw===-.48&&b.view.pitch===.34")
 ev("$('#angle').value=227;$('#angle').dispatchEvent(new Event('input',{bubbles:true}))")
 wait(p,"$('#degrees').textContent==='227°'")
 tap('#orbitHud [data-a=spin]')
 before=ev("b.view.yaw")
 wait(p,'rotationFrame!==0 && b.view.yaw!=='+str(before))
 tap('#orbitHud [data-a=spin]')
 assert ev('!rotationFrame')
 c=p.locator('#sphere').bounding_box()
 x,y=c['x']+c['width']/2,c['y']+c['height']/2
 old=ev('b.view.yaw')
 if m:
  s=p.context.new_cdp_session(p)
  for k,d in [('Start',0),('Move',-21),('End',-21)]:
   s.send('Input.dispatchTouchEvent',{'type':'touch'+k,'touchPoints':[] if k=='End' else [{'x':x+d,'y':y,'id':1}]})
 else:
  p.mouse.move(x,y);p.mouse.down();p.mouse.move(x-22,y,steps=4);p.mouse.up()
 p.wait_for_timeout(80)
 assert ev('b.view.yaw')!=old
 tap('#orbitHud [title="正视"]')
 wait(p,"b.view.yaw===0 && !$('.onBack')")
 tap('article.note')
 tap('article.note')
 wait(p,"!!$('[contenteditable]')")
 p.keyboard.press('Control+a');p.keyboard.insert_text('Edit3D')
 ev('endTyping();changeMode("select");selected.clear();toolsState()')
 assert ev("b.items[0].text==='Edit3D'||b.items[0].title==='Edit3D'"),ev('b.items[0]')
 ev("data.prefs.motion=true;applyPrefs()")
 tap('#flip')
 wait(p,'!flight&&!b.view.three')
 assert ev('[b.view.x,b.view.y,b.view.s]')==state
 assert ev("$('#orbitHud').hidden&&!!$('.flatWire')&&!$('.wire3D')")
 tap('#flip')
 wait(p,'!flight&&b.view.three')
 assert ev("!!$('.wire3D')&&!$('.flatWire')")
 assert not errors,errors
 p.context.browser.close()
 print('PASS',m)
with sync_playwright() as pw:
 for m in [True,False]:exercise(pw,m)

