from pathlib import Path
from boards import start,wait,sync_playwright
import sys
def test(pw,m):
 p=start(pw,m,390 if m else 1190,844 if m else 800)
 ev=p.evaluate;errors=[]
 p.on('pageerror',lambda e:errors.append(str(e)))
 assert ev("prefs().cardCapacity===150&&!prefs().imagePlaceholders")
 ev("""async()=>{
   data.prefs.motion=false;data.prefs.snap=false;data.prefs.autoFile=false;data.prefs.loadPhotosOnStartup=false;data.prefs.imagePlaceholders=true;applyPrefs()
   const cv=document.createElement('canvas');cv.width=60;cv.height=40
   const files=[],ctx=cv.getContext('2d')
   window.raw=[]
   for(let i=0;i<23;i++){
     ctx.fillStyle='hsl('+i*11+' 54% 53%)';ctx.fillRect(0,0,60,40)
     const blob=await new Promise(r=>cv.toBlob(r))
     files.push(new File([blob],i+'.png',{type:'image/png'}));raw.push(await readFile(blob))
   }
   window.decodes=0;window.reads=[]
   const old=measureImport,read=readPart
   measureImport=(...args)=>{decodes++;return old(...args)}
   readPart=(id,ref)=>{reads.push(ref.key);return read(id,ref)}
   await addFiles(files)
   b.items.forEach((n,i)=>Object.assign(n,{x:(i%5-2)*290,y:(Math.floor(i/5)-2)*192,size:{w:265,h:164}}))
   Object.assign(b.view,{s:Math.min(.52,stage.clientWidth/1570),x:0,y:0,yaw:-.25,pitch:.15})
   render();await save();await flushSave()
 }""")
 print('import',ev("[decodes,countCards(b),photoGuard.blocked.size,reads.length]"))
 assert ev("decodes===20&&countCards(b)===23&&photoGuard.blocked.size===3")
 wait(p,"$$('img.pic').length===20&&$$('img.pic').every(el=>el.naturalWidth===60)")
 assert ev("b.items.slice(20).every(n=>n._lazy&&!n.data&&!reads.includes(n._lazy.key))&&$$('.overflowPhoto').length===3&&!$('[data-a=showOriginal]')")
 assert ev("async()=>{const out=JSON.parse(await (await boardFile([b],'test.json')).text());return out.boards[0].items.every((n,i)=>n.data===raw[i])}")
 ev("switchView()")
 wait(p,"b.view.three&&$$('img.pic').length===20&&$$('.overflowPhoto').length===3")
 ev("updatePictureAccess('pausePhotos');updatePictureAccess('showOriginal',b.items[20].id)")
 assert ev("!$('img.pic')&&photoGuard.left===20")
 ev("for(let i=0;i<6;i++)updatePictureAccess('morePhotos')")
 wait(p,"$$('img.pic').length===20&&photoGuard.left===0")
 ev("switchView();pickCard(b.items[0]);removeSelected()")
 wait(p,"$$('img.pic').length===20&&$$('.overflowPhoto').length===2")
 assert ev("b.items[19].data===raw[20]")
 ev('historyStep()')
 wait(p,"$$('img.pic').length===20&&$$('.overflowPhoto').length===3&&b.items[20].filename==='20.png'")
 ev("""()=>{
   const n=make('module',202,0)
   n.size={w:280,h:300}
   b.items[20].box=n.id;b.items[21].box=n.id;b.items[21].openInBox=true
   b.items.push(n);render();save()
 }""")
 assert ev("!$('[data-box-photo]')&&$$('.module .overflowPhoto').length===2")
 assert ev('flushSave()')
 p.reload();wait(p,"ready&&b.items.length===24&&$$('img.pic').length===20")
 assert ev("b.items.slice(20,23).every(n=>n._lazy&&!n.data)&&$$('.module .overflowPhoto').length===2")
 print('PASS 20/23 render, pause guards, module, export bytes, delete, refill, undo, reload',m)
 ev("""()=>{
  b.items=[];b.edges=[];b.view.three=true;Object.assign(b.view,{yaw:-.53,pitch:.39,s:1,x:0,y:0,cz:0})
  Object.assign(data.prefs,{theme:'light',cardGlass:true,glass3D:true,glass:true,performance3D:false,material:'frost'})
  b.items=[Object.assign(make('note',0,0),{title:'D',text:' ',titleColor:'#9b4f31'})]
  applyPrefs();render()
 }""")
 wait(p,"!gridPlane.busy&&!gridPlane.next")
 if m and 'android' in ' '.join(sys.argv[1:]) and Path('screenshots').is_dir():p.screenshot(path='screenshots/glass.png',scale='css')
 for theme in ('light','dark'):
  for material in ('clear','frost'):
   q=ev("""([theme,material])=>{
    Object.assign(data.prefs,{theme,material});applyPrefs();layout()
    const card=$('.note'),cs=getComputedStyle(card)
    return [cs.backgroundColor,cs.backdropFilter,getComputedStyle($('.shell path')).fill,getComputedStyle(stage).backgroundColor,card.style.getPropertyValue('--ct')]
   }""",[theme,material])
   print(theme,material,q)
   for x in [0,2,3]:
    c=q[x].split('(')[1].split(')')[0].split(',');assert len(set(s.strip() for s in c[:3]))==1
   assert q[-1]=='#9b4f31'
 if m and 'android' in ' '.join(sys.argv[1:]) and Path('screenshots').is_dir():p.screenshot(path='screenshots/dark.png',scale='css')
 wall=ev("""()=>{
  const cx=450,cy=300
  const measure=(yaw,pitch)=>{
    const pts=[]
    const ctx={save(){},restore(){},setTransform(){},fill(){},beginPath(){},moveTo(){},arc(x,y,r){pts.push([x,y])}}
    const v={s:1,x:0,y:0,cz:0,yaw,pitch,three:true}
    paintDepthGrid(ctx,{width:2*cx,height:2*cy,v,step:26,d:1,ink:'#000',focal:1500})
    const projected=camera(v,900,600,false,1500).project(52,26,0)
    const x=pts.map(p=>p[0]),y=pts.map(p=>p[1])
    return [Math.max(...x)-Math.min(...x),Math.max(...y)-Math.min(...y),Math.min(...pts.map(p=>Math.hypot(p[0]-projected.x,p[1]-projected.y)))]
  }
  return [measure(0,0),measure(Math.PI/2,0),measure(0,Math.PI/2),measure(Math.PI,0),measure(.7,.32)]
 }""")
 assert wall[0][0]>800 and wall[1][0]<.01 and wall[2][1]<.01 and wall[3][0]>800 and all(d<.01 for _,_,d in wall),wall
 assert not errors,errors
 print('PASS single world-space wall, glass, custom colors',m)
 p.context.browser.close()
with sync_playwright() as pw:
 for m in [True,False]:test(pw,m)

