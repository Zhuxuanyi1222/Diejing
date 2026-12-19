"""Offline 2D ↔ 3D transition benchmark and correctness checks.

Run with CHROMIUM set to an executable and a web root as the first argument.
Each animation uses real browser frames with a fixed *logical* 40 ms step.
Compare work counters, not host-dependent durations. Layout-forcing visual
checks run in a separate unmeasured pass.
"""
import json
import os
from playwright.sync_api import sync_playwright

import canvas


PREPARE = r"""async()=>{
  const ensure=(value,message)=>{if(!value)throw Error(message)}
  const tick=()=>new Promise(resolve=>requestAnimationFrame(resolve))
  // A known, unclipped 9 × 8 board. All photos exceed the former preview
  // resolution. Some of each kind are explicitly sized, others auto-sized.
  const source=document.createElement('canvas')
  source.width=672;source.height=448
  const ctx=source.getContext('2d')
  Object.assign(data.prefs,{motion:true,motionRate:1,autoFile:false,cardGlass:false,
    performance3D:false,glass3D:false,force3DThumb:false,simpleView:false})
  applyPrefs()
  const width=stage.clientWidth,height=stage.clientHeight
  const view={x:310,y:-120,s:Math.min((width-66)/3020,(height-120)/2140,.4),
     three:false,yaw:-.68,pitch:.27,cz:16,gap:85,grid:true,front:false,backs:true}
  Object.assign(b.view,view)
  for(let i=0;i<72;i++){
    const kind=i%4===0?'image':i%4===1?'plain':'note'
    const n=make(kind,view.x+(i%9-4)*300,view.y+(Math.floor(i/9)-3.5)*200)
    n.z=i%5-2
    if(i%8<4)n.size={w:242,h:160}
    if(kind==='image'){
      ctx.fillStyle='hsl('+i*13+' 60% 70%)';ctx.fillRect(0,0,672,448)
      ctx.fillStyle='#293449';ctx.fillRect(10+i*7,26,60,388)
      n.data=source.toDataURL('image/png')
    }else{
      if(kind==='note')n.title='笔记 '+i
      n.text=('正文 ° '+i+'\n').repeat(1+i%3).trim()
    }
    b.items.push(n)
    if(i%9===1)b.edges.push({a:b.items[i-1].id,b:n.id})
  }
  render()
  await document.fonts.ready
  const photos=$$('img.pic')
  ensure(photos.length===18,'incomplete image fixture')
  await Promise.all(photos.map(el=>el.decode()))
  await tick();await tick();layout()
  ensure(await save(),'initial save')
  const signature=doc=>JSON.stringify([doc.items.map(n=>[
    n.id,n.type,n.x,n.y,n.z,n.size?.w,n.size?.h,n.title,n.text,n.data
  ]),doc.edges.map(e=>[e.a,e.b])])
  const original=signature(b)
  const refs=b.items.map(n=>{
    const el=elements.get(n.id)
    return {n,el,w:el.offsetWidth,h:el.offsetHeight,pic:el.querySelector('.pic')}
  })
  const images=refs.filter(r=>r.pic)
  const stableImages=()=>images.every(({el,n,pic})=>pic.isConnected&&el.querySelector('.pic')===pic&&
     pic.complete&&pic.naturalWidth===672&&pic.naturalHeight===448&&pic.getAttribute('src')===n.data)
  ensure(stableImages(),'fixture did not use original images')
  // All callbacks in a physical frame receive the same timestamp. Only the
  // timeline sent to the animation is normalized, never performance.now().
  const nativeRAF=requestAnimationFrame.bind(window)
  let stamp=-1,logical=performance.now()
  window.requestAnimationFrame=callback=>nativeRAF(now=>{
    if(now!==stamp){stamp=now;logical+=40}
    callback(logical)
  })
  let measuring=false
  const counts={switches:0,frames:0,render:0,renderCards:0,inspectScene:0,layout:0,
     paintScene:0,paintCardDetail:0,offsetWidth:0,offsetHeight:0,
     sizedCardReads:0,autoCardReads:0,cardDescendantReads:0,imageRemovals:0,sourceWrites:0}
  const count=(key,fn)=>function(...args){
    if(measuring)counts[key]++
    return fn.apply(this,args)
  }
  render=count('render',render)
  renderCards=count('renderCards',renderCards)
  if(typeof inspectScene==='function')inspectScene=count('inspectScene',inspectScene)
  layout=count('layout',layout)
  if(typeof paintScene==='function')paintScene=count('paintScene',paintScene)
  if(typeof paintCardDetail==='function')paintCardDetail=count('paintCardDetail',paintCardDetail)
  const direct=new Map(refs.map(({el,n})=>[el,!!n.size]))
  for(const key of ['offsetWidth','offsetHeight']){
    const proto=HTMLElement.prototype,desc=Object.getOwnPropertyDescriptor(proto,key)
    Object.defineProperty(proto,key,{...desc,get(){
      if(measuring){
        counts[key]++
        if(direct.has(this))counts[direct.get(this)?'sizedCardReads':'autoCardReads']++
        else if(this.closest('.card'))counts.cardDescendantReads++
      }
      return desc.get.call(this)
    }})
  }
  const observer=new MutationObserver(records=>{
    for(const rec of records){
      if(rec.type==='attributes'&&rec.target.matches('img.pic'))counts.sourceWrites++
      for(const el of rec.removedNodes)if(el.nodeType===1&&
        (el.matches('img.pic')||el.querySelector('img.pic')))counts.imageRemovals++
    }
  })
  // Four full transitions, then reverse three times before settling in 2D.
  const run=async sample=>{
    const step=async partial=>{
      if(measuring)counts.switches++
      const before=sample&&sample()
      switchView()
      ensure(flight,'animation did not start')
      if(sample)sample(before)
      let k=0,previous=flight.pose._blend
      const sign=b.view.three?1:-1
      while(flight){
        await tick()
        if(measuring)counts.frames++
        ensure(++k<=80,'unfinished animation')
        const blend=flight?flight.pose._blend:Number(b.view.three)
        ensure(Number.isFinite(blend)&&(blend-previous)*sign>=-1e-6,'backward frame')
        previous=blend
        if(sample)sample()
        if(partial&&k===4){
          ensure(flight&&blend>0&&blend<1,'reversal was not mid-flight')
          return
        }
      }
    }
    for(let i=0;i<4;i++)await step(false)
    for(let i=0;i<3;i++)await step(true)
    await step(false)
    await tick();await tick()
    ensure(!flight&&!b.view.three&&b.view.yaw===view.yaw&&b.view.pitch===view.pitch,
           'incorrect final camera')
    ensure(stableImages(),'a photo was replaced or downsampled')
  }
  window.measureFlight=async()=>{
    observer.observe(cards,{childList:true,subtree:true,attributes:true,attributeFilter:['src']})
    measuring=true
    try{await run(null)}finally{measuring=false;observer.disconnect()}
    ensure(counts.imageRemovals===0&&counts.sourceWrites===0,'image DOM churn')
    return counts
  }
  window.verifyFlight=async()=>{
    let jump=0,projectionError=0,boxError=0,travel=0,checks=0
    const rect=stage.getBoundingClientRect()
    const diff=(a,z)=>Math.max(...a.map((v,i)=>Math.abs(v-z[i])))
    const sample=before=>{
      const v=flight?.pose||b.view
      const cam=camera(v,width,height),values=[]
      ensure(stableImages(),'image disappeared in motion')
      for(let i=0;i<refs.length;i++){
        const {n,el,w,h}=refs[i],position=positions.get(n.id)
        ensure(el.isConnected&&!el.hidden&&position&&!el._lite,'missing card '+i)
        const p=position.surface||position
        const exact=cam.project(n.x,n.y,v.three?n.z*v.gap:0)
        projectionError=Math.max(projectionError,Math.abs(p.x-exact.x),Math.abs(p.y-exact.y))
        values.push(p.x,p.y)
        if(i%11===0||i===4){
          const r=el.getBoundingClientRect(),style=getComputedStyle(el)
          ensure(r.width>0&&r.height>0&&style.visibility==='visible'&&+style.opacity>0,'hidden face '+i)
          const pts=cam.corners(exact,w,h),xs=pts.map(a=>a.x),ys=pts.map(a=>a.y)
          const actual=[r.left-rect.left,r.top-rect.top,r.right-rect.left,r.bottom-rect.top]
          boxError=Math.max(boxError,diff(actual,[Math.min(...xs),Math.min(...ys),Math.max(...xs),Math.max(...ys)]))
          values.push(...actual)
        }
      }
      if(before)jump=Math.max(jump,diff(before,values))
      if(checks)travel=Math.max(travel,diff(initial,values))
      checks++
      return values
    }
    const initial=sample()
    await run(sample)
    const drift=diff(initial,sample())
    ensure(await flushSave(),'final save')
    const doc=await readEntry(sheetKey(b.id))
    const saved=JSON.parse(await (await boardFile([doc],'flight.json')).text()).boards[0]
    ensure(signature(saved)===original,'saved images, text, positions or edges changed')
    return {checks,jump,projectionError,boxError,travel,drift}
  }
  return {cards:refs.length,photos:images.length,auto:refs.filter(r=>!r.n.size).length}
}"""


def exercise(browser,mobile):
    width,height=(390,844) if mobile else (1280,800)
    ctx=browser.new_context(viewport={'width':width,'height':height},
        device_scale_factor=2 if mobile else 1,is_mobile=mobile,has_touch=mobile,
        reduced_motion='no-preference',offline=True,service_workers='block')
    ctx.route('**/*',canvas.route)
    p=ctx.new_page()
    errors=[]
    p.on('pageerror',lambda e:errors.append(str(e)))
    p.goto(canvas.ORIGIN+'/index.html')
    canvas.wait_ready(p)
    scene=p.evaluate(PREPARE)
    cdp=ctx.new_cdp_session(p)
    cdp.send('Performance.enable')
    def metrics():
        return {m['name']:m['value'] for m in cdp.send('Performance.getMetrics')['metrics']}
    start=metrics()
    result=p.evaluate('measureFlight()')
    end=metrics()
    for key in ('LayoutCount','RecalcStyleCount'):
        result[key]=int(end[key]-start[key])
    result['cardOffsetReads']=sum(result[key] for key in ('sizedCardReads','autoCardReads','cardDescendantReads'))
    result['cardReadsPerFrame']=round(result['cardOffsetReads']/result['frames'],2)
    print('WORK',json.dumps({'mobile':mobile,**scene,**result},sort_keys=True),flush=True)
    assert scene=={'cards':72,'photos':18,'auto':36} and result['switches']==8
    checks=p.evaluate('verifyFlight()')
    print('GEOMETRY',json.dumps({'mobile':mobile,**checks},sort_keys=True),flush=True)
    assert checks['travel']>5 and checks['jump']<.08 and checks['drift']<.08,checks
    assert checks['projectionError']<.05 and checks['boxError']<1.1,checks
    assert not errors,errors
    ctx.close()


if __name__=='__main__':
    print('ROOT',canvas.WEB,flush=True)
    with sync_playwright() as pw:
        br=pw.chromium.launch(headless=True,executable_path=os.environ.get('CHROMIUM'),
            args=['--no-sandbox','--disable-dev-shm-usage'])
        for phone in (False,True):
            exercise(br,phone)
        br.close()
    print('PASS repeated transitions, mid-flight reversals, full-resolution photos and persisted data')
