"""Wheel, pinch and zoom buttons may cross a fixed limit until all faces fit."""
from boards import start,wait,sync_playwright

def run(pw,mobile):
    p=start(pw,mobile,410 if mobile else 1160,800)
    ev=p.evaluate
    errors=[]
    p.on('pageerror',lambda e:errors.append(str(e)))
    assert ev('prefs().autoZoomFloor && editFloor()===.2')
    ev("""()=>{
      data.prefs={minZoom:20,autoZoomFloor:false,motion:false,dockGuard:false,autoFile:false}
      applyPrefs()
      window.testSheet=(three,d=8000)=>{
        b.items=[-1,1].map(i=>Object.assign(make('note',i*d,1100*i),{
          z:3*i,manualLayer:true,title:'远处的卡片',text:'完整内容',size:{w:250,h:147}
        }))
        b.edges=[{a:b.items[0].id,b:b.items[1].id}]
        Object.assign(b.view,{three,s:.2,x:-d,y:400,cz:10,yaw:-.63,pitch:.42,front:false,backs:true})
        render()
      }
      window.fits=()=>viewRooms().some(insideRoom)
      window.tick=()=>new Promise(r=>requestAnimationFrame(r))
    }""")
    assert ev("prefs().autoZoomFloor")
    client=p.context.new_cdp_session(p)
    def pinch(x,y,start,end):
        for kind,d in [('Start',start),('Move',(start+end)/2),('Move',end),('End',0)]:
            pts=[dict(x=x+sign*d,y=y,id=i+1) for i,sign in enumerate([-1,1])] if d else []
            client.send('Input.dispatchTouchEvent',{'type':'touch'+kind,'touchPoints':pts})
    for three in [False,True]:
        ev('t=>testSheet(t)',three)
        assert not ev('fits()')
        r=p.locator('#stage').bounding_box()
        x=round(r['x']+r['width']*.38)
        y=round(r['y']+r['height']*.47)
        if mobile:
            for _ in range(5):
                pinch(x,y,106,12)
                wait(p,'!gesture&&!pointers.size&&!pendingLayout')
        else:
            p.mouse.move(x,y)
            for i in range(18): p.mouse.wheel(0,180)
            wait(p,'!zoomBurst')
        print('auto',mobile,three,ev('[b.view.s,fits()]'),flush=True)
        assert ev('b.view.s<.1 && fits() && !atlas')
        assert ev("cards.hasAttribute('data-outlines-only')===(b.view.s<.20)")
        ev('b.view.s=.2;layout()')
        for _ in range(32):ev("doAction('out')")
        assert ev("b.view.s<.1 && fits()")
        ev('t=>{testSheet(t,120000);zoomTo(.000001)}',three)
        assert ev("b.view.s<.01 && fits()")
        assert ev("""()=>{
          b.items=[make('note',0,0)];b.edges=[]
          Object.assign(b.view,{x:0,y:0,cz:0,s:.4});render()
          zoomTo(.01);return Math.abs(b.view.s-.2)<1e-6
        }""")
    ev("testSheet(true);zoomTo(.001);openPanel('preferences')")
    def hit(s):
        t=p.locator(s).first
        t.tap() if mobile else t.click()
    hit('[data-a=prefTab][data-page=canvas]')
    hit('[data-key=autoZoomFloor]')
    assert ev('!prefs().autoZoomFloor && b.view.s===.2 && flushSave()')
    p.reload();wait(p,'ready&&!prefs().autoZoomFloor')
    assert ev("()=>{zoomTo(.001);return b.view.s===.2}")
    assert not errors,errors
    print('PASS migration, adaptive fit, wide angles, sub-1%, manual limit retained',mobile)
    p.context.browser.close()
with sync_playwright() as pw:
    for m in (False,True):run(pw,m)
