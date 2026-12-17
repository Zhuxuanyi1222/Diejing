"""Offline nested board, original image rendering, read-only atlas and projection selection tests."""
import os
from playwright.sync_api import sync_playwright
import canvas
def start(pw,mobile=False,width=1100,height=760):
 br=pw.chromium.launch(headless=True,executable_path=os.environ.get('CHROMIUM'),args=['--no-sandbox','--disable-dev-shm-usage'])
 c=br.new_context(viewport={'width':width,'height':height},device_scale_factor=2 if mobile else 1,is_mobile=mobile,has_touch=mobile,offline=True,service_workers='block')
 c.route('**/*',canvas.route)
 p=c.new_page()
 p.set_default_timeout(6200)
 p.on('pageerror',lambda e:print('Error',e.stack,flush=True))
 p.goto(canvas.ORIGIN+'/index.html')
 wait(p,'typeof ready!=="undefined"&&ready')
 return p
def wait(p,check,t=150):
 for i in range(t):
  if p.evaluate(check):return
  p.wait_for_timeout(45)
 raise Exception(check)

def navigation(p,m):
 ev=p.evaluate
 click=lambda sel:p.locator(sel).first.tap() if m else p.locator(sel).first.click()
 ev('data.prefs.motion=false;data.prefs.dockGuard=false;applyPrefs();render()')
 p.wait_for_timeout(200)
 if ev("!!$('#toolbar [data-a=board]')&&!$('#toolbar [data-a=board]').hidden"):
  click('#toolbar [data-a=board]')
 else:
  click('#toolbar [data-a=insert]'); click('#menu [data-a=board]')
 def create(name):
  assert ev("!modal.open&&editor?.slot==='title'&&editor.n.type==='board'")
  p.keyboard.insert_text(name);p.keyboard.press('Enter')
  assert ev("title=>data.boards.some(t=>t.parentId===b.id&&t.title===title)",name)
  wait(p,"b.items.some(n=>n.type==='board')")
  assert ev('flushSave()')
  p.wait_for_timeout(220)
 create('一级')
 ev('window.root=b.id;window.level=b.items[0].childId')
 click('.boardPortal button')
 wait(p,"b.id===level&&!switching")
 assert ev("b.parentId===root&&b.title==='一级'")
 ev("createBoardAt()")
 create('二级')
 ev("window.lev2=b.items[0].childId")
 click('.boardPortal button')
 wait(p,"b.id===lev2&&!switching")
 ev("b.items.push(make('note',0,0));renderCards();save()")
 assert ev("flushSave()")
 ev("window.printIds=[root,level,lev2]")
 ids=ev('printIds')
 p.reload()
 wait(p,'ready')
 assert ev("b.title==='二级'&&b.items[0].type==='note'&&!$('#upBoard').hidden")
 for j in [1,0]:
  click('#upBoard');wait(p,'!switching&&b.id==="'+ids[j]+'"')
  assert ev("document.querySelector('.boardPortal')!=null")
 assert ev("""async()=>{
  const list=branchList(b),all=[]
  for(const t of list)all.push(await readSheet(t))
  const file=await boardFile(all,'copy.json')
  const [a,c,d]=imported(JSON.parse(await file.text()))
  return a.items[0].childId===c.id&&c.parentId===a.id&&c.items[0].childId===d.id&&d.parentId===c.id&&d.items[0].type==='note'
 }""")
 ev("duplicateSheet()");wait(p,"!switching&&b.title.endsWith('1')")
 assert ev('branchList(b).length===3&&data.boards.length===6')
 ev("window.sub=b.items[0].childId;selected=new Set([b.items[0].id]);removeSelected()")
 click('#menu [data-a=detachBoard]')
 assert ev("!boardHeader(sub).parentId&&!b.items.length")
 ev('historyStep()')
 assert ev('boardHeader(sub).parentId===b.id')
 ev("b.items.push(make('plain',330,-90),make('note',-300,80));render();save()")
 wait(p,'stored')
 if not m:p.mouse.click(130,165,button='right')
 else:ev('boardMenu(100,166)')
 click('#menu [data-a=selectAll]')
 assert ev('selected.size===3')
 p.keyboard.press('Escape');p.keyboard.press('Control+a')
 assert ev('selected.size===3')
 ev("window.snapshotBefore=JSON.stringify(b);openAtlas()")
 wait(p,"!!atlas")
 p.wait_for_timeout(180)
 p.mouse.move(110,160);p.mouse.down();p.mouse.move(355,430);p.mouse.up()
 p.keyboard.press('Delete');p.keyboard.press('Control+d')
 assert ev("!!atlas&&!gesture&&JSON.stringify(b)===snapshotBefore&&menu.hidden")
 click('#leaveAtlas')
 assert ev('!atlas&&b.items.length===3&&JSON.stringify(b)===snapshotBefore')
 p.keyboard.press('Escape')
 ev("data.prefs.motion=true;data.prefs.motionRate=1;applyPrefs();render()")
 v=ev("""async()=>{let max=0,c=0;switchView()
 while(flight){max=Math.max(max,Math.abs(flight.pose.yaw));c++;await new Promise(r=>requestAnimationFrame(r))}
 return [max,c,!cameraNow.frontPlane,b.view.three]}""")
 print('direct rotation',v)
 assert v[0]>.02 and v[1]>=2 and all(v[2:])
 ev("openAtlas()")
 if m and ev("typeof appBack==='function'"):ev("appBack()")
 else:p.keyboard.press("Escape")
 assert ev('!atlas')
 print('smoke ok',flush=True)

def transfer(p,m):
 ev=p.evaluate
 errs=[];p.on('pageerror',lambda e:errs.append(str(e)))
 ev("""()=>{
   Object.assign(data.prefs,{motion:false,autoFile:true,dockGuard:false});applyPrefs()
   window.old=b.id
   const y=fresh('child'),z=fresh('sibling')
   window.nextid=y.id;window.otherid=z.id
   for(const h of [y,z]){
      h.parentId=b.id;registerBranch(h)
      b.items.push(Object.assign(make('board',h===y?176:0,h===y?0:210),{childId:h.id,title:h.title,size:{w:218,h:98}}))
   }
   const card=Object.assign(make('plain',-176,0),{size:{w:218,h:97},text:'note'.repeat(3000)})
   b.items.push(card);window.cid=card.id
   b.view.s=innerWidth>700?1:.56
   render();save()
 }""")
 assert ev('flushSave()')
 p.wait_for_timeout(160)
 a,z=ev("""[cid,b.items[0].id].map(id=>{const p=positions.get(id);return [p.x+stage.getBoundingClientRect().left,p.y+stage.getBoundingClientRect().top]})""")
 if m:
  cdp=p.context.new_cdp_session(p)
  def finger(k,x=0,y=0):
   cdp.send('Input.dispatchTouchEvent',{'type':'touch'+k,'touchPoints':[] if k=='End' else [{'id':2,'x':x,'y':y}]})
  finger('Start',*a)
  for i in range(1,8):finger('Move',a[0]+(z[0]-a[0])*i/7,z[1])
  p.wait_for_timeout(80)
  assert ev("!!$('.board.dropReady')")
  finger('End')
 else:
  p.mouse.move(*a);p.mouse.down();p.mouse.move(*z,steps=8)
  assert ev("!!$('.board.dropReady')")
  p.mouse.up()
 wait(p,'!switching&&b.id===nextid')
 wait(p,"here(cid).text.length===12000")
 assert ev("selected.has(cid)&&b.parentId===old")
 ev("cardMenu(here(cid),112,250)")
 p.locator('#menu [data-a=toParent]').click()
 wait(p,"b.id===old&&!switching")
 wait(p,"here(cid).text.length===12000")
 assert ev("b.items.length===3")
 ev("""async()=>{
   selected=new Set([b.items[1].id]);await moveBranchItems(boardHeader(nextid))
 }""")
 assert ev("b.id===nextid&&boardHeader(otherid).parentId===b.id&&branchList(boardHeader(old)).length===3")
 ev("duplicate()")
 wait(p,"b.items.length===2&&!switching")
 assert ev("flushSave()")
 assert ev("data.boards.length===4&&b.items[0].childId!==b.items[1].childId&&branchList(b).length===3")
 ev("openBoardCard(b.items[1])")
 wait(p,"b.title.endsWith('1')&&!switching")
 ev('removeSheet()');wait(p,"b.id===nextid&&!switching")
 assert ev("data.boards.length===3&&b.items.length===1&&b.items[0].childId===otherid")
 ev("goParent()");wait(p,"b.id===old&&!switching")
 data=ev("[old,nextid,otherid,cid]")
 p.reload();wait(p,"ready")
 assert ev("ids=>b.id===ids[0]&&branchList(b).length===3&&b.items.length===2&&boardHeader(ids[2]).parentId===ids[1]&&!!here(ids[3])",data)
 assert not errs,errs
 print('PASS transfer gesture and return, 12000 characters, nested move, clone, delete, correct persistence',m)

def selection_and_originals(p,m):
 ev=p.evaluate
 errors=[];p.on('pageerror',lambda e:errors.append(str(e)))
 ev("""async()=>{
   window.tick=()=>new Promise(r=>requestAnimationFrame(r))
   data.prefs.motion=false;data.prefs.autoFile=false;applyPrefs()
   const c=document.createElement('canvas');c.width=2400;c.height=1600
   const d=c.getContext('2d')
   const files=[]
   for(let j=0;j<5;j++){
     d.fillStyle='hsl('+j*17+' 48% 58%)';d.fillRect(0,0,c.width,c.height)
     const blob=await new Promise(r=>c.toBlob(r,'image/jpeg',.93))
     files.push(new File([blob],j+'.jpg',{type:'image/jpeg'}))
   }
   await addFiles(files)
   Object.assign(b.view,{three:true,x:0,y:0,cz:0,s:.65,yaw:0,pitch:0})
   b.items.forEach((n,i)=>{n.x=(i%3-1)*160;n.y=((i/3|0)-.5)*120;n.size={w:530,h:310}})
   render();await save()
 }""")
 wait(p,"$$('img.pic').length===5&&$$('img.pic').every(el=>el.naturalWidth===2400)")
 assert ev("b.items.every(n=>n.data.startsWith('data:image/jpeg;base64,'))")
 p.add_init_script("""(()=>{
  const get=IDBObjectStore.prototype.get
  window.hit=[]
  IDBObjectStore.prototype.get=function(key){hit.push(String(key));return get.call(this,key)}
 })()""")
 p.reload();wait(p,"ready&&$$('img.pic').length===5&&$$('img.pic').every(el=>el.naturalWidth===2400)")
 result=ev("[hit.filter(k=>k.includes(':thumb:')).length,hit.filter(k=>k.startsWith('v2:part:')&&!k.includes(':thumb:')).length,b.items.length]")
 print('thumbnail reads, original reads, cards',result,flush=True)
 assert result==[0,5,5]
 assert ev("""()=>{
   const pics=$$('img.pic')
   for(const three of [true,false,true]){
      b.view.three=three
      for(const s of [.65,.099,.012,.001,1]){
        b.view.s=s;layout()
        if(atlas||!pics.every(pic=>pic.isConnected&&pic.naturalWidth===2400))return false
      }
   }
   return !$('.miniPhoto')&&!$('[data-silhouette]')
 }""")
 # Real mouse input for the empty corners of a rotated 3D card
 ev("""()=>{
   Object.assign(b.view,{three:true,s:1,x:0,y:0,cz:0,yaw:.84,pitch:.65})
   b.items.forEach((n,i)=>{n.z=0;n.x=i*3000;n.y=0;n.size={w:240,h:218}})
   render();layout()
 }""")
 p.wait_for_timeout(160)
 x,y=ev("""()=>{
   const pts=positions.get(b.items[0].id).corners,r=stage.getBoundingClientRect()
   return [Math.min(...pts.map(a=>a.x))+r.x,Math.min(...pts.map(a=>a.y))+r.y]
 }""")
 p.mouse.move(x-12,y-13);p.mouse.down();p.mouse.move(x+4,y+4,steps=3)
 p.wait_for_timeout(80)
 r=p.locator('#marquee').bounding_box()
 assert r and abs(r['width']-16)<1.5 and abs(r['height']-17)<1.5,r
 p.mouse.up()
 assert ev("selected.size===0&&$('#marquee').hidden")
 p.mouse.move(x-12,y-13);p.mouse.down();p.mouse.move(x+130,y+130)
 p.wait_for_timeout(80)
 assert ev("gesture.preview?.size===1")
 p.mouse.move(1,0);p.wait_for_timeout(80)
 assert ev("$('#marquee').getBoundingClientRect().top>=stage.getBoundingClientRect().top-.1")
 p.keyboard.press('Escape');p.mouse.up()
 assert ev("!gesture&&$('#marquee').hidden&&selected.size===0")
 assert ev("""()=>{
   const r=stage.getBoundingClientRect()
   const ev=(type,x,y)=>({type,button:0,pointerType:'mouse',direct:true,pointerId:245,target:stage,clientX:x+r.x,clientY:y+r.y,preventDefault(){}})
   startContact(ev('pointerdown',2,2));endPointer(ev('pointerup',stage.clientWidth-3,stage.clientHeight-3))
   return selected.size===1&&selected.has(b.items[0].id)&&$('#marquee').hidden
 }""")
 ev("b.view.three=false;render()")
 p.mouse.click(60,185,button='right')
 p.locator('#menu [data-a=selectAll]').click()
 assert ev("selected.size===5&&!$('.portGrip')&&!$('#multiTools').hidden")
 ev("window.before=b.items.map(n=>[n.x,n.y]);window.calls=0;const realPaint=paintScene;paintScene=(...a)=>{calls++;return realPaint(...a)};openAtlas()")
 wait(p,"!!atlas")
 ev("calls=0;hit=[]")
 p.keyboard.press('Delete')
 p.mouse.click(70,175,button='right')
 p.mouse.move(110,165);p.mouse.down();p.mouse.move(350,590,steps=8);p.mouse.up()
 p.wait_for_timeout(215)
 status=ev("[calls,hit.filter(k=>k.startsWith('v2:part:')).length,!!atlas,JSON.stringify(before)===JSON.stringify(b.items.map(n=>[n.x,n.y])),menu.hidden,!!gesture]")
 print('atlas static',status)
 assert status==[0,0,True,True,True,False],status
 p.mouse.wheel(0,-55);wait(p,"!atlas")
 ev("changeMode('select');b.view.s=2.9;b.view.x=0;b.view.y=0;layout()")
 wait(p,"$$('img.pic').some(el=>el.naturalWidth===2400)")
 assert ev("""async()=>{
   const file=await boardFile([b],'out.json'),doc=JSON.parse(await file.text())
   return doc.boards[0].items.every(n=>n.data.startsWith('data:image/jpeg;')&&!n._lazy&&n.data.length>30000)
 }""")
 assert not errors,errors
 print('PASS rotated-corner, real marquee geometry, cancel, no-last-move, menu all, static view, wheel return, full resolution & export',m,flush=True)

if __name__=='__main__':
    with sync_playwright() as pw:
        for mobile in (False,True):
            for exercise in (navigation,transfer,selection_and_originals):
                page=start(pw,mobile,390 if mobile else 1280,844 if mobile else 800)
                exercise(page,mobile)
                page.context.browser.close()
