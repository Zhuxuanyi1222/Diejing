"""Interaction tests for adjustable controls, ports, shapes and viewport behavior."""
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
       openPanel('preferences')
    }""")
    click('[data-a=prefTab][data-page=canvas]')
    assert ev("prefs().stepResize&&prefs().resizeStep===20")
    shot('settings')
    p.locator('#resizeStep').fill('37')
    p.locator('#resizeStep').press('Enter')
    assert ev('prefs().resizeStep===37')
    click('[data-key=stepResize]')
    assert not ev('prefs().stepResize')
    assert not p.locator('#resizeStep').is_visible()
    ev("closePanel();save()")
    p.wait_for_timeout(125)
    for snap in [False,True]:
        ev("""snap=>{
            clearBoard();data.prefs.stepResize=snap;data.prefs.snap=true;applyPrefs()
            const n=addItem('plain',-46,-56,185,111,{text:'卡片'});render();pickCard(n)
        }""",snap)
        a=point('.resizeGrip')
        drag(a,(a[0]+43,a[1]+9))
        actual=ev('b.items[0].size')
        assert actual==({'w':222,'h':111} if snap else {'w':228,'h':120}),actual
    print('PASS configurable resizing',w,flush=True)
    ev("""()=>{
       clearBoard()
       addItem('plain',0,-88,216,132,{text:'文字'})
       addItem('note',22,105,220,108,{title:'笔记'})
       render();pickCard(b.items[0])
    }""")
    shot('handle')
    assert ev("$$('.portGrip').length===1&&!$('#selection [data-a=startEdge]')")
    ev('cardMenu(b.items[0],52,170)')
    assert ev("!$('#menu [data-a=startEdge],#menu [data-a=manageLines]')")
    ev("dismissContext()")
    def draft():
        assert ev("!!$('#stroke path')&&!!$('.note.wireTarget')"),ev('[gesture?.type,portTarget?.className]')
    drag(point('.portGrip'),point('.note'),draft,True)
    assert ev("!b.edges.length&&!$('.wireTarget')&&!gesture")
    drag(point('.portGrip'),point('.note'),draft)
    assert ev("b.edges.length===1&&b.edges[0].a===b.items[0].id&&b.edges[0].b===b.items[1].id&&!!$('.wireHit')&&!panel")
    click('.portGrip')
    assert p.locator('#menu [data-a=lineEditor]').count()==1,ev('menu.innerText')
    click('#menu [data-a=lineEditor]')
    assert ev("panel==='line'")
    ev("closePanel();historyStep()")
    assert ev("!b.edges.length")
    ev("""()=>{
       b.view.three=true;b.view.yaw=.39;b.view.pitch=.17;render();pickCard(b.items[0])
    }""")
    drag(point('.portGrip'),point('.note'),draft)
    assert ev("b.edges.length===1&&$$('.wireHit').length>0")
    ev("selected=new Set(b.items.map(n=>n.id));toolsState();highlight()")
    assert ev("selected.size>1&&!$('.portGrip')")
    shot('multi')
    assert ev("""()=>{
       const r=$('#multiTools').getBoundingClientRect()
       return r.right<=innerWidth&&r.x>innerWidth*.66&&r.height>r.width&&$('#modebar').hidden&&!$('#multiTools').hidden
    }""")
    assert ev("!insertItems().includes('柱状图')&&!insertItems().includes('饼状图')&&insertItems().includes('表格')&&!toolPlan(prefs()).order.some(k=>['pie','bars'].includes(k))")
    print('PASS port creation, cancellation, access, linking in space, multi select and tools',w,flush=True)
    ev("""()=>{
       clearBoard()
       addItem('note',0,-48,210,125,{title:'卡片'})
       render();changeMode('pen')
    }""")
    click('#modebar [data-a=shapes]')
    shot('shapes')
    click('#menu [data-kind=arrow]')
    assert ev("brush==='arrow'")
    x,y=point('.note')
    drag((x-38,y),(x+153,y+74))
    assert ev("b.items[1]?.inkOwner===b.items[0].id&&b.items[1]?.kind==='arrow'&&b.items[1]?.paths.length===5"),ev('b.items.map(n=>[n.type,n.kind,n.inkOwner,n.paths?.length])')
    for kind in ['rect','triangle','diamond','doubleArrow','ellipse','line','pen','marker']:
        ev("kind=>{brush=kind;toolsState()}",kind)
        drag((x-39,y-33),(x+58,y+37))
        assert ev("b.items.at(-1).inkOwner===b.items[0].id&&b.items.at(-1).kind===brush")
    drag((x-136,y-68),(x+10,y))
    assert ev("b.items.at(-1).inkOwner===''")
    ev("changeMode('select');window.initial=b.items.map(n=>[n.x,n.y])")
    shot('ink')
    a=point('.note',.1,.82)
    drag(a,(a[0]+42,a[1]+66))
    assert ev("""()=>{
       const marks=b.items.filter(n=>n.inkOwner)
       return marks.length===9&&b.items.slice(0,-1).every((n,i)=>Math.abs(n.x-initial[i][0]-42)<2&&Math.abs(n.y-initial[i][1]-66)<2)&&b.items.at(-1).x===initial.at(-1)[0]
    }"""),ev("b.items.map((n,i)=>[n.kind,n.x-initial[i][0],n.y-initial[i][1]])")
    assert ev("""()=>{
       const copy=cloneBoard(b),round=imported({app:'diejing',version:1,boards:[b]})[0]
       return copy.items[1].inkOwner===copy.items[0].id&&copy.items[0].id!==b.items[0].id&&round.items[1].inkOwner===round.items[0].id&&round.items[1].kind==='arrow'
    }""")
    ev("pickCard(b.items[0]);duplicate()")
    assert ev("b.items.length===21&&b.items.at(-1).inkOwner===b.items[11].id"),ev("b.items.length")
    ev("historyStep();pickCard(b.items[0]);removeSelected()")
    assert ev('b.items.length===1')
    ev("historyStep()")
    assert ev("b.items.length===11&&b.items[1].inkOwner===b.items[0].id")
    print('PASS shapes, host from start, free origin, move, duplicate, remove, restore, export',w,flush=True)
    ev("""()=>{
       clearBoard(true);b.view.yaw=.41;b.view.pitch=.2
       addItem('note',-16,-32,224,134,{title:'卡片'})
       render();changeMode('pen');brush='line'
    }""")
    x,y=point('.note')
    drag((x-36,y-15),(x+80,y-15))
    assert ev("b.items[1].inkOwner===b.items[0].id && b.items[1].kind==='line'")
    ev("changeMode('select')")
    loc=ev("()=>{const r=$('.pen').getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2]}")
    assert abs(loc[0]-(x+22))<2 and abs(loc[1]-(y-15))<2,loc
    ox,oy=map(round,loc)
    ev('window.prev=b.items[1].inkOffset')
    drag((ox,oy),(ox+22,oy+14))
    assert ev("b.items[1].inkOwner===b.items[0].id && prev.x!==b.items[1].inkOffset.x && prev.y!==b.items[1].inkOffset.y"),ev("[prev,b.items[1].inkOffset]")
    ev("""()=>{
       const box=addItem('module',-80,55)
       render();rememberBox([b.items[0]],box)
    }""")
    assert ev("!visibleItem(b.items[1])&&b.items[1].inkOwner===b.items[0].id")
    ev("takeOut(b.items[0])")
    assert ev("visibleItem(b.items[1])&&b.items[1].inkOwner===b.items[0].id")
    ev("pickCard(b.items[1]);cardMenu(b.items[1],55,100)")
    click('#menu [data-a=detachInk]')
    assert ev("!b.items[1].inkOwner&&!b.items[1].inkOffset")
    print('PASS 3D ink projection, offset adjustment, storage and detach',w,flush=True)

    for three in [False,True]:
        ev("""three=>{
             clearBoard(three)
             addItem('plain',-760,0,280,152);addItem('note',760,0,280,152);render();fit()
        }""",three)
        frame=ev('canvasFrame()')
        assert ev('viewRooms().some(insideRoom)')
        a=point('.plain',.65,.6)
        def stationary():
            assert ev('canvasFrame()')==frame,ev('canvasFrame()')
        drag(a,(2,a[1]),stationary)
        stationary()
        assert ev("b.items[0].x<-761 && $('.plain').getBoundingClientRect().x<0"),ev("[b.items[0].x,$('.plain').getBoundingClientRect().x,canvasFrame()]")
        ev("fit()")
        assert ev('viewRooms().some(insideRoom)')
    print('PASS moving past edges never changes camera, manual fit recovers cards',w,flush=True)
    first=ev("""()=>{
        clearBoard()
        addItem('plain',-110,-75);addItem('note',96,80,230,140,{z:1})
        Object.assign(b.view,{yaw:.73,pitch:.35});data.prefs.motion=true;applyPrefs();render()
        window.whereFirst=()=>{const r=$('.plain').getBoundingClientRect();return [r.x,r.y,r.width,r.height]}
        const old=whereFirst();switchView()
        return [!!flight,old,whereFirst(),flight?.pose._blend]
    }""")
    assert first[0] and first[3]==0 and max(abs(x-y) for x,y in zip(first[1],first[2]))<.5,first
    p.wait_for_timeout(115)
    assert ev('flight && flight.pose._blend>0 && flight.pose._blend<1')
    midway=ev("()=>{const old=whereFirst();switchView();return [old,whereFirst()]}")
    assert max(abs(x-y) for x,y in zip(*midway))<.5,midway
    p.wait_for_timeout(590)
    assert ev('!flight&&!flying')
    assert ev("!b.view.three && !('_blend' in b.view)")
    ev("data.prefs.motion=false;switchView()")
    assert ev("b.view.three&&!flight")
    print('PASS initial pose, reverse in motion, final pose, reduced animation',w,flush=True)
    ev("clearBoard();startLayout()")
    shot('layout')
    p.select_option('#zoneChoice','toolbar')
    p.select_option('#axisChoice','column')
    p.select_option('#toolChoice','plain')
    p.select_option('#axisChoice','row')
    ev("()=>{const e=$('#scaleChoice');e.value=125;e.dispatchEvent(new Event('input',{bubbles:true}))}")
    assert ev("""()=>{
       const bar=$('#toolbar'),btn=bar.querySelector('[data-a=plain]')
       return btn.style.zoom==='1.25' && btn.dataset.faceAxis==='row' && getComputedStyle(bar).flexDirection==='column' && !bar.querySelector('[data-a=note]').style.zoom
    }"""),ev("[$('#toolbar').outerHTML.slice(0,340),zoneStyle('toolbar')]")
    click('#layoutInfo [data-a=finishUI]')
    shot('custom')
    ev("applyPrefs();render();save()")
    p.wait_for_timeout(230)
    p.reload()
    p.wait_for_function('ready')
    assert ev("$('#toolbar [data-a=plain]').style.zoom==='1.25'&&$('#toolbar').dataset.axis==='column'")
    ev('startLayout()')
    click('#layoutInfo [data-a=editReset]')
    click('#layoutInfo [data-a=finishUI]')
    assert ev("!$('#toolbar [data-a=plain]').style.zoom&&!$('#toolbar').dataset.axis")
    print('PASS per-control scaling, orientation, save, reload and reset',w,flush=True)
    assert not errors,errors
    ctx.close()


if __name__=='__main__':
    with sync_playwright() as pw:
        browser=pw.chromium.launch(headless=True,executable_path=os.environ.get('CHROMIUM'),args=['--no-sandbox','--disable-dev-shm-usage'])
        for spec in [(390,844,True),(1280,800,False)]:exercise(browser,*spec)
        browser.close()
