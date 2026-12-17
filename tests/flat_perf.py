from pathlib import Path
from boards import start,wait,sync_playwright
import sys
def run(pw,m):
 p=start(pw,m,390 if m else 1250,844)
 ev=p.evaluate
 errs=[];p.on('pageerror',lambda e:errs.append(str(e)))
 ev("""()=>{
  if(prefs().performance2D!==true)throw Error('mode default')
  Object.assign(data.prefs,{autoFile:false,cardGlass:true,glass:true,glass3D:true,motion:false})
  b.items=[Object.assign(make('note',0,0),{title:'标题',text:'正文',titleColor:'#014568',size:{w:245,h:200}})]
  applyPrefs();render()
  window.look=()=>['body','#stage','#toolbar','#history','#zoomtools','#flip','header .documentPill','header .end','.card.note'].map(x=>{
    const q=getComputedStyle($(x))
    return [x,q.backgroundColor,q.backgroundImage,q.borderTopColor,q.boxShadow,q.backdropFilter,q.color]
  })
 }""")
 for theme in ('light','dark'):
  for mat in ('frost','clear'):
   for glass in (True,False):
    ev("([theme,material,glass])=>{Object.assign(data.prefs,{theme,material,glass});applyPrefs();layout()}",[theme,mat,glass])
    a=ev('look()')
    ev('switchView()')
    b=ev('look()')
    assert a==b,[(l,r) for l,r in zip(a,b) if l!=r]
    ev('switchView()')
 print('PASS both projections, 8 theme/material combinations',m)
 ev("data.prefs.theme='light';data.prefs.glass=true;data.prefs.cardGlass=false;applyPrefs();render();save();openPanel('preferences')")
 w=p.locator('[data-key=performanceGlobal]')
 assert w.count()==1
 assert w.is_enabled() and w.get_attribute('aria-checked')=='true'
 ev("setPref('performance2D');setPref('performanceGlobal')")
 assert ev("!prefs().performanceGlobal&&!fast2D()&&!fast3D()&&getComputedStyle($('.card')).borderRadius!=='0px'")
 ev("setPref('performanceGlobal')")
 wait(p,'prefs().performance2D&&document.documentElement.dataset.performance2d==="true"')
 flags=ev("""()=>{
  const nodes=['#toolbar','#history','#zoomtools','#drawer','#drawer .switchRow i','#stage .card','.documentPill','#flip']
  return nodes.map(x=>{
   const q=getComputedStyle($(x))
   return [x,q.borderRadius,q.boxShadow,q.backdropFilter,q.filter,q.backgroundImage]
  })
 }""")
 assert all(r[1:5]==['0px','none','none','none'] for r in flags if r[0]=='#stage .card'),flags
 assert all(r[1]!='0px' for r in flags if r[0] in ('#toolbar','#zoomtools','#drawer','.documentPill')),flags
 if m and 'android' in ' '.join(sys.argv[1:]) and Path('screenshots').is_dir():p.screenshot(path='screenshots/fastpanel.png',scale='css')
 p.locator('#drawer #panelFoot [data-a=close]').click()
 p.wait_for_timeout(250)
 if m and 'android' in ' '.join(sys.argv[1:]) and Path('screenshots').is_dir():p.screenshot(path='screenshots/fast.png',scale='css')
 assert ev("!toolbar.hidden&&!$('#flip').hidden")
 assert ev('flushSave()')
 p.reload();wait(p,"ready&&prefs().performance2D&&b.items.length===1")
 assert ev("document.documentElement.dataset.cardGlass==='false'&&prefs().performance3D")
 ev("switchView()")
 assert ev("document.documentElement.dataset.performance2d==='false'&&document.documentElement.dataset.cardGlass==='true'&&getComputedStyle($('#toolbar')).borderRadius!=='0px'&&prefs().performance2D")
 ev("switchView();resetPreferences()")
 assert ev("prefs().performance2D&&getComputedStyle($('.card.note')).borderRadius==='0px'")
 print('PASS switch, save, 3D isolation, reset',m)
 ev("""async()=>{
   Object.assign(data.prefs,{autoFile:false,loadPhotosOnStartup:false,motion:false,performance2D:false});applyPrefs()
   const cv=document.createElement('canvas');cv.width=1600;cv.height=1150
   const ctx=cv.getContext('2d')
   const host=make('module',0,0);host.size={w:270,h:310}
   b.items=Array.from({length:20},(_,i)=>{
     ctx.fillStyle='hsl('+i*15+' 55% 37%)';ctx.fillRect(0,0,1600,1150)
     const n=make('image',(i-9)*1620,0)
     n.size={w:230,h:155};n.data=cv.toDataURL()
     if(i===9)n.box=host.id
     return n
   })
   b.items.push(host)
   Object.assign(b.view,{s:1,three:false,x:0,y:0,cz:0,yaw:0,pitch:0})
   render();await save();await flushSave()
 }""")
 p.add_init_script("""(()=>{
   const get=IDBObjectStore.prototype.get
   window.reads=[];window.loads=0;window.sets=0
   IDBObjectStore.prototype.get=function(k){if(k.startsWith('v2:part:'))reads.push(k);return get.apply(this,arguments)}
   const d=Object.getOwnPropertyDescriptor(HTMLImageElement.prototype,'src')
   Object.defineProperty(HTMLImageElement.prototype,'src',{...d,set(v){if(this.closest('#cards'))sets++;d.set.call(this,v)}})
   document.addEventListener('load',e=>{if(e.target.closest?.('#cards')&&e.target.tagName==='IMG')loads++},true)
 })()""")
 p.reload();wait(p,"ready&&$('.boxThumb')?.naturalWidth===1600")
 assert ev("reads.length===1"),ev("reads")
 ev("window.visit=i=>{b.view.x=b.items[i].x;layout()};window.images=()=>[...cards.querySelectorAll('img')]")
 for i in range(20):
  ev(f"visit({i})")
  wait(p,"images().length>="+str(i+2 if i<9 else i+1)+"&&images().every(pic=>pic.naturalWidth===1600)")
 ev('visit(9);window.oldPhotos=images();window.counts=()=>[reads.length,loads,sets,images().length];window.prev=counts()')
 wait(p,"counts().every(x=>x===20)")
 for k in range(4):
  ev("switchView()")
  for i in [0,19,9,0,9]:
   ev("visit("+str(i)+")");p.wait_for_timeout(32)
  assert ev("save()")
 report=ev("[counts(),oldPhotos.every(q=>q.isConnected&&q.naturalWidth===1600)]")
 print('20 originals including module, after 20 visits and 4 switches',report,m)
 assert report==[[20,20,20,20],True],report
 ev("updatePictureAccess('pausePhotos')")
 assert ev("images().length===0")
 assert not errs,errs
 p.context.browser.close()
with sync_playwright() as pw:
 for m in [True,False]:run(pw,m)
