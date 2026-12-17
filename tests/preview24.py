from boards import start,sync_playwright,wait

def run(pw,m):
 p=start(pw,m,410 if m else 1080,840 if m else 780)
 errors=[]
 p.on('pageerror',lambda e:errors.append(str(e)))
 ev=p.evaluate
 ev("""async()=>{
   Object.assign(data.prefs,{motion:false,autoFile:false,loadPhotosOnStartup:false,minZoom:5,dockGuard:false,crowdReminderAt:500});applyPrefs()
   const c=document.createElement('canvas');c.width=1024;c.height=640
   const ctx=c.getContext('2d')
   b.items=Array.from({length:48},(_,i)=>{
     ctx.fillStyle='rgb('+(160+i)+',80,19)';ctx.fillRect(0,0,c.width,c.height)
     return Object.assign(make('image',(i%6-2.5)*251,((i/6|0)-3.5)*176),{size:{w:220,h:136},data:c.toDataURL(),title:'照片'+i})
   })
   Object.assign(b.view,{three:false,front:false,backs:true,yaw:0,pitch:0,x:0,y:0,s:.22,cz:0})
   render();await save();await flushSave()
 }""")
 p.add_init_script("""(()=>{
   const get=IDBObjectStore.prototype.get
   window.reads=0;window.loads=0;window.sets=0
   IDBObjectStore.prototype.get=function(k){if(String(k).startsWith('v2:part:'))reads++;return get.apply(this,arguments)}
   const d=Object.getOwnPropertyDescriptor(HTMLImageElement.prototype,'src')
   Object.defineProperty(HTMLImageElement.prototype,'src',{...d,set(v){if(this.closest('#cards'))sets++;d.set.call(this,v)}})
   document.addEventListener('load',e=>{if(e.target.closest?.('#cards')&&e.target.tagName==='IMG')loads++},true)
 })()""")
 p.reload()
 ready="$$('img.pic').length===48&&$$('img.pic').every(pic=>pic.naturalWidth===1024)"
 wait(p,'ready&&'+ready,350)
 ev("""()=>{
  window.initial=$$('img.pic')
  window.counts=()=>[reads,loads,sets,initial.filter(img=>img.isConnected).length,$$('img.pic').length]
  window.zoomPass=s=>{
    const job=zoomBurst={view:b.view,board:b,three:b.view.three,changed:true}
    measureWheel(job);b.view.s=s
    layoutIndex=job.index
    try{if(job.plane)paintFlatZoom(job);else paintScene(job)}finally{layoutIndex=null}
    let visible=0
    if(motionActive()){
      const pp=motionPlane
      for(const row of pp.items){
        const {x,y}=positions.get(row.n.id)
        const pixel=pp.ctx.getImageData(Math.floor(x*pp.dx),Math.floor(y*pp.dy),1,1).data
        if(pixel[0]>147&&pixel[0]<225&&pixel[1]<105&&pixel[2]<45)visible++
      }
    }else visible=$$('img.pic').filter(i=>i.complete&&i.naturalWidth===1024).length
    const figures=[!!motionActive(),visible]
    stopWheel()
    return figures
  }
 }""")
 p.wait_for_timeout(300)
 print('startup reads,load events,src sets,retained,total',m,ev('counts()'))
 for three in [False,True]:
  ev('three=>{b.view.three=three;render()}',three)
  for i in range(2):
   ev('zoomPass(2.6)');p.wait_for_timeout(90)
   inside=ev('counts()')
   visible=ev('zoomPass(.22)')
   wait(p,ready,350)
   p.wait_for_timeout(90)
   print('3D',three,'in',inside,'out 1st frame',visible,'at rest',ev('counts()'),flush=True)
   assert inside==[48]*5 and ev('counts()')==inside and visible==[three,48],(inside,visible,ev('counts()'))
 # Real pinch and wheel gestures repeatedly cross the preview threshold.
 if m:
  session=p.context.new_cdp_session(p)
  def touch(kind,d):
   pts=[{'x':205-d,'y':420,'id':1},{'x':205+d,'y':420,'id':2}] if d else []
   session.send('Input.dispatchTouchEvent',{'type':'touch'+kind,'touchPoints':pts})
  for three in (False,True):
   ev('three=>{b.view.three=three;render()}',three)
   for d0,d1 in [(18,172),(172,18)]:
    touch('Start',d0)
    for j in range(1,5):touch('Move',d0+(d1-d0)*j/4)
    touch('End',0)
    wait(p,"!gesture&&!motionActive()")
 else:
  p.mouse.move(540,390)
  for three in (False,True):
   ev('three=>{b.view.three=three;render()}',three)
   for delta in [-300,300,-400,400]:
    p.mouse.wheel(0,delta)
    p.wait_for_timeout(240)
    wait(p,"!zoomBurst&&!motionActive()")
 assert ev('counts()')==[48]*5,ev('counts()')
 print('PASS real gestures, previously loaded photo element identities and load counts',m)
 wait(p,'photoSamples.size===48')
 # Simulate source budget pressure using the production eviction path.
 ev('''()=>{
   Object.assign(b.view,{x:0,y:0,s:.22,three:false})
   render();zoomPass(2.6)
   window.victim=here(parkedPictures.values().next().value.id)
   while(parkedPictures.size)evictFace(parkedPictures)
   retainedPayloads.clear();payloadBytes=0
 }''')
 assert ev('victim._lazy&&!!elements.get(victim.id).querySelector(".cachedPhoto")')
 assert ev('zoomPass(.22)[0]===false')
 assert ev("$$('img.pic,canvas.cachedPhoto').length===48&&reads===48&&parkedBytes===0"),ev("[$$('img.pic,canvas.cachedPhoto').length,reads,parkedBytes]")
 ev('b.view.three=true;render()')
 assert ev('zoomPass(.22)')==[True,48]
 assert ev('reads')==48
 ev('b.view.yaw=Math.PI;layout()')
 assert ev("!!elements.get(victim.id).querySelector('.backPanel')")
 ev('''()=>{
    Object.assign(b.view,{x:victim.x,y:victim.y,yaw:0,s:1.6});layout()
 }''')
 wait(p,"elements.get(victim.id).querySelector('img.pic')?.naturalWidth===1024&&!elements.get(victim.id).querySelector('.cachedPhoto')")
 assert ev("reads>48&&victim.data.startsWith('data:image/png')")
 ev("updatePictureAccess('pausePhotos')")
 wait(p,"!$('img.pic')&&!$('.cachedPhoto')&&!photoSamples.size&&!sampleJobs.size&&!parkedPictures.size")
 assert ev('photoGuard.left===48')
 ev("updatePictureAccess('loadAllPhotos')")
 wait(p,"!photoGuard.batch&&"+ready,350)
 ev("window.loaded=counts();zoomPass(2.6);zoomPass(.22)")
 p.wait_for_timeout(100)
 assert ev("JSON.stringify(loaded)===JSON.stringify(counts())")
 print('PASS pressure, retained previews, full resolution on demand, pause, load all',m)
 assert not errors,errors
 p.context.browser.close()
with sync_playwright() as pw:
 for m in (True,False):run(pw,m)
