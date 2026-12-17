"""Offline card-cap tests. Pass the web or unpacked application asset directory."""
from playwright.sync_api import sync_playwright
from boards import start, wait


SETUP = """()=>{
  window.expect=(success,msg)=>{if(!success)throw Error(msg)}
  expect(prefs().cardCapacity===150,'unexpected default capacity')
  Object.assign(data.prefs,{motion:false,dockGuard:false,autoFile:false})
  applyPrefs();render()
}"""


def change_limit(page, limit):
    page.evaluate("openPanel('preferences')")
    page.locator('#drawer [data-a="prefTab"][data-page="canvas"]').click()
    field = page.locator('#cardCapacity')
    assert field.input_value() == str(page.evaluate('prefs().cardCapacity'))
    field.fill(str(limit))
    field.blur()
    wait(page, f'prefs().cardCapacity==={limit}')
    page.locator('#drawer [data-a="close"]').first.click()
    assert page.evaluate('flushSave()')


FILES = """async()=>{
  add('plain',null,{text:'keep'})
  expect(countCards(b)===1,'first card')
  const c=document.createElement('canvas')
  c.width=90;c.height=60;c.getContext('2d').fillRect(0,0,90,60)
  const blob=await new Promise(r=>c.toBlob(r,'image/png'))
  const files=['a','b','c'].map(name=>new File([blob],name+'.png',{type:'image/png'}))
  const original=readFile,detect=detectPicture,prior=undoStack.length
  let reads=0,headers=0
  detectPicture=f=>{headers++;return detect(f)}
  readFile=f=>{reads++;return original(f)}
  try{
    await addFiles(files,null)
    expect(!fileRead&&!reads&&!headers&&countCards(b)===1&&undoStack.length===prior,'batch over cap entered image reader / altered history')
    // An accepted import must re-check capacity if an edit consumes the
    // final slot while FileReader is active.
    let release,resume
    const started=new Promise(r=>{release=r}),paused=new Promise(r=>{resume=r})
    readFile=async f=>{release();await paused;return original(f)}
    const inFlight=addFiles(files.slice(0,2),null)
    await Promise.race([started,inFlight.then(()=>{throw Error('valid batch bypassed file reading')})])
    add('plain',null,{text:'concurrent'})
    resume()
    await inFlight
    expect(countCards(b)===2&&b.items[1].text==='concurrent'&&!fileRead,'accepted stale file batch')
    historyStep()
    readFile=f=>{reads++;return original(f)}
    await addFiles(files.slice(0,2),null)
    expect(countCards(b)===3&&b.items.filter(n=>n.type==='image').length===2,'allowed batch did not fill to cap')
    reads=headers=0
    await addFiles(files.slice(0,1),null)
    expect(!reads&&!headers&&!fileRead&&countCards(b)===3,'single image over cap')
  }finally{readFile=original;detectPicture=detect}
  const full=undoStack.length
  add('note');duplicate([b.items[0]]);createBoardAt()
  expect(countCards(b)===3&&undoStack.length===full,'capacity bypass or phantom undo')
  expect(!editor&&data.boards.length===1&&!pendingBranches.size,'created orphan Board')
  historyStep()
  expect(countCards(b)===1,'undo batch')
  historyStep(false)
  expect(countCards(b)===3,'redo batch')
  return b.items.map(c=>c.id)
}"""


REDUCED = """async ids=>{
  const same=()=>JSON.stringify(ids)===JSON.stringify(b.items.map(c=>c.id))
  expect(same()&&countCards(b)===3,'lower cap dropped data')
  const prior=undoStack.length
  add('goal')
  expect(same()&&undoStack.length===prior,'blocked creation above cap')
  pickCard(b.items[2]);removeSelected()
  expect(countCards(b)===2,'deletion should be allowed')
  historyStep()
  expect(same(),'undo a deletion above cap')
  historyStep(false)
  pickCard(b.items[1]);removeSelected()
  duplicate([b.items[0]])
  expect(countCards(b)===2&&b.items[1].text==='keep','capacity not reclaimed')
  return await save()
}"""


HIDDEN = """async()=>{
  const goal=make('goal',220,30),part=make('plain',200,80)
  const box=make('module',-170,20),card=make('note',-120,70)
  card.box=box.id;box.folded=true
  part.text='child';addConditionCard(goal,part)
  goal.rows.push(row('check','standalone'))
  const g=make('group',-170,20);box.parent=g.id
  const ink=inkCard('line',[[0,0],[24,12]],3)
  b.items.push(g,box,card,goal,part,ink);render()
  expect(countCards(b)===4,'hidden cards should count, group and pen should not')
  const level=undoStack.length
  duplicate([g,box,card]);add('table')
  extractCondition(goal,1)
  expect(countCards(b)===4&&goal.rows.length===2&&undoStack.length===level,'created a new card from condition at cap')
  extractCondition(goal,0)
  expect(!part.conditionOf&&countCards(b)===4&&goal.rows.length===1,'existing condition card blocked')
  takeOut(card)
  expect(!card.box&&countCards(b)===4,'existing module child blocked')
  return await save()
}"""


BOARDS = """async()=>{
  const prior=data.boards.length,owner=b.id,child=fresh('child')
  child.parentId=b.id
  child.items.push(make('note',0,0),make('plain',350,0))
  registerBranch(child)
  const portal=Object.assign(make('board',180,0),{title:child.title,childId:child.id})
  const one=make('plain',-100,0),two=make('note',-420,0)
  b.items.push(portal,one,two);render()
  expect(await save(),'save fixture')
  const contents=async id=>(await readSheet(boardHeader(id))).items.map(n=>n.id)
  await duplicate([portal])
  expect(data.boards.length===prior+1&&!pendingBranches.size&&countCards(b)===3,'blocked portal duplication left a branch')
  selected=new Set([one.id,two.id])
  await moveBranchItems(boardHeader(child.id))
  expect(b.id===owner&&!switching&&countCards(b)===3&&(await contents(child.id)).length===2,'oversized transfer mutated source or destination')
  await unpackBoard(child.id)
  expect(b.id===owner&&data.boards.length===prior+1&&here(portal.id)&&countCards(b)===3&&(await contents(child.id)).length===2,'oversized unpack was not atomic')
  selected=new Set([one.id])
  await moveBranchItems(boardHeader(child.id))
  expect(b.id===child.id&&countCards(b)===3&&here(one.id)&&(await contents(owner)).length===2,'exact fit transfer failed')
  setPref('cardCapacity',4)
  expect(await unpackBoard(child.id),'unpack could not reuse the portal slot')
  expect(b.id===owner&&data.boards.length===prior&&countCards(b)===4&&here(one.id)&&here(two.id),'unpack lost a card')
  const frame=b.items.find(n=>n.type==='group')
  expect(frame&&await groupToBoard(frame),'converting a group at cap should free slots')
  expect(countCards(b)===2&&data.boards.length===prior+1,'incorrect parent capacity after conversion')
  return await save()
}"""


BOUNDARY = """async()=>{
  const board=fresh()
  expect(await activate(board,[board]),'activate boundary fixture')
  for(let i=0;i<199;i++)b.items.push(make('plain',320*(i%15),190*Math.floor(i/15)))
  render()
  add('note')
  const ids=b.items.map(n=>n.id)
  expect(ids.length===200&&countCards(b)===200,'card 200 refused')
  add('plain')
  expect(b.items.length===200&&ids.every((id,i)=>b.items[i].id===id),'card 201 allowed')
  return await save()
}"""


def exercise(pw, mobile):
    page = start(pw, mobile, 390 if mobile else 1220, 844 if mobile else 795)
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    ev = page.evaluate
    try:
        ev(SETUP)
        change_limit(page, 3)
        ids = ev(FILES)
        change_limit(page, 2)
        assert ev(REDUCED, ids)
        page.reload()
        wait(page, 'ready&&b.items.length===2')
        assert ev("prefs().cardCapacity===2&&countCards(b)===2&&b.items.every(n=>n.text==='keep')")
        ev("()=>{window.expect=(success,msg)=>{if(!success)throw Error(msg)}}")
        change_limit(page, 4)
        assert ev("async()=>{const sheet=fresh();return await activate(sheet,[sheet])}")
        assert ev(HIDDEN)
        assert ev("async()=>{const sheet=fresh();return await activate(sheet,[sheet])}")
        change_limit(page, 3)
        assert ev(BOARDS)
        change_limit(page, 200)
        assert ev(BOUNDARY)
        assert not errors, errors
        print('PASS capacity defaults, settings, persistence, file preflight, history, contents, Board transfer, unpack, group', mobile, flush=True)
    finally:
        page.context.browser.close()


if __name__ == '__main__':
    with sync_playwright() as playwright:
        for phone in (False, True):
            exercise(playwright, phone)
