from boards import start,wait,sync_playwright
def run(pw,mobile):
 p=start(pw,mobile,390 if mobile else 1260,844)
 ev=p.evaluate;errors=[];p.on('pageerror',lambda e:errors.append(str(e)))
 ev("""()=>{
  Object.assign(data.prefs,{autoFile:false,motion:false,autoZoomFloor:false})
  applyPrefs()
  b.items=Array.from({length:150},(_,i)=>Object.assign(make('note',(i%15-7)*277,(Math.floor(i/15)-5)*190),{title:'N'+i,text:'A',size:{w:245,h:155},z:(i%7-3)*.13}))
  b.edges=Array.from({length:74},(_,i)=>({a:b.items[i*2].id,b:b.items[i*2+1].id}))
  b.edges.push({a:b.items[75].id,b:b.items[89].id})
  const n=b.items[82],ink=inkCard('line',[[n.x-94,n.y],[n.x+68,n.y]],4)
  attachInk(ink,n);b.items.push(ink)
  Object.assign(b.view,{x:0,y:0,s:1.4,three:false,cz:0,yaw:-.34,pitch:.19});render();pickCard(n)
 }""")
 p.wait_for_timeout(150)
 ev("""()=>{
  window.sweep=(fast)=>{
   data.prefs.performanceGlobal=fast;applyPrefs();layout()
   const rect=stage.getBoundingClientRect()
   let drift=0,release=0,enter=0,shared=0
   const check=()=>{
     for(const n of b.items){
       const el=elements.get(n.id),q=positions.get(n.id)
       if(!q||el._lite)continue
       const r=el.getBoundingClientRect()
       if(el.style.visibility==='hidden'){
         if(q.x>0&&q.x<rect.width&&q.y>0&&q.y<rect.height)throw Error('hidden on screen')
         continue
       }
       drift=Math.max(drift,Math.hypot(r.x+r.width*.5-rect.left-q.x,r.y+r.height*.5-rect.top-q.y))
       enter++
     }
     return elements.get(b.items[82].id).getBoundingClientRect()
   }
   for(let j=0;j<3;j++){
     for(let i=0;i<28;i++){
       const deltaY=(j===1?-1:1)*(i%2?67:27)
       queueWheel({deltaY,deltaMode:0,clientX:rect.left+rect.width*(.38+.23*Math.sin(i)),clientY:rect.top+rect.height*(.63+.17*Math.cos(i))})
       cancelAnimationFrame(zoomBurst.frame);wheelTick(zoomBurst,performance.now())
       if(cards.style.transform)shared++
       check()
     }
     const start=check();finishWheel();const end=check()
     release=Math.max(release,Math.hypot(start.x-end.x,start.y-end.y))
     if(cards.style.transform||wires.style.transform||cards.classList.contains('scalingPlane'))throw Error('lingering transform')
   }
   return [drift,release,enter,shared]
  }
 }""")
 for fast in [False,True]:
  res=ev('sweep('+str(fast).lower()+')')
  print('2D',mobile,fast,res,flush=True)
  assert res[0]<.02 and res[1]<.02 and res[3]>10
 out=ev("""()=>{
   Object.assign(b.view,{three:true,x:0,y:0,s:.48,cz:0});render()
   const r=stage.getBoundingClientRect()
   let drift=0,clipped=0
   for(const yaw of [-.34,2.31]){
    for(const s of [.23,.46,1.1,1.35,.54]){
     Object.assign(b.view,{yaw,s});layout()
     const job=zoomBurst={view:b.view,board:b,three:true,changed:true}
     measureWheel(job);b.view.s=s*1.025
     layoutIndex=job.index;paintScene(job);layoutIndex=null
     const paths=Array.from(strokeNodes.values()).filter(r=>r.g.style.display!=='none').map(r=>[r.body,r.path])
     // A dense scene keeps the DOM at rest, so compare the projected
     // cards actually drawn with the interactive surface on release.
     const preview=motionActive()?new Set(motionPlane.items.map(row=>row.n.id)):null
     const routes=wirePlane&&!wirePlane.layer.hidden?new Map(wirePlane.items.map(o=>[o.key,o.points.slice()])):null
     const old=b.items.map(n=>{
      const p=positions.get(n.id)
      if(p.outside)clipped++
      return [p.x,p.y,p.corners,elements.get(n.id).style.visibility,!!elements.get(n.id)._lite,!!p.outside]
     })
     const hidden=[...strokeNodes.values()].filter(r=>r.g.style.display==='none').map(r=>r.body)
     stopWheel()
     if(routes){
       if(routes.size!==wirePlane.items.length)throw Error('changed visible link count')
       for(const {key,points} of wirePlane.items){
         const a=routes.get(key)
         if(!a||a.some((x,i)=>Math.abs(x-points[i])>.001))throw Error('changed link geometry')
       }
     }
     for(const [path,d] of paths)if(path.getAttribute('d')!==d)throw Error(JSON.stringify([s,yaw,d,path.getAttribute("d")]))
     for(const path of hidden){
      const q=path.getBBox()
      if(q.x+q.width>0&&q.x<r.width&&q.y+q.height>0&&q.y<r.height)throw Error('hidden crossing link')
     }
     b.items.forEach((n,i)=>{
       const [x,y,c,visible]=old[i],p=positions.get(n.id)
       const shown=elements.get(n.id).style.visibility==='visible'
       if(!preview){
         if(elements.get(n.id).style.visibility!==visible)throw Error('changed visibility')
       }else if(!frustumSide(p.corners,r.width,r.height,0)&&!p.edge&&!p.inkAway){
         if(!shown||!preview.has(n.id))throw Error('missing onscreen card '+[i,yaw,s,shown,preview.has(n.id)])
       }
       if(c.length!==p.corners.length)throw Error(JSON.stringify([i,old[i],p.corners,s,yaw,elements.get(n.id)._lite]))
       drift=Math.max(drift,Math.hypot(p.x-x,p.y-y),...c.map((v,j)=>Math.hypot(v.x-p.corners[j].x,v.y-p.corners[j].y)))
     })
    }
   }
   return [drift,clipped]
 }""")
 print('3D',mobile,out,flush=True)
 assert out[0]<.01 and out[1]>0
 assert not errors,errors
 p.context.browser.close()
with sync_playwright() as pw:
 for m in (False,True):run(pw,m)
