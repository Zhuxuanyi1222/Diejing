"""Compare transient 2D transforms to the precise camera at every contact."""
from boards import start,sync_playwright,wait
def run(pw,m):
 p=start(pw,m,390 if m else 1380,844)
 ev=p.evaluate
 errors=[];p.on('pageerror',lambda e:errors.append(str(e)))
 ev("""()=>{
   Object.assign(data.prefs,{motion:false,autoFile:false,cardGlass:true,autoZoomFloor:false,minZoom:10})
   applyPrefs()
   window.input=(x,y,id=80,type='pointermove')=>({type,pointerType:'touch',button:0,pointerId:id,direct:true,target:stage,clientX:x,clientY:y,preventDefault(){}})
   window.show=(count)=>{
     b.items=Array.from({length:count},(_,i)=>{
       const cols=count<10?1:15
       const n=make('note',(i%cols-Math.floor(cols/2))*306,(Math.floor(i/cols)-Math.floor(count/cols/2))*185)
       return Object.assign(n,{size:{w:255,h:154},title:'N'+i})
     })
     b.edges=Array.from({length:Math.floor(count/3)},(_,i)=>({a:b.items[3*i].id,b:b.items[3*i+1].id}))
     Object.assign(b.view,{three:false,x:0,y:0,s:count>1?.35:1,grid:true})
     selected.clear();render()
     if(count)pickCard(b.items.find(n=>!n.x&&!n.y)||b.items[0])
   }
   window.hits=0
   const old=resolveRows
   resolveRows=(...a)=>{hits++;return old(...a)}
   window.testMotion=async(count)=>{
     show(count)
     await new Promise(r=>requestAnimationFrame(r))
     const r=stage.getBoundingClientRect(),cx=r.x+r.width*.5,cy=r.y+r.height*.5
     const tile=dotPlane.firstChild
     let drift=0,gridOffset=0,frames=0,maxShift=0
     const fit=()=>{
        if(tile!==dotPlane.firstChild||dotPlane.hidden)throw Error('grid rebuilt or missing')
        const m=new DOMMatrix(getComputedStyle(tile).transform),v=b.view
        const origin=[(m.e+10*m.a)-(r.width/2-v.x*v.s),(m.f+10*m.a)-(r.height/2-v.y*v.s)]
        for(const a of origin)gridOffset=Math.max(gridOffset,Math.abs(a/40/m.a-Math.round(a/40/m.a)))
        for(const n of b.items){
          const q=positions.get(n.id),el=elements.get(n.id)
          if(!q)throw Error('missing bounds')
          const x=cx+(n.x-v.x)*v.s,y=cy+(n.y-v.y)*v.s
          if(x< -100||x>innerWidth+100||y<r.y-50||y>r.bottom+50)continue
          if(el.style.visibility==='hidden')throw Error('missing face')
          const a=el.getBoundingClientRect()
          drift=Math.max(drift,Math.abs(x-a.x-a.width/2),Math.abs(y-a.y-a.height/2),
            Math.abs(q.x+r.x-x),Math.abs(q.y+r.y-y),Math.abs(q.corners[0].x+r.x-a.x))
        }
        const port=$('.portGrip:not([hidden])')
        if(port){
          const q=positions.get(port.dataset.port).port,box=port.getBoundingClientRect()
          drift=Math.max(drift,Math.abs(q.x+r.x-box.x-box.width/2),Math.abs(q.y+r.y-box.y-box.height/2))
        }
        frames++
     }
     const down=(x,y,id)=>startContact(input(x,y,id,'pointerdown'))
     const up=(x,y,id)=>endPointer(input(x,y,id,'pointerup'))
     for(const pinch of [false,true]){
       down(cx-65,cy,80)
       if(pinch)down(cx+65,cy,81)
       hits=0
       for(let i=1;i<25;i++){
         const dx=pinch?10*Math.cos(i*.24):i*34,dy=10*Math.sin(.28*i)
         moveContact(input(cx-65+dx,cy+dy))
         if(pinch)moveContact(input(cx+65+dx+78*Math.sin(.4*i),cy+dy,81))
         if(pendingLayout)layout()
         fit()
       }
       if(hits>1)throw Error('repeated full layout '+hits)
       const before=b.items.map(n=>positions.get(n.id).x)
       up(cx,cy,80)
       if(pinch)up(cx+65,cy,81)
       if(cards.style.transform||wires.style.transform||flatGestureJob)throw Error('contact leaked')
       fit()
       b.items.forEach((n,i)=>maxShift=Math.max(maxShift,Math.abs(positions.get(n.id).x-before[i])))
     }
     b.view.grid=false;layout()
     if(!dotPlane.hidden)throw Error('grid still visible')
     b.view.grid=true;layout()
     if(dotPlane.hidden)throw Error('grid missing')
     return [drift,gridOffset,maxShift,frames]
   }
 }""")
 for q in [0,1,150]:
  r=ev(f"testMotion({q})")
  print(m,q,r,flush=True)
  assert r[0]<.055 and r[1]<.001 and r[2]<.01,r
 ev("""()=>{
  show(15)
  const r=stage.getBoundingClientRect(),x=r.x+100,y=r.y+150
  startContact(input(x,y,80,'pointerdown'))
  moveContact(input(x+16,y));layout()
  moveContact(input(x+42,y));layout()
  startContact(input(x+160,y,81,'pointerdown'))
  moveContact(input(x+236,y,81));layout()
  moveContact(input(x+210,y,81));layout()
  endPointer(input(x+210,y,81,'pointercancel'))
  endPointer(input(x+42,y,80,'pointerup'))
 }""")
 assert ev("!flatGestureJob&&!gesture&&!cards.style.transform&&!wires.style.transform")
 ev('switchView()')
 assert ev('b.view.three&&dotPlane.hidden&&!grid.hidden')
 ev("switchView()")
 assert ev('!b.view.three&&!dotPlane.hidden&&grid.hidden')
 assert not errors,errors
 print('PASS interactive pan, pinch, handoff, release, cancelled contacts and grid anchors',m)
 p.context.browser.close()
with sync_playwright() as pw:
 for mobile in (True,False):run(pw,mobile)
