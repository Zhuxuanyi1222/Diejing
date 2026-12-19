"""Offline marquee correctness and frame coalescing, desktop and touch."""
import os
from playwright.sync_api import sync_playwright
import canvas


def exercise(browser, mobile):
    w,h=(390,844) if mobile else (1280,800)
    ctx=browser.new_context(viewport={'width':w,'height':h},device_scale_factor=2 if mobile else 1,
        is_mobile=mobile,has_touch=mobile,offline=True,service_workers='block')
    ctx.route('**/*',canvas.route)
    p=ctx.new_page()
    p.set_default_timeout(12000)
    errors=[]
    p.on('pageerror',lambda e:errors.append(str(e)))
    p.goto(canvas.ORIGIN+'/index.html')
    canvas.wait_ready(p)
    ev=p.evaluate
    count=360 if mobile else 600
    ev("""num=>{
      const cols=num===600?30:18,rows=num/cols
      Object.assign(data.prefs,{motion:false,minZoom:1,performance3D:false,glass3D:true,cardGlass:false})
      Object.assign(b.view,{x:0,y:0,cz:0,s:num===600?.092:.045,yaw:.27,pitch:-.19,grid:true,three:true,front:false,backs:true})
      for(let i=0;i<num;i++){
        const n=make('plain',(i%cols-(cols-1)/2)*314,(Math.floor(i/cols)-(rows-1)/2)*222)
        n.z=i%4;n.size={w:270,h:179};n.text=String(i);b.items.push(n)
        if(i%10===1)b.edges.push({a:b.items[i-1].id,b:n.id})
      }
      applyPrefs();render()
      window.tick=()=>new Promise(r=>requestAnimationFrame(r))
      window.sceneText=JSON.stringify(b)
      const paint=paintScene,high=highlight,oldSave=save,hits=boxHits,measure=boxBounds
      window.m={}
      paintScene=(...a)=>{m.paint++;return paint(...a)}
      highlight=(...a)=>{m.high++;return high(...a)}
      save=(...a)=>{m.save++;return oldSave(...a)}
      boxHits=(...a)=>{m.hit++;return hits(...a)}
      boxBounds=g=>{if(g.projection!==cameraNow)m.bounds++;return measure(g)}
      window.pos=(x,y)=>({x:2+x*(stage.clientWidth-4),y:2+y*(stage.clientHeight-4)})
      window.pt=(type,q,shift=false,id=2601)=>{
        const r=stage.getBoundingClientRect()
        return {type,button:0,shiftKey:shift,pointerType:'mouse',pointerId:id,direct:true,
          target:stage,clientX:r.x+q.x,clientY:r.y+q.y,preventDefault(){}}
      }
      window.match=(a,z,initial=[])=>{
        const ids=new Set(initial)
        for(const [id,t] of positions){
          const xs=t.corners.map(c=>c.x),ys=t.corners.map(c=>c.y)
          if(!t.inkAway&&t.d<cameraNow.focal*.9&&Math.min(...xs)<=Math.max(a.x,z.x)&&
            Math.max(...xs)>=Math.min(a.x,z.x)&&Math.min(...ys)<=Math.max(a.y,z.y)&&
            Math.max(...ys)>=Math.min(a.y,z.y))ids.add(id)
        }
        return ids.size===selected.size&&[...ids].every(id=>selected.has(id))
      }
      window.pixels=()=>{
        const c=$('#selectionLayer')
        return c&&!c.hidden&&c.getContext('2d').getImageData(0,0,c.width,c.height).data.some(x=>x)
      }
    }""",count)
    p.wait_for_timeout(420)
    info=ev("""async()=>{
      window.m={paint:0,high:0,save:0,hit:0,bounds:0}
      const a=pos(0,0),z=pos(1,1),points=Array.from({length:240},(_,k)=>pt('pointermove',pos((k+1)/240,(k+1)/240)))
      const release=pt('pointerup',z)
      startContact(pt('pointerdown',a))
      for(let i=0;i<240;i++){
        moveContact(points[i])
        if(i%10===9)await tick()
      }
      const t=performance.now()
      endPointer(release)
      const up=performance.now()-t
      await tick();await tick()
      return {...m,up,selected:selected.size,exact:match(a,z),matrix:[...elements.values()].filter(el=>el._thumbnail).length}
    }""")
    print('Selection',info,flush=True)
    assert info['selected']==count and info['exact'] and info['matrix']>count*.75,info
    assert info['paint']==info['save']==0 and info['high']==1 and info['bounds']==1 and info['hit']==24,info
    assert ev("""JSON.stringify(b)===sceneText&&pixels()&&!$('.portGrip')&&!$('#multiTools').hidden&&
      $('#multiTools .multiCount').textContent===selected.size+' 项'&&$('#marquee').hidden""")
    # A release before the scheduled frame uses its own final coordinates.
    assert ev("""async()=>{
      const a=pos(.98,.99),z=pos(.45,.41)
      startContact(pt('pointerdown',a))
      moveContact(pt('pointermove',pos(.1,.1)))
      endPointer(pt('pointerup',z))
      await tick()
      return match(a,z)&&selected.size>0&&selected.size<b.items.length&&$('#marquee').hidden
    }""")
    assert ev("""async()=>{
      const prev=[...selected],a=pos(.03,.04),z=pos(.51,.56)
      startContact(pt('pointerdown',a,true))
      moveContact(pt('pointermove',pos(.96,.96)));await tick()
      moveContact(pt('pointermove',z));await tick()
      endPointer(pt('pointerup',z))
      return match(a,z,prev)&&selected.size>prev.length
    }""")
    # Cancel, blur, Escape and a switch to pinch must discard pending previews.
    for kind in ['cancel','pinch','escape','blur']:
        assert ev("""async kind=>{
          const old=[...selected].join(),a=pos(.08,.05),z=pos(.5,.5)
          startContact(pt('pointerdown',a));moveContact(pt('pointermove',z));await tick()
          moveContact(pt('pointermove',pos(.72,.8)))
          if(kind==='pinch'){
            startContact(pt('pointerdown',pos(.72,.72),false,2602))
            if(gesture?.type!=='pinch'||pointers.size!==2)return false
            endPointer(pt('pointerup',z));endPointer(pt('pointerup',z,false,2602))
          }else if(kind==='escape'){
            stage.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}))
          }else if(kind==='blur')window.dispatchEvent(new Event('blur'))
          else endPointer(pt('pointercancel',z))
          await tick();await tick()
          return !gesture&&!pointers.size&&$('#marquee').hidden&&[...selected].join()===old&&pixels()
        }""",kind),kind
    print('PASS reverse, early release, Shift, shrink and cancellation',mobile,flush=True)
    # Check actual transforms against the perspective geometry on both sides.
    error=ev("""()=>{
      let worst=0,checks=0
      for(const angle of [.27,-.65,Math.PI-.17,Math.PI+.3]){
        b.view.yaw=angle;layout()
        for(const [id,p] of positions){
          const el=elements.get(id)
          if(!el._thumbnail||el.style.visibility==='hidden')continue
          const m=new DOMMatrix(el.style.transform.slice(el.style.transform.indexOf('matrix(')))
          const face=p.back?cameraNow.opposite():cameraNow
          const points=face.corners(p.surface,el.offsetWidth,el.offsetHeight)
          let i=0
          for(const [a,c] of [[-1,-1],[1,-1],[1,1],[-1,1]]){
            const x=a*el.offsetWidth/2,y=c*el.offsetHeight/2,t=points[i++]
            worst=Math.max(worst,Math.hypot(cameraNow.cx+m.a*x+m.c*y+m.e-t.x,cameraNow.cy+m.b*x+m.d*y+m.f-t.y)*devicePixelRatio)
            checks++
          }
        }
      }
      const n=b.items[Math.floor(b.items.length/2)]
      Object.assign(b.view,{x:n.x,y:n.y,cz:depth(n),yaw:.65,pitch:.23,s:2.3})
      layout()
      const full=elements.get(n.id).style.transform.includes('perspective(')
      Object.assign(b.view,{x:0,y:0,cz:0,yaw:.27,pitch:-.19,s:b.items.length===600?.092:.045})
      layout()
      return {worst,checks,full}
    }""")
    assert error['checks']>count*4 and error['worst']<.26 and error['full'],error
    print('PASS projection accuracy and full-detail close up',error,flush=True)
    ev("changeMode('select')")
    assert ev("!selected.size&&$('#selectionLayer').hidden")
    # Check native input dispatch as well as the deterministic frame test.
    rect=p.locator('#stage').bounding_box()
    a=(rect['x']+12,rect['y']+14)
    z=(rect['x']+rect['width']-10,rect['y']+rect['height']-30)
    if mobile:
        cdp=ctx.new_cdp_session(p)
        def touch(kind,x,y):
            cdp.send('Input.dispatchTouchEvent',{'type':'touch'+kind,'touchPoints':
                [] if kind=='End' else [{'x':x,'y':y,'id':1}]})
        touch('Start',*a)
        p.wait_for_timeout(530)
        assert ev("gesture?.type==='box'")
        touch('Move',w/2,h/2);touch('Move',*z);touch('End',*z)
    else:
        p.mouse.move(*a);p.mouse.down();p.mouse.move(*z,steps=9);p.mouse.up()
    p.wait_for_timeout(120)
    assert ev('selected.size')==count,ev("[gesture?.type,selected.size,mode]")
    assert ev("""()=>{
       const n=b.items[0]
       pickCard(n)
       if($('.portGrip')||!$('#selection').hidden||!cards.inert)return false
       window.previewScale=b.view.s
       b.view.s=.20;layout()
       return !cards.inert&&!$('#selection').hidden&&selected.size===1&&!!$('.portGrip')&&$('.card.chosen')===elements.get(n.id)&&$('#selectionLayer').hidden
    }""")
    assert ev("""async()=>{
      b.view.three=false;b.view.s=previewScale;render()
      const a=pos(.12,.2),z=pos(.82,.86)
      startContact(pt('pointerdown',a));moveContact(pt('pointermove',z));await tick()
      endPointer(pt('pointerup',z))
      return match(a,z)&&pixels()&&!$('.portGrip')
    }""")
    assert not errors,errors
    print('PASS real input, single selection, connector and 2D',mobile,flush=True)
    ctx.close()


if __name__=='__main__':
    with sync_playwright() as pw:
        br=pw.chromium.launch(headless=True,executable_path=os.environ.get('CHROMIUM'),args=['--no-sandbox','--disable-dev-shm-usage'])
        for phone in (False,True):
            exercise(br,phone)
        br.close()
