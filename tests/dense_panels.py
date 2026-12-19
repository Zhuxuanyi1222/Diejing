"""The first frame of a dense-board panel is visible even with camera work queued."""
from boards import start,wait,sync_playwright

def run(pw,mobile):
    p=start(pw,mobile,410 if mobile else 1130,816)
    errors=[]
    p.on('pageerror',lambda e:errors.append(str(e)))
    ev=p.evaluate
    def hit(s):
        el=p.locator(s).first
        el.tap() if mobile else el.click()
    ev("""()=>{
      Object.assign(data.prefs,{autoFile:false,motion:true,dockGuard:false})
      applyPrefs()
      b.items=Array.from({length:320},(_,i)=>Object.assign(make(i%4?'note':'goal',(i%20-9.5)*260,((i/20|0)-7.5)*185),{
        size:{w:230,h:160},title:'文档 '+i,text:'正文'.repeat(90),rows:i%4?[]:Array.from({length:7},()=>row('check','待办任务'))
      }))
      b.edges=Array.from({length:1280},(_,i)=>({a:b.items[i%320].id,b:b.items[(i+21+Math.floor(i/320)*4)%320].id}))
      Object.assign(b.view,{three:true,s:.13,yaw:-.66,pitch:.21,backs:true,front:false,x:0,y:0,cz:0})
      render()
      window.draws=0
      const original=paintScene
      paintScene=(...a)=>{draws++;return original(...a)}
      window.checkPanel=()=>{
        const body=drawer.querySelector('#panelBody'),r=body.getBoundingClientRect()
        return !drawer.hidden&&!drawer.inert&&getComputedStyle(drawer).opacity==='1'&&getComputedStyle(body).opacity==='1'&&
          r.height>0&&r.width>0&&drawer.contains(document.elementFromPoint(r.x+16,r.y+14))
      }
      window.burst=async action=>{
        requestLayout()
        const btn=document.querySelector('header [data-a='+action+']')
        const before=draws
        btn.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true}))
        btn.click()
        await new Promise(r=>requestAnimationFrame(r))
        if(!checkPanel()||panel!==action||draws!==before)throw Error([action,panel,draws,before])
      }
    }""")
    wait(p,'!pendingLayout')
    for mode in (True,False):
        ev('three=>{Object.assign(b.view,{three});render()}',mode)
        wait(p,'!pendingLayout')
        for key in ['preferences','overview','search']:
            ev('k=>burst(k)',key)
        hit('header [data-a=preferences]')
        ev("window.tabs0=$('.prefTabs')")
        for key in ['canvas','type','layout','files','labs','look']:
            hit(f'.prefTabs [data-page={key}]')
            assert ev("k=>checkPanel()&&drawer.dataset.page===k&&tabs0===$('.prefTabs')&&!!drawer.querySelector('section[data-page='+k+']:not([hidden])')",key)
        hit('header [data-a=overview]')
        assert ev("checkPanel()&&$$('#panelBody .entry').length===12")
        ev("$('#panelBody').scrollTop=10000")
        wait(p,"$$('#panelBody .entry').length>12")
        ev("""()=>{for(let i=0;i<10&&panelPage;i++)drawer.querySelector('[data-a=moreEntries]').click()}""")
        assert ev("$$('#panelBody .entry').length===80")
        hit('header [data-a=search]')
        assert ev("checkPanel()&&$$('#results .entry').length===40")
        p.locator('#query').fill('文档 319')
        assert ev("$$('#results .entry').length===1&&$('#results .entry').dataset.id===b.items[319].id")
        hit('#panelHead [data-a=close]')
        hit('header [data-a=boards]')
        assert ev("!menu.hidden&&!!menu.querySelector('.dirList')&&getComputedStyle(menu).opacity==='1'")
        hit('header [data-a=boards]')
        assert ev("menu.hidden")
        print('PASS first frame, settings, overview, search, directory',mobile,mode,flush=True)
    ev("""()=>{b.view.three=true;render();startOrbit()}""")
    wait(p,'!!motionActive()')
    hit('header [data-a=preferences]')
    assert ev("panel==='preferences'&&checkPanel()&&!rotationFrame")
    wait(p,'!settling&&!motionActive()',300)
    assert ev("checkPanel()")
    assert not errors,errors
    print('PASS accessible during orbit and restoration',mobile,flush=True)
    p.context.browser.close()

with sync_playwright() as pw:
    for m in (True,False): run(pw,m)
