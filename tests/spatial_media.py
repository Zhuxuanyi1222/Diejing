"""Read isolation, view culling, moving ink and the photo gate in the packaged spatial viewer."""
from boards import start,wait,sync_playwright

def media(pw,m):
 p=start(pw,m,390 if m else 1300,844 if m else 765)
 ev=p.evaluate
 errors=[]
 p.on('pageerror',lambda e:errors.append(str(e)))
 def click(sel):
  el=p.locator(sel).first
  if m:el.tap()
  else:el.click()
 ev("""()=>{
   Object.assign(data.prefs,{motion:false,dockGuard:false,autoFile:false})
   applyPrefs()
   const tile=document.createElement('canvas')
   tile.width=302;tile.height=187
   const ctx=tile.getContext('2d')
   ctx.fillStyle='#795';ctx.fillRect(0,0,302,187)
   window.original=tile.toDataURL()
   window.readTrace=[]
   readPart=async(id,ref)=>{
     readTrace.push([id,ref.key])
     return {value:original}
   }
   b.items=Array.from({length:200},(_,i)=>Object.assign(make('image',((i%20)-9.5)*280,(Math.floor(i/20)-4.5)*190),{size:{w:240,h:150},_lazy:{field:'data',key:'id'+i,length:original.length}}))
   render()
 }""")
 wait(p,"imageHeld(b.items[0])")
 click("#flip")
 wait(p,'SpatialView.active')
 p.wait_for_timeout(170)
 count=ev("$$('.sp-unit').length")
 assert ev("readTrace.length===0&&!$('.sp-view img.sf-photo')") and count<=29,(count,ev('readTrace.length'))
 click("[data-sp=deck]")
 assert ev("!$('.sp-reader')&&!$('[data-sp=read]')&&readTrace.length===0")
 click('.sp-unit[data-index="0"] [data-sp=allow]')
 wait(p,"$('.sp-unit[data-index=\"0\"] .sf-photo')?.naturalWidth===302")
 assert ev("""readTrace.length===1&&readTrace[0][0]===b.id&&readTrace[0][1]==='id0'&&
       $('.sp-unit[data-index="0"] .sf-photo').src===original&&imageHeld(b.items[0])&&b.items.every(i=>i._lazy&&!i.data)""")
 click("[data-sp=next]")
 wait(p,"!$('.sp-view img.sf-photo')&&!!$('.sp-unit[data-index=\"1\"] [data-sp=allow]')")
 assert ev("!$('.sp-reader')&&readTrace.length===1")
 click("[data-sp=leave]")
 assert ev("!SpatialView.active&&photoGuard.hold&&readTrace.length===1&&b.items.length===200")
 ev("""()=>{
   b.items=[];render()
   const n=Object.assign(make('note',0,0),{text:'卡片',size:{w:280,h:180}})
   b.items.push(n)
   const a=inkCard('pen',[[-60,-32],[64,35]],3)
   b.items.push(a);attachInk(a,n)
   const z=Object.assign(make('image',352,80),{size:{w:240,h:150},data:original})
   b.items.push(z)
   b.edges=[{a:n.id,b:z.id}]
   render()
   window.pose=()=>JSON.stringify([b.items,b.edges,b.view])
   window.origPose=pose()
 }""")
 click("#flip")
 wait(p,"!!$('.sp-unit .sp-ink polyline')&&$('.sp-unit .sf-photo')?.naturalWidth===302")
 assert ev("$$('.sp-unit').length===2&&$('.sp-ink').closest('.sp-unit').dataset.kind==='note'")
 a=ev("$('.sp-unit[data-kind=note]').style.transform")
 click('[data-sp=lift]')
 assert ev("$('.sp-unit[data-kind=note]').style.transform")!=a
 p.set_viewport_size({'width':785,'height':355})
 p.wait_for_timeout(80)
 assert ev("$$('.sp-ink').length===1&&$('.sp-ink').getBoundingClientRect().width>1")
 assert ev("""Array.from(document.querySelectorAll('#spaceViewer button')).filter(el=>el.offsetWidth).every(el=>{
    const r=el.getBoundingClientRect()
    return r.left>=0&&r.right<=innerWidth&&r.top>=0&&r.bottom<=innerHeight
 })""")
 click("[data-sp=leave]")
 assert ev('pose()===origPose')
 assert not errors,errors
 print('PASS','touch' if m else 'mouse','200 protected images, auto-reads 0, on-demand original 1, live faces',count,'; ink, orientation and scene isolation')
 p.context.browser.close()

if __name__=='__main__':
 with sync_playwright() as pw:
  for m in (False,True):media(pw,m)

