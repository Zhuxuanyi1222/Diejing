from pathlib import Path
from boards import start,sync_playwright,wait
import sys
def run(pw,m):
 p=start(pw,m,390 if m else 1200,830)
 ev=p.evaluate
 errors=[]
 p.on('pageerror',lambda e:errors.append(str(e)))
 def hit(s):
  node=p.locator(s).first
  node.tap() if m else node.click()
  p.wait_for_timeout(90)
 def snap(name):
  if m and 'android' in ' '.join(sys.argv[1:]) and Path('screenshots').is_dir():p.screenshot(path='screenshots/'+name+'.png',scale='css')
 def board(name):
  ev('createBoardAt()')
  p.keyboard.insert_text(name);p.keyboard.press('Enter')
  assert ev('flushSave()')
  p.wait_for_timeout(90)
 ev("data.prefs.motion=false;data.prefs.dockGuard=false;data.prefs.autoFile=true;applyPrefs();render()")
 board('待删除 <测试>')
 ev("window.root=b.id;window.mid=b.items[0].childId;window.pid=b.items[0].id;openBoardCard(b.items[0])")
 wait(p,'!switching&&b.id===mid')
 board('保留的下级')
 ev("""async()=>{
   window.sub=b.items[0].childId
   const cv=document.createElement('canvas');cv.width=45;cv.height=32
   const n=Object.assign(make('image',340,-86),{data:cv.toDataURL()})
   b.items.push(n);render();await save()
   await flushArchive()
   window.asset=bodyKey(mid,latestSheet.items[1]._lazy.key)
   storeSafePref(photoPrefKey(mid),'1')
 }""")
 assert ev("async()=>!!(await readEntry(asset))&&!!(await readEntry(stampKey(mid)))")
 ev("openBoardCard(b.items[0])")
 wait(p,'!switching&&b.id===sub')
 ev("b.items.push(Object.assign(make('note',0,0),{text:'保留笔记'}));render();save()")
 ev("goParent()");wait(p,'!switching&&b.id===mid')
 ev("goParent()");wait(p,'!switching&&b.id===root')
 ev("""async()=>{
    const n=Object.assign(make('goal',250,20),{title:'原目标',rows:[{...row(),kind:'ref',ref:pid}]})
    b.items.push(n);b.edges.push({a:pid,b:n.id})
    remember();n.title='修改目标'
    b.view.s=.68;b.view.x=33;b.view.y=10
    render();await save()
    window.cameraBefore=JSON.stringify(b.view)
    window.kept=()=>!!here(pid)&&!!boardHeader(mid)&&boardHeader(sub).parentId===mid&&b.edges.length===1&&b.items[1].rows[0].ref===pid
 }""")
 direct='#menu [data-a=deleteBoardDirect]'
 ok='#modal [type=submit]'
 ev("cardMenu(here(pid),120,140)")
 snap('board-menu')
 hit(direct)
 assert ev("modal.open&&modal.innerText.includes('<测试>')&&modal.innerText.includes('1 个 Board')&&kept()")
 snap('board-confirm')
 hit('#modal .actions [data-a=cancel]')
 assert ev('kept()&&!modal.open')
 ev("cardMenu(here(pid),120,140)")
 hit('#menu [data-a=delete]')
 assert ev("!!$('#menu [data-a=unpackBoard]')&&!!$('#menu [data-a=detachBoard]')")
 snap('board-options')
 ev("""()=>{
   window.origPut=putBatch
   putBatch=(pairs,deletes=[])=>deletes.includes(sheetKey(mid))?Promise.reject(Error('disk full')):origPut(pairs,deletes)
 }""")
 hit(direct);hit(ok)
 wait(p,"!switching&&$('#toast').textContent.includes('删除失败')")
 assert ev("async()=>kept()&&!!(await readEntry(asset))&&!!(await readEntry(sheetKey(mid)))")
 ev("putBatch=origPut;cardMenu(here(pid),120,140)")
 hit(direct);hit(ok)
 wait(p,"!switching&&!boardHeader(mid)")
 assert ev("""async()=>{
   await archiveChain
   return !here(pid)&&b.id===root&&JSON.stringify(b.view)===cameraBefore&&!b.edges.length&&
     b.items[0].rows[0].kind==='check'&&!b.items[0].rows[0].done&&!boardHeader(sub).parentId&&
     !(await Promise.all([sheetKey(mid),stampKey(mid),fileKey(mid),asset].map(readEntry))).some(Boolean)&&
     !safePref(photoPrefKey(mid))&&data.boards.length===2
 }""")
 ev('historyStep()')
 assert ev("!here(pid)&&b.items[0].title==='原目标'&&!b.edges.length")
 ev('historyStep(false)')
 assert ev("!here(pid)&&b.items[0].title==='修改目标'&&!b.edges.length")
 assert ev('flushSave()')
 ids=ev('[root,mid,sub,pid]')
 p.reload();wait(p,'ready')
 assert ev("([r,m,s,i])=>b.id===r&&!here(i)&&!boardHeader(m)&&!boardHeader(s).parentId&&b.items.length===1",ids)
 assert ev('s=>activate(boardHeader(s))',ids[2])
 assert ev("b.items[0].text==='保留笔记'&&!b.parentId")
 assert not errors,errors
 print('PASS card/menu, cancel, storage failure rollback, delete, linkage, camera, blobs, archive, undo, reload, nested child',m)
 p.context.browser.close()
with sync_playwright() as pw:
 for m in (True,False):run(pw,m)
