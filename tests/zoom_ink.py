from pathlib import Path
from boards import start,wait,sync_playwright
import sys,math
def exercise(pw,m):
 p=start(pw,m,390 if m else 1270,844 if m else 768)
 ev=p.evaluate
 errors=[]
 p.on('pageerror',lambda e:errors.append(str(e)))
 def tap(selector):
  el=p.locator(selector).first
  el.tap() if m else el.click()
 def save(name):
  if m and 'android' in ' '.join(sys.argv[1:]) and Path('screenshots').is_dir():p.screenshot(path='screenshots/'+name+'.png',scale='css')
 ev("""m=>{
 Object.assign(data.prefs,{motion:false,snap:false,autoFile:false});applyPrefs()
 const a=Object.assign(make('note',-193,-36),{title:'A',z:1.1,manualLayer:true})
 const c=Object.assign(make('note',242,32),{title:'B',z:-1.2,manualLayer:true})
 window.initScale=m?.47:.95
 b.items=[a,c]
 Object.assign(b.view,{s:initScale,x:7,y:24,yaw:0,pitch:0,cz:0,three:true})
 b.edges=[{a:a.id,b:c.id,line:{direction:'both',pattern:'dash',color:'#985532'}}]
 render()
 window.tick=()=>new Promise(r=>requestAnimationFrame(r))
 window.pose=()=>b.items.map(n=>positions.get(n.id))
 window.lineNode=$('.flatWire .wireHit')
 }""",m)
 assert ev("editFloor()===.20&&!prefs().autoZoomFloor&&Number.isFinite(cameraNow.focal)&&pose()[0].s>pose()[1].s&&$$('.shell').length>0")
 assert ev("!!lineNode&&!$('.wire3D')")
 save('front')
 ink=ev("""()=>{
  Object.assign(b.view,{yaw:-.65,pitch:.23});layout()
  const start={x:cameraNow.cx-75,y:cameraNow.cy-147},other={x:start.x+155,y:start.y+18}
  const g={start,points:[start,other],brush:'line',size:3,cam:cameraNow,view:{...b.view}}
  finishStroke(g,other);window.mark=b.items.at(-1)
  const q=planeFor(mark),pts=mark.paths.map(([x,y])=>q.screen(x,y))
  return [mark.type,Math.hypot(pts[0].x-start.x,pts[0].y-start.y),Math.hypot(pts[1].x-other.x,pts[1].y-other.y)]
 }""")
 assert ink[0]=='pen' and max(ink[1:])<1,ink
 assert ev("lineNode===$('.flatWire .wireHit')&&!!elements.get(mark.id).style.transform.includes('rotateY')")
 save('angle')
 widths=ev("""()=>[0,1.31,Math.PI].map(yaw=>{
   Object.assign(b.view,{yaw,pitch:0});layout()
   const e=elements.get(mark.id)
   return e.getBoundingClientRect().width
 })""")
 assert widths[1]<widths[0]*.48 and widths[2]>widths[0]*.92,widths
 assert ev("""()=>{
  Object.assign(b.view,{yaw:-.54,pitch:.38});layout()
  const n=b.items[0],m=inkCard('line',[[n.x-42,n.y],[n.x+44,n.y]],3)
  attachInk(m,n);b.items.push(m);render()
  const q=planeFor(m),pos=q.screen(m.paths[0][0],m.paths[0][1])
  transferInk(m,null);attachInk(m,null);layout()
  const p=planeFor(m),t=p.screen(m.paths[0][0],m.paths[0][1])
  return Math.hypot(pos.x-t.x,pos.y-t.y)<.5
 }""")
 print('PASS ink, perspective, flat lines',m,widths)
 ev("Object.assign(b.view,{three:false,s:1,x:-80,y:52});render()")
 result=ev("""async()=>{
 const a=stage.getBoundingClientRect(),x=a.width/2+28,y=a.height/2-79
 const ref=cameraNow.atDepth(x,y);let drift=0,swap=0
 for(const delta of [26,22,70,140,165,170,160,161,100,150,90,60,140]){
   queueWheel({deltaY:delta,deltaMode:0,clientX:x+a.left,clientY:y+a.top})
   await tick()
   const pt=cameraNow.atDepth(x,y);drift=Math.max(drift,Math.hypot(pt.x-ref.x,pt.y-ref.y))
   if(cards.style.transform||wires.style.transform)swap++
 }
 const before=elements.get(b.items[0].id).getBoundingClientRect()
 finishWheel()
 const after=elements.get(b.items[0].id).getBoundingClientRect()
 return [drift,swap,b.view.s,Math.hypot(before.x-after.x,before.y-after.y)]
 }""")
 print('wheel drift / container swaps / scale / release drift',result)
 assert result[0]<1e-5 and not result[1] and abs(result[2]-.2)<1e-5 and result[3]<.1
 ev("openPanel('preferences')")
 tap('[data-a=prefTab][data-page=canvas]')
 ev("""()=>{const q=$('[data-pref=minZoom]');q.value=33;q.dispatchEvent(new Event('input',{bubbles:true}))}""")
 wait(p,'Math.abs(b.view.s-.33)<.0001')
 save('prefs')
 tap('[data-key=autoZoomFloor]')
 assert ev("prefs().minZoom===33&&prefs().autoZoomFloor")
 ev("closePanel();b.items[0].x=-6000;b.items[1].x=8500;render();zoomTo(.0001)")
 assert ev("b.view.s<.15&&Math.abs(b.view.s-zoomFloor())<.0001")
 for three in (False,True):
  ev("three=>{Object.assign(b.view,{three,yaw:-.48,pitch:.27,s:.7,x:23,y:-31});render();openAtlas()}",three)
  for w,h in ([(390,844),(774,377)] if m else [(1270,768)]):
   p.set_viewport_size({'width':w,'height':h})
   p.wait_for_timeout(130)
   ev("drawAtlas()")
   q=ev("""()=>{
     const {canvas}=atlas,c=canvas.getContext('2d'),w=canvas.width,h=canvas.height,d=c.getImageData(0,0,w,h).data
     let x0=w,x1=0,y0=h,y1=0
     for(let i=3;i<d.length;i+=4)if(d[i]>4){
       const n=i>>2,x=n%w,y=n/w|0
       x0=Math.min(x,x0);x1=Math.max(x,x1);y0=Math.min(y0,y);y1=Math.max(y1,y)
     }
     return [x0+x1+1-w,y0+y1+1-h,x1-x0,y1-y0]
   }""")
   print('atlas center error',m,three,w,h,q)
   assert max(abs(q[0]),abs(q[1]))<=4 and max(q[2:])>0,q
   if w==390:save('atlas'+str(three))
  ev("closeAtlas()")
 assert ev('flushSave()')
 p.reload();wait(p,"ready")
 assert ev("prefs().minZoom===33&&prefs().autoZoomFloor")
 assert not errors,errors
 p.context.browser.close()
 print('PASS floor, anchor, center and settings persistence',m)
with sync_playwright() as pw:
 for m in (True,False):exercise(pw,m)

