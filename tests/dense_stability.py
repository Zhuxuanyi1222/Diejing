"""Dense-board handoff and dock pixel checks using Chromium's compositor."""
from boards import start, sync_playwright, wait
import hashlib

with sync_playwright() as pw:
    p = start(pw, True, 1024, 740)
    errors = []
    p.on('pageerror', lambda e: errors.append(str(e)))
    ev = p.evaluate
    client = p.context.new_cdp_session(p)
    layers = []
    client.on('LayerTree.layerTreeDidChange', lambda e: layers.append(len(e.get('layers', []))))
    client.send('LayerTree.enable')
    ev("""()=>{
      Object.assign(data.prefs,{motion:false,autoFile:false,minZoom:1,dockGuard:false})
      applyPrefs()
      b.items=Array.from({length:400},(_,i)=>Object.assign(make('note',(i%20-9.5)*236,((i/20|0)-9.5)*157),{
        size:{w:230,h:145},z:i%5-2,title:'文档 '+i,text:'场景测试内容 '.repeat(14)
      }))
      b.edges=Array.from({length:1600},(_,i)=>({a:b.items[i%400].id,b:b.items[(i+21+Math.floor(i/400)*4)%400].id}))
      Object.assign(b.view,{three:true,yaw:-.56,pitch:.35,x:0,y:0,s:.20,cz:0,front:false,backs:true})
      render()
      window.orbitSample=()=>{sphereMoving=true;b.view.yaw+=.005;layout()}
      window.checkFrame=()=>{
        const bitmap=!!motionActive()
        if((+getComputedStyle(cards).opacity===0)!==bitmap)throw Error('missing or overlapping surfaces')
        if(bitmap&&motionPlane.items.length<300)throw Error('empty preview')
        const r=toolbar.getBoundingClientRect()
        if(!toolbar.contains(document.elementFromPoint(r.left+r.width/2,r.top+r.height/2)))throw Error('lost dock')
      }
      window.stopSample=async interrupt=>{
        sphereMoving=false
        if(!pauseProjection())throw Error('no pause')
        let samples=0
        while(settling){
          await new Promise(r=>requestAnimationFrame(r))
          checkFrame()
          if(interrupt&&++samples===3){orbitSample();checkFrame();break}
        }
      }
    }""")
    wait(p, 'sceneState.preview?.slots.size>=350 && !pendingLayout', 400)
    box = p.locator('#toolbar').bounding_box()
    # Exclude transparent corners and shadows. The opaque button area must
    # look identical when the moving cards underneath it change.
    clip = dict(x=round(box['x'])+34, y=round(box['y'])+5,
                width=round(box['width'])-68, height=round(box['height'])-10)
    def buttons():
        ev('checkFrame()')
        return hashlib.sha256(p.screenshot(clip=clip)).hexdigest()
    baseline = buttons()
    for interrupt in (True, False):
        ev('orbitSample()')
        assert ev("motionActive() && motionPlane.preview.slots.size>=350")
        assert buttons() == baseline
        ev('stopSample('+str(interrupt).lower()+')')
        assert buttons() == baseline
    assert ev("!motionActive()&&!settling&&!cards.hasAttribute('data-in-flight')")
    # Tapping the preview while paused must flush the pending live faces
    # and hit the displayed card, even before the restore pass has ended.
    x, y, key = ev("""()=>{
      orbitSample()
      const r=stage.getBoundingClientRect()
      const top=motionPlane.items.slice().reverse().find(({p})=>
        Math.abs(p.x-r.width/2)<170&&Math.abs(p.y-r.height/2)<120)
      sphereMoving=false;pauseProjection()
      return [r.x+top.p.x,r.y+top.p.y,top.n.id]
    }""")
    p.touchscreen.tap(x,y)
    wait(p,"!settling&&!motionActive()&&selected.size===1")
    assert ev('Array.from(selected)') == [key]
    ev("changeMode('select');switchView()")
    assert buttons() == baseline
    ev("window.j={};measureWheel(j);b.view.x+=13;paintFlatZoom(j)")
    assert buttons() == baseline
    ev('releaseFlatLayers(j);layout()')
    assert buttons() == baseline
    assert layers and max(layers)<100, max(layers, default=0)
    print('PASS no mixed frames, warm previews, interruption, 8 identical dock samples, peak layers',max(layers))
    ev("""()=>{
      window.testNote=b.items[210]
      Object.assign(b.view,{x:testNote.x,y:testNote.y,s:1})
      layout()
      window.scroller=elements.get(testNote.id).querySelector('.cardContent')
    }""")
    wait(p, 'scroller.scrollHeight>scroller.clientHeight+50')
    assert ev("getComputedStyle(scroller).overflowY==='hidden'")
    r = ev("""()=>{
      const r=scroller.getBoundingClientRect()
      return [r.x+r.width/2,r.y+r.height/2]
    }""")
    p.touchscreen.tap(*r)
    wait(p,"selected.has(testNote.id)&&getComputedStyle(scroller).overflowY==='auto'")
    p.mouse.move(*r)
    p.mouse.wheel(0,50)
    wait(p,"scroller.scrollTop>0")
    top = ev('scroller.scrollTop')
    ev("changeMode('select')")
    assert ev('!selected.size && scroller.scrollTop') == top
    assert not errors, errors
    print('PASS tap to select, wheel scroll and preserved offset after deselection')
    p.context.browser.close()
