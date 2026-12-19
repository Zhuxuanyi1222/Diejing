"""Exercise the 20% boundary in the real flat, spatial and restoration paths."""
from boards import start,wait,sync_playwright
def run(pw,m):
 p=start(pw,m,412 if m else 1200,844)
 ev=p.evaluate
 errors=[]
 p.on('pageerror',lambda e:errors.append(str(e)))
 def hit(key):
  el=p.locator(key).first
  el.tap() if m else el.click()
  p.wait_for_timeout(75)
 ev("""async()=>{
   Object.assign(data.prefs,{autoFile:false,dockGuard:false,minZoom:1,motion:false,textLimit3D:100})
   applyPrefs()
   const c=document.createElement('canvas');c.width=1080;c.height=600
   c.getContext('2d').fillRect(0,0,480,360)
   b.items=Array.from({length:54},(_,i)=>Object.assign(make(i===0?'image':i===1?'plain':i===2?'list':'note',(i%9-4)*160,((i/9|0)-2.5)*90),{size:{w:560,h:320},title:'标题'+i,text:'正文'+i}))
   b.items[0].data=c.toDataURL()
   b.items[1].text='汉字🌿'.repeat(3500)
   b.items[2].rows=[Object.assign(row(),{label:'清单'.repeat(450)})]
   b.items[3].text='正文'.repeat(450);b.items[3].title='标题'.repeat(450)
   b.edges=[{a:b.items[0].id,b:b.items[1].id}]
   Object.assign(b.view,{three:false,x:0,y:0,cz:0,yaw:0,pitch:0,s:.21,front:false,backs:true})
   render();await save();await flushSave()
 }""")
 wait(p,"previewKeys.size===1&&!writingSamples.size")
 p.add_init_script("""(()=>{
   window.reads=[];window.assignments=0;window.built=0
   const get=IDBObjectStore.prototype.get
   IDBObjectStore.prototype.get=function(k){if(/^v2:(part|preview):/.test(String(k)))reads.push(k);return get.apply(this,arguments)}
   const prop=Object.getOwnPropertyDescriptor(HTMLImageElement.prototype,'src')
   Object.defineProperty(HTMLImageElement.prototype,'src',{...prop,set(v){if(this.closest('#cards'))assignments++;prop.set.call(this,v)}})
   window.addEventListener('load',()=>{
     const prev=cardBody;cardBody=(...args)=>{built++;return prev(...args)}
   })
 })()""")
 for three in [False,True]:
  ev("""async three=>{Object.assign(b.view,{three,s:.1999,yaw:0,pitch:0});layout();await save();await flushSave()}""",three)
  p.reload();wait(p,'ready&&b.items.length===54')
  p.wait_for_timeout(250)
  diag=ev("""[b.view.three,b.view.s,$('#percent').textContent,reads,assignments,built,$$('#cards .card[data-silhouette]').length,positions.size,requests.size,previewKeys.size,$$('#cards .card>*').length,relations().length]""")
  print('cold',m,diag,flush=True)
  assert diag==[three,.1999,'<20%',[],0,0,54,54,0,1,0,1],diag
  if three:
   ev("sphereMoving=true;b.view.yaw=.4;layout()")
   assert ev("motionActive()&&motionPlane.preview.outline&&!motionPlane.preview.slots.size&&!motionPlane.preview.sheet&&reads.length===0")
   ev("sphereMoving=false;pauseProjection()")
   wait(p,"!settling&&!motionActive()")
   assert ev("!reads.length&&!built&&!assignments")
  ev("b.view.yaw=0;b.view.s=.20;layout()")
  wait(p,"$('.image img.pic')?.naturalWidth===1080&&$('.plain .bodyText')?.textContent.length>4096&&!requests.size&&!detailReads" if three else "$('.image img.pic')?.naturalWidth===1080&&$('.plain .bodyText')?.textContent.length>=4096&&!requests.size&&!detailReads")
  assert ev("""$('#percent').textContent==='20%'&&!cards.hasAttribute('data-outlines-only')&&
    !$('.textFold')&&!('textLimit3D' in prefs())&&$('.list .task .write').textContent==='清单'.repeat(450)&&
    elements.get(b.items[3].id).querySelector('.ctitle .write').textContent.length===900""")
  if three:
   assert ev("$('.plain .bodyText').textContent==='汉字🌿'.repeat(3500)")
  ev("""()=>{
   window.original=$('img.pic');window.before=[reads.length,assignments,built]
   window.hiddenContent=()=>cards.hasAttribute('data-outlines-only')&&getComputedStyle(original).visibility==='hidden'&&getComputedStyle($('.bodyText')).visibility==='hidden'
   window.restoredContent=()=>!cards.hasAttribute('data-outlines-only')&&$('img.pic')===original&&getComputedStyle(original).visibility==='visible'
  }""")
  if three:
   ev("b.view.yaw=3.13;b.view.s=.21;layout()")
   assert ev("!!$('.backPanel')")
   ev("b.view.s=.199;layout()")
   assert ev("hiddenContent()&&getComputedStyle($('.backPanel')).visibility==='hidden'")
   ev("b.view.yaw=0;b.view.s=.20;layout()")
   ev("sphereMoving=true;layout()")
   assert ev("motionActive()&&!motionPlane.preview.outline&&motionPlane.preview.slots.size>0")
   ev("b.view.s=.199;layout()")
   assert ev("motionActive()&&motionPlane.preview.outline")
   ev("sphereMoving=false;layout()")
   assert ev("hiddenContent()")
   ev("b.view.s=.20;layout()")
  else:
   assert ev("""()=>{
    const job={};measureWheel(job)
    for(let i=0;i<5;i++){
      b.view.s=.1999;paintFlatZoom(job)
      if(!hiddenContent()||!job.scalingCards)return false
      b.view.s=.20;paintFlatZoom(job)
      if(!restoredContent())return false
    }
    releaseFlatLayers(job);layout();return true
   }""")
  p.wait_for_timeout(110)
  assert ev("restoredContent()&&JSON.stringify(before)===JSON.stringify([reads.length,assignments,built])"),ev("[before,reads.length,assignments,built]")
  print('PASS cold threshold, exact boundary, warm reuse',m,three,ev('[reads.length,assignments,built]'),flush=True)
 ev("settingPage='look';openPanel('preferences')")
 hit('[data-a=prefTab][data-page=labs]')
 key='[data-key=performanceGlobal]'
 assert p.locator(key).is_enabled() and p.locator(key).get_attribute('aria-checked')=='true'
 hit(key)
 assert ev("!prefs().performanceGlobal&&!fast2D()&&!fast3D()&&getComputedStyle($('.card.note')).borderRadius!=='0px'")
 assert ev("!$('[data-pref=textLimit3D]')&&!drawer.textContent.includes('长文本阈值')")
 ev("closePanel();switchView()")
 assert ev("!b.view.three&&getComputedStyle($('.card.note')).borderRadius!=='0px'&&document.documentElement.dataset.performance2d==='false'")
 assert ev("flushSave()")
 p.reload();wait(p,"ready&&!prefs().performanceGlobal&&b.items.length===54")
 ev("settingPage='look';openPanel('preferences')")
 hit('[data-a=prefTab][data-page=labs]')
 assert p.locator(key).get_attribute('aria-checked')=='false'
 hit(key)
 assert ev("fast2D()&&fast3D()&&getComputedStyle($('.card.note')).borderRadius==='0px'")
 assert not errors,errors
 print('PASS global performance on/off, persistence, long 3D content',m,flush=True)
 p.context.browser.close()
with sync_playwright() as pw:
 for m in (True,False):run(pw,m)
