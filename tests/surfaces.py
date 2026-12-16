"""Compare SVG endpoints with reference points on the actual rendered host."""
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
        clearBoard(true)
        Object.assign(b.view,{yaw:.65,pitch:.47,cz:165,gap:165})
        addItem('note',-5,-28,258,168,{title:'卡片',z:1})
        render()
        window.selectInkTool=()=>{changeMode('pen');brush='line';toolsState()}
        window.origin=(x,y)=>{
          const el=document.createElement('i')
          el.style.cssText='position:absolute;left:calc(50% + '+x+'px);top:calc(50% + '+y+'px);width:0.1px;height:0.1px;pointer-events:none'
          $('.note').append(el)
          const rect=el.getBoundingClientRect()
          el.remove()
          return [rect.x+rect.width/2,rect.y+rect.height/2]
        }
        window.strokePoints=(idx=1)=>{
          const n=b.items[idx],el=elements.get(n.id),svg=el.querySelector('.freeInk')
          return [n.paths[0],n.paths[n.paths.length-1]].map(([x,y])=>{
            const marker=document.createElementNS(svg.namespaceURI,'circle')
            marker.setAttribute('r',.01);marker.setAttribute('cx',x);marker.setAttribute('cy',y)
            svg.append(marker)
            const r=marker.getBoundingClientRect()
            marker.remove()
            return [r.x+r.width/2,r.y+r.height/2]
          })
        }
        window.err=(a,b)=>Math.max(...a.map(([x,y],i)=>Math.hypot(x-b[i][0],y-b[i][1])))
        window.markError=(idx=1)=>{
           const n=b.items[idx],a=n.inkOffset
           const actual=strokePoints(idx)
           const expected=[n.paths[0],n.paths.at(-1)].map(([x,y])=>origin(a.x+x-n.w/2,a.y+y-n.h/2))
           return err(expected,actual)
        }
        selectInkTool()
    }""")
    a,z=ev("[origin(-75,-23),origin(64,25)].map(p=>p.map(Math.round))")
    drag(a,z)
    ev("changeMode('select')")
    assert ev("b.items[1].inkOwner===b.items[0].id")
    err=ev("ends=>err(ends,strokePoints())",[a,z])
    assert err<1.5,(err,a,z,ev("strokePoints()"))
    shot('pinned')
    checks=ev("""()=>{
      const errors=[]
      for(const perf of [false,true]){
       data.prefs.performance3D=perf
       for(const [yaw,pitch] of [[0,0],[.54,.75],[-.8,.21],[1.32,-.12],[-.56,1.2],[2.99,2.72]]){
        for(const s of [.45,1,1.4]){
          Object.assign(b.view,{yaw,pitch,s})
          layout()
          if(!positions.get(b.items[0].id).back&&!positions.get(b.items[0].id).edge)errors.push(markError())
        }
       }
      }
      return errors
    }""")
    assert max(checks)<1.5,checks
    ev("Object.assign(b.view,{yaw:Math.PI-.44,pitch:.22,s:1});layout()")
    assert ev("$('.note').classList.contains('onBack')&&getComputedStyle($('.pen')).visibility==='hidden'")
    ev("selectInkTool()")
    a,z=ev("[origin(-55,15),origin(62,-28)].map(p=>p.map(Math.round))")
    drag(a,z)
    ev("changeMode('select')")
    assert ev("b.items[2]?.inkBack&&b.items[2].inkOwner===b.items[0].id")
    assert ev("ends=>err(ends,strokePoints(2))",[a,z])<1.5
    ev("Object.assign(b.view,{yaw:-2.41,pitch:.49,s:.9});layout()")
    assert ev("markError(2)<1.5&&getComputedStyle(elements.get(b.items[2].id)).visibility==='visible'")
    shot('backInk')
    assert ev("""()=>{
       const copy=imported({app:'diejing',version:1,boards:[b]})[0]
       return copy.items[2].inkBack===true&&copy.items[2].inkOwner===copy.items[0].id
    }""")
    ev("Object.assign(b.view,{yaw:.56,pitch:.25,s:1});layout()")
    assert ev("getComputedStyle(elements.get(b.items[2].id)).visibility==='hidden'&&markError()<1.5")
    ev("window.beforeTransfer=strokePoints();cardMenu(b.items[1],40,170)")
    click('#menu [data-a=detachInk]')
    assert ev("err(beforeTransfer,strokePoints())<1.7&&!b.items[1].inkOwner"),ev('[beforeTransfer,strokePoints()]')
    ev("cardMenu(b.items[1],40,170)")
    click('#menu [data-a=followAgain]')
    assert ev("err(beforeTransfer,strokePoints())<2&&b.items[1].inkOwner"),ev('[beforeTransfer,strokePoints()]')
    ev("b.view.yaw=1.24;layout()")
    assert ev("markError()<1.5")
    ev("b.view.front=true;layout()")
    assert ev("markError()<1.5")
    ev("b.view.front=false;b.view.backs=false;layout()")
    assert ev("markError()<1.5")
    ev("switchView()")
    assert ev("markError()<1.5&&markError(2)<1.5")
    print('PASS face alignment, stroke, rotation, zoom, back, detach, reattach, camera lock, export',w,'sample count',len(checks),'max error',max(checks),flush=True)

    assert not errors,errors
    ctx.close()


if __name__=='__main__':
    with sync_playwright() as pw:
        browser=pw.chromium.launch(headless=True,executable_path=os.environ.get('CHROMIUM'),args=['--no-sandbox','--disable-dev-shm-usage'])
        for spec in [(390,844,True),(1280,800,False)]:exercise(browser,*spec)
        browser.close()
