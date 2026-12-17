"""2D touch and mouse input through the browser, including drag, handoff and resize."""
from boards import start,sync_playwright
import sys
def run(pw,m):
 p=start(pw,m,900 if m else 1310,680)
 c=p.context.new_cdp_session(p)
 errs=[]
 p.on('pageerror',lambda e:errs.append(str(e)))
 ev=p.evaluate
 ev("""()=>{
   Object.assign(data.prefs,{motion:false,autoFile:false,snap:false,autoZoomFloor:false,cardGlass:true,minZoom:10})
   applyPrefs()
   window.pause=async(n=2)=>{while(n--)await new Promise(r=>requestAnimationFrame(r))}
   window.init=(count)=>{
     b.items=Array.from({length:count},(_,i)=>Object.assign(make('note',i?300+Math.floor((i-1)%10)*301:0,i?(Math.floor((i-1)/10)-5)*190:0),{size:{w:229,h:147},title:'N'+i}))
     b.edges=count>1?[{a:b.items[0].id,b:b.items[51].id}]:[]
     Object.assign(b.view,{x:0,y:0,s:1,three:false,grid:true})
     if(count>1){
       const ink=inkCard('line',[[-45,36],[55,36]],4)
       attachInk(ink,b.items[0]);b.items.push(ink)
     }
     selected.clear();render()
   }
   window.stats={full:0,visits:0}
   const old=resolveRows,project=writeProjection
   resolveRows=(...args)=>{stats.full++;return old(...args)}
   writeProjection=(...args)=>{stats.visits++;return project(...args)}
   window.resetStats=()=>{stats.full=stats.visits=0}
   window.aligned=()=>{
     const stageRect=stage.getBoundingClientRect()
     for(const n of b.items){
       const el=elements.get(n.id),a=el.getBoundingClientRect(),q=positions.get(n.id)
       if(el.style.visibility==='hidden')continue
       if(Math.abs(a.x+a.width/2-q.x-stageRect.x)>.08||Math.abs(a.y+a.height/2-q.y-stageRect.y)>.08)throw Error('drift '+n.title)
     }
     if(b.edges.length){
       const e=strokeNodes.get('edge0'),pt=e.body.getPointAtLength(0),dst=new DOMPoint(pt.x,pt.y).matrixTransform(e.body.getScreenCTM())
       const rect=elements.get(b.items[0].id).getBoundingClientRect()
       const gap=Math.hypot(Math.max(0,rect.left-dst.x,dst.x-rect.right),Math.max(0,rect.top-dst.y,dst.y-rect.bottom))
       if(Math.abs(gap-4*b.view.s)>.15)throw Error('wire not on moving face '+[dst.x,rect.right])
     }
     return true
   }
   window.released=()=>!flatGestureJob&&!gesture&&!pointers.size&&!cards.style.transform&&!wires.style.transform
 }""")
 def send(kind,points):
  if m:
   c.send('Input.dispatchTouchEvent',{'type':'touch'+kind,'touchPoints':[dict(x=x,y=y,id=i+1) for i,(x,y) in enumerate(points)]})
  elif kind=='Start':
   p.mouse.move(*points[0]);p.mouse.down(button=button)
  elif kind=='Move':p.mouse.move(*points[0])
  else:p.mouse.up(button=button)
 for n in (0,1,150):
  button='middle'
  ev(f'init({n});pause(4)')
  ev('resetStats()')
  send('Start',[(98,153)])
  for i in range(1,11):send('Move',[(98+i*11,153+i*4)])
  ev("pause()")
  assert ev("aligned()&&Math.abs(b.view.x+110)<1&&Math.abs(b.view.y+40)<1&&!!flatGestureJob"),ev("[b.view,gesture?.type,stats]")
  if m:
   send('Start',[(208,193),(462,193)])
   for i in range(1,9):send('Move',[(208-5*i,193),(462+i*7,193)])
   ev('pause()')
   assert ev('aligned()&&Math.abs(b.view.s-350/254)<.003')
  send('End',[])
  ev('pause()')
  assert ev('released()&&aligned()&&stats.full===1'),ev('stats')
  print('camera',m,n,ev('stats'),flush=True)
 for n in (1,150):
  ev(f'init({n});pause(3)')
  x,y=ev("()=>{const a=elements.get(b.items[0].id).getBoundingClientRect();return [a.x+a.width/2,a.y+a.height/2]}")
  button='left'
  send('Start',[(x,y)])
  for i in range(1,5):send('Move',[(x+6*i,y+3*i)])
  ev("pause();")
  assert ev('gesture?.type==="move"&&!!gesture.flatDrag'),ev('gesture?.type')
  ev('resetStats()')
  for i in range(5,15):send('Move',[(x+6*i,y+3*i)])
  ev("pause()")
  assert ev("aligned()&&stats.visits<=22&&stats.full===0"),ev('stats')
  if n>1:assert ev("Math.abs(b.items.at(-1).x-b.items[0].x-5)<1e-4")
  print('card drag',m,n,ev('stats'),flush=True)
  send('End',[])
  ev("pause()")
  assert ev("released()&&aligned()&&Math.abs(b.items[0].x-84)<1.5&&Math.abs(b.items[0].y-42)<1.5")
 ev("init(1);pause()")
 button='middle'
 send('Start',[(103,158)])
 send('Move',[(140,162)]);send('Move',[(152,172)])
 p.set_viewport_size({'width':850,'height':620})
 ev("pause()")
 send('Move',[(158,189)]);ev('pause()')
 assert ev("aligned()")
 send('Cancel' if m else 'End',[])
 ev("pause()")
 assert ev('released()&&aligned()')
 assert not errs,errs
 print('PASS resize and release',m,flush=True)
 p.context.browser.close()
with sync_playwright() as pw:
 for m in (True,False):run(pw,m)
