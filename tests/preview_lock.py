"""Real touch and mouse input across the spatial outline boundary."""
from boards import start,wait,sync_playwright

def run(pw,mobile):
    p=start(pw,mobile,412 if mobile else 1120,820)
    ev=p.evaluate
    errors=[]
    p.on('pageerror',lambda e:errors.append(str(e)))
    c=p.context.new_cdp_session(p)
    def touch(kind,*points):
        c.send('Input.dispatchTouchEvent',{'type':'touch'+kind,'touchPoints':[dict(x=x,y=y,id=i+1) for i,(x,y) in enumerate(points)]})
    def release():
        wait(p,'!gesture&&!pointers.size&&!sphereMoving&&!settling&&!pendingLayout')
    def drag(a,z,right=False,box=False):
        if mobile and not right:
            touch('Start',a)
            if box:wait(p,"gesture?.type==='box'&&gesture.boxHold")
            touch('Move',z);touch('End')
        else:
            button='right' if right else 'left'
            p.mouse.move(*a);p.mouse.down(button=button)
            p.mouse.move(*z,steps=4);p.mouse.up(button=button)
        release()
    ev("""()=>{
      Object.assign(data.prefs,{motion:false,autoFile:false,dockGuard:false,snap:false,minZoom:1})
      applyPrefs()
      b.items=[-340,340].map((x,i)=>Object.assign(make('note',x,0),{title:'Note'+i,text:'body',size:{w:230,h:160},z:0}))
      b.edges=[{a:b.items[0].id,b:b.items[1].id}]
      Object.assign(b.view,{three:true,s:.21,x:0,y:0,cz:0,yaw:0,pitch:0,front:false,backs:true})
      render()
      window.at=i=>{const r=elements.get(b.items[i].id).getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2]}
      window.unchanged=()=>b.items.length===2&&b.items[0].x===-340&&b.items[1].x===340&&b.edges.length===1&&b.items.every(n=>!n.y)
      window.scaleTo=s=>{b.view.s=s;layout()}
      window.locked=()=>cards.inert&&!portNodes.size&&toolbar.hidden&&$('#selection').hidden&&!$('#orbitPod').hidden
      window.multi=()=>selected.size===2&&b.items.every(n=>selected.has(n.id))
      pickCard(b.items[0]);editHere(b.items[0],'text')
    }""")
    assert ev("!!editor")
    ev('scaleTo(.1999)')
    assert ev("!editor&&locked()&&selected.has(b.items[0].id)")
    ev("changeMode('select')")
    a,z=ev('[at(0),at(1)]')
    x,y=a
    tap=p.touchscreen.tap if mobile else p.mouse.click
    tap(x,y);tap(x,y)
    p.mouse.click(x,y,button='right')
    tap((x+z[0])/2,y)
    assert ev("unchanged()&&locked()&&!selected.size&&!editor&&!panel&&menu.hidden&&b.view.s===.1999")
    if mobile:
        touch('Start',a);p.wait_for_timeout(555);touch('End');release()
        assert ev('menu.hidden&&!selected.size')
    def pan(button):
        if mobile:drag(a,(x+25,y+31))
        else:
            if button=='left':p.keyboard.down('Space')
            p.mouse.move(*a);p.mouse.down(button=button);p.mouse.move(x+25,y+31,steps=4)
            assert ev("gesture?.type==='pan'&&gesture.moved")
            p.mouse.up(button=button)
            if button=='left':p.keyboard.up('Space')
            release()
        pos=ev("at(0)")
        assert abs(pos[0]-x-25)<1 and abs(pos[1]-y-31)<1,pos
        assert ev("unchanged()&&locked()&&!selected.size&&b.view.s===.1999&&b.view.yaw===0")
        ev('Object.assign(b.view,{x:0,y:0,cz:0});layout()')
    pan('middle')
    if not mobile:pan('left')
    def hit(action,guard=False):
        el=p.locator('#multiTools [data-a='+action+']')
        if not mobile:el.click()
        else:
            if guard:
                before=ev("b.items.length")
                el.tap()
                assert ev("!dockHint.hidden&&b.items.length")==before
            el.tap()
    drag(a,(x+27,y+30),box=True)
    assert ev("selected.size===1&&selected.has(b.items[0].id)&&unchanged()&&locked()")
    assert ev("!$('#multiTools').hidden&&!$('#multiTools [data-a=group]').offsetWidth")
    ev('data.prefs.dockGuard=true')
    hit('duplicate',True)
    assert ev("b.items.length===3&&selected.size===1&&selected.has(b.items[2].id)&&locked()")
    hit('delete',True)
    assert ev("unchanged()&&!selected.size&&locked()&&$('#multiTools').hidden")
    ev('data.prefs.dockGuard=false')
    drag(a,z,box=True)
    assert ev("multi()&&unchanged()&&locked()&&!!$('#multiTools [data-a=delete]').offsetWidth")
    hit('duplicate')
    assert ev("b.items.length===4&&selected.size===2&&b.edges.length===2&&b.items.slice(2).every(n=>selected.has(n.id))&&locked()")
    hit('delete')
    assert ev("unchanged()&&!selected.size&&locked()")
    p.keyboard.press('Control+z')
    assert ev("b.items.length===4&&b.edges.length===2&&locked()")
    p.keyboard.press('Control+y')
    assert ev("unchanged()&&locked()")
    drag(a,z,box=True)
    p.keyboard.press('Control+d')
    assert ev('b.items.length===4&&selected.size===2')
    p.keyboard.press('Delete')
    assert ev('unchanged()&&!selected.size')
    drag(a,z,box=True)
    for k in ['p','Shift+F10','Enter']:
        p.keyboard.press(k)
    ev("""()=>{
      for(const act of ['group','plain','board','pen','byDepth'])doAction(act)
      const dt=new DataTransfer();dt.setData('text/plain','no')
      stage.dispatchEvent(new DragEvent('drop',{dataTransfer:dt,bubbles:true,cancelable:true}))
      stage.dispatchEvent(new ClipboardEvent('paste',{clipboardData:dt,bubbles:true,cancelable:true}))
    }""")
    assert ev("multi()&&unchanged()&&locked()&&menu.hidden&&!modal.open&&mode==='select'")
    drag(a,(x+42,y-15),True)
    assert ev("b.view.yaw!==0&&multi()&&locked()&&unchanged()")
    if mobile:
        r=p.locator('#sphere').bounding_box()
        u,v=r['x']+r['width']/2,r['y']+r['height']/2
        yaw=ev('b.view.yaw')
        drag((u,v),(u-28,v+16))
        assert ev('b.view.yaw')!=yaw
        touch('Start',(135,y),(265,y));touch('Move',(100,y),(300,y));touch('End');release()
    else:
        p.mouse.move(x,y);p.mouse.wheel(0,-95)
        wait(p,'b.view.s>.2&&!zoomBurst')
    assert ev("b.view.s>.2&&!cards.inert&&multi()&&unchanged()&&!!$('#multiTools [data-a=delete]').offsetWidth")
    ev("b.view.yaw=b.view.pitch=0;scaleTo(.1999);scaleTo(.20)")
    assert ev("!cards.inert&&multi()&&!$('#multiTools').hidden")
    ev("changeMode('select')")
    a=ev("at(0)")
    tap(*a)
    assert ev("selected.size===1&&!!portNodes.size&&!$('#selection').hidden")
    drag(a,(a[0]+34,a[1]+16))
    assert ev('b.items[0].x!==-340')
    ev("changeMode('select');scaleTo(.16);switchView()")
    assert ev("!b.view.three&&!cards.inert&&!toolbar.hidden")
    tap(*ev("at(1)"))
    assert ev('selected.has(b.items[1].id)')
    ev("switchView()")
    assert ev("locked()&&selected.has(b.items[1].id)")
    ev("scaleTo(.2);openPanel('edit',b.items[0].id);scaleTo(.16)")
    assert ev("!panel&&locked()")
    ev("scaleTo(.2);changeMode('pen');scaleTo(.19)")
    assert ev("mode==='select'&&locked()")
    ev("""async()=>{
       b.view.s=.14
       b.items.push(...Array.from({length:52},(_,i)=>make('note',4000+i*250,100)))
       b.edges=b.items.slice(1).map(n=>({a:b.items[0].id,b:n.id}))
       render();await save();await flushSave()
    }""")
    p.reload()
    wait(p,"ready&&b.items.length===54")
    assert ev("cards.inert&&wirePlane.layer.inert&&toolbar.hidden&&spatialPreview()&&!portNodes.size")
    cold=ev("()=>{const r=elements.get(b.items[0].id).getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2]}")
    tap(*cold)
    assert ev("!selected.size&&menu.hidden&&!panel&&b.view.s===.14")
    drag(cold,(cold[0]+40,cold[1]+35),box=True)
    assert ev("selected.has(b.items[0].id)&&cards.inert")
    ev("data.prefs.motion=true;switchView()")
    wait(p,"!flight&&!b.view.three&&!cards.inert")
    ev("switchView()")
    wait(p,"!flight&&b.view.three&&cards.inert")
    assert ev("b.view.s===.14&&selected.has(b.items[0].id)&&!portNodes.size")
    ev("zoomTo(.20)")
    assert ev("!cards.inert&&!wirePlane.layer.inert&&portNodes.size===1")
    assert not errors,errors
    print('PASS preview pan, guarded copy/delete, history, box, orbit, shortcuts, zoom, 2D, threshold and recovery',mobile)
    p.context.browser.close()
with sync_playwright() as pw:
    for m in [False,True]:run(pw,m)
