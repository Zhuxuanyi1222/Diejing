"""The right rail fits cards without changing their viewing angle."""
from boards import start,wait,sync_playwright
import sys
from pathlib import Path
def exercise(pw,m):
 p=start(pw,m,390 if m else 1250,844 if m else 790)
 ev=p.evaluate
 errors=[]
 p.on("pageerror",lambda e:errors.append(str(e)))
 def click(sel):
  el=p.locator(sel)
  el.tap() if m else el.click()
  p.wait_for_timeout(85)
 ev("""()=>{
   Object.assign(data.prefs,{motion:false,autoFile:false,dockGuard:false,theme:'light',glass:true,material:'clear'})
   b.title='特别长的画布名称'.repeat(16)
   applyPrefs();render()
 }""")
 click('#flip')
 assert ev("$$('#spaceViewer button').filter(el=>el.offsetWidth).length===1")
 click('[data-sp=leave]')
 ev("""()=>{
   b.items=[[-292,-130],[70,-150],[-292,152],[70,170]].map(([x,y])=>Object.assign(make('note',x,y),{size:{w:290,h:243}}))
   render()
   window.checkVisible=()=>{
     const top=$('.sp-top').getBoundingClientRect().bottom
     const bottom=Math.min($('.sp-zoom').getBoundingClientRect().top,$('.sp-tools').getBoundingClientRect().top)
     return $$('.sp-unit').length===4&&$$('.sp-unit').every(el=>{
        const r=el.getBoundingClientRect()
        return r.top>=top-1&&r.bottom<=bottom+1&&r.left>=0&&r.right<=innerWidth
     })
   }
   window.viewAngle=()=>$('.sp-unit').style.transform.split('rotateX(')[1].split('scale3d')[0]
 }""")
 click('#flip')
 assert ev('checkVisible()')
 assert ev("""getComputedStyle($('[data-sp=turn]')).backgroundColor!==getComputedStyle($('[data-sp=pan]')).backgroundColor""")
 assert ev("$('.sp-top .documentPill').getBoundingClientRect().right<$('.sp-modes').getBoundingClientRect().left")
 assert ev("""[['#flip','.sp-return'],['#zoomtools','.sp-zoom'],['#toolbar','.sp-maptools']].every(([a,b])=>
           ['backgroundColor','borderRadius','boxShadow','color'].every(k=>getComputedStyle($(a))[k]===getComputedStyle($(b))[k]))""")
 p.keyboard.press('ArrowRight');p.keyboard.press('ArrowDown')
 click('[data-sp=lift]')
 angle=ev('viewAngle()')
 for i in range(3):click('[data-sp=in]')
 click('[data-sp=fit]')
 assert ev('checkVisible()')
 assert angle==ev('viewAngle()')
 assert ev("$('[data-sp=lift]').ariaPressed==='true'")
 click('[data-sp=reset]')
 click('[data-sp=deck]')
 p.set_viewport_size(dict(width=780,height=359))
 p.wait_for_timeout(300)
 click('[data-sp=map]')
 assert ev('checkVisible()')
 click('[data-sp=leave]')
 assert ev("!SpatialView.active&&b.items.length===4")
 assert not errors,errors
 print('PASS','touch' if m else 'mouse','long title, empty, materials, camera fit, resize, corner control isolation')
 p.context.browser.close()
if __name__=='__main__':
 with sync_playwright() as pw:
  for m in (False,True):exercise(pw,m)

