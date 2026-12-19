"""Offline manual depth, projection, history and file round-trip checks.

Run with CHROMIUM set and a web root as the first argument.
"""
from boards import start, wait, sync_playwright


HELPERS = r"""()=>{
  const check=(ok,message)=>{if(!ok)throw Error(message)}
  const center=()=>({x:stage.clientWidth/2,y:stage.clientHeight/2})
  const rootCards=()=>b.items.filter(n=>n.type!=='pen')
  const setAngle=(yaw=.45,pitch=-.24)=>{
    Object.assign(b.view,{x:0,y:0,s:.38,cz:0,three:true,front:false,backs:true,gap:30,yaw,pitch})
    layout()
  }
  function checkOrder(ids,label,manual=''){
    const roots=rootCards()
    check(JSON.stringify(roots.map(n=>n.id))===JSON.stringify(ids),label+' lost or reordered cards')
    check(b.view.three&&Math.abs(b.view.yaw)>.1,label+' needs an oblique view')
    const depths=roots.filter(n=>n.id!==manual).map(n=>depth(n))
    check(depths.every(d=>d===0)&&roots.every(n=>!('layerSlot' in n)),
          label+' unexpected creation depth '+JSON.stringify(depths))
    for(const n of roots){
      const p=positions.get(n.id),q=p.surface||p
      const target=cameraNow.project(n.x,n.y,depth(n))
      check(Math.hypot(q.x-target.x,q.y-target.y)<.01,label+' projection mismatch '+n.title)
    }
  }
  function checkOverlap(ids){
    // The camera faces +Z. Every center coincides regardless of the layer.
    setAngle(0,0)
    const p=center()
    for(const id of ids){
      const item=positions.get(id)
      check(Math.hypot(item.x-p.x,item.y-p.y)<.01,'not centered')
    }
    const rect=stage.getBoundingClientRect()
    const hit=document.elementsFromPoint(rect.left+p.x,rect.top+p.y)
      .map(el=>el.closest('.card:not(.pen)')).find(Boolean)
    const highest=ids.slice().sort().at(-1)
    check(hit?.dataset.id===highest&&hitCard(p)?.id===highest,'inconsistent hit and visible plane')
    setAngle()
  }
  function checkInk(host){
    const mark=b.items.find(n=>n.type==='pen')
    check(mark?.inkOwner===host.id,'lost ink owner')
    const offset=mark.inkOffset
    const p=positions.get(mark.id)
    const expected=cameraNow.project(host.x+offset.x,host.y+offset.y,depth(host))
    check(!p.inkAway&&Math.hypot(p.x-expected.x,p.y-expected.y)<.01,'ink detached from host plane')
  }
  const snapshot=()=>rootCards().map(n=>({title:n.title,type:n.type,depth:depth(n)}))
  function checkSaved(saved){
    const now=snapshot()
    check(saved.length===now.length&&saved.every((n,i)=>n.title===now[i].title&&
      n.type===now[i].type&&Math.abs(n.depth-now[i].depth)<.00001),'saved layer or card changed')
  }
  window.depthTest={check,center,rootCards,setAngle,checkOrder,checkOverlap,checkInk,snapshot,checkSaved}
}"""


CREATE = r"""async()=>{
  const {check,center,rootCards,setAngle,checkOrder,checkOverlap,checkInk,snapshot}=depthTest
  Object.assign(data.prefs,{motion:false,autoFile:false,dockGuard:false})
  Object.assign(b.view,{x:0,y:0,cz:0,s:.38,yaw:.45,pitch:-.24,gap:30,three:false})
  applyPrefs();render()
  const ids=[],loc=center()
  for(let i=0;i<14;i++){
    const n=spawn('note',loc)
    n.title='笔记 '+i;n.text='内容 '+i
    ids.push(n.id)
  }
  renderCards()
  switchView();layout()
  checkOrder(ids,'spawned in 2D')
  checkOverlap(ids)
  for(let i=0;i<2;i++){
    const n=spawn('note',loc)
    n.title='空间 '+i
    ids.push(n.id)
    renderCards()
    checkOrder(ids,'spawned at an angle')
  }
  const c=document.createElement('canvas'),ctx=c.getContext('2d')
  c.width=690;c.height=430
  const files=[]
  for(let i=0;i<3;i++){
    ctx.fillStyle=['#914806','#2f8d71','#041084'][i];ctx.fillRect(0,0,c.width,c.height)
    files.push(new File([await new Promise(r=>c.toBlob(r))],i+'.png',{type:'image/png'}))
  }
  await addFiles(files,loc)
  setAngle()
  const pictures=b.items.filter(n=>n.type==='image')
  check(pictures.length===3&&pictures.every((n,i)=>n.filename===files[i].name),'missing or shuffled photos')
  ids.push(...pictures.map(n=>n.id))
  checkOrder(ids,'batch import')
  duplicate([here(ids[1])])
  const copy=b.items.at(-1)
  check(!ids.includes(copy.id)&&copy.text===here(ids[1]).text,'duplicate failed')
  ids.push(copy.id)
  checkOrder(ids,'copy of early note')
  // Deleting an unrelated card must not assign new depths.
  const removed=ids[4]
  pickCard(here(removed));removeSelected()
  ids.splice(4,1)
  checkOrder(ids,'delete')
  historyStep();ids.splice(4,0,removed);checkOrder(ids,'undo delete')
  historyStep(false);ids.splice(4,1);checkOrder(ids,'redo delete')
  add('note',loc,{title:'删除后新增'})
  ids.push(b.items.at(-1).id);setAngle()
  checkOrder(ids,'create after delete')
  historyStep();checkOrder(ids.slice(0,-1),'undo create')
  historyStep(false);checkOrder(ids,'redo create')
  changeMode('select')
  for(const n of rootCards())n.x=n.y=0
  renderCards();checkOverlap(ids)
  const host=here(ids[ids.length-2])
  const mark=inkCard('line',[[host.x-35,host.y-30],[host.x+54,host.y+12]],3,'')
  b.items.push(mark);attachInk(mark,host);renderCards()
  checkInk(host)
  host.x+=42;host.y-=21;setAngle(-.56,.32)
  checkInk(host);checkOrder(ids,'after moving host')
  check(await save(),'save failed')
  return {ids,hostId:host.id,saved:snapshot()}
}"""


MANUAL = r"""async({ids,hostId,saved})=>{
  const {check,checkInk,checkOrder,checkSaved,snapshot}=depthTest
  checkSaved(saved);checkOrder(ids,'reload')
  checkInk(here(hostId))
  const before=depth(here(hostId))
  pickCard(here(hostId));openStyleMenu(here(hostId))
  const slider=$('#layerSlide')
  check(slider&&!slider.disabled,'manual depth control missing')
  slider.value=+slider.value===+slider.min?+slider.min+Number(slider.step||1):slider.min
  slider.dispatchEvent(new Event('input',{bubbles:true}))
  slider.dispatchEvent(new Event('change',{bubbles:true}))
  dismissContext();layout()
  const after=depth(here(hostId))
  check(Number.isFinite(after)&&Math.abs(before-after)>.00001,'manual layer did not change')
  checkOrder(ids,'manual layer',hostId);checkInk(here(hostId))
  historyStep();checkSaved(saved);checkInk(here(hostId))
  historyStep(false)
  check(Math.abs(after-depth(here(hostId)))<.00001,'redo lost manual layer')
  checkInk(here(hostId))
  check(await save(),'save of manual layer failed')
  return {ids,hostId,saved:snapshot()}
}"""


ROUND_TRIP = r"""async({ids,hostId,saved})=>{
  const {check,center,rootCards,checkInk,checkOrder,checkSaved}=depthTest
  checkSaved(saved);checkOrder(ids,'manual layer reload',hostId);checkInk(here(hostId))
  const archive=await boardFile([packSheet(b).doc],'creation.json')
  const incoming=imported(JSON.parse(await archive.text()))
  check(await activate(incoming[0],incoming),'open imported copy')
  const copied=rootCards().map(n=>n.id)
  check(copied.every(id=>!ids.includes(id)),'import did not remap ids')
  const host=copied[ids.indexOf(hostId)]
  checkSaved(saved);checkOrder(copied,'file import',host);checkInk(here(host))
  const fresh=spawn('note',center())
  copied.push(fresh.id)
  renderCards()
  checkOrder(copied,'create after import',host)
  checkInk(here(host))
  return {cards:copied.length,images:b.items.filter(n=>n.type==='image').length}
}"""


def exercise(page,mobile):
    errors=[]
    page.on('pageerror',lambda error:errors.append(str(error)))
    page.evaluate(HELPERS)
    state=page.evaluate(CREATE)
    for phase in (MANUAL,ROUND_TRIP):
        page.reload()
        wait(page,'ready&&positions.size===b.items.length')
        wait(page,"$$('img.pic').length===3&&$$('img.pic').every(el=>el.naturalWidth===690)")
        page.evaluate(HELPERS)
        state=page.evaluate(phase,state)
    assert state=={'cards':21,'images':3},state
    assert not errors,errors
    print('PASS neutral depth, photos, duplicate, removal, undo/redo, +Z stacking, ink, manual layer, reload and import',mobile,flush=True)


if __name__=='__main__':
    with sync_playwright() as pw:
        for mobile in (False,True):
            page=start(pw,mobile,390 if mobile else 1280,844 if mobile else 800)
            try:
                exercise(page,mobile)
            finally:
                page.context.browser.close()
