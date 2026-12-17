from boards import start,wait,sync_playwright
with sync_playwright() as pw:
 for mobile in (True,False):
  p=start(pw,mobile,390 if mobile else 1160,844)
  ev=p.evaluate
  ev("""()=>{
    Object.assign(data.prefs,{motion:false,autoFile:false})
    applyPrefs()
    b.items=Array.from({length:24},(_,i)=>make('note',((i%6)-2.5)*320,(Math.floor(i/6)-1.5)*250))
    b.edges=Array.from({length:12},(_,i)=>({a:b.items[2*i].id,b:b.items[2*i+1].id}))
    Object.assign(b.view,{x:37,y:71,s:.61,three:false});render()
  }""")
  p.wait_for_timeout(250)
  result=ev("""()=>{
    const job=zoomBurst={view:b.view,board:b,three:false,changed:true}
    measureWheel(job)
    let error=0,hits=0
    const r=stage.getBoundingClientRect()
    for(const [s,x,y] of [[.56,12,75],[.71,50,45],[1.23,100,52],[1.41,12,-62],[.42,66,78],[.51,-10,25]]){
      Object.assign(b.view,{x,y,s})
      layoutIndex=job.index;paintFlatZoom(job);layoutIndex=null
      if(wires.style.transform)hits++
      for(const [i,t] of job.lines.entries()){
        const path=strokeNodes.get('edge'+i).body,m=path.getScreenCTM()
        const check=document.createElementNS(wires.namespaceURI,'path')
        check.setAttribute('d',edgePath(wirePosition(t.a),wirePosition(t.b),{...styleOf(t),scale:s}))
        for(const u of [0,.5,1]){
          const a=path.getPointAtLength(u*path.getTotalLength()).matrixTransform(m)
          const b=check.getPointAtLength(u*check.getTotalLength())
          error=Math.max(error,Math.hypot(a.x-b.x-r.x,a.y-b.y-r.y))
        }
      }
    }
    stopWheel()
    return [error,hits,!!wires.style.transform,wires.classList.contains('scalingLinks'),strokeNodes.size]
  }""")
  print(mobile,result,flush=True)
  assert result[0]<.05 and result[1]>=3 and result[2:]==[False,False,12]
  p.context.browser.close()
