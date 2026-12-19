"""Test the full length of the inline gallery scroller and its touch hit area."""
from boards import start,wait,sync_playwright

def check(pw,m):
 p=start(pw,m,390 if m else 1180,844 if m else 768)
 ev=p.evaluate
 errors=[]
 p.on('pageerror',lambda e:errors.append(str(e)))
 ev("""()=>{
   Object.assign(data.prefs,{motion:false,autoFile:false,dockGuard:false})
   applyPrefs()
   b.items=[Object.assign(make('note',0,0),{title:'长正文',text:'正文测试内容。'.repeat(490),memo:'末尾备注',size:{w:322,h:440}})]
   render();SpatialView.open()
   document.querySelector('[data-sp=deck]').click()
 }""")
 wait(p,"$('.sp-center .sp-meter')?.offsetHeight")
 rect=p.locator('.sp-center .sp-meter').bounding_box()
 thumb=p.locator('.sp-center .sp-meter i').bounding_box()
 x=rect['x']+rect['width']/2
 y=thumb['y']+thumb['height']/2
 bottom=rect['y']+rect['height']+2
 if m:
  c=p.context.new_cdp_session(p)
  for i in range(9):
   c.send('Input.dispatchTouchEvent',dict(type='touchStart' if i==0 else 'touchMove',touchPoints=[dict(id=1,x=x,y=y+(bottom-y)*i/8)]))
  c.send('Input.dispatchTouchEvent',dict(type='touchEnd',touchPoints=[]))
 else:
  p.mouse.move(x,y);p.mouse.down();p.mouse.move(x,bottom,steps=9);p.mouse.up()
 wait(p,"""()=>{const el=$('.sp-center .sf-full');return el.scrollTop>0&&el.scrollTop>=el.scrollHeight-el.clientHeight-2}""")
 assert ev("!$('.sp-reader')&&$('.sp-center .sf-annotation').textContent==='末尾备注'")
 ev("""()=>{document.querySelector('[data-sp=map]').click();document.querySelector('[data-sp=deck]').click()}""")
 wait(p,"$('.sp-center .sf-full').scrollTop>1")
 ev("SpatialView.close()")
 assert not errors,errors
 p.context.browser.close()
 print("PASS", "touch" if m else "mouse","dragging scroll indicator to end and retaining scroll position")

if __name__=='__main__':
 with sync_playwright() as pw:
  for m in (False,True):check(pw,m)

