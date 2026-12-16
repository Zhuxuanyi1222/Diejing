"""Offline UI and persistence tests for adaptive 3D previews and canvas gestures."""
import os
from playwright.sync_api import sync_playwright
import canvas


def exercise(browser, mobile):
    ctx = browser.new_context(viewport={'width':390 if mobile else 1280, 'height':844},
        device_scale_factor=2 if mobile else 1, is_mobile=mobile, has_touch=mobile,
        offline=True, service_workers='block')
    ctx.route('**/*',canvas.route)
    page=ctx.new_page()
    page.set_default_timeout(3500)
    errors=[]
    page.on('pageerror',lambda e:errors.append(str(e)))
    page.goto(canvas.ORIGIN+'/index.html')
    page.wait_for_function('ready')
    ev=page.evaluate
    cdp=ctx.new_cdp_session(page)
    def touch(kind,x=0,y=0):
        cdp.send('Input.dispatchTouchEvent',{'type':'touch'+kind,'touchPoints':
            [] if kind=='End' else [{'x':x,'y':y,'id':1,'radiusX':2,'radiusY':2}]})
    def shot(name):
        if mobile and os.environ.get('DIEJING_SHOTS'):
            page.screenshot(scale='css',path=os.path.join(os.environ['DIEJING_SHOTS'],name+'.png'))
    def click(sel):
        item=page.locator(sel)
        if mobile:item.tap()
        else:item.click()
        page.wait_for_timeout(80)
    def reset(three=True):
        ev("""three=>{
          stopOrbit();stopFly();endTyping();dismissContext();closePanel();changeMode('select')
          selected.clear();b.items=[];b.edges=[];undoStack=[];redoStack=[];lastField=null
          Object.assign(b.view,{three,yaw:0,pitch:0,x:0,y:0,cz:0,s:1,backs:true,front:false,grid:true})
          data.prefs.motion=false;applyPrefs()
          window.put=(type,x=0,y=0,props={})=>{
            const n=Object.assign(make(type,x,y),props);b.items.push(n);return n
          }
          window.viewState=()=>JSON.stringify([b.items.map(n=>[n.id,n.x,n.y,n.parent,n.box]),b.edges,canvasFrame()])
          render()
        }""",three)
    reset()
    assert ev('prefs().textLimit3D===500&&prefs().cardLimit===1600')
    ev("""()=>{
      const n=put('note',0,0,{text:'界'.repeat(499)+'🍀',title:'标题'})
      render()
    }""")
    assert ev("$('.note .bodyText').textContent===b.items[0].text&&!$('.textFold')")
    ev("b.items[0].text+='末';renderCards();layout()")
    assert ev("$('.note .textFold').innerText.includes('501')&&!$('.bodyText')&&$('.ctitle').innerText.includes('标题')&&!$('.note').outerHTML.includes('界界')")
    shot('fold')
    ev("b.view.yaw=Math.PI;layout()")
    assert ev("!!$('.note.onBack .backPanel')&&!$('.note').innerHTML.includes('界界')")
    ev("b.view.yaw=0;layout();openPanel('preferences')")
    click('[data-a=prefTab][data-page=canvas]')
    limit=page.locator('[data-pref=cardLimit]')
    limit.press('ArrowRight')
    assert ev("prefs().cardLimit===1700&&$('#pref-cardLimit').textContent==='1700 px'")
    shot('cardLimit')
    slider=page.locator('[data-pref=textLimit3D]')
    slider.scroll_into_view_if_needed()
    slider.press('ArrowRight')
    page.wait_for_timeout(75)
    assert ev("prefs().textLimit3D===600&&!!$('.bodyText')&&$('#pref-textLimit3D').innerText.includes('600')")
    shot('threshold')
    assert not ev("!!$('#toolbar [data-a=arrange],#drawer [data-a=arrange]')")
    ev("closePanel();save()")
    page.wait_for_timeout(160)
    page.reload()
    page.wait_for_function('ready')
    assert ev('prefs().textLimit3D===600&&prefs().cardLimit===1700&&b.view.three')
    assert ev("b.items[0].text==='界'.repeat(499)+'🍀末'")
    ev('resetPreferences();closePanel()')
    assert ev("prefs().textLimit3D===500&&prefs().cardLimit===1600&&!!$('.textFold')")
    click('.textFold')
    assert ev('b.view.three&&selected.has(b.items[0].id)')
    click('.textFold')
    assert ev("!b.view.three&&$('.bodyText').textContent===b.items[0].text")
    ev("switchView()")
    page.wait_for_timeout(550)
    assert ev("b.view.three&&!$('.bodyText')&&!!$('.textFold')")
    ev('switchView()')
    page.wait_for_selector(".note .bodyText")
    assert ev("!b.view.three&&$('.bodyText').textContent===b.items[0].text")
    reset()
    ev("""()=>{
        const text='甲'.repeat(30000)
        put('plain',0,0,{text})
        put('note',-300,-80,{title:text,memo:text,text:'乙'})
        put('list',330,0,{rows:[row('check','丁'.repeat(255)),row('check','丙'.repeat(250))]})
        put('goal',0,300,{rows:[row('check',text)]})
        put('table',40,200,{cells:[[text,'']]})
        const box=put('module',40,-170)
        put('plain',0,0,{box:box.id,openInBox:true,text})
        const meter=put('progress',120,120,{title:text,progress:75})
        put('bars',200,0,{chartLinks:[meter.id]})
        b.items.push(inkCard('text',[[-130,40]],16,text))
        render();b.view.yaw=Math.PI;layout()
    }""")
    assert ev("!cards.innerHTML.includes('甲甲')&&!cards.innerHTML.includes('丁丁')&&!!$('.module .textFold')&&!!$('.foldedMemo')&&!!$('.plain .textFold')&&!!$('.list .textFold')&&!!$('.goal .textFold')&&!!$('.bars .textFold')&&!!$('.pen .textFold')&&!!$('.table .textFold')")
    ev("b.view.yaw=0;layout();switchView()")
    assert ev("!$('.textFold')&&$('.plain .bodyText').textContent.length===30000&&$('.boxPreview').textContent.length===30000")
    reset()
    ev("""()=>{
       const n=put('plain',0,0,{text:'短'});render();pickCard(n);editHere(n,'text')
       document.execCommand('insertText',false,'字'.repeat(1000));endTyping()
    }""")
    page.wait_for_selector(".plain .textFold")
    assert ev("b.items[0].text.length>500&&!$('.plain .bodyText')")
    # The layer command also enters 3D, bypassing the view switch.
    reset(False)
    ev("""()=>{
       const list=put('list',0,0,{rows:[row('check','单项')]})
       put('goal',0,0,{rows:[Object.assign(row('ref'),{ref:list.id})]})
       put('plain',0,0,{text:'长'.repeat(60000)})
       render();depthLayout()
    }""")
    assert ev("b.view.three&&!!$('.plain .textFold')&&!$('.plain .bodyText')")
    assert ev("""()=>{
       const original=characterCount
       let calls=0
       characterCount=value=>{calls++;return original(value)}
       try{for(let i=0;i<72;i++){b.view.yaw=i*Math.PI/36;layout()}}
       finally{characterCount=original}
       return calls===0&&b.items[2].text.length===60000
    }""")
    reset()
    ev("""()=>{
       const box=put('module',0,0,{size:{w:286,h:245}})
       for(let i=0;i<9;i++)put('note',0,0,{box:box.id,title:'项'+i})
       put('note',0,0,{box:box.id,openInBox:true,title:'正文',text:'字'.repeat(6000)})
       render();const sc=$('.module .cardContent');sc.scrollTop=sc.scrollHeight
    }""")
    click('.module .textFold')
    click('.module .textFold')
    assert ev("""()=>{
        const outer=$('.module .cardContent').getBoundingClientRect()
        const rect=$('.module .boxPreview').getBoundingClientRect()
        return !b.view.three&&rect.top>=outer.top&&rect.top<outer.bottom-15&&$('.module .boxPreview').textContent.length===6000
    }""")
    assert not errors,errors
    print('PASS 3D threshold, settings, reload, nested content, editing',mobile,flush=True)
    # Drive the actual corner handle, including a reversal before lifting.
    for three,snap in [(False,False),(False,True),(True,False),(True,True)]:
        reset(three)
        ev("""on=>{
            data.prefs.snap=on;data.prefs.resizeStep=on?26:20;applyPrefs()
            const n=put('plain',-63,-25,{text:'字号',size:{w:on?208:200,h:132}})
            render();pickCard(n)
        }""",snap)
        page.wait_for_timeout(85)
        r=page.locator('.plain .resizeGrip').bounding_box()
        x,y=round(r['x']+r['width']/2),round(r['y']+r['height']/2)
        font=ev("getComputedStyle($('.bodyText')).fontSize")
        if mobile:touch('Start',x,y)
        else:
            page.mouse.move(x,y)
            page.mouse.down()
        assert ev("gesture?.type==='resize'"),ev("gesture?.type")
        def drag(dx):
            if mobile:touch('Move',x+dx,y)
            else:page.mouse.move(x+dx,y)
            page.wait_for_timeout(38)
            return ev("b.items[0].size.w")
        actual=[drag(dx) for dx in (7,18,26,44,140,-21,0)]
        assert ev("b.items[0].size.h===132&&b.view.x===0&&b.view.y===0&&b.view.s===1")
        if mobile:touch('End')
        else:page.mouse.up()
        expected=[208,234,234,260,338,182,208] if snap else [200,220,220,240,340,180,200]
        assert actual==expected,(actual,expected)
        assert ev('undoStack.length===0')
        assert font==ev("getComputedStyle($('.bodyText')).fontSize")
        assert ev("Math.abs(b.items[0].x+63)<1&&Math.abs(b.items[0].y+25)<1")
    ev("data.prefs.snap=false;applyPrefs()")
    print('PASS stepped sizing, grid intervals and return to origin',mobile,flush=True)
    def menu_at(x,y):
        if mobile:
            touch('Start',x,y)
            page.wait_for_timeout(590)
            touch('End')
        else:page.mouse.click(x,y,button='right')
        page.wait_for_timeout(105)
        assert page.locator('#menu [data-a=arrange]').is_visible(),ev("[menu.hidden,menuCard,menu.innerText,gesture?.type]")
    for three in [False,True]:
        reset(three)
        ev("""()=>{
           const a=put('note',-25,0,{size:{w:186,h:150}})
           const c=put('plain',10,0,{size:{w:172,h:104}})
           const box=put('module',5,0)
           put('plain',3,5,{box:box.id})
           b.edges=[{a:a.id,b:c.id,line:{direction:'forward'}}];render()
        }""")
        before=ev('viewState()')
        menu_at(60,174)
        assert ev("menuCard==='board'")
        click('#menu [data-a=arrange]')
        after=ev('viewState()')
        assert before!=after and ev('undoStack.length===1&&b.edges.length===1&&b.items[3].x===3&&b.items[3].box===b.items[2].id'),(before,after)
        assert ev("""()=>{
           const [a,c]=b.items
           return Math.abs(c.x-a.x)>=(172+186)/2||Math.abs(c.y-a.y)>=(104+150)/2
        }""")
        ev('historyStep()')
        assert ev('viewState()')==before
        ev('historyStep(false)')
        assert ev('viewState()')==after
        ev('historyStep()')
        ev("""()=>{selected=new Set(b.items.slice(0,2).map(n=>n.id));toolsState();highlight();cardMenu(b.items[0],53,218)}""")
        assert ev("$('#menu [data-a=arrange]').dataset.scope==='selection'")
        click('#menu [data-a=arrange]')
        assert ev("b.items[2].x===5&&b.items[2].y===0&&undoStack.length===1&&b.view.s===1") and ev('viewState()')!=before
        ev("historyStep()")
        assert ev("viewState()")==before
        ev("cardMenu(b.items[0],60,168)")
        assert page.locator('#menu [data-a=arrange]').is_visible()
        ev('dismissContext()')
    reset(False)
    ev("""()=>{
        const group=put('group',-45,0,{w:400,h:290})
        put('plain',-63,8,{parent:group.id})
        put('plain',154,50)
        b.items.push(inkCard('pen',[[150,46],[164,56]],3))
        render();arrange()
    }""")
    assert ev("""()=>{
        const [g,n,c,p]=b.items
        return g.x!==-45||g.y!==0? n.x-g.x===-18&&n.y-g.y===8&&
          p.x-c.x===3&&p.y-c.y===1&&undoStack.length===1:false
    }"""),ev('viewState()')
    assert not errors,errors
    print('PASS right click / long press, arrange, undo, redo, selection, grouping, strokes',mobile,flush=True)
    ctx.close()


if __name__=='__main__':
    with sync_playwright() as p:
        browser=p.chromium.launch(headless=True,executable_path=os.environ.get('CHROMIUM'),args=['--no-sandbox','--disable-dev-shm-usage'])
        for mobile in [True,False]:exercise(browser,mobile)
        browser.close()
