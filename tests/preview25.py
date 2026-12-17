from boards import start,sync_playwright,wait

def run(pw,m):
 p=start(pw,m,410 if m else 1080,840 if m else 780)
 errors=[]
 p.on('pageerror',lambda e:errors.append(str(e)))
 ev=p.evaluate
 ev("""async()=>{
   Object.assign(data.prefs,{motion:false,autoFile:false,minZoom:5,dockGuard:false,crowdReminderAt:500});applyPrefs()
   const c=document.createElement('canvas');c.width=1024;c.height=640
   const ctx=c.getContext('2d')
   b.items=Array.from({length:48},(_,i)=>{
     ctx.fillStyle='rgb('+(160+i)+',80,19)';ctx.fillRect(0,0,c.width,c.height)
     return Object.assign(make('image',(i%6-2.5)*251,((i/6|0)-3.5)*176),{size:{w:220,h:136},data:c.toDataURL(),title:'照片'+i})
   })
   Object.assign(b.view,{three:false,front:false,backs:true,yaw:0,pitch:0,x:0,y:0,s:.22,cz:0})
   render();await save();await flushSave()
 }""")
 wait(p,"previewKeys.size===48&&!writingSamples.size",350)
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
   window.startId=b.id;window.second=fresh('临时画布')
 }""")
 p.wait_for_timeout(240)
 print('cold',m,ev('[counts(),previewKeys.size,photoSamples.size]'),flush=True)
 assert ev('previewKeys.size===48&&photoSamples.size===48')
 for i in range(4):
  assert ev('activate(second,[second])' if not i else 'activate(boardHeader(second.id))')
  assert ev("recentImages.size===48&&!cards.querySelector('img.pic')")
  assert ev("activate(boardHeader(startId))")
  p.wait_for_timeout(90)
  print('return',i,ev('[counts(),photoSamples.size,parkedBytes,recentImages.size]'),flush=True)
  assert ev('counts()')==[48]*5
 assert ev("activate(boardHeader(second.id))")
 # Drop all in-process state. Keep only the on-device preview and source storage.
 p.reload()
 wait(p,'ready&&b.title==="临时画布"&&previewKeys.size===48')
 ev("window.startId=data.boards.find(t=>t.id!==b.id).id;window.dest=b.id")
 assert ev("activate(boardHeader(startId))")
 wait(p,"photoSamples.size===48&&!readingSamples.size")
 p.wait_for_timeout(180)
 print('local fallback: originals read, samples, visible, requests',m,ev("[reads,photoSamples.size,$$('.cachedPhoto').length,requests.size]"))
 assert ev("reads===0&&$$('.cachedPhoto').length===48&&requests.size===0")
 assert ev("""()=>{
    for(const n of b.items){
       const sample=photoSamples.get(n),i=b.items.indexOf(n)
       const [r,g,z]=sample.getContext('2d').getImageData(30,30,1,1).data
       if(Math.abs(r-160-i)>7||Math.abs(g-80)>7||Math.abs(z-19)>7)return false
    }
    return true
 }""")
 ev("window.victim=b.items[0];Object.assign(b.view,{s:2,x:victim.x,y:victim.y});layout()")
 wait(p,"elements.get(victim.id).querySelector('img.pic')?.naturalWidth===1024")
 assert ev('reads>0&&reads<48&&!!victim.data')
 ev("updatePictureAccess('pausePhotos')")
 assert ev("photoSamples.size===0&&readPauses()".replace('readPauses()', "photoGuard.left===48&&!$('.cachedPhoto')&&!$('img.pic')"))
 assert ev("activate(boardHeader(dest))")
 assert ev("activate(boardHeader(startId))")
 p.wait_for_timeout(150)
 assert ev("photoGuard.hold&&!$('.cachedPhoto')&&!$('img.pic')&&!readingSamples.size")
 ev("updatePictureAccess('loadAllPhotos')")
 wait(p,"!photoGuard.batch&&"+ready,350)
 assert ev('activate(boardHeader(dest),[],b.id)')
 assert ev("""async()=>!previewKeys.size&&!recentImages.size&&!recentSamples.size&&
    !await new Promise(resolve=>{const req=db.transaction(shelf).objectStore(shelf).count(previewRange(startId));req.onsuccess=()=>resolve(req.result)})""")
 print('PASS warm return, persisted previews, on-demand originals, pause, board deletion',m)
 assert not errors,errors
 p.context.browser.close()
with sync_playwright() as pw:
 for m in (True,False):run(pw,m)
