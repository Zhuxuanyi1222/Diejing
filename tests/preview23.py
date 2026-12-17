from pathlib import Path
from boards import start,sync_playwright,wait
import sys
def run(pw,m):
 p=start(pw,m,410 if m else 1120,840 if m else 780)
 errors=[]
 p.on('pageerror',lambda err:errors.append(str(err)))
 ev=p.evaluate
 def snap(n):
  if m and 'android' in ' '.join(sys.argv[1:]) and Path('screenshots').is_dir():p.screenshot(path='screenshots/'+n+'.png',scale='css')
 def hit(s):
  target=p.locator(s).first
  target.tap() if m else target.click()
 ev("""()=>{
  Object.assign(data.prefs,{autoFile:false,dockGuard:false,motion:false,minZoom:5,crowdReminderAt:1000})
  applyPrefs()
  window.fill=(count,scale,edges)=>{
    const cols=Math.ceil(Math.sqrt(count*(innerWidth<700?.54:1.5))),rows=Math.ceil(count/cols)
    b.items=Array.from({length:count},(_,i)=>Object.assign(make('note',(i%cols-(cols-1)/2)*270,(Math.floor(i/cols)-(rows-1)/2)*183),{
      title:'卡片 '+(i+1),text:'整理内容和进度',size:{w:218,h:137},z:(i%5)-2
    }))
    b.edges=Array.from({length:edges},(_,i)=>({a:b.items[i%count].id,b:b.items[(i+1+Math.floor(i/count)*5)%count].id,
      line:{width:2.5,route:['elbow','straight','curve'][i%3],direction:['forward','reverse','none','both'][i%4],pattern:['solid','dash','dot'][i%3]}}))
    Object.assign(b.view,{three:true,s:scale,cz:0,gap:42,pitch:.18,x:0,y:0,yaw:-.44,front:false,backs:true,grid:true})
    render()
  }
  window.prefsBtn=$('header [data-a=preferences]')
  window.visibleBtn=()=>{
    const r=prefsBtn.getBoundingClientRect()
    return prefsBtn.isConnected&&r.width>0&&r.x>=0&&r.right<=innerWidth&&
      prefsBtn.contains(document.elementFromPoint(r.left+r.width/2,r.top+r.height/2))&&getComputedStyle(prefsBtn).visibility==='visible'
  }
  fill(150,innerWidth<700?.145:.22,900)
 }""")
 wait(p,'wirePlane?.items.length>64')
 assert ev("!strokeNodes.size&&$$('.flatWire').length===0&&visibleBtn()")
 snap('dense')
 # Compare each canvas route with the geometry emitted for individual SVGs.
 report=ev("""()=>{
   const lookup=new Map(relations().map(t=>[keyOf(t),t]))
   const path=document.createElementNS(wires.namespaceURI,'path')
   let max=0,counts=[0,0,0],matches=0
   for(const item of wirePlane.items){
     const t=lookup.get(item.key),a=item.points
     const d=edgePath(wirePosition(t.a),wirePosition(t.b),{...styleOf(t),scale:b.view.s})
     path.setAttribute('d',d)
     const length=path.getTotalLength(),p=path.getPointAtLength(0),q=path.getPointAtLength(length)
     counts[a[8]]++
     max=Math.max(max,Math.hypot(a[0]-p.x,a[1]-p.y),Math.hypot(a[6]-q.x,a[7]-q.y))
     if(length&&!denseWireAt(path.getPointAtLength(length*.46)))throw Error('misaligned hit target')
     matches++
   }
   return [max,counts,matches]
 }""")
 print('route error, counts, matches',m,report,flush=True)
 assert report[0]<.01 and min(report[1])>0
 ev("""()=>{
    window.before=JSON.stringify(b.edges)
    window.enterFlight=()=>{sphereMoving=true;b.view.yaw+=.01;layout()}
    enterFlight()
 }""")
 wait(p,'!!motionActive()')
 out=ev("""async()=>{
    const el=cards,events=[]
    const obs=new MutationObserver(records=>events.push(...records))
    obs.observe(el,{attributes:true,subtree:true,childList:true})
    for(let i=0;i<12;i++){
      await new Promise(r=>requestAnimationFrame(r));enterFlight()
      if(!visibleBtn()||!motionActive())throw Error('missing header')
    }
    obs.disconnect()
    return [events.length,positions.size,wirePlane.items.length,motionPlane.items.length]
 }""")
 print('motion DOM mutations, positions, links, faces',out,ev('[motionPlane.preview.tick,motionPlane.preview.slots.size]'))
 assert out[0]==0 and out[1]==150 and min(out[2:])>0
 snap('motion')
 ev('sphereMoving=false;layout()')
 assert ev("!motionActive()&&!cards.hasAttribute('data-in-flight')&&JSON.stringify(b.edges)===before")
 ev("startOrbit()")
 wait(p,'!!rotationFrame&&!!motionActive()')
 hit('header [data-a=preferences]')
 wait(p,"panel==='preferences'&&!rotationFrame&&!motionActive()")
 assert ev("visibleBtn()&&!drawer.hidden&&!!$('[data-key=performanceGlobal]')")
 snap('dense-settings')
 hit('#drawer #panelFoot [data-a=close]')
 ev("data.prefs.motion=false;applyPrefs();render()")
 # Use a real pointer at a non-card point, including after a view switch.
 def findpoint():
  return ev("""()=>{
    const r=stage.getBoundingClientRect()
    for(let y=110;y<r.height-180;y+=3)for(let x=20;x<r.width-10;x+=4){
     if(document.elementFromPoint(r.x+x,r.y+y)!==stage)continue
     const key=denseWireAt({x,y})
     if(key)return [x+r.x,y+r.y,key]
    }
    return []
  }""")
 point=findpoint()
 assert point,point
 x,y,key=point
 if m:p.touchscreen.tap(x,y)
 else:p.mouse.click(x,y)
 wait(p,"panel==='line'")
 assert ev('lineKey')==key
 ev("setLine('color','#ab3423');setLine('route','elbow');setLine('pattern','dot');setLine('direction','reverse')")
 assert ev("wirePlane.items.some(o=>o.key===lineKey&&o.style.color==='#ab3423'&&o.style.pattern==='dot'&&o.style.direction==='reverse')")
 ev("closePanel();wirePlane.layer.focus()")
 p.keyboard.press('ArrowRight');p.keyboard.press('Enter')
 wait(p,"panel==='line'")
 ev("closePanel();switchView()")
 wait(p,"!b.view.three&&!motionActive()&&wirePlane.layer.hidden&&strokeNodes.size===900")
 ev("switchView()")
 wait(p,"b.view.three&&!wirePlane.layer.hidden&&!strokeNodes.size")
 ev("fill(400,.18,1600);enterFlight()")
 assert ev("motionActive()&&positions.size===400&&motionPlane.preview.slots.size<=512&&visibleBtn()")
 ev("sphereMoving=false;layout();fill(4,.7,3)")
 assert ev("!motionActive()&&wirePlane.layer.hidden&&strokeNodes.size===3&&visibleBtn()&&$$('.flatWire').length===3")
 assert not errors,errors
 print('PASS dense wires, direct and keyboard editing, controls, small scenes, projection switch',m,flush=True)
 p.context.browser.close()
with sync_playwright() as pw:
 for mobile in (True,False):run(pw,mobile)
