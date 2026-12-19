"""Test marquee events on actual decoded images, small and large selections."""
import os
from playwright.sync_api import sync_playwright
import canvas

def exercise(br,phone):
    w,h=(390,844) if phone else (1280,800)
    ctx=br.new_context(viewport={'width':w,'height':h},device_scale_factor=2 if phone else 1,
                      is_mobile=phone,has_touch=phone,offline=True,service_workers='block')
    ctx.route('**/*',canvas.route)
    p=ctx.new_page()
    p.set_default_timeout(10000)
    errors=[]
    p.on('pageerror',lambda e:errors.append(str(e)))
    p.goto(canvas.ORIGIN+'/index.html')
    canvas.wait_ready(p)
    ev=p.evaluate
    ev("""async()=>{
        window.tick=()=>new Promise(r=>requestAnimationFrame(r))
        Object.assign(data.prefs,{motion:false,cardGlass:true,glass:true,glass3D:true,performance3D:false})
        Object.assign(b.view,{x:0,y:0,three:true,yaw:.23,pitch:-.17,s:.09,front:false,backs:true,grid:true,cz:0,gap:35})
        const orig=paintScene,oldSave=save
        window.paintCount=0;window.saves=0
        paintScene=(...a)=>{paintCount++;return orig(...a)}
        save=(...a)=>{saves++;return oldSave(...a)}
        window.sheet=async(cols,rows,three,angle)=>{
           selected.clear();b.items=[];b.edges=[];mode='select'
           Object.assign(b.view,{three,yaw:angle,pitch:-angle*.65,
             s:Math.min((stage.clientWidth-118)/(cols*310),(stage.clientHeight-168)/(rows*240))})
           const c=document.createElement('canvas');c.width=960;c.height=640
           const d=c.getContext('2d')
           for(let j=0;j<cols*rows;j++){
              const n=make('image',(j%cols-(cols-1)/2)*305,(Math.floor(j/cols)-(rows-1)/2)*225)
              n.size={w:269,h:186};n.z=j%3-1
              d.fillStyle='hsl('+j*17+' 48% 58%)';d.fillRect(0,0,960,640)
              d.fillStyle='#333';d.fillRect(j,20,260,235)
              n.data=c.toDataURL('image/jpeg',.88);b.items.push(n)
           }
           applyPrefs();paintCount=0;render()
           for(let i=0;i<150&&!$$('.image img.pic').every(el=>el.complete&&el.naturalWidth===960);i++)await tick()
           await tick();await tick()
           window.pictures=b.items.map(n=>elements.get(n.id).querySelector('.pic'))
           const result={layouts:paintCount,ready:pictures.filter(el=>el.complete&&el.naturalWidth===960).length}
           await tick()
           return result
        }
        window.live=()=>$$('.card .resizeGrip').filter(el=>el.getClientRects().length&&getComputedStyle(el).opacity!=='0').length
        window.track=()=>{
           window.touched=new Set()
           const obs=new MutationObserver(list=>{
              for(const t of list){
                 const id=t.target.closest?.('.card')?.dataset.id
                 if(id)touched.add(id)
              }
           })
           obs.observe(cards,{attributes:true,subtree:true,childList:true})
           window.endTrack=()=>obs.disconnect()
           paintCount=0;saves=0
        }
        window.evAt=(kind,x,y,id=630)=>{
            const r=stage.getBoundingClientRect()
            return {pointerId:id,pointerType:'mouse',direct:true,type:kind,clientX:r.x+x,clientY:r.y+y,button:0,target:stage,preventDefault(){}}
        }
        window.down=()=>startContact(evAt('pointerdown',6,7))
        window.move=(k=1)=>moveContact(evAt('pointermove',(stage.clientWidth-7)*k,(stage.clientHeight-6)*k))
        window.up=()=>endPointer(evAt('pointerup',stage.clientWidth-7,stage.clientHeight-6))
        window.cancel=()=>endPointer(evAt('pointercancel',0,0))
    }""")
    for cols,rows,three,angle in [(6,4,True,.27),(2,1,False,0),(8,6,True,0),(12,8,True,.27),(6,4,False,0)]:
        n=cols*rows
        load=ev('args=>sheet(...args)',[cols,rows,three,angle])
        assert load['ready']==n and (n<12 or load['layouts']<n/2),load
        info=ev("""async()=>{
          track();down()
          for(let i=1;i<=48;i++){
             move(i/48)
             if(i%4===0)await tick()
          }
          const during=gesture.preview.size
          const overlay=!$('#marquee').hidden&&$('#marquee').getBoundingClientRect().width>0
          const start=performance.now();up();const upMS=performance.now()-start
          await tick();await tick()
          endTrack()
          return {during,overlay,upMS,selected:selected.size,touched:touched.size,grips:live(),
            paints:paintCount,saves,actions:!$('#multiTools').hidden&&$('#multiTools .multiCount').textContent===selected.size+' 项',
            hidden:$('#orbitPod').hidden&&$('#flip').hidden&&$('#marquee').hidden&&!$('.portGrip')&&!$('.card.chosen'),
            intact:pictures.every((el,i)=>el.isConnected&&el._source===b.items[i].data&&el.getAttribute('src')===b.items[i].data)}
        }""")
        print('Photos',w,n,three,angle,load,info,flush=True)
        assert info['during']==info['selected']==n and info['overlay'] and info['intact'],info
        assert info['paints']==info['touched']==info['saves']==info['grips']==0 and info['hidden'] and info['actions'],info
        if not phone:
            pt=ev("""()=>{const r=pictures[0].getBoundingClientRect();return [r.right-3,r.bottom-3]}""")
            p.mouse.move(*pt)
            assert ev("live()===0&&!$('.card.chosen')&&!$('.portGrip')")
        assert ev("""async()=>{
           const n=b.items[0];pickCard(n);await tick()
           const ok=()=>selected.size===1&&live()===1&&!!$('.portGrip')&&$('#selectionLayer').hidden
           if(!ok())return false
           down();move();if(live()!==0)return false
           cancel();if(!ok())return false
           down();move();await tick()
           if(live()!==0||$('.portGrip'))return false
           cancel();if(!ok())return false
           down();move();await tick()
           paintCount=0
           for(let i=0;i<80;i++)updateImage()
           await tick();if(paintCount!==0)return false
           up();await tick();await tick()
           return paintCount===1&&live()===0&&selected.size===b.items.length&&!$('.portGrip')
        }""")
    # Real touch hold or captured mouse marquee followed by a single selection.
    ev('changeMode("select")')
    rect=p.locator('#stage').bounding_box()
    start=(rect['x']+10,rect['y']+11)
    end=(rect['x']+rect['width']-10,rect['y']+rect['height']-28)
    if phone:
        stream=ctx.new_cdp_session(p)
        def touch(k,x,y):
            stream.send('Input.dispatchTouchEvent',{'type':'touch'+k,'touchPoints':[] if k=='End' else [{'x':x,'y':y,'id':1}]})
        touch('Start',*start);p.wait_for_timeout(510)
        touch('Move',w/2,h/2);touch('Move',*end);touch('End',*end)
    else:
        p.mouse.move(*start);p.mouse.down();p.mouse.move(*end,steps=12);p.mouse.up()
    p.wait_for_timeout(100)
    assert ev('selected.size===24 && live()===0 && !$(".portGrip")')
    pt=ev("""()=>{const r=pictures[8].getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2]}""")
    if phone:p.touchscreen.tap(*pt)
    else:p.mouse.click(*pt)
    p.wait_for_timeout(100)
    assert ev("selected.size===1&&live()===1&&!!$('.portGrip')"),ev("[selected.size,live()]")
    if not phone:
        z=ev("""()=>{const r=pictures[9].getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2]}""")
        p.keyboard.down('Shift');p.mouse.click(*z)
        assert ev("selected.size===2&&live()===0&&!$('.portGrip')")
        p.mouse.click(*z);p.keyboard.up('Shift')
        assert ev("selected.size===1&&live()===1&&!!$('.portGrip')")
    assert not errors,errors
    print('PASS no photo mutations, batched load, cancelled drag, hover, single grip, real input',w,flush=True)
    ctx.close()

if __name__=='__main__':
    with sync_playwright() as pw:
        br=pw.chromium.launch(headless=True,executable_path=os.environ.get('CHROMIUM'),args=['--no-sandbox','--disable-dev-shm-usage'])
        for mobile in (False,True):exercise(br,mobile)
        br.close()
