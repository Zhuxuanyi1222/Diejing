"""Coverage for camera continuity, Board conversion and direct table editing."""
from boards import start,wait,sync_playwright

def table(p,m):
 ev=p.evaluate
 errors=[];p.on("pageerror",lambda e:errors.append(str(e)))
 click=lambda sel: p.locator(sel).first.tap() if m else p.locator(sel).first.click()
 ev("data.prefs.motion=false;data.prefs.dockGuard=false;applyPrefs();add('table'); window.node=b.items[0]")
 wait(p,"!!$('.table td')")
 p.wait_for_timeout(180)
 assert ev("""()=>$$('.table td').length===6&&!$('.table th')&&!$('.card [data-a=minusCol]')&&!$('.card [data-a=minusRow]')&&
  $$('.table .cell').every(e=>e.textContent===''&&!e.dataset.hint&&e.offsetHeight>=28&&getComputedStyle(e,'::before').content==='none')""")
 def menu(slot):
  target=p.locator('[data-write="'+slot+'"]')
  if m:
   rect=target.bounding_box()
   cdp=p.context.new_cdp_session(p)
   cdp.send('Input.dispatchTouchEvent',{'type':'touchStart','touchPoints':[dict(x=rect['x']+rect['width']*.45,y=rect['y']+rect['height']*.5,id=1)]})
   p.wait_for_timeout(625)
   cdp.send('Input.dispatchTouchEvent',{'type':'touchEnd','touchPoints':[]})
  else:target.click(button='right')
  wait(p,"!menu.hidden&&!!$('#menu [data-a=minusRow]')")
 menu('cell-1-1')
 assert ev("$('#menu [data-a=minusRow]').dataset.index==='1'&&$('#menu [data-a=minusCol]').dataset.index==='1'")
 click('#menu [data-a=editCell]')
 wait(p,"editor?.slot==='cell-1-1'")
 p.keyboard.insert_text('输入');p.keyboard.press('Enter')
 wait(p,"editor?.slot==='cell-2-1'")
 ev("finishInline();node.cells[0][0]='A';node.cells[0][1]='B';node.cells[2][0]='C';renderCards()")
 menu('cell-1-0')
 click('#menu [data-a=minusRow]')
 assert ev("node.cells.length===2&&node.cells[1][0]==='C'&&node.cells[0][1]==='B'")
 ev("historyStep();window.node=b.items[0]")
 assert ev("node.cells[1][1]==='输入'")
 ev("Object.assign(b.view,{three:true,yaw:-.24,pitch:.2});render()")
 menu("cell-1-1")
 click('#menu [data-a=minusCol]')
 assert ev("node.cells.length===3&&node.cells[0].length===1&&node.cells[0][0]==='A'&&node.cells[2][0]==='C'")
 ev("historyStep();window.node=b.items[0];b.view.three=false;render()")
 assert ev("node.cells[1][1]==='输入'")
 if not m:
  ev("editHere(node,'cell-2-0')")
  menu("cell-2-0")
  assert ev("$('#menu [data-a=minusRow]').dataset.index==='2'")
 assert not errors,errors
 print("PASS blank grid, targeting, long press, 3D right click, edit, remove row/column, undo",m,flush=True)

def merge(p,m,inside):
 ev=p.evaluate
 errors=[];p.on("pageerror",lambda e:errors.append(str(e)))
 click=lambda sel: p.locator(sel).first.tap() if m else p.locator(sel).first.click()
 ev("data.prefs.motion=false;data.prefs.dockGuard=false;applyPrefs();render();window.root=b.id;createBoardAt()")
 assert ev("!modal.open&&editor?.slot==='title'&&editor.n.type==='board'")
 p.keyboard.insert_text('分支一')
 p.keyboard.press('Enter')
 ev("""async()=>{
   const portal=b.items[0]
   window.child=portal.childId;window.mainId=portal.id
   portal.memo='保留入口备注'
   const a=make('note',-350,0);b.items.push(a)
   b.edges.push({a:a.id,b:portal.id,line:{color:'#222222'}})
   render();await save()
   openBoardCard(portal)
 }""")
 wait(p,"b.id===child&&!switching")
 ev("createBoardAt()")
 p.keyboard.insert_text('更深一层');p.keyboard.press('Enter')
 ev("""async()=>{
   const n=b.items[0]
   window.deeper=n.childId
   const c=document.createElement('canvas');c.width=1040;c.height=720
   const g=c.getContext('2d');g.fillStyle='#c3b390';g.fillRect(0,0,1040,720)
   window.raw=c.toDataURL('image/jpeg')
   const big=Object.assign(make('image',380,250),{data:raw,size:{w:258,h:183}})
   const text=Object.assign(make('note',380,0),{text:'字'.repeat(6400),size:{w:255,h:135}})
   const pen=inkCard('line',[[355,0],[402,50]],3,'')
   const subgroup=Object.assign(make('group',380,110),{w:302,h:475})
   const mod=Object.assign(make('module',0,245),{size:{w:241,h:196}})
   const sub=Object.assign(make('plain',0,0),{box:mod.id,text:'藏在里面'})
   big.parent=text.parent=subgroup.id
   b.items.push(big,text,pen,subgroup,mod,sub)
   attachInk(pen,text)
   b.edges.push({a:n.id,b:text.id,line:{color:'#123456'}})
   render();await save()
   window.ids=[root,child,deeper,mainId,n.id,big.id,text.id,subgroup.id,mod.id,sub.id,pen.id]
 }""")
 ids=ev("ids")
 assert ev("flushSave()")
 def removal():
  if inside:
   click('[data-a=boards]')
   click('#menu [data-a=delboard]')
  else:
   ev("pickCard(here(mainId))")
   p.keyboard.press('Delete')
  wait(p,"!menu.hidden&&!!$('#menu [data-a=unpackBoard]')")
  assert ev("!modal.open&&menu.getBoundingClientRect().right<=innerWidth&&menu.getBoundingClientRect().bottom<=innerHeight")
  click('#menu [data-a=unpackBoard]')
 if not inside:
  ev('goParent()')
  wait(p,'b.id===root&&!switching')
 if not m:
  ev("""()=>{
    const put=IDBObjectStore.prototype.put
    window.resetWrites=()=>IDBObjectStore.prototype.put=put
    IDBObjectStore.prototype.put=function(v,k){if(k===catalogKey&&!v.boards.some(t=>t.id===child))throw new Error('Quota');return put.call(this,v,k)}
  }""")
  removal()
  wait(p,"!switching&&$('#toast').textContent.includes('转换未完成')")
  assert ev("async()=>!!boardHeader(child)&&!!(await readEntry(sheetKey(child)))&&(await readEntry(sheetKey(root))).items.some(n=>n.childId===child)")
  ev("resetWrites();true")
 removal()
 wait(p,"!switching&&b.id===root&&!boardHeader(child)")
 assert ev("""async()=>{const [root,old,deep,key,portal,image,text,sg,mod,sub,pen]=ids
 const grp=here(key),im=here(image),note=here(text)
 return !await readEntry(sheetKey(old))&&grp.type==='group'&&grp.title==='分支一'&&grp.memo==='保留入口备注'&&
   b.edges.length===2&&b.edges.every(e=>here(e.a)&&here(e.b))&&here(portal).childId===deep&&boardHeader(deep).parentId===root&&
   here(sg).parent===key&&im.parent===sg&&here(sub).box===mod&&!here(sub).parent&&here(pen).inkOwner===text&&
   rootLayer(note)===grp&&familyIds([key]).has(image)&&familyIds([key],true).has(sub)&&
   await materialize(im)&&im.data===raw&&await materialize(note)&&note.text.length===6400
 }""")
 assert ev("""async()=>{
   const sheets=[];for(const h of branchList(b))sheets.push(await readSheet(h))
   const file=await boardFile(sheets,'backup.json'),copy=imported(JSON.parse(await file.text()))
   const first=copy[0],g=first.items.find(n=>n.type==='group'&&n.title==='分支一')
   const im=first.items.find(n=>n.type==='image')
   return copy.length===2&&copy[1].parentId===first.id&&im.data===raw&&lookup(first,im.parent).parent===g.id
 }""")
 p.reload();wait(p,'ready')
 assert ev("ids=>b.id===ids[0]&&data.boards.length===2&&boardHeader(ids[2]).parentId===b.id&&here(ids[3]).type==='group'&&here(ids[4]).parent===ids[3]",ids)
 assert not errors,errors
 print("PASS convert from", "inside" if inside else "parent",m,"atomic conversion, links, notes, ink, modules, nested groups, large text, photo, persistence",flush=True)

def motion(p,m):
 ev=p.evaluate;errors=[];p.on("pageerror",lambda e:errors.append(str(e)))
 click=lambda sel: p.locator(sel).first.tap() if m else p.locator(sel).first.click()
 ev("""()=>{
   Object.assign(data.prefs,{motion:false,dockGuard:false})
   applyPrefs()
   for(let i=0;i<35;i++){
    const n=make('note',(i%7-3)*315,((i/7|0)-2)*179)
    n.title=String(i+1);n.text='text';n.size={w:245,h:132};n.z=i%3-1;b.items.push(n)
   }
   Object.assign(b.view,{x:0,y:0,cz:0,s:.11,three:false})
   render()
   window.checkFaces=()=>!atlas&&!$('.card[data-silhouette]')&&!$('.card[data-miniature]')&&
     $$('.note .bodyText').length===35&&$$('.note .bodyText').every(el=>el.textContent==='text')
 }""")
 assert ev("""()=>{
   for(const three of [false,true,false]){
     b.view.three=three
     for(const s of [.11,.10,.0999,.04,.01]){
        b.view.s=s;layout()
        if(!checkFaces())return false
     }
   }
   return true
 }""")
 ev("openPanel('preferences')")
 click("#drawer [data-a=prefTab][data-page=canvas]")
 assert ev("""()=>!$('#drawer [data-pref=previewPercent]')&&!$('#drawer [data-key=force3DThumb]')&&
   !$('#drawer [data-key=simpleView]')&&!$('#drawer #previewMinimum')&&!$('#drawer').textContent.includes('缩略图')""")
 assert ev("save()")
 p.reload();wait(p,'ready')
 assert ev("b.view.s===.01&&!atlas&&$$('.note .bodyText').length===35")
 ev("window.tick=()=>new Promise(r=>requestAnimationFrame(r))")
 print('PASS real content across zoom levels, settings, persistence and editable floor',m,flush=True)
 ev("""()=>{
   data.prefs.motion=true;data.prefs.motionRate=1;applyPrefs()
   b.items=b.items.slice(15,20);b.edges=[]
   Object.assign(b.view,{x:22,y:-10,cz:32,s:.75,three:true,yaw:.82,pitch:-.41})
   render();save()
   window.geometry=()=>[...positions.values()].flatMap(q=>[q.x,q.y,q.s])
   window.diff=(a,z)=>Math.max(...a.map((c,i)=>Math.abs(c-z[i])))
   window.travel=async()=>{
     const from=geometry()
     const was=b.view.three
     switchView()
     const drift=diff(from,geometry())
     const frames=[]
     let err=0
     while(flight){
       const pos=geometry()
       layout()
       err=Math.max(err,diff(pos,geometry()))
       const v=flight.pose
       frames.push([v.yaw,v.pitch,v._blend,v.gap])
       await tick()
     }
     return [was,b.view.three,b.view.yaw,b.view.pitch,drift,err,frames]
   }
 }""")
 for yaw,pitch in [(0.82,-.41),(-2.91,.98),(0,0)]:
  ev('a=>{b.view.yaw=a[0];b.view.pitch=a[1];layout();window.original=geometry()}',[yaw,pitch])
  for start in [True,False]:
   was,three,y,pitch2,drift,err,frames=ev("travel()")
   assert was==start and three!=start and len(frames)>=2
   assert drift<.002 and err<.002 and y==yaw and pitch2==pitch,(drift,err,y,pitch2,frames[:2])
   assert all(abs(u[0]-yaw*u[2])<.00001 and abs(u[1]-pitch*u[2])<.00001 for u in frames),frames
   assert all((v[2]<=u[2] if start else v[2]>=u[2]) for u,v in zip(frames,frames[1:]))
  assert ev("diff(original,geometry())<.001")
  print('PASS continuous, monotonic and no projection snap',m,yaw,pitch,len(frames),flush=True)
 ev("""async()=>{
   b.view.yaw=1.16;b.view.pitch=-.28;layout()
   switchView();await tick();await tick();await tick()
   const old=geometry();switchView()
   window.jump=diff(old,geometry())
   while(flight)await tick()
 }""")
 assert ev("jump<.002&&b.view.three&&b.view.yaw===1.16&&b.view.pitch===-.28")
 ev("travel()")
 assert ev("!b.view.three&&b.view.yaw===1.16&&b.view.pitch===-.28")
 assert ev("flushSave()")
 p.reload();wait(p,"ready")
 ev("switchView()")
 wait(p,"!flight")
 assert ev('b.view.three&&b.view.yaw===1.16&&b.view.pitch===-.28')
 ev("resetPreferences()")
 assert ev("prefs().motionRate===1.5&&!atlas&&b.items.length===5")
 assert not errors,errors
 print('PASS rapid reverse, remembered orientation on reload and reset preferences',m,flush=True)

if __name__=='__main__':
    with sync_playwright() as pw:
        for mobile in [False,True]:
            for fn,args in [(table,()),(motion,()),(merge,(False,)),(merge,(True,))]:
                p=start(pw,mobile,390 if mobile else 1280,844 if mobile else 800)
                fn(p,mobile,*args)
                p.context.browser.close()
