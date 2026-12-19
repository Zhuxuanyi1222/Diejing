"""Animated portal navigation and view cleanup against each offline bundle."""
from boards import start,wait,sync_playwright

def navigation(pw,m):
 p=start(pw,m,390 if m else 1270,844 if m else 795)
 ev=p.evaluate
 errors=[]
 p.on('pageerror',lambda e:errors.append(str(e)))
 def click(sel):
  el=p.locator(sel).first
  el.tap() if m else el.click()
  p.wait_for_timeout(75)
 ev("""()=>{
  Object.assign(data.prefs,{motion:true,dockGuard:false,autoFile:false})
  applyPrefs();render()
  window.parentID=b.id
  createBoardAt()
 }""")
 wait(p,'editor?.slot==="title"')
 p.keyboard.insert_text("下一级")
 p.keyboard.press('Enter')
 wait(p,'b.items[0].childId&&!!boardHeader(b.items[0].childId)')
 assert ev('flushSave()')
 ev('window.childID=b.items[0].childId')
 p.wait_for_timeout(300)
 click('#flip')
 wait(p,"SpatialView.active&&!!$('.sp-unit[data-kind=board]')")
 wait(p,"!$('#spaceViewer').getAnimations().length && !$('.sp-unit').getAnimations().length")
 click('[data-sp=deck]')
 wait(p,"$('#spaceViewer').dataset.mode==='deck'&&!$('.sp-unit').getAnimations().length")
 assert ev("!!$('.sf-heading')&&$('.sf-heading').textContent==='下一级'")
 assert ev("!$('.sp-reader')&&!$('[data-sp=read]')")
 click('.sp-decktools [data-sp=board]')
 wait(p,'b.id===childID&&!switching')
 assert ev("!SpatialView.active&&!$('main').inert&&!b.items.length&&b.parentId===parentID")
 click('#upBoard')
 wait(p,"!switching&&b.id===parentID")
 assert ev('b.items.length===1&&b.items[0].childId===childID')
 ev("""()=>{
    for(let j=0;j<8;j++){SpatialView.open();SpatialView.close()}
 }""")
 wait(p,"!$('.sp-view')&&!SpatialView.active")
 assert ev("!$('.sp-view')&&!$('main').inert&&!document.body.classList.contains('sp-open')")
 assert not errors,errors
 print("PASS","touch" if m else "mouse","animated 3D portal, child navigation, eight open/close cycles")
 p.context.browser.close()
if __name__=='__main__':
 with sync_playwright() as pw:
  for m in (False,True):navigation(pw,m)

