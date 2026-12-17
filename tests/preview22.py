from boards import start,sync_playwright,wait
from pathlib import Path
import sys
def verify(pw,m):
 p=start(pw,m,390 if m else 1320,844 if m else 850)
 ev=p.evaluate
 errors=[]
 p.on('pageerror',lambda e:errors.append(str(e)))
 ui='[data-key=imagePlaceholders]'
 load='[data-a=loadAllPhotos]'
 def hit(selector):
  loc=p.locator(selector).first
  loc.tap() if m else loc.click()
  p.wait_for_timeout(90)
 def snap(name):
  if m and 'android' in ' '.join(sys.argv[1:]) and Path('screenshots').is_dir():p.screenshot(path='screenshots/'+name+'.png',scale='css')
 def settings():
  ev("settingPage='look';openPanel('preferences')")
  hit('[data-a=prefTab][data-page=canvas]')
  wait(p,"settingPage==='canvas'")
 assert ev('prefs().imagePlaceholders===false')
 ev("data.prefs.loadPhotosOnStartup=false;data.prefs.motion=false;data.prefs.autoFile=false;data.prefs.snap=false;applyPrefs();render()")
 settings()
 assert p.locator(ui).get_attribute('aria-checked')=='false' and p.locator(load).is_disabled()
 hit(ui);assert ev('prefs().imagePlaceholders')
 hit(ui);assert ev('!prefs().imagePlaceholders')
 ev('closePanel()')
 raw=ev("""async()=>{
   const cv=document.createElement('canvas');cv.width=65;cv.height=42
   const files=[],ctx=cv.getContext('2d')
   window.raw=[]
   for(let i=0;i<28;i++){
     ctx.fillStyle='hsl('+i*13+' 70% 49%)';ctx.fillRect(0,0,65,42)
     const blob=await new Promise(r=>cv.toBlob(r))
     files.push(new File([blob],i+'.png',{type:'image/png'}));raw.push(await readFile(blob))
   }
   window.count=0
   const old=measureImport
   measureImport=async(...x)=>{count++;return old(...x)}
   await addFiles(files)
   b.items.forEach((n,i)=>Object.assign(n,{x:(i%5-2)*255,y:(Math.floor(i/5)-2)*154,size:{w:208,h:125}}))
   Object.assign(b.view,{s:.26,x:0,y:0,yaw:-.41,pitch:.21,grid:true,three:false})
   render();await save();return raw
 }""")
 wait(p,"$$('img.pic').length===28&&$$('img.pic').every(el=>el.naturalWidth===65)")
 assert ev('count===28&&photoGuard.total===28&&!photoGuard.blocked.size&&!$(".overflowPhoto")&&$("#photoStatus").hidden')
 settings();snap('off')
 hit(ui)
 assert ev("photoGuard.blocked.size===8&&$$('.overflowPhoto').length===8&&$$('img.pic').length===20")
 snap('on')
 assert ev('flushSave()')
 p.reload();wait(p,"ready&&b.items.length===28&&$$('img.pic').length===20")
 assert ev("prefs().imagePlaceholders&&$$('.overflowPhoto').length===8")
 hit('#photoStatus')
 assert ev("settingPage==='canvas'&&panel==='preferences'")
 hit(load)
 wait(p,"!photoGuard.batch&&$$('img.pic').length===28&&$$('img.pic').every(el=>el.naturalWidth===65)")
 assert ev("prefs().imagePlaceholders&&!photoGuard.blocked.size&&photoGuard.result==='已载入 28 张图片。'&&!$('.overflowPhoto')")
 snap('all')
 hit('[data-a=pausePhotos]')
 assert ev("photoGuard.hold&&photoGuard.left===20&&photoGuard.blocked.size===8&&!$('img.pic')")
 hit('[data-a=morePhotos]')
 wait(p,"$$('img.pic').length===6")
 hit(load)
 wait(p,"!photoGuard.batch&&$$('img.pic').length===28&&!photoGuard.hold")
 assert ev("safePref(photoPrefKey(b.id))===null&&$('#photoStatus').hidden")
 ev("closePanel();switchView()")
 wait(p,"b.view.three&&$$('img.pic').length===28")
 assert ev("flushSave()")
 p.reload();wait(p,"ready&&b.view.three&&prefs().imagePlaceholders&&photoGuard.blocked.size===8")
 ev("""()=>{
   const host=Object.assign(make('module',240,0),{size:{w:270,h:245}})
   const folded=Object.assign(make('module',-7100,0),{size:{w:250,h:190},folded:true})
   b.items.slice(21,27).forEach((n,i)=>{n.box=host.id;n.openInBox=i%2===1})
   b.items[27].box=folded.id
   b.items.forEach((n,i)=>{if(i>3)n.x+=15240})
   b.items.push(host,folded)
   b.view.s=.55;render();save()
 }""")
 assert ev('flushSave()')
 p.reload();wait(p,"ready&&b.items.length===30&&photoGuard.blocked.size===8")
 ev("updatePictureAccess('pausePhotos')")
 hit('#photoStatus')
 hit(load)
 wait(p,"!photoGuard.batch",350)
 report=ev("""()=>[photoGuard.result,b.items.filter(n=>n.type==='image'&&!!n.data).length,$$('img.pic').length,$$('img[data-box-photo]').length,$$('img[data-box-photo]').filter(p=>p.naturalWidth===65).length,$$('img.pic').filter(el=>el.naturalWidth===65).length,b.items[29].folded]""")
 print('cold rest, distant, module rows, folded, 3D',m,report,flush=True)
 assert report==['已载入 28 张图片。',28,21,6,6,21,True],report
 ev('closePanel();b.items[29].folded=false;renderCards()')
 wait(p,"$$('img[data-box-photo]').filter(el=>el.naturalWidth===65).length===7")
 assert ev("async()=>JSON.parse(await (await boardFile([b],'test.json')).text()).boards[0].items.slice(0,28).map(n=>n.data)")==raw
 ev('switchView();setPref("imagePlaceholders")')
 assert ev("!photoGuard.blocked.size&&!prefs().imagePlaceholders")
 assert ev('flushSave()')
 p.reload();wait(p,"ready&&b.items.length===30&&!prefs().imagePlaceholders&&photoGuard.total===28")
 assert ev("!photoGuard.blocked.size&&b.items.slice(4,21).some(n=>!!n._lazy)")
 # Interrupt an inflight read with pause and ensure no job can repaint the sheet.
 ev("""()=>{
   updatePictureAccess('pausePhotos')
   const old=readPart
   window.unblock=null
   readPart=(...a)=>{readPart=old;return new Promise(r=>unblock=()=>r(old(...a)))}
   window.job=updatePictureAccess('loadAllPhotos')
 }""")
 wait(p,'!!window.unblock')
 ev("updatePictureAccess('pausePhotos');unblock();job")
 assert ev("!photoGuard.batch&&photoGuard.left===28&&!$('img.pic')&&!$('img[data-box-photo]')")
 ev('updatePictureAccess("loadAllPhotos")')
 wait(p,"!photoGuard.batch&&photoGuard.result.includes('28 张图片')")
 assert ev("!photoGuard.hold&&!photoGuard.blocked.size")
 ev("setPref('imagePlaceholders');resetPreferences()")
 assert ev("!prefs().imagePlaceholders&&!photoGuard.blocked.size")
 assert not errors,errors
 print('PASS default off, toggle, settings, cold restart, partial, pause/cancel, load all, export, reset',m,flush=True)
 p.context.browser.close()
with sync_playwright() as pw:
 for m in (True,False):verify(pw,m)
