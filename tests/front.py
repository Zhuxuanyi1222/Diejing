"""Front view, orbit and reverse transitions across viewport sizes."""
import os
from playwright.sync_api import sync_playwright
import canvas

def exercise(browser, phone):
    w,h=(390,844) if phone else (1280,800)
    ctx=browser.new_context(viewport={'width':w,'height':h},device_scale_factor=2 if phone else 1,
        is_mobile=phone,has_touch=phone,offline=True,service_workers='block')
    ctx.route('**/*',canvas.route)
    p=ctx.new_page()
    p.set_default_timeout(9000)
    errors=[]
    p.on('pageerror',lambda e:errors.append(str(e)))
    p.goto(canvas.ORIGIN+'/index.html')
    canvas.wait_ready(p)
    ev=p.evaluate
    ev("""async()=>{
        window.tick=()=>new Promise(r=>requestAnimationFrame(r))
        const tex=document.createElement('canvas')
        tex.width=320;tex.height=222
        tex.getContext('2d').fillRect(16,16,288,190)
        const add=(type,x,y,z,w,h,props={})=>{
           const n=Object.assign(make(type,931+x,-494+y),{z,size:{w,h}},props)
           b.items.push(n);return n
        }
        const a=add('note',-107,-32,-4,198,146,{text:'A'})
        const d=add('image',130,42,4,226,148,{data:tex.toDataURL()})
        add('plain',120,174,2,234,107,{shift:.5,text:'B'})
        add('note',-110,200,1,0,0,{size:null,text:'长'.repeat(1500)})
        add('note',30000,10000,4,920,1200)
        const ink=inkCard('line',[[a.x-35,a.y+32],[a.x+38,a.y-11]],3,'')
        b.items.push(ink);attachInk(ink,a)
        b.edges.push({a:a.id,b:d.id})
        Object.assign(data.prefs,{textLimit3D:500,motionRate:2,cardGlass:false})
        Object.assign(b.view,{three:false,yaw:-.61,pitch:.43,front:false,backs:true,grid:true,gap:230,x:931,y:-494,s:1,cz:89})
        applyPrefs();render()
        await $('.image img').decode()
        await tick();await tick()
        window.geometry=()=>({
          frame:[b.view.x,b.view.y,b.view.s,b.view.cz],
          grid:[grid.style.backgroundImage,grid.style.backgroundSize,grid.style.backgroundPosition],
          line:$('.wireHit').getAttribute('d'),
          cards:b.items.filter(n=>Math.abs(n.x)<5000).map(n=>{
            const e=elements.get(n.id),r=e.getBoundingClientRect(),q=positions.get(n.id)
            return [q.x,q.y,q.s,r.left,r.top,r.width,r.height,Number(e.style.zIndex)]
          }).flat()
        })
        window.diff=()=>{
          const g=geometry()
          return {frame:g.frame.join()===base.frame.join(),grid:g.grid.join()===base.grid.join(),
            line:g.line===base.line,
            // Z order is intentionally independent of 2D. All projected coordinates must match.
            error:Math.max(...g.cards.map((v,i)=>i%8===7?0:Math.abs(v-base.cards[i]))),
            invalid:g.cards.some(v=>!Number.isFinite(v))}
        }
        window.cross=async()=>{
          switchView()
          let max=0,midInvalid=false
          while(flight){
            const g=geometry()
            const shifts=g.cards.map((v,i)=>i%8<2?Math.abs(v-base.cards[i]):0)
            midInvalid=midInvalid||g.cards.some(v=>!Number.isFinite(v))
            max=Math.max(max,...shifts);await tick()
          }
          await tick()
          return {...diff(),max,midInvalid}
        }
    }""")
    for scale,motion in [(.55,False),(1.45,True),(2.3,False)]:
        ev("""([s,on])=>{
           Object.assign(b.view,{x:931,y:-494,s,cz:89,three:false,yaw:0,pitch:0})
           data.prefs.motion=on;applyPrefs();render();window.base=geometry()
        }""",[scale,motion])
        into=ev("cross()")
        print('Front',w,scale,motion,into,flush=True)
        assert into['frame'] and into['grid'] and into['line'] and not into['invalid'] and into['error']<.06 and not into['midInvalid'],into
        assert into['max']<.06,into
        assert ev("""b.view.three&&cameraNow.frontPlane&&b.view.yaw===0&&b.view.pitch===0&&!!$('.textFold')""")
        assert ev("""()=>{
           const n=b.items[0],q=planeFor(n),s=q.screen(31,17),p=q.local(s)
           const world=cameraNow.unproject(s.x,s.y,depth(n))
           const moved=q.moved(24,-46)
           return Math.hypot(p.x-31,p.y-17)<1e-6&&Math.abs(world.z-depth(n))<1e-5&&
             Math.hypot(moved.x-n.x-12,moved.y-n.y+23)<1e-5
        }""")
        back=ev("cross()")
        assert back['frame'] and back['grid'] and back['line'] and not back['invalid'] and back['error']<.06 and not back['midInvalid'],back
        assert back['max']<.06,back
        assert ev("!b.view.three&&!$('.textFold')&&b.items[3].text.length===1500")
    ev("""()=>{
        Object.assign(b.view,{s:.45,x:931,y:-494})
        layout();window.base=geometry()
        switchView();Object.assign(b.view,{yaw:.54,pitch:.23});layout()
    }""")
    assert ev("!cameraNow.frontPlane && !!$('.shell') && Math.abs(positions.get(b.items[0].id).s-positions.get(b.items[1].id).s)>.01")
    pt=ev("""()=>{
       const a=axisDots.find(t=>t.i===2&&t.sign===1),r=$('#sphere').getBoundingClientRect()
       return [r.left+a.x*r.width/100,r.top+a.y*r.height/100]
    }""")
    if phone:p.touchscreen.tap(*pt)
    else:p.mouse.click(*pt)
    p.wait_for_timeout(100)
    assert ev("cameraNow.frontPlane&&diff().error<.06&&diff().frame&&diff().line"),ev('[b.view,diff()]')
    ev('b.view.yaw=Math.PI;layout()')
    assert ev("positions.get(b.items[0].id).back&&!!$('.card.onBack')")
    ev('switchView()')
    assert ev('!b.view.three&&diff().error<.06&&diff().frame')
    assert not errors,errors
    print('PASS same centre, scale, depth, ink, wire, photo, grid, folded frame, Z axis, back and picking',w,flush=True)
    ctx.close()

if __name__=='__main__':
    with sync_playwright() as pw:
        br=pw.chromium.launch(headless=True,executable_path=os.environ.get('CHROMIUM'),args=['--no-sandbox','--disable-dev-shm-usage'])
        for mobile in (False,True):exercise(br,mobile)
        br.close()
