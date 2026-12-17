"""Offline regression for 1.0.2. Run against web/ or extracted Android assets."""
import io
import os
from PIL import Image
from playwright.sync_api import sync_playwright
import canvas


def exercise(browser, mobile):
    ctx=browser.new_context(viewport={'width':390 if mobile else 1280,'height':844 if mobile else 800},
        device_scale_factor=2 if mobile else 1,has_touch=mobile,is_mobile=mobile,
        offline=True,service_workers='block')
    ctx.route('**/*',canvas.route)
    p=ctx.new_page()
    p.set_default_timeout(6500)
    errors=[]
    p.on('pageerror',lambda e:errors.append(str(e)))
    p.goto(canvas.ORIGIN+'/index.html')
    canvas.wait_ready(p)
    ev=p.evaluate
    ev("""()=>{
      Object.assign(data.prefs,{cardLimit:6000,motion:false,performance3D:false,glass3D:true})
      Object.assign(b.view,{three:false,x:0,y:0,cz:0,s:1,front:false,backs:true,grid:true})
      const a=make('note',-370,0),c=make('list',350,0),g=make('goal',270,340)
      g.rows=[{...row(),kind:'ref',ref:c.id}]
      b.items=[a,c,g];b.edges=[{a:a.id,b:c.id}]
      applyPrefs();render()
      window.tick=()=>new Promise(r=>requestAnimationFrame(r))
      window.burst=(count,delta)=>{
        const r=stage.getBoundingClientRect()
        for(let i=0;i<count;i++)stage.dispatchEvent(new WheelEvent('wheel',{deltaY:delta,
          clientX:r.x+r.width/2+42,clientY:r.y+r.height/2-26,bubbles:true,cancelable:true}))
      }
    }""")
    ev("pickCard(b.items[0])")
    assert ev("$$('.portGrip').length===1")
    ev("selected.add(b.items[1].id);highlight()")
    assert ev("!$('.portGrip')")
    ev("selected.delete(b.items[1].id);highlight()")
    assert ev("$$('.portGrip').length===1")
    ev("openLine(keyOf(relations()[0]))")
    p.locator('#lineColor').evaluate("""el=>{el.value='#f65d2c';el.dispatchEvent(new Event('input',{bubbles:true}))}""")
    assert ev("b.edges[0].line.color==='#f65d2c'&&$('#lineHex').value==='f65d2c'")
    p.locator('#lineHex').fill('0B429D')
    p.locator('[data-prop=direction][data-value=both]').click()
    p.locator('[data-prop=pattern][data-value=dash]').click()
    assert ev("""()=>{
      const a=b.edges[0].line
      return a.color==='#0b429d'&&a.direction==='both'&&a.pattern==='dash'&&
        $('#lineSample marker path').getAttribute('fill')===a.color&&
        !b.items[2].rows[0].line?.color&&!cleanLine({color:'url(bad)'}).color
    }""")
    p.locator('[data-a=autoLineColor]').click()
    assert ev("!b.edges[0].line.color&&b.edges[0].line.direction==='both'")
    ev("closePanel();historyStep();openLine(keyOf(relations()[1]));setLine('color','#1d8644');closePanel()")
    assert ev("""()=>{
      const c=imported({app:'diejing',version:1,boards:[b]})[0]
      return c.edges[0].line.color==='#0b429d'&&c.items[2].rows[0].line.color==='#1d8644'
    }""")
    print('PASS single port, independent line colors, arrowheads, reset, undo, round trip',mobile,flush=True)
    ev("""()=>{
      const orig=overview,measure=frameMembers,paint=paintScene
      window.stats={}
      overview=(...a)=>{stats.fit++;return orig(...a)}
      frameMembers=(...a)=>{stats.read++;return measure(...a)}
      paintScene=(...a)=>{stats.paint++;return paint(...a)}
    }""")
    for three in (False,True):
        ev("""three=>{
          selected.clear();Object.assign(b.view,{s:1,x:0,y:0,cz:0,three,yaw:.19,pitch:.08})
          render();window.edge=$('.flatWire .wireHit')
        }""",three)
        p.wait_for_timeout(180)
        info=ev("""async()=>{
          const cam=cameraNow,rect=stage.getBoundingClientRect()
          burst(120,-1)
          const anchor=cam.atDepth(zoomBurst.clientX-rect.x,zoomBurst.clientY-rect.y)
          window.stats={read:0,fit:0,paint:0}
          await tick()
          const first=b.view.s
          for(let i=0;i<3;i++){burst(40,-1);await tick()}
          const v=cameraNow.atDepth(zoomBurst.clientX-rect.x,zoomBurst.clientY-rect.y)
          return {...stats,first,s:b.view.s,drift:Math.hypot(v.x-anchor.x,v.y-anchor.y,v.z-anchor.z)}
        }""")
        print('wheel 240 inputs, four frames',mobile,three,info,flush=True)
        assert info['read']==1 and info['fit']==0 and info['paint']<=(4 if three else 0)
        assert abs(info['first']-1.2411)<.001 and abs(info['s']-1.5403)<.001 and info['drift']<.01
        p.wait_for_timeout(205)
        assert ev("""()=>{
          const g=$('.flatWire')
          return !zoomBurst&&!cards.style.transform&&!wires.style.transform&&edge===g.querySelector('.wireHit')
            &&!$('.wire3D')&&g.querySelectorAll(':scope > path').length===2
            &&g.querySelector('marker path').getAttribute('fill')==='#0b429d'
            &&g.querySelector(':scope > path').getAttribute('stroke')==='#0b429d'
            &&edge.getAttribute('d')===edge.previousElementSibling.getAttribute('d')
        }""")
        if three:
            assert ev("""()=>{
              const path=edge.getAttribute('d')
              b.view.yaw=.71;layout()
              return edge.isConnected&&edge.getAttribute('d')!==path
            }""")
        ev('burst(100,60)')
        p.wait_for_timeout(205)
        assert ev("!zoomBurst&&Math.abs(b.view.s-.2)<.0001")
        assert ev("!atlas&&$$('.cardContent').length===3&&!$('.card[data-silhouette]')")
        assert ev("!atlas&&!$('body>main').inert")
    print('PASS wheel floor, camera anchor, consistent flat strokes and hit targets',mobile,flush=True)
    ev("""async()=>{
      const n=make('image',0,0),a=document.createElement('canvas')
      a.width=4096;a.height=3072
      const g=a.getContext('2d');g.fillStyle='#cb5037';g.fillRect(0,0,a.width,a.height)
      n.data=a.toDataURL('image/jpeg');n.size={w:6000,h:5100}
      b.items=[n];b.edges=[]
      Object.assign(b.view,{s:3,x:0,y:0,cz:0,three:true,yaw:.07,pitch:.05})
      render();window.full=$('img.pic');await full.decode();await tick();await tick()
      window.originalData=n.data
    }""")
    for yaw in (.07,.09,.22,.51,.79,-.36,-.03):
        result=ev("""async angle=>{
          b.view.yaw=angle;layout();await tick()
          const el=elements.get(b.items[0].id),c=el.querySelector('.imageWindow canvas')
          return [el.style.clipPath,full===$('img.pic'),full.naturalWidth,full.naturalHeight,getComputedStyle(el).visibility,!c&&full.src===originalData]
        }""",yaw)
        assert result[0] and result[1] and result[2:4]==[4096,3072] and result[4]=='visible' and result[5],result
        shot=Image.open(io.BytesIO(p.screenshot(scale='css'))).convert('RGB')
        r,g,b=shot.getpixel((shot.width//2,shot.height//2))
        assert abs(r-203)+abs(g-80)+abs(b-55)<12,(yaw,r,g,b)
    assert ev("""()=>{
      const original=$('img.pic')
      for(let k=0;k<15;k++)layout()
      return original===$('img.pic')&&!$('.imageWindow,.tiled')&&original.src===originalData
    }""")
    ev("b.view.yaw=Math.PI;layout()")
    assert ev("!!$('.onBack')&&!$('.imageWindow')")
    ev("b.view.three=false;render()")
    assert ev("!$('.imageWindow')&&!$('.tiled')&&full===$('img.pic')&&!$('.card').style.clipPath&&full.naturalWidth===4096")
    ev("""()=>{
      const t=make('plain',0,0)
      t.text=('MMMMMMMMMMMMMMMM\\n').repeat(18)
      t.textColor='#de1823';t.size={w:6000,h:5000}
      b.items=[t];Object.assign(b.view,{x:-2910,y:-2440,three:true,s:2.4,yaw:.02,pitch:.01})
      render();window.words=$('.bodyText')
    }""")
    for yaw in (.02,.14,-.15,.37):
        assert ev("""async angle=>{
          b.view.yaw=angle;layout();await tick()
          return words===$('.bodyText')&&!!$('.plain').style.clipPath&&!$('.textFold')
        }""",yaw)
        shot=Image.open(io.BytesIO(p.screenshot(scale='css'))).convert('RGB')
        red=sum(num for num,(r,g,b) in shot.getcolors(1<<24) if r>170 and g<60 and b<90)
        assert red>60,(yaw,red)
    ev("burst(2,-65);window.dispatchEvent(new Event('blur'))")
    assert ev("b.view.s>2.4&&!zoomBurst")
    print('PASS large text pixels and pending zoom on blur',mobile,flush=True)

    ev("""()=>{
      const t=make('note',0,0);t.text='行\\n'.repeat(75);t.size={w:310,h:175}
      b.items=[t];Object.assign(b.view,{s:1,x:0,y:0,cz:0,three:true,yaw:.1,pitch:0});render()
    }""")
    p.locator('.cardContent').hover()
    p.mouse.wheel(0,72)
    p.wait_for_timeout(180)
    assert ev("$('.cardContent').scrollTop===0&&b.view.s<1&&!zoomBurst")
    ev('b.view.s=1;layout();pickCard(b.items[0])')
    p.locator('.cardContent').hover()
    p.mouse.wheel(0,72)
    p.wait_for_timeout(180)
    assert ev("$('.cardContent').scrollTop>0&&b.view.s===1&&!zoomBurst")
    assert not errors,errors
    print('PASS oversized 3D reading, pixels, clipping, unchanged source, 2D original and inner scrolling',mobile,flush=True)
    ctx.close()


if __name__=='__main__':
    with sync_playwright() as pw:
        browser=pw.chromium.launch(headless=True,executable_path=os.environ.get('CHROMIUM'),
            args=['--no-sandbox','--disable-dev-shm-usage'])
        for mobile in (False,True):
            exercise(browser,mobile)
        browser.close()

