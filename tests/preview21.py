"""Performance corners, static and moving; synthetic, refresh-synchronised input."""
from boards import start,sync_playwright,wait
from pathlib import Path
import sys
def run(pw,m):
 p=start(pw,m,870 if m else 1250,745);ev=p.evaluate
 errors=[];p.on('pageerror',lambda e:errors.append(str(e)))
 ev("""()=>{
    Object.assign(data.prefs,{motion:false,autoFile:false,glass:true,cardGlass:false,glass3D:false,performanceGlobal:true,performance3D:false,performance2D:false})
    applyPrefs()
    Object.assign(b.view,{three:true,front:false,backs:true,yaw:-.66,pitch:.32,x:0,y:0,cz:0,s:.85,grid:true})
    const a=Object.assign(make('note',-154,-85),{title:'海边拍摄',text:'落日时分',size:{w:245,h:150},memo:'取景'})
    b.items=[a,Object.assign(make('goal',135,-67),{title:'完成拍摄',size:{w:255,h:165}}),Object.assign(make('module',-151,106),{title:'素材',size:{w:240,h:150}}),Object.assign(make('plain',129,106),{text:'收集灵感',size:{w:239,h:150}})]
    b.edges=[{a:a.id,b:b.items[1].id}]
    render()
    window.radii=()=>[...cards.querySelectorAll('.card,.card *')].flatMap(el=>[null,'::before','::after'].map(s=>getComputedStyle(el,s).borderRadius))
    window.checkSquare=(moving)=>{
       if(!radii().every(r=>r==='0px'))throw Error('residual radius '+JSON.stringify([...new Set(radii())]))
       for(const shell of solids.values()){
         if(shell.style.display==='none')continue
         const first=shell.firstElementChild,d=first.getAttribute('d')||''
         if(moving!==shell.classList.contains('simpleRim'))throw Error('wrong motion path')
         if(!d||/[QAC]|NaN|Infinity/.test(d)||(!moving&&d.split('L').length!==4))throw Error('path '+d)
         if(getComputedStyle(first).strokeLinejoin!=='miter')throw Error('join')
         if(!moving&&!Array.from(shell.children).slice(1).some(p=>p.getAttribute('d')))throw Error('sides')
       }
       if(solids.size!==4)throw Error('test requires visible shells')
       return true
    }
    window.dockStyle=()=>['#toolbar','#history','#flip','#zoomtools'].map(s=>getComputedStyle($(s)).borderRadius)
    window.normalRadii=radii();window.dockBefore=dockStyle()
 }""")
 assert ev("normalRadii[0]==='0px'&&checkSquare(false)")
 ev("openPanel('preferences')")
 key=p.locator('[data-key=performanceGlobal]')
 assert key.is_enabled() and key.get_attribute('aria-checked')=='true'
 ev("setPref('performance3D')")
 wait(p,'prefs().performance3D&&document.documentElement.dataset.performance3d==="true"')
 ev('closePanel();layout()')
 assert ev("checkSquare(false)&&JSON.stringify(dockStyle())===JSON.stringify(dockBefore)")
 for yaw in [-.66,2.6]:
  ev('yaw=>{b.view.yaw=yaw;layout()}',yaw)
  assert ev("checkSquare(false)")
  if yaw>0:assert ev("!!$('.onBack .backPanel')")
  wait(p,'!gridPlane.busy&&!gridPlane.next')
  if m and 'android' in ' '.join(sys.argv[1:]) and Path('screenshots').is_dir():p.screenshot(path=f'screenshots/square-{yaw}.png',scale='css')
  assert ev("""()=>{
    sphereMoving=true
    for(let j=0;j<6;j++){b.view.yaw+=.03;layout();checkSquare(true)}
    sphereMoving=false;layout();return checkSquare(false)
  }""")
 ev("b.view.yaw=-.66;setPref('performance3D');layout()")
 assert ev("radii()[0]===normalRadii[0]&&checkSquare(false)")
 ev("setPref('performanceGlobal');layout()")
 assert ev("radii()[0]!=='0px'&&!prefs().performance3D&&!prefs().performance2D")
 ev("setPref('performanceGlobal');setPref('performance3D');switchView()")
 assert ev("!b.view.three&&radii()[0]==='0px'&&fast2D()&&fast3D()")
 ev("switchView()")
 assert ev("checkSquare(false)&&flushSave()")
 p.reload();wait(p,'ready&&b.items.length===4&&prefs().performance3D')
 assert ev("b.view.three&&getComputedStyle($('.card')).borderRadius==='0px'")
 print('PASS 3D and 2D toggle, global, body, back, pseudo-elements, static extrusion and moving hull, restore, persistence',m,flush=True)
 ev("""()=>{
   data.prefs.motion=false;applyPrefs();if(b.view.three)switchView()
   window.clockTest=(hz,n)=>{
     b.items=Array.from({length:n},(_,i)=>Object.assign(make('note',(i%15-7)*282,(Math.floor(i/15)-5)*183),{size:{w:255,h:145}}))
     b.edges=[]
     Object.assign(b.view,{x:0,y:0,s:n>10?.37:1,grid:true,three:false});render()
     const a=stage.getBoundingClientRect()
     const evt=(x,t='pointermove')=>({direct:true,pointerType:'touch',pointerId:37,button:0,type:t,target:stage,clientX:a.x+x,clientY:a.y+123,preventDefault(){}})
     const raf=window.requestAnimationFrame,caf=window.cancelAnimationFrame
     let sent=0,frames=0,serial=0,drift=0,prev=null
     const queue=new Map()
     window.requestAnimationFrame=f=>{queue.set(++serial,f);return serial}
     window.cancelAnimationFrame=id=>queue.delete(id)
     try{
       startContact(evt(80,'pointerdown'))
       for(let i=1;i<=hz;i++){
         const dx=12+i*220/hz
         for(const q of [dx-.6,dx-.25,dx]){moveContact(evt(80+q));sent++}
         const work=Array.from(queue.values());queue.clear()
         if(work.length!==1)throw Error('unexpected callback count '+work.length)
         work[0](i*1000/hz);frames++
         drift=Math.max(drift,Math.abs(cameraNow.project(0,0).x-cameraNow.cx-dx))
         if(n){
           const q=positions.get(b.items[0].id)
           if(prev&&q!==prev)throw Error('unnecessary per-tick allocation')
           prev=q
           drift=Math.max(drift,Math.abs(q.x-(cameraNow.cx+dx+b.items[0].x*b.view.s)))
         }
       }
       endPointer(evt(312,'pointerup'))
       if(pendingLayout||flatGestureJob||cards.style.transform)throw Error('stale sample')
       return [sent,frames,drift]
     }finally{window.requestAnimationFrame=raf;window.cancelAnimationFrame=caf}
   }
 }""")
 for hz in (60,90,120,144,165):
  for n in (0,1,150):
   out=ev(f"clockTest({hz},{n})")
   assert out[0]==3*hz and out[1]==hz and out[2]<1e-6,out
 print('PASS simulated frame signals 60/90/120/144/165, 0/1/150 cards, latest sample once per callback',m,flush=True)
 assert not errors,errors
 p.context.browser.close()
with sync_playwright() as pw:
 for mobile in [True,False]:run(pw,mobile)
