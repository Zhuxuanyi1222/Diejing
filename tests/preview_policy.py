"""Offline interaction, naming, dependency and render-cache checks."""
from boards import start,wait,sync_playwright
from pathlib import Path
import canvas,sys

def policy(p,m):
 ev=p.evaluate
 click=lambda q: p.locator(q).first.tap() if m else p.locator(q).first.click()
 ev("""()=>{
   // An obsolete warning threshold in a saved workspace must have no effect.
   Object.assign(data.prefs,{motion:false,dockGuard:false,autoFile:false,simpleView:true,
     force3DThumb:true,previewMinimum:1,previewPercent:100,crowdReminderAt:1})
   applyPrefs()
   const n=Object.assign(make('plain',0,0),{text:'短文本保持完整',size:{w:175,h:114}})
   const long=Object.assign(make('plain',0,150),{text:'正文'.repeat(5000),size:{w:175,h:125}})
   b.items=[n,long]
   for(let i=0;i<26;i++)b.items.push(Object.assign(make('note',800+i*300,0),{title:'卡'+i}))
   const mod=make('module',1200,600),group=make('group',600,0)
   b.items.push(mod,Object.assign(make('plain',0,0),{box:mod.id,text:'不计'}),group)
   Object.assign(b.view,{yaw:0,pitch:0,s:1});render()
   window.cardTotal=()=>b.items.filter(n=>countedCard(n)&&visibleItem(n)).length
   window.at=s=>{
     b.view.s=s;layout()
     const card=elements.get(n.id),body=card.querySelector('.cardContent .bodyText')
     const other=elements.get(long.id)
     if(atlas||$('.miniFace,.miniPhoto,[data-miniature]'))return false
     if(s<.20)return cards.hasAttribute('data-outlines-only')&&(!body||getComputedStyle(body).visibility==='hidden')
     return !cards.hasAttribute('data-outlines-only')&&body?.textContent===n.text&&
       getComputedStyle(body).visibility==='visible'&&body.getBoundingClientRect().width>0&&
       !!other.querySelector('.bodyText')
   }
 }""")
 assert ev("""cardTotal()===29&&at(.04)&&at(.20)&&at(1)&&
   ['simpleView','force3DThumb','previewMinimum','previewPercent','crowdReminderAt'].every(k=>!(k in prefs()))""")
 click('#flip')
 assert ev("b.view.three&&$('#toast').hidden&&!modal.open&&at(.035)&&at(1)")
 click('#flip')
 ev("""()=>{b.items.push(Object.assign(make('progress',0,250),{parent:b.items.at(-1).id}));render()}""")
 assert ev("cardTotal()===30&&at(.1)&&at(.099)&&at(.025)&&at(1)")
 click('#flip')
 assert ev("b.view.three&&$('#toast').hidden&&!modal.open&&at(.07)&&at(.02)&&at(.20)&&at(2)&&at(1)")
 ev("openPanel('preferences')")
 click("#drawer [data-a=prefTab][data-page=canvas]")
 assert ev("""!$('#crowdReminderAt,#previewMinimum,#previewStatus,[data-key=force3DThumb],[data-key=simpleView],[data-pref=previewPercent]')&&
   !$('#drawer').textContent.includes('卡顿')&&!$('#drawer').textContent.includes('远景简化')""")
 click("#drawer [data-a=prefTab][data-page=labs]")
 for key in ('glass','cardGlass','glass3D'):
  click('#drawer [data-key='+key+']')
  assert ev("key=>prefs()[key]&&!modal.open&&$('#toast').hidden&&!drawer.textContent.includes('卡顿')",key)
 ev("closePanel();switchView();switchView()")
 assert ev("b.view.three&&$('#toast').hidden&&!modal.open&&at(.03)&&at(1)")
 ev("openAtlas()")
 assert ev("!!atlas&&!!$('#atlas canvas')")
 click('#leaveAtlas')
 assert ev("!atlas&&at(.04)&&at(1)")
 assert ev("save()")
 p.reload();wait(p,'ready')
 wait(p,"$$('.plain .bodyText').length===2")
 assert ev("""!('crowdReminderAt' in prefs())&&b.view.three&&!atlas&&prefs().glass&&
   $('.plain .bodyText')?.textContent==='短文本保持完整'""")
 ev("data.prefs.motion=true;data.prefs.motionRate=3;applyPrefs();switchView()")
 wait(p,"!flight&&!b.view.three&&$$('.plain .bodyText').length===2")
 ev("switchView()")
 wait(p,"!flight&&b.view.three&&$$('.plain .bodyText').length===2")
 assert ev("!atlas&&$('#toast').hidden&&!modal.open&&!$('.miniFace,.miniPhoto,[data-miniature]')&&$('.plain .bodyText').textContent==='短文本保持完整'")
 print('PASS outline cutoff, obsolete flags ignored, no 3D or glass lag warnings, manual overview, motion',m)

def names(p,m):
 ev=p.evaluate
 ev("""()=>{
   data.prefs.motion=false;data.prefs.autoFile=false;applyPrefs()
   window.rename=(n,s,revert=false)=>{
     editHere(n,'title')
     if(!editor)throw Error('editor')
     editor.el.textContent=s;editor.el.dispatchEvent(new Event('input',{bubbles:true}))
     if(n.title!==s)throw Error('interrupted edit')
     finishInline(revert)
   }
   add('note');rename(here([...selected][0]),'资料')
   add('note');rename(here([...selected][0]),'资料')
   duplicate([b.items[0]])
   add('group');rename(here([...selected][0]),'资料')
 }""")
 assert ev("b.items.map(n=>n.title)")==['资料','资料1','资料2','资料3'],ev("b.items.map(n=>n.title)")
 ev("rename(b.items[1],'资料',true);createBoardAt();finishInline();rename(here([...selected][0]),'资料')")
 assert ev("here([...selected][0]).title==='资料4'&&boardHeader(here([...selected][0]).childId).title==='资料4'")
 ev("window.id=here([...selected][0]).id;duplicate([here([...selected][0])])")
 wait(p,"b.items.length===6&&here([...selected][0])?.type==='board'")
 assert ev("here([...selected][0]).title==='资料41'&&boardHeader(here([...selected][0]).childId).title==='资料41'")
 ev("createBoardAt();finishInline();rename(here([...selected][0]),'资料')")
 assert ev("here([...selected][0]).title==='资料5'")
 ev("openBoardCard(here([...selected][0]))")
 wait(p,"!switching&&b.title==='资料5'")
 ev("renameHeader();$('#editBoardName').value='资料4';$('#editBoardName').blur()")
 assert ev("b.title==='资料42'")
 ev("goParent()");wait(p,"!switching&&!b.parentId")
 assert ev("b.items.at(-1).title==='资料42'&&here(id).title==='资料4'")
 ev("""async()=>{
  const files=[0,1,2].map(()=>new File([new Uint8Array([0,1,2])],'同名.txt'))
  await addFiles(files)
 }""")
 assert ev("b.items.slice(-3).map(n=>n.title)")==['同名.txt','同名1.txt','同名2.txt']
 assert ev("b.items.slice(-3).every(n=>n.filename==='同名.txt')")
 ev("b.title='同名';save();duplicateSheet()")
 wait(p,"!switching&&b.title==='同名1'")
 ev("renameHeader();$('#editBoardName').value='同名';$('#editBoardName').blur()")
 assert ev("b.title==='同名1'")
 ev("newIndependentSheet()");wait(p,"!!$('#editBoardName')")
 ev("$('#editBoardName').value='同名';$('#editBoardName').blur()")
 assert ev("b.title==='同名2'&&new Set(data.boards.filter(t=>!t.parentId).map(t=>t.title)).size===3")
 print('PASS edit/create/copy, directory, linked names, attachment display titles, cancellation',m)


def group(p,m):
 ev=p.evaluate
 click=lambda q: p.locator(q).first.tap() if m else p.locator(q).first.click()
 ev("""async()=>{
   data.prefs.motion=false;data.prefs.autoFile=false;applyPrefs()
   const g=Object.assign(make('group',0,0),{w:680,h:462,memo:'保留',title:'分区'})
   const tag=Object.assign(make('note',640,0),{title:'外面'})
   const a=Object.assign(make('note',-70,-130),{parent:g.id,title:'长文',text:'字'.repeat(9200)})
   const sub=Object.assign(make('group',-100,112),{parent:g.id,title:'内层'})
   const mod=Object.assign(make('module',-100,112),{parent:sub.id})
   const c=document.createElement('canvas');c.width=1000;c.height=720
   const ctx=c.getContext('2d');ctx.fillStyle='#818283';ctx.fillRect(12,1,895,682)
   const img=Object.assign(make('image',0,0),{data:c.toDataURL(),box:mod.id})
   const pen=inkCard('line',[[-80,-132],[30,-100]],3,'')
   const nested=Object.assign(fresh('二级'),{parentId:b.id})
   registerBranch(nested)
   const entry=Object.assign(make('board',115,80),{title:nested.title,childId:nested.id,parent:g.id})
   const other=Object.assign(make('plain',2000,0),{text:'保留内容'})
   b.items=[g,tag,a,sub,mod,img,pen,entry,other]
   attachInk(pen,a)
   b.edges=[
    {a:a.id,b:entry.id,line:{color:'#656565'}},
    {a:tag.id,b:a.id,line:{color:'#714831',direction:'both'}},
    {a:entry.id,b:tag.id,line:{color:'#242424',pattern:'dash'}},
    {a:g.id,b:tag.id,line:{color:'#414141'}},
    {a:g.id,b:a.id,line:{color:'#af1212'}}]
   window.oldEdges=b.edges.slice()
   window.ids=[g.id,tag.id,a.id,sub.id,mod.id,img.id,pen.id,entry.id,other.id,nested.id,b.id]
   render();await save()
   const put=IDBObjectStore.prototype.put
   IDBObjectStore.prototype.put=function(v,key){
     if(key===catalogKey&&v.boards.length===3)throw Error('test transaction failure')
     return put.call(this,v,key)
   }
   window.failed=await groupToBoard(g)
   IDBObjectStore.prototype.put=put
 }""")
 ids=ev('ids')
 assert ev("""async()=>!failed&&!switching&&b.items.length===9&&b.items[0].type==='group'&&b.edges.length===5&&data.boards.length===2&&
   (await readEntry(catalogKey)).boards.length===2&&(await readEntry(sheetKey(b.id))).items.length===9""")
 ev("cardMenu(here(ids[0]),118,240)")
 click('#menu [data-a=groupBoard]')
 wait(p,"!switching&&b.items[0]?.type==='board'")
 assert ev("""()=>{const u=b.items[0]
  return b.items.length===3&&u.id===ids[0]&&u.memo==='保留'&&u.title==='分区'&&b.edges.length===1&&b.edges[0].parallel.length===2&&
    u.internalLinks.length===1&&boardHeader(ids[9]).parentId===u.childId&&b.items.some(n=>n.text==='保留内容')&&
    !boardHeader(u.childId).items&&b.items.filter(n=>countedCard(n)&&visibleItem(n)).length===3&&selected.has(u.id)
 }""")
 ev("window.child=b.items[0].childId;openBoardCard(b.items[0])")
 wait(p,"b.id===child&&!switching&&b.items.length===6")
 assert ev("""async()=>{
   const a=here(ids[2]),img=here(ids[5])
   if(!await materialize(a)||!await materialize(img))return false
   return b.title==='分区'&&!a.parent&&a.text.length===9200&&img.data.startsWith('data:image/png;base64,')&&
   img.box===ids[4]&&here(ids[4]).parent===ids[3]&&here(ids[6]).inkOwner===a.id&&
   b.edges.length===1&&here(ids[7]).childId===ids[9]&&b.items.filter(n=>countedCard(n)&&visibleItem(n)).length===3
 }""")
 assert ev("save()")
 old=ev("oldEdges")
 p.reload();wait(p,"ready")
 assert ev("ids=>b.parentId===ids[10]&&b.title==='分区'&&boardHeader(ids[9]).parentId===b.id",ids)
 assert ev("unpackBoard(b.id)")
 assert ev("""([keys,old])=>{const u=here(keys[0])
   return u.type==='group'&&b.items.length===9&&here(keys[2]).parent===u.id&&here(keys[6]).inkOwner===keys[2]&&
      boardHeader(keys[9]).parentId===b.id&&b.edges.length===5&&old.every(t=>b.edges.some(e=>e.a===t.a&&e.b===t.b&&e.line.color===t.line.color))
 }""",[ids,old]),ev('b.edges')
 assert ev("""async()=>{
   const g=b.items[0]
   const l=Object.assign(make('list',0,0),{parent:g.id}),o=make('goal',750,0)
   o.rows=[{...row('ref'),ref:l.id}];b.items.push(l,o);render();await save()
   return !await groupToBoard(g)&&here(g.id).type==='group'&&o.rows[0].ref===l.id&&!switching
 }""")
 assert ev("""async()=>{
  const g=Object.assign(make('group',900,0),{title:'分区'})
  b.items.push(g);render()
  return await groupToBoard(g)&&here(g.id).title==='分区1'&&boardHeader(here(g.id).childId).count===0
 }""")
 print('PASS group conversion, rollback, nested boards, images, ink, external and internal edges, loading, reverse and safety',m)

def warm(p,m):
 ev=p.evaluate
 ev("""async()=>{
   data.prefs.motion=false;data.prefs.autoFile=false;applyPrefs()
   const c=document.createElement('canvas');c.width=1200;c.height=810
   const ctx=c.getContext('2d');ctx.fillStyle='#214576';ctx.fillRect(0,0,1200,810)
   const file=new File([await new Promise(r=>c.toBlob(r,'image/jpeg'))],'test.jpg',{type:'image/jpeg'})
   await addFiles([file])
   const img=b.items[0];img.size={w:182,h:126};img.x=img.y=img.z=0
   b.items.push(Object.assign(make('plain',0,180),{text:'文字'.repeat(4000),size:{w:182,h:105}}))
   for(let i=2;i<132;i++)b.items.push(Object.assign(make('note',i*1800,0),{text:'缩放'+i}))
   Object.assign(b.view,{three:false,x:0,y:0,s:1,cz:0,pitch:0,yaw:0});render();await save()
 }""")
 p.add_init_script("""(()=>{
   window.reads=[];const get=IDBObjectStore.prototype.get
   IDBObjectStore.prototype.get=function(k){if(k.startsWith('v2:part:'))reads.push(k);return get.apply(this,arguments)}
 })()""")
 p.reload();wait(p,"ready&&!!$('.bodyText')&&$('.pic')?.naturalWidth===1200")
 assert ev("""()=>{
   window.img=b.items[0];window.txt=b.items[1]
   window.face=n=>elements.get(n.id)
   window.pic=face(img).querySelector('.pic');window.para=face(txt).querySelector('.bodyText')
   window.jump=x=>{b.view.x=x;layout()}
   reads.length=0
   for(let i=0;i<18;i++){jump(3500);if(!face(img)._parked||!face(txt)._parked)return false;jump(0)}
   return face(img).querySelector('.pic')===pic&&face(txt).querySelector('.bodyText')===para&&para.isConnected&&pic.isConnected&&reads.length===0
 }""")
 ev("for(let i=2;i<132;i++)jump(i*1800)")
 assert ev("pic.isConnected&&retainedFaces.size<=faceLimit&&!img._lazy&&retainedPayloads.size>=1")
 ev("jump(0)")
 wait(p,"face(img).querySelector('.pic')?.naturalWidth===1200&&!!face(txt).querySelector('.bodyText')")
 assert ev("!reads.length"),ev('reads')
 ev("reads.length=0;switchView()")
 wait(p,"face(img).querySelector('img.pic')?.naturalWidth===1200&&!!face(txt).querySelector('.textFold')")
 assert ev("""()=>{
   const photo=face(img).querySelector('img.pic')
   for(const s of [1,.18,.099,.025,.005,1]){
     b.view.s=s;layout()
     if(atlas||!photo.isConnected||photo.naturalWidth!==1200||
        !face(txt).querySelector('.textFold')||$('.miniPhoto,.miniFace,[data-miniature]'))return false
   }
   for(let i=0;i<15;i++){jump(3600);jump(0)}
   return photo.isConnected&&photo.naturalWidth===1200&&!reads.length
 }"""),ev('reads')
 ev("jump(3700)")
 assert ev('save()')
 p.reload();wait(p,"ready&&b.items.length===132")
 assert ev("!reads.length&&!$('.pic')&&!$('.plain .bodyText')")
 ev("b.view.x=0;b.view.s=.03;layout()")
 wait(p,"$('.pic')?.naturalWidth===1200&&!!$('.plain .textFold')")
 assert ev("""!atlas&&reads.length===1&&!reads[0].includes('thumb:')&&
    !!b.items[0].data&&!!b.items[1]._lazy&&!b.items[1].text"""),ev("reads")
 ev("switchView()")
 wait(p,"!!$('.plain .bodyText')&&$('.pic')?.naturalWidth===1200")
 assert ev("reads.length===2&&reads.every(k=>!k.includes('thumb:'))&&!atlas"),ev("reads")
 ev("b.view.s=1;b.view.x=3600;layout();newIndependentSheet()")
 wait(p,"!switching&&b.items.length===0")
 assert ev("!retainedFaces.size&&!retainedPayloads.size&&!countCards(b)")
 print('PASS 132 cards, unchanged DOM, 18 return visits with zero reads, bounded eviction, original photos even at tiny scale',m)


def run():
 tests={t.__name__:t for t in [group,warm,policy,names]}
 with sync_playwright() as pw:
  for m in [False,True]:
   if Path('qa104p7/extracted').is_dir() and len(sys.argv)<=1: canvas.WEB=Path('android/assets' if m else 'qa104p7/extracted').resolve()
   for fn in sys.argv[2:] or tests:
    p=start(pw,m,390 if m else 1280,844 if m else 800)
    errs=[];p.on('pageerror',lambda e:errs.append(str(e)))
    try:
     tests[fn](p,m)
     assert not errs,errs
    except:
     print('FAILED',fn,m,errs,p.evaluate("""()=>[b.title,b.items.length,countCards(b),here([...selected][0])?.title,$('#toast').textContent,data.boards.map(n=>n.title),b.view.three,b.view.s,$$('.miniFace').length,!!editor]"""))
     raise
    finally:p.context.browser.close()
if __name__=='__main__':run()
