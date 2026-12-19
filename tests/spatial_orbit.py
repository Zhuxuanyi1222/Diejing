"""Exercise the projected back surface, pointer/keyboard rotation and both transitions."""
from boards import start,wait,sync_playwright

def check(pw,m):
 p=start(pw,m,390 if m else 1190,844 if m else 790)
 ev=p.evaluate
 errors=[]
 p.on('pageerror',lambda exc: errors.append(str(exc)))
 ev("""()=>{
   Object.assign(data.prefs,{motion:false,dockGuard:false,autoFile:false,theme:'light'})
   applyPrefs()
   b.items=[Object.assign(make('note',-165,0),{title:'XYZ',text:'内容'.repeat(500),size:{w:260,h:251}}),
     Object.assign(make('note',165,0),{title:'ABC',text:'内容'.repeat(100),size:{w:260,h:251}})]
   b.edges=[{a:b.items[0].id,b:b.items[1].id}]
   render()
   window.poseCheck=()=>JSON.stringify([b.view,b.edges,b.items])
   window.beforePose=poseCheck()
   SpatialView.open()
   window.sideCheck=(side)=>{
     const cards=$$('.sp-unit').sort((a,z)=>+a.dataset.index- +z.dataset.index)
     return cards.length===2&&cards.every(el=>el.dataset.side===side)&&
       cards.every(el=>{
         const heading=el.querySelector('.sf-heading'),node=heading.firstChild
         const at=i=>{const range=document.createRange();range.setStart(node,i);range.setEnd(node,i+1);return range.getBoundingClientRect().x}
         return at(0)<at(2)&&el.querySelector('.sf-story').textContent===b.items[+el.dataset.index].text
       })&&((cards[0].getBoundingClientRect().left<cards[1].getBoundingClientRect().left)===(side!=='back-y'))
   }
 }""")
 orb=p.locator('.sp-orb')
 assert orb.is_visible()
 orb.focus()
 p.keyboard.press('Home')
 wait(p,"sideCheck('front')")
 client=p.context.new_cdp_session(p)
 def drag(x,y,dx,dy):
  if m:
   def dispatch(kind,points):
    client.send('Input.dispatchTouchEvent',{'type':'touch'+kind,'touchPoints':points})
   dispatch('Start',[dict(x=x,y=y,id=1)])
   for i in range(1,11):
    dispatch('Move',[dict(x=x+dx*i/10,y=y+dy*i/10,id=1)])
   dispatch('End',[])
  else:
   p.mouse.move(x,y);p.mouse.down();p.mouse.move(x+dx,y+dy,steps=10);p.mouse.up()
  p.wait_for_timeout(100)
 r=orb.bounding_box()
 cx=r['x']+r['width']/2;cy=r['y']+r['height']/2
 # Cross the side view using the real sphere handle, then finish a full turn.
 drag(cx,cy,-r['width'],0)
 wait(p,"sideCheck('back-y')")
 box=p.locator('.sp-unit[data-index="0"]').bounding_box()
 x=box['x']+box['width']/2;y=box['y']+box['height']/2
 drag(x,y,0,-50)
 wait(p,"$('.sp-unit[data-index=\"0\"] .sf-face').scrollTop>0")
 ev("$('.sp-unit[data-index=\"0\"] .sf-face').scrollTop=0")
 drag(cx,cy,-r['width'],0)
 wait(p,"sideCheck('front')")
 for i in range(2):
  drag(cx,cy,0,r['height'])
  wait(p,"sideCheck('back-x')" if i==0 else "sideCheck('front')")
 # Rotate by dragging the empty stage, not just by touching the sphere.
 dx=min(p.viewport_size.values())*.69
 drag(24,144,dx,0)
 wait(p,"sideCheck('back-y')")
 drag(24,144,dx,0)
 wait(p,"sideCheck('front')")
 orb.focus()
 p.keyboard.press('End')
 wait(p,"sideCheck('back-y')")
 p.keyboard.press('Home')
 wait(p,"sideCheck('front')")
 ev('SpatialView.close()')
 assert ev("!$('.sp-view')&&poseCheck()===beforePose")
 # Inspect the actual keyframes. The flat side must be unrotated and each
 # projected card must converge to its own position in both directions.
 ev("""()=>{
   Object.assign(data.prefs,{motion:true,motionRate:1})
   applyPrefs();render()
   window.motionStatus=()=>{
     const root=$('#spaceViewer')
     const a=root.querySelector('.sp-unit').getAnimations().find(v=>v.effect.getKeyframes()[0].transform)
     return [root.classList.contains('sp-out'),root.getAnimations().length,a?.effect.getKeyframes().map(f=>f.transform)]
   }
   SpatialView.open()
 }""")
 exitFlag,n,frames=ev('motionStatus()')
 assert not exitFlag and n and frames and frames[0]!=frames[1],frames
 wait(p,"!document.body.classList.contains('sp-blending')&&!$('.sp-unit').getAnimations().length")
 exitFlag,n,rev=ev('()=>{SpatialView.close();return motionStatus()}')
 assert exitFlag and n and rev==frames[::-1],(rev,frames)
 wait(p,"!$('.sp-view')")
 assert ev('poseCheck()===beforePose')
 p.emulate_media(reduced_motion='reduce')
 assert ev("""()=>{SpatialView.open();const count=$('.sp-view').getAnimations({subtree:true}).filter(a=>a.effect.getTiming().duration>0&&a.effect.target.closest('.sp-room')).length;SpatialView.close();return count===0&&!$('.sp-view')}""")
 assert not errors,errors
 print('PASS', 'touch' if m else 'mouse', 'full yaw and pitch, readable back, back scroll, motion both ways, reduced motion, isolation')
 p.context.browser.close()

if __name__=='__main__':
 with sync_playwright() as pw:
  for m in (False,True):check(pw,m)

