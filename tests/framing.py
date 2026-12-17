"""Regression tests for the shared wheel, pinch and button zoom floor."""
import math, os
from playwright.sync_api import sync_playwright
import canvas


def exercise(browser,width,height,mobile):
    ctx=browser.new_context(viewport={'width':width,'height':height},is_mobile=mobile,
        has_touch=mobile,offline=True,service_workers='block')
    ctx.route('**/*',canvas.route)
    p=ctx.new_page()
    p.set_default_timeout(5000)
    errors=[]
    p.on('pageerror',lambda e:errors.append(str(e)))
    p.goto(canvas.ORIGIN+'/index.html')
    canvas.wait_ready(p)
    ev=p.evaluate
    ev("""()=>{
      window.resetScene=(three=false)=>{
        stopOrbit();stopFly();endTyping();closePanel();changeMode('select')
        selected.clear();b.items=[];b.edges=[];undoStack=[];redoStack=[];lastField=null
        Object.assign(b.view,{three,yaw:0,pitch:0,x:0,y:0,cz:0,s:1,backs:true,front:false,grid:true})
        Object.assign(data.prefs,{motion:false,cardLimit:1600,snap:false})
        applyPrefs();render()
      }
      window.put=(type,x,y,w,h,z=0,more={})=>{
        const n=Object.assign(make(type,x,y),{z,...more})
        if(w)n.size={w,h}
        b.items.push(n);return n
      }
      window.isFramed=()=>viewRooms().some(insideRoom)
      window.frameInfo=()=>({v:canvasFrame(),room:viewRooms(),ok:isFramed(),
        boxes:[...positions.values()].map(p=>[Math.min(...p.corners.map(c=>c.x)),Math.max(...p.corners.map(c=>c.x)),
          Math.min(...p.corners.map(c=>c.y)),Math.max(...p.corners.map(c=>c.y))])})
      resetScene()
    }""")
    # A small card stays where it was. The floor never magnifies its contents.
    ev("put('plain',15,-25,160,80);render()")
    ev("zoomTo(.15,0,0)")
    assert ev("b.view.s===1&&b.view.x===0&&b.view.y===0"),ev('frameInfo()')
    # Two widely separated cards. The nested card is not part of the extent.
    ev("""()=>{
       resetScene()
       put('plain',-560,0,180,112)
       const m=put('module',560,0,180,146)
       put('note',99990,99000,2400,2400,0,{box:m.id})
       render()
       Object.assign(b.view,{x:550,y:-260,s:1.55});layout()
    }""")
    expected=ev("(viewRooms()[0].right-viewRooms()[0].left)/1300")
    for _ in range(18):
        ev("doAction('out')")
    assert ev('isFramed()') and abs(ev('b.view.s')-expected)<1e-7,ev('frameInfo()')
    assert ev("!atlas&&$$('.card:not([hidden]) .cardContent').length===2&&!$('body>main').inert")
    # A requested overview is still read-only. Reaching minimum zoom by itself is editable.
    p.keyboard.press('f')
    assert ev("!!atlas&&!!$('#atlas canvas')&&$('body>main').inert")
    p.locator("#leaveAtlas").click()
    assert ev("!atlas&&isFramed()")
    last=ev('canvasFrame()')
    ev("zoomTo(.00001,10,12);zoomTo(.000001,24,5)")
    assert ev('canvasFrame()')==last
    ev("zoomTo(1.1);fit()")
    assert ev('canvasFrame()')==last
    # Keep the mouse anchor on the same world point above the floor.
    assert ev("""()=>{
        const x=155,y=106,p=cameraForView().atDepth(x,y)
        zoomTo(1.7,x,y)
        const q=cameraForView().atDepth(x,y)
        return Math.hypot(q.x-p.x,q.y-p.y)<.001
    }""")
    # Real wheel/pinch sequences, including a gesture away from the center.
    ev("Object.assign(b.view,{x:405,y:144,s:overview().s*1.6});layout()")
    cdp=ctx.new_cdp_session(p)
    if mobile:
        def pinch(kind,r):
            pts=[{'x':width*.47+i*r,'y':height*.53,'id':i+1} for i in (-1,1)] if r else []
            cdp.send('Input.dispatchTouchEvent',{'type':'touch'+kind,'touchPoints':pts})
        pinch('Start',95)
        for r in (90,82,70,56,42,33,21):
            pinch('Move',r)
        pinch('End',0)
    else:
        p.mouse.move(94,150)
        for _ in range(5):p.mouse.wheel(0,350)
    p.wait_for_timeout(210)
    assert ev('isFramed()') and abs(ev('b.view.s')-expected)<.00001,ev('frameInfo()')
    assert ev("!atlas&&!$('#leaveAtlas')&&!$('body>main').inert&&isFramed()")
    # Distant content must be visible even when the fit lies below the old 6% minimum.
    ev("b.items[0].x=-25000;b.items[1].x=25000;layout();zoomTo(.0001)")
    assert ev('b.view.s<.06&&b.view.s>0&&isFramed()'),ev('frameInfo()')
    assert ev("!atlas&&!!$('.plain .bodyText')&&!!$('.module .cardContent')")
    assert ev("imported({app:'diejing',version:1,boards:[b]})[0].view.s===b.view.s")
    # Grid and standard steps have already been driven in update.py. Exercise
    # physical handle movement at the right edge, with a fixed left reference.
    ev("""()=>{
       resetScene()
       const area=viewRooms(false)[0],cx=stage.clientWidth/2
       const mid=(area.top+area.bottom-stage.clientHeight)/2
       put('plain',area.left-cx+83,mid-38,160,90)
       // Keep the test handle clear of the floating zoom strip in landscape.
       const handleRow=Math.min(mid+14,viewRooms()[0].bottom-stage.clientHeight/2-70)
       const n=put('note',area.right-cx-149,handleRow,180,140)
       render();pickCard(n)
    }""")
    p.wait_for_timeout(100)
    before=ev("canvasFrame()")
    r=p.locator('.note .resizeGrip').bounding_box()
    x,y=round(r['x']+r['width']/2),round(r['y']+r['height']/2)
    def drag(kind,dx=0):
        if mobile:
            cdp.send('Input.dispatchTouchEvent',{'type':'touch'+kind,'touchPoints':
                [] if kind=='End' else [{'x':x+dx,'y':y,'id':1}]})
        elif kind=='Start':
            p.mouse.move(x,y)
            p.mouse.down()
        elif kind=='Move':p.mouse.move(x+dx,y)
        else:p.mouse.up()
        p.wait_for_timeout(62)
    drag('Start')
    assert ev("gesture?.type==='resize'"),ev("gesture?.type")
    drag('Move',23)
    assert ev("canvasFrame()")==before and ev("b.items[1].size.w===200"),ev('frameInfo()')
    drag('Move',81)
    assert ev('b.view.s<1&&insideRoom(viewRooms(false)[0])'),ev('frameInfo()')
    drag('Move',23)
    assert ev("canvasFrame()")==before and ev("!gesture.entry.frame")
    drag('Move',81)
    assert ev('b.view.s<1&&insideRoom(viewRooms(false)[0])'),ev('frameInfo()')
    drag('End')
    after=ev("canvasFrame()")
    assert ev('b.items[1].size.w===260&&undoStack.length===1')
    ev('historyStep()')
    assert ev("canvasFrame()")==before and ev("b.items[1].size.w===180")
    ev('historyStep(false)')
    assert ev("canvasFrame()")==after and ev("b.items[1].size.w===260")
    # Temporary reductions in the preference do not modify stored dimensions.
    ev("""()=>{
       resetScene()
       const img=put('image',0,0,2400,1850,0,{data:'data:image/gif;base64,R0lGODlhAQABAAD/ACwAAAAAAQABAAACADs='})
       render();window.originalImage=img.data
    }""")
    assert ev("$('.card.image').offsetWidth===1600&&$('.card.image').offsetHeight===1600")
    ev("setPref('cardLimit',600)")
    assert ev("$('.card.image').offsetWidth===600&&$('.card.image').offsetHeight===600")
    ev("setPref('cardLimit',2600)")
    assert ev("$('.card.image').offsetWidth===2400&&$('.card.image').offsetHeight===1850&&b.items[0].data===originalImage")
    ev("setPref('cardLimit',600);b.view.s=.2;render();pickCard(b.items[0])")
    # All four projected corner directions respect the new width/height cap.
    assert ev("""()=>{
      for(const type of ['image','plain','note','goal','group','pen','table','progress','module']){
        resetScene();data.prefs.cardLimit=600
        let n
        if(type==='pen'){n=inkCard('marker',[[-50,-10],[50,10]],5);b.items.push(n)}
        else n=put(type,0,0,type==='group'?0:280,150)
        if(type==='group'){n.w=220;n.h=160}
        render();const el=elements.get(n.id),cam=cameraForView(),start={x:cam.cx+el.offsetWidth/2,y:cam.cy+el.offsetHeight/2}
        const g={node:n,cam,view:{...b.view},start,moved:true}
        initResize(g);growCard(g,{x:start.x+2400,y:start.y+2300});endResize(g)
        if(el.offsetWidth>600||el.offsetHeight>600||shownSize(n).w!==600||shownSize(n).h!==600)return false
      }
      return true
    }""")
    assert not errors,errors
    print('PASS framing, far boards, physical input, edge resizing, dimensions',width,height,flush=True)
    # Perspective checks, including an edge-on view, back faces and near-plane guards.
    stats=ev("""()=>{
      resetScene(true)
      put('note',-1100,-260,700,410,-2)
      put('plain',355,900,184,400,2)
      put('note',855,-830,1220,680,1)
      put('group',-800,-1090,0,0,0,{w:680,h:330})
      b.items.push(inkCard('pen',[[-420,-360],[50,110]],3))
      render()
      const failures=[]
      for(let i=0;i<36;i++){
        Object.assign(b.view,{x:110,y:50,cz:-45,yaw:i*Math.PI/12,pitch:Math.sin(i*.5)*1.2,s:1.85,front:i%6===5,backs:i%6!==5})
        layout();zoomTo(.00001,119,90)
        if(!isFramed()||b.view.s>1||!Number.isFinite(b.view.s))failures.push([i,frameInfo()])
      }
      return failures
    }""")
    assert not stats,stats[:1]
    assert not errors,errors
    print('PASS projected fits for 36 orientations',width,height,flush=True)
    ctx.close()


if __name__=='__main__':
    with sync_playwright() as pw:
        browser=pw.chromium.launch(headless=True,executable_path=os.environ.get('CHROMIUM'),args=['--no-sandbox','--disable-dev-shm-usage'])
        for w,h,mobile in [(390,844,True),(1280,800,False),(844,390,True)]:
            exercise(browser,w,h,mobile)
        browser.close()
