"""Offline rendering and input regression. Requires Playwright and Chromium.
Run python tests/canvas.py with CHROMIUM set to an executable if needed.
"""
import os, sys, json, time
from pathlib import Path
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright

WEB=Path(sys.argv[1]).resolve() if len(sys.argv)>1 else Path(__file__).resolve().parents[1]/'web'
ORIGIN='https://canvas.invalid'
def route(r):
    u=urlsplit(r.request.url)
    file=(WEB/u.path.lstrip('/')).resolve()
    if u.netloc=='canvas.invalid' and file.parent==WEB and file.is_file():
        return r.fulfill(path=file)
    return r.abort()

def wait_ready(page):
    # Evaluate individual samples from the automation process. A polled
    # expression inside the page can conflict with its script-src CSP.
    for i in range(180):
        if page.evaluate("typeof ready!=='undefined'&&ready"):return
        page.wait_for_timeout(40)
    raise AssertionError('Workspace failed to load')

def exercise(browser,w,h,mobile):
    ctx=browser.new_context(viewport={'width':w,'height':h},device_scale_factor=2 if mobile else 1,
        is_mobile=mobile,has_touch=mobile,offline=True,service_workers='block')
    ctx.route('**/*',route)
    page=ctx.new_page()
    errors=[]
    page.on('pageerror',lambda error:errors.append(str(error)))
    page.goto(ORIGIN+'/index.html')
    wait_ready(page)
    ev=page.evaluate
    ev("""async()=>{
      window.pauseFrames=async(n=3)=>{for(;n>0;n--)await new Promise(r=>requestAnimationFrame(r))}
      window.boardReset=(three=true)=>{
        changeMode('select')
        b.items=[];b.edges=[]
        Object.assign(b.view,{three,yaw:0,pitch:0,x:0,y:0,cz:0,s:1,backs:true,front:false,grid:true})
        data.prefs.motion=false;applyPrefs()
      }
      boardReset()
      window.note=Object.assign(make('note',0,0),{text:'一二三',title:'叠境'})
      b.items.push(note);render();await pauseFrames()
    }""")
    dims=ev("""()=>{
      const box=s=>{let r=$(s).getBoundingClientRect();return [r.x,r.y,r.width,r.height]}
      return ['#sphere','#orbitHud button','#flip','#viewtools','header .end','#toolbar'].map(box)
    }""")
    print(w,h,'controls',dims,'errors',errors,flush=True)
    ball,button=dims[:2]
    assert ev("$$('#orbitHud button').length===1&&!$('#orbitHud input')&&!$('#orbitHud [data-yaw]')&&$('#orbitHud').innerText.trim()===''")
    assert button[2]>=39 and button[3]>=39 and button[1]>=ball[1]+ball[3] and abs(button[0]+button[2]/2-ball[0]-ball[2]/2)<1
    def crosses(a,b):
        return all(min(a[i]+a[i+2],b[i]+b[i+2])>max(a[i],b[i])+1 for i in (0,1))
    assert not any(crosses(a,b) for a in dims[:2] for b in dims[2:]),dims
    def hit(sel):
        if mobile:page.locator(sel).tap(timeout=2500)
        else:page.locator(sel).click(timeout=2500)
    hit('#orbitHud button')
    ev('pauseFrames(4)')
    assert ev("rotationFrame!==0&&$('#orbitHud button').getAttribute('aria-pressed')==='true'&&b.view.yaw!==0")
    hit('#orbitHud button')
    assert ev("!rotationFrame&&$('#orbitHud button').getAttribute('aria-pressed')==='false'")
    ev("b.view.three=false;toolsState();layout()")
    assert not page.locator('#orbitHud').is_visible()
    ev("startLayout();placeZone($('#orbitPod'),[.32,.23]);drawSphere(true)")
    assert ev("$('#sphere').offsetWidth>0&&$('#orbitHud button').offsetHeight>0")
    ev("hideEditBars();b.view.three=true;toolsState();layout()")
    if w>550 and w<1000 or w==320:
        assert not errors,errors
        ctx.close()
        return
    # Draw across an ordinary card, inspecting active and committed layers.
    for three in (False,True):
        ev("""value=>{boardReset(value);b.items.push(note);render()
           if(value)Object.assign(b.view,{yaw:.64,pitch:.23})
           changeMode('pen');brush='pen';layout()}""",three)
        x,y=ev("()=>{const r=stage.getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2]}")
        if mobile:
            cdp=ctx.new_cdp_session(page)
            def touch(k,u):
                cdp.send('Input.dispatchTouchEvent',{'type':k,'touchPoints':[] if u is None else [{'x':u,'y':y}]})
            touch('touchStart',x-54)
            touch('touchMove',x-22);touch('touchMove',x+52)
        else:
            page.mouse.move(x-54,y);page.mouse.down();page.mouse.move(x+52,y,steps=10)
        assert ev("""()=>{
          const ink=$('#stroke polyline'),z=s=>+getComputedStyle($(s)).zIndex
          return !!ink&&ink.points.numberOfItems>=2&&z('#stroke')>z('.card.note')
        }"""),ev("({mode,gesture:gesture?.type,stroke:$('#stroke').innerHTML})")
        if mobile:touch('touchEnd',None)
        else:page.mouse.up()
        ev('pauseFrames(2)')
        assert ev("""()=>{
           changeMode('select');const pen=$('.card.pen'),card=$('.card.note')
           if(!pen)return false
           const stroke=pen.querySelector('.freeInk').getBoundingClientRect()
           const r=stage.getBoundingClientRect()
           if(Math.abs(stroke.x+stroke.width/2-r.x-r.width/2)>3)return false
           const mark=here(pen.dataset.id)
           if(mark.inkOwner!==note.id)return false
           for(const yaw of [0,Math.PI/2,Math.PI,Math.PI*1.5]){
             b.view.yaw=yaw;layout()
             for(const k of ['typing','moving','dropReady']){
               card.classList.add(k)
               const a=getComputedStyle(pen)
               const owner=positions.get(mark.inkOwner)
               const expected=owner.back||owner.edge?'hidden':'visible'
               if(a.visibility!==expected||+a.zIndex<=+getComputedStyle(card).zIndex||a.backgroundColor!=='rgba(0, 0, 0, 0)'||pen.classList.contains('onBack')||solids.get(pen.dataset.id))return false
               card.classList.remove(k)
             }
           }
           return true
        }"""),errors
    # Enlarged image and long editable text. Exercise both sides of the lens.
    result=ev("""async()=>{
      boardReset()
      const pic=make('image',0,0),t=make('plain',-140,10)
      const a=document.createElement('canvas');a.width=4096;a.height=3072
      const g=a.getContext('2d');g.fillStyle='#497cb3';g.fillRect(0,0,4096,3072)
      data.prefs.cardLimit=6000;applyPrefs()
      pic.data=a.toDataURL('image/jpeg');pic.size={w:6000,h:5100}
      t.text='可编辑的文字。'.repeat(8000)
      b.items.push(pic,t);render();const image=$('img.pic')
      await image.decode();await pauseFrames(2)
      const old=pic.data
      let max=0
      b.view.s=3
      for(let i=0;i<72;i++){
        b.view.yaw=i*Math.PI/36;b.view.pitch=Math.sin(i/15)*.7;layout()
        const p=positions.get(pic.id)
        for(const a of p.corners)max=Math.max(max,Math.abs(a.x),Math.abs(a.y))
      }
      b.view.yaw=0;b.view.pitch=0;b.view.s=.7;layout()
      let saves=writeSeq
      for(let i=0;i<25;i++)zoomTo(.8+i*.01,150,130,true)
      const pending=writeSeq-saves
      await pauseFrames(3);flushSave()
      return {max,loaded:image.naturalWidth,original:pic.data===old,unchanged:$('img.pic')===image,chars:t.text.length,pending,saves:writeSeq-saves}
    }""")
    print('stress',result,flush=True)
    assert result['loaded']==4096 and result['original'] and result['unchanged'] and result['max']<40000 and result['chars']==56000
    assert result['pending']==0 and result['saves']==1
    assert ev("!!$('.plain .textFold')&&!$('.plain .bodyText')&&!$('.plain').innerHTML.includes('可编辑的文字')")
    if mobile:
        # A real two-contact sequence, still on the oversized image.
        cdp=ctx.new_cdp_session(page)
        ev("Object.assign(b.view,{x:0,y:0,cz:0,yaw:.67,pitch:.25,s:.8});layout()")
        x,y=ev("()=>{const r=stage.getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2]}")
        def pinch(kind,r):
            pts=[] if r==0 else [{'x':x+i*r,'y':y,'id':i+1} for i in (-1,1)]
            cdp.send('Input.dispatchTouchEvent',{'type':kind,'touchPoints':pts})
        pinch('touchStart',36)
        for r in range(42,109,6):
            pinch('touchMove',r)
        pinch('touchEnd',0)
        ev("pauseFrames(4)")
        state=ev("({s:b.view.s,drift:Math.hypot(b.view.x,b.view.y,b.view.cz),active:!!gesture})")
        print('pinch',state,flush=True)
        assert abs(state['s']-2.4)<.02 and state['drift']<1 and not state['active']
    # The pen tool still supports erasing and undo at an oblique viewing angle.
    ev("""()=>{boardReset();Object.assign(b.view,{yaw:.54,pitch:.28})
       const mark=inkCard('marker',[[-40,0],[40,0]],18)
       b.items.push(note,mark);render();changeMode('pen');brush='erase';layout()}""")
    x,y=ev("()=>{const r=stage.getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2]}")
    if mobile:page.touchscreen.tap(x,y)
    else:page.mouse.click(x,y)
    assert ev("!$('.card.pen')")
    ev("historyStep(true);brush='pen';changeMode('select')")
    assert ev("!!$('.card.pen')")

    for mode in [False,True]:
        # Click near the start of a long body. Input must not scroll to the last line.
        edit=page.evaluate("""async three=>{
          boardReset(three);if(three)Object.assign(b.view,{yaw:.28,pitch:.11});const n=make('plain',0,0);n.text='测试段落。'.repeat(three?90:9000)
          b.items.push(n);render();pickCard(n)
          const el=$('.plain .bodyText'),scroller=el.closest('.cardContent'),r=el.getBoundingClientRect()
          const pos=[b.view.x,b.view.y]
          editHere(n,'text',{clientX:r.left+15,clientY:r.top+12})
          document.execCommand('insertText',false,'甲')
          await pauseFrames(4);let out=[scroller.scrollTop,scroller.scrollHeight,Math.abs(pos[1]-b.view.y),n.text.length]
          endTyping();return out
        }""",mode)
        print('long edit',edit,errors,flush=True)
        assert edit[0]<100 and edit[2]<40 and edit[3]==(451 if mode else 45001)
        # Test an actual click on one of the visible glyphs, plus menu entry
        # with no pointer position, including the projected end of the field.
        result=ev("""async()=>{
          const n=b.items[0],el=$('.plain .bodyText'),sc=el.closest('.cardContent')
          const range=document.createRange()
          range.setStart(el.firstChild,5);range.setEnd(el.firstChild,6)
          const r=range.getBoundingClientRect(),v=b.view
          const start=[v.x,v.y,v.cz]
          editHere(n,'text',{clientX:r.x+r.width/2,clientY:r.y+r.height/2})
          await pauseFrames(2);const offset=window.getSelection().anchorOffset
          endTyping();await pauseFrames(6)
          editHere(n,'text');await pauseFrames(3)
          const now=$('.plain .cardContent')
          const last=now.scrollTop+now.clientHeight>=now.scrollHeight-3
          endTyping()
          return [offset,last,Math.hypot(v.x-start[0],v.y-start[1],v.cz-start[2])]
        }""")
        print('entry',result,flush=True)
        assert 2<=result[0]<=9 and result[1] and result[2]<80,result
    assert not errors,errors
    ctx.close()
if __name__=='__main__':
    with sync_playwright() as p:
        browser=p.chromium.launch(headless=True,executable_path=os.environ.get('CHROMIUM'),args=['--no-sandbox','--disable-dev-shm-usage'])
        for w,h,mobile in [(390,844,True),(1336,846,False),(320,640,True),(844,390,True),(768,1024,True),(932,430,True)]:
            exercise(browser,w,h,mobile)
        browser.close()
        print('PASS')

