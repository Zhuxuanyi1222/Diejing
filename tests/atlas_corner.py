"""Offline checks for the full-screen overview's return control."""
from boards import start, sync_playwright


def exercise(pw, touch):
    p = start(pw, touch, 390 if touch else 1280, 844 if touch else 800)
    ev = p.evaluate
    errors = []
    p.on('pageerror', lambda e: errors.append(str(e)))
    ev("""()=>{
      Object.assign(data.prefs,{motion:false,autoFile:false,dockGuard:false})
      applyPrefs()
      b.items=[make('note',-245,28),make('plain',212,-45)]
      b.items[1].z=1
      window.frameState=()=>JSON.stringify([b.view, b.items.map(n=>[n.id,n.x,n.y,n.z]), [...selected]])
      render()
    }""")
    back = p.locator('#leaveAtlas')

    def check_corner():
        right, bottom, w, h, hit = back.evaluate("""el=>{
          const r=el.getBoundingClientRect()
          return [innerWidth-r.right,innerHeight-r.bottom,r.width,r.height,
             el.contains(document.elementFromPoint(r.left+r.width/2,r.top+r.height/2))]
        }""")
        assert 8 <= right <= 40 and 8 <= bottom <= 40, (p.viewport_size, right, bottom)
        assert w >= 75 and h >= 40 and hit and back.inner_text().strip() == '返回编辑'
        assert ev("!!atlas && $('body>main').inert && document.activeElement===$('#leaveAtlas')")

    try:
        for three in (False, True):
            ev("""three=>{
              Object.assign(b.view,{x:73,y:-23,s:.58,three,cz:38,pitch:.23,yaw:-.53})
              render();pickCard(b.items[0])
            }""", three)
            for key in (None, 'Enter', 'Space'):
                before = ev("frameState()")
                if key:
                    p.keyboard.press('f')
                else:
                    launcher = p.locator('#zoomtools [data-a="fit"]')
                    launcher.tap() if touch else launcher.click()
                    assert ev("!atlas&&sameFit()&&!!document.querySelector('[data-preview-ready]')")
                    before = ev("frameState()")
                    launcher.tap() if touch else launcher.click()
                check_corner()
                if touch and not key:
                    for width,height in ((720,320),(320,568),(390,844)):
                        p.set_viewport_size({'width':width,'height':height})
                        p.wait_for_timeout(65)
                        check_corner()
                if key:
                    p.keyboard.press(key)
                elif touch:
                    back.tap()
                else:
                    back.click()
                assert ev("!atlas&&!$('#leaveAtlas')&&!$('body>main').inert&&document.activeElement===stage")
                assert ev('frameState()') == before
        assert not errors, errors
        print('PASS overview corner, viewport changes, 2D/3D pose and selection, keyboard,',
              'touch' if touch else 'mouse', flush=True)
    finally:
        p.context.browser.close()


if __name__=='__main__':
    with sync_playwright() as pw:
        for mobile in (False,True):
            exercise(pw,mobile)
