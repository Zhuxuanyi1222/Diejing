"""Offline rendering, motion preferences and direct editing tests."""
import os
from playwright.sync_api import sync_playwright
import canvas

def exercise(browser,w,h,mobile):
    ctx=browser.new_context(viewport={'width':w,'height':h},device_scale_factor=1,
        is_mobile=mobile,has_touch=mobile,offline=True,service_workers='block')
    ctx.route('**/*',canvas.route)
    p=ctx.new_page()
    p.set_default_timeout(3800)
    errors=[]
    p.on('pageerror',lambda e:errors.append(str(e)))
    p.goto(canvas.ORIGIN+'/index.html')
    p.wait_for_function('ready')
    cdp=ctx.new_cdp_session(p)
    ev=p.evaluate
    def click(sel):
        item=p.locator(sel)
        if mobile:item.tap()
        else:item.click()
        p.wait_for_timeout(75)
    def point(sel,rx=.5,ry=.5):
        r=p.locator(sel).first.bounding_box()
        assert r,(sel,errors)
        return (round(r['x']+r['width']*rx),round(r['y']+r['height']*ry))
    def drag(a,b,move=None,cancel=False):
        def touch(kind,x,y):
            cdp.send('Input.dispatchTouchEvent',{'type':'touch'+kind,'touchPoints':
                [] if kind in ['End','Cancel'] else [{'x':x,'y':y,'id':1}]})
        if mobile:touch('Start',*a)
        else:p.mouse.move(*a);p.mouse.down()
        for i in range(1,5):
            v=[round(x+(y-x)*i/4) for x,y in zip(a,b)]
            if mobile:touch('Move',*v)
            else:p.mouse.move(*v)
        p.wait_for_timeout(55)
        if move:move()
        if mobile:touch('Cancel' if cancel else 'End',0,0)
        else:
            if cancel:p.keyboard.press('Escape')
            p.mouse.up()
        p.wait_for_timeout(75)
    def shot(name):
        if os.environ.get('DIEJING_SHOTS'):
            p.screenshot(path=os.path.join(os.environ['DIEJING_SHOTS'],name+str(w)+'.png'),scale='css')
    ev("""()=>{
       window.clearBoard=(three=false)=>{
         stopFly();closePanel();changeMode('select');b.items=[];b.edges=[];selected.clear();undoStack=[];redoStack=[]
         Object.assign(b.view,{x:0,y:0,s:1,three,cz:0,front:false,backs:true,yaw:0,pitch:0,grid:true})
         Object.assign(data.prefs,{motion:false,dockGuard:false,snap:false})
         applyPrefs();render()
       }
       window.addItem=(type,x,y,w=200,h=120,fields={})=>{
         const n=Object.assign(make(type,x,y),{size:{w,h}},fields)
         b.items.push(n);return n
       }
       clearBoard()
       Object.assign(data.prefs,{motion:true,cardGlass:true,material:'clear'})
       applyPrefs()
       openPanel('preferences')
    }""")
    assert ev('prefs().motionRate===1.5&&prefs().glass3D&&!prefs().performance3D&&motionTime(420)===280')
    shot('appearance')
    p.locator('[data-pref=motionRate]').fill("2.5")
    assert ev("prefs().motionRate===2.5&&$('#pref-motionRate').textContent==='2.5×'&&motionTime(420)===168")
    click('[data-key=motion]')
    assert not p.locator('[data-pref=motionRate]').count()
    click('[data-key=motion]')
    click('[data-a=prefTab][data-page=look]')
    p.locator('[data-key=performance3D]').evaluate("el=>el.scrollIntoView({block:'start'})")
    p.wait_for_timeout(250)
    assert p.locator('section[data-page=look] :is([data-key=glass3D],[data-key=performance3D])').count()==2
    assert not p.locator('section[data-page=canvas] :is([data-key=glass3D],[data-key=performance3D])').count()
    shot('renderPrefs')
    click('[data-key=glass3D]')
    assert ev("!prefs().glass3D && document.documentElement.dataset.glass==='true'")
    ev("closePanel();data.prefs.motion=false;applyPrefs();switchView()")
    assert ev("b.view.three && document.documentElement.dataset.glass==='false' && document.documentElement.dataset.cardGlass==='false'")
    ev("setPref('glass3D')")
    assert ev("document.documentElement.dataset.glass==='true'&&document.documentElement.dataset.cardGlass==='true'")
    ev("openPanel('preferences')")
    click('[data-a=prefTab][data-page=look]')
    click('[data-key=performance3D]')
    ev("closePanel()")
    assert ev("""()=>{
      const d=document.documentElement.dataset
      return d.performance3d==='true'&&d.glass==='false'&&d.cardGlass==='false'&&prefs().glass3D&&prefs().cardGlass
    }""")
    ev('switchView()')
    assert ev("document.documentElement.dataset.glass==='true'&&document.documentElement.dataset.performance3d==='false'")
    print('PASS settings, motion speed, 3D glass isolated from 2D, performance override',w,flush=True)
    ev("""()=>{
      clearBoard()
      addItem('note',0,-60,210,134,{title:'卡片'})
      addItem('plain',20,110,190,102)
      render();pickCard(b.items[0])
    }""")
    for three in [False,True]:
        sizes=ev("""three=>{
          Object.assign(b.view,{three,yaw:.3,pitch:.24});toolsState()
          return [1,.5,.25].map(z=>{
            b.view.s=z;layout()
            const el=$('.portGrip'),r=el.getBoundingClientRect(),css=getComputedStyle(el,'::before')
            const t=new DOMMatrix(css.transform),port=positions.get(b.items[0].id).port
            return [t.a*parseFloat(css.width),r.width,r.x+r.width/2-port.x-stage.getBoundingClientRect().x,r.y+r.height/2-port.y-stage.getBoundingClientRect().y]
          })
        }""",three)
        assert sizes[0][0]*.58>sizes[1][0]>sizes[2][0]*1.7>0,sizes
        assert all(s[1]>=16 and s[1]>s[0] and abs(s[2])<1 and abs(s[3])<1 for s in sizes),sizes
        ev("b.view.s=.55;layout()")
        if three:shot('corner')
        drag(point('.portGrip'),point('.plain'))
        assert ev("b.edges.length===1")
        ev("b.edges=[];render();pickCard(b.items[0])")
    print('PASS scale and position of visible disc, touch target, actual drag',w,flush=True)
    ev("""()=>{
        Object.assign(b.view,{s:1,yaw:.1,pitch:.12})
        b.edges=[{a:b.items[0].id,b:b.items[1].id,line:{pattern:'dash',direction:'both'}}]
        render()
    }""")
    def reduced():
        assert ev("sphereMoving&&!!$('.shell.simpleRim')&&!!$('.movingWire .wireHit')&&document.documentElement.dataset.glass==='false'")
        shot('moving')
    a=point('#sphere')
    drag(a,(a[0]-36,a[1]-17),reduced)
    assert ev("!sphereMoving&&!$('.shell.simpleRim')&&!$('.movingWire')&&!!$('.flatWire .wireHit')&&b.view.yaw<-.68")
    ev("setPref('performance3D')")
    assert ev("document.documentElement.dataset.glass==='true'&&document.documentElement.dataset.cardGlass==='true'")
    drag(a,(a[0]-70,a[1]+8))
    assert ev("!sphereMoving&&!!$('.onBack')&&!!$('.flatWire')")
    ev("setPref('performance3D');startOrbit()")
    p.wait_for_timeout(100)
    assert ev("!!rotationFrame&&!!$('.shell.simpleRim')")
    ev("stopOrbit()")
    p.wait_for_timeout(100)
    assert ev("!$('.shell.simpleRim')&&!$('.movingWire')")
    print('PASS sphere drag, back faces, playback, fast paths and full detail on release',w,flush=True)

    ev("""()=>{
       clearBoard()
       Object.assign(data.prefs,{motion:true,cardGlass:false})
       applyPrefs()
       addItem('note',0,-65,220,133,{title:'卡片'})
       render();cardMenu(b.items[0],50,166)
    }""")
    initial=ev("canvasFrame()")
    click('#menu [data-a=memo]')
    assert ev("!!memoStrip&&!modal.open&&!panel&&document.activeElement===$('#memoStrip textarea')")
    assert ev("""()=>{
       const m=$('#memoStrip').getBoundingClientRect(),r=$('.note').getBoundingClientRect()
       return m.x>0&&m.right<innerWidth&&m.height<176&&(Math.abs(m.y-r.bottom-7)<2||Math.abs(m.bottom-r.top+7)<2)
    }""")
    area=p.locator('#memoStrip textarea')
    area.fill('第一行\n第二行')
    shot('editmemo')
    if mobile:
        p.set_viewport_size({'width':w,'height':456})
        p.wait_for_timeout(150)
        assert ev("$('#memoStrip').getBoundingClientRect().bottom<=innerHeight&&document.activeElement===$('#memoStrip textarea')")
        shot('smallmemo')
        p.set_viewport_size({'width':w,'height':h})
        p.wait_for_timeout(150)
    click('#memoStrip .memoOK')
    assert ev("b.items[0].memo==='第一行\\n第二行'&&!memoStrip&&!!$('.memoBadge')") and initial==ev("canvasFrame()")
    click('.memoBadge')
    assert ev("!!memoStrip&&!modal.open&&$('#memoStrip .memoRead').textContent==='第一行\\n第二行'&&!$('#memoStrip textarea')")
    shot('readmemo')
    click('#memoStrip .memoOK')
    click('#memoStrip .memoClear')
    assert area.input_value()==''
    click('#memoStrip .memoClear')
    assert area.input_value()=='第一行\n第二行'
    area.fill('取消该内容')
    p.keyboard.press('Escape')
    assert ev("!memoStrip&&b.items[0].memo==='第一行\\n第二行'")
    click('.memoBadge')
    click('#memoStrip .memoOK')
    area.fill('备注更改')
    if mobile:p.touchscreen.tap(36,166)
    else:p.mouse.click(36,166)
    assert ev("b.items[0].memo==='备注更改'&&!memoStrip")
    ev('historyStep()')
    assert ev("b.items[0].memo==='第一行\\n第二行'")
    ev("b.view.three=true;render();cardMenu(b.items[0],42,175)")
    click('#menu [data-a=memo]')
    assert ev("!!memoStrip&&!modal.open")
    click('#memoStrip .memoOK')
    area.fill('三维备注')
    p.keyboard.press('Control+Enter')
    assert ev("!memoStrip&&b.items[0].memo==='三维备注'")
    print('PASS attached memo, keyboard resize, save, edit, clear/restore, cancel, outside click, undo, 3D',w,flush=True)

    ev("""()=>{
        clearBoard()
        const a=addItem('note',-15,-90,205,114)
        const c=addItem('plain',20,117,204,146)
        const ink=inkCard('line',[[-68,-90],[65,-90]],4)
        attachInk(ink,a);b.items.push(ink);render()
    }""")
    def ink_menu():
        ev("cardMenu(b.items[2],50,120)")
    ink_menu()
    click('#menu [data-a=detachInk]')
    assert ev("!b.items[2].inkOwner&&b.items[2].lastInkOwner===b.items[0].id")
    assert ev("""()=>{
        const copy=cloneBoard(b),round=imported({app:'diejing',version:1,boards:[b]})[0]
        return copy.items[2].lastInkOwner===copy.items[0].id&&round.items[2].lastInkOwner===round.items[0].id
    }""")
    ev("b.items[0].x+=43;layout()")
    ink_menu()
    shot('reattach')
    click('#menu [data-a=followAgain]')
    assert ev('b.items[2].inkOwner===b.items[0].id&&b.items[2].x===-1.5'),ev('b.items[2]')
    ev('b.items[0].x+=10;layout()')
    assert ev('b.items[2].x===8.5')
    ink_menu()
    click('#menu [data-a=detachInk]')
    ink_menu()
    click('#menu [data-a=chooseHost]')
    assert ev('mode==="follow"&&!$("#modebar").hidden')
    click('.plain')
    assert ev("mode==='select'&&b.items[2].inkOwner===b.items[1].id&&b.items[2].x===8.5"),ev('[mode,source,b.items[2]]')
    ev('b.items[1].y-=28;layout()')
    assert ev("b.items[2].y===-118")
    ev("historyStep()")
    assert ev("!b.items[2].inkOwner&&b.items[2].lastInkOwner===b.items[0].id")
    ev("""()=>{
       b.view.three=true;Object.assign(b.view,{yaw:.29,pitch:.23})
       delete b.items[2].lastInkOwner;render()
    }""")
    ink_menu()
    assert not p.locator('[data-a=followAgain]').count()
    click('#menu [data-a=chooseHost]')
    click('.plain')
    assert ev("b.items[2].inkOwner===b.items[1].id")
    ink_menu()
    click('#menu [data-a=detachInk]')
    print('PASS restore prior host, select another host, no jump, undo, 3D and backup',w,flush=True)
    ev("data.prefs.motion=true;setPref('glass3D');save()")
    p.wait_for_timeout(265)
    p.reload()
    p.wait_for_function('ready')
    assert ev("prefs().motionRate===2.5&&prefs().performance3D&&!prefs().glass3D&&b.items[2].lastInkOwner===b.items[1].id")
    ev("resetPreferences()")
    assert ev("prefs().motionRate===1.5&&!prefs().performance3D&&prefs().glass3D")
    print('PASS persistence and reset of preferences',w,flush=True)

    assert not errors,errors
    ctx.close()


if __name__=='__main__':
    with sync_playwright() as pw:
        browser=pw.chromium.launch(headless=True,executable_path=os.environ.get('CHROMIUM'),args=['--no-sandbox','--disable-dev-shm-usage'])
        for spec in [(390,844,True),(1280,800,False)]:exercise(browser,*spec)
        browser.close()
