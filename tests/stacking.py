"""Exercise overlap, manual planes, first-upgrade preferences and independent order."""
from boards import start, wait, sync_playwright

def exercise(pw,mobile):
    p=start(pw,mobile,390 if mobile else 1220,844 if mobile else 795)
    errors=[]
    p.on('pageerror',lambda e: errors.append(str(e)))
    ev=p.evaluate
    cdp=p.context.new_cdp_session(p)
    def contact(event,xy):
        x,y=xy
        if mobile:
            cdp.send('Input.dispatchTouchEvent',{'type':'touch'+event,'touchPoints':
                [] if event=='End' else [{'x':x,'y':y,'id':1}]})
        elif event=='Start':
            p.mouse.move(x,y);p.mouse.down()
        elif event=='Move':p.mouse.move(x,y)
        else:p.mouse.up()
    def tap(xy):
        if mobile:p.touchscreen.tap(*xy)
        else:p.mouse.click(*xy)
        p.wait_for_timeout(80)
    def drag(a,d):
        contact('Start',a)
        for k in range(1,5):
            contact('Move',[x+(y-x)*k/4 for x,y in zip(a,d)])
        p.wait_for_timeout(60)
        contact('End',d)
        p.wait_for_timeout(100)
    assert ev("prefs().snap===true")
    ev("""async()=>{
      Object.assign(data.prefs,{motion:false,autoFile:false,dockGuard:false})
      Object.assign(b.view,{x:0,y:0,s:1,cz:0,yaw:0,pitch:0,three:false})
      applyPrefs()
      const a=spawn('note',null,{x:-74,y:0,size:{w:200,h:130}})
      const c=spawn('note',null,{x:74,y:0,size:{w:200,h:130}})
      const g=spawn('note',null,{x:1400,y:0,size:{w:200,h:130}})
      Object.assign(a,{layerSlot:2,z:4/6})
      Object.assign(c,{layerSlot:6,z:2.5,manualLayer:true})
      Object.assign(g,{layerSlot:7,z:1.625})
      render()
      delete data.prefs.snapDefaultOn;data.prefs.snap=false
      await save()
    }""")
    p.reload();wait(p,'ready&&positions.size===3')
    assert ev("prefs().snap&&b.items.every(n=>!('layerSlot'in n))&&b.items[0].z===0&&b.items[1].z===2.5&&b.items[2].z===1.625")
    env="""()=>{
       window.a=b.items[0];window.c=b.items[1]
       window.topId=()=>hitCard({x:stage.clientWidth/2,y:stage.clientHeight/2})?.id
       window.atX=x=>[stage.getBoundingClientRect().left+stage.clientWidth/2+x,stage.getBoundingClientRect().top+stage.clientHeight/2]
    }"""
    ev(env)
    assert ev("topId()===c.id")
    tap(ev('atX(-120)'))
    assert ev("topId()===a.id&&a.z===0&&c.z===2.5&&a===b.items[0]")
    tap(ev('atX(130)'))
    assert ev("topId()===c.id")
    drag(ev('atX(-120)'),ev('atX(-82)'))
    assert ev("topId()===a.id&&Math.abs(a.x-c.x)<200&&a.z===0&&c.z===2.5"),ev("[a.x,c.x,a.z,c.z,topId(),a.id]")
    assert ev('Number.isInteger((a.x-100)/26)&&Number.isInteger((a.y-65)/26)'),ev('[a.x,a.y]')
    ev("historyStep()");ev(env)
    assert ev('topId()===c.id&&a.x===-74')
    ev("historyStep(false)");ev(env)
    assert ev('topId()===a.id')
    ev("setPref('snap');save()")
    p.reload();wait(p,'ready&&positions.size===3');ev(env)
    assert ev("topId()===a.id&&!prefs().snap")
    # Classic entry frames the full board. Fix the camera for this pixel hit test.
    ev('switchView();Object.assign(b.view,{x:0,y:0,cz:0,s:1,yaw:0,pitch:0});layout()')
    assert ev("b.view.three&&topId()===c.id&&a.z===0&&c.z===2.5")
    xy=ev('atX(-99)')
    if mobile:
        contact('Start',xy);p.wait_for_timeout(600);contact('End',xy)
    else:p.mouse.click(*xy,button='right')
    p.wait_for_timeout(100)
    slider=p.locator('#menu .quickLayer #layerSlide')
    assert slider.is_visible(),ev('[menu.innerText,menu.hidden,gesture?.type]')
    rect=slider.bounding_box()
    assert rect['width']>=70,rect
    drag([rect['x']+rect['width']*.5,rect['y']+rect['height']*.5],[rect['x']+rect['width']*.9,rect['y']+rect['height']*.5])
    assert ev("a.z>2.5&&a.manualLayer&&topId()===a.id&&c.z===2.5"),ev('[a.z,c.z,topId(),a.id]')
    ev("dismissContext();historyStep()");ev(env)
    assert ev("a.z===0&&topId()===c.id")
    ev("historyStep(false)");ev(env)
    assert ev("a.z>2.5&&topId()===a.id")
    ev("b.view.yaw=Math.PI;layout()")
    assert ev("topId()===c.id")
    ev("b.view.yaw=0;switchView();layout()")
    assert ev("topId()===a.id")
    tap(ev("atX(145)"))
    assert ev("topId()===c.id&&a.z>2.5")
    ev("switchView();Object.assign(b.view,{x:0,y:0,cz:0,s:1,yaw:0,pitch:0});layout()")
    assert ev("topId()===a.id")
    assert ev("""()=>{
      duplicate([a])
      const copy=b.items.at(-1)
      return copy.z===a.z&&copy.manualLayer&&!('layerSlot' in copy)
    }""")
    assert ev("""()=>{
      const importedRows=imported({app:'diejing',version:1,boards:[b]})[0].items
      return importedRows[0].z===a.z&&importedRows[1].stack2D>importedRows[0].stack2D
    }""")
    ev("resetPreferences()")
    assert ev("prefs().snap")
    assert not errors,errors
    print("PASS independent stack, 3D slider, reversal, snap, upgrade, undo, import and duplicate",mobile,flush=True)
    p.context.browser.close()

if __name__=='__main__':
    with sync_playwright() as pw:
        for m in [False,True]:
            exercise(pw,m)
