"""Check independent per-board autosave restoration and unchanged attachment bytes."""
from boards import start,wait,sync_playwright

SETUP = r"""async()=>{
  Object.assign(prefs(),{motion:false,autoFile:false})
  const top=fresh('层级'),child=fresh('分支'),leaf=fresh('细项'),other=fresh('独立')
  const portal=(t,sub)=>{
    t.items.push({...make('board',0,0),title:sub.title,childId:sub.id})
    sub.parentId=t.id
  }
  portal(top,child);portal(child,leaf)
  const body='data:application/octet-stream;base64,'+'YWFh'.repeat(353847)
  const img='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jR3sAAAAASUVORK5CYII='
  top.items.push({...make('file',300,0),data:body,filename:'附件.bin'})
  child.items.push({...make('file',0,220),data:body,filename:'原件.bin'})
  child.items.push({...make('image',310,220),data:img,filename:'原图.png'})
  child.items.push({...make('note',400,0),text:'原有记录'})
  leaf.items.push({...make('file',0,200),data:body,filename:'另一份.bin'})
  if(!await activate(top,[top,child,leaf,other]))throw Error('setup')
  for(const sheet of [top,child])await saveFile(sheet.id,await boardFile([sheet],'branch.json'))
  const changed=await readSheet(boardHeader(child.id))
  changed.items.at(-1).text='另存后修改'
  await putBatch([[sheetKey(child.id),changed]])
  window.ref={top:top.id,child:child.id,leaf:leaf.id,other:other.id,img,body}
  window.reads=[]
  const get=IDBObjectStore.prototype.get
  IDBObjectStore.prototype.get=function(k){reads.push(k);return get.call(this,k)}
}"""

CHECK = r"""async()=>{
  const {top,child,leaf,other,img,body}=ref
  const sources=[top,child,leaf,other],branch=branchList(b)
  function check(value,msg){if(!value)throw Error(msg)}
  check(branch.length===3,'missing descendants: '+JSON.stringify(branch.map(t=>t.title)))
  check(!reads.some(k=>String(k).includes(other)),'unrelated board read')
  check(branch.every(s=>!sources.includes(s.id)),'reused source id')
  check(branch[1].parentId===b.id&&branch[2].parentId===branch[1].id,'bad parent ID')
  const file=await boardFile([b,await readSheet(branch[1]),await readSheet(branch[2])],'restored.json')
  const [a,c,d]=JSON.parse(await file.text()).boards
  check(a.items[0].childId===c.id&&c.items[0].childId===d.id,'invalid portal')
  check(c.items.at(-1).text==='原有记录','child backup ignored')
  check(a.items[1].data===body&&c.items[1].data===body&&c.items[2].data===img&&d.items[0].data===body,'bytes')
  check(c.items[1].filename==='原件.bin','UTF-8')
  check(branchList(boardHeader(top)).length===3,'source hierarchy')
  check((await readSheet(boardHeader(child))).items.at(-1).text==='另存后修改','source mutated')
  return b.id
}"""

def exercise(p,m):
    errors=[]
    p.on('pageerror',lambda e:errors.append(str(e)))
    p.evaluate(SETUP)
    p.evaluate('restoreArchive()')
    wait(p,'modal.open')
    button=p.locator('#modal button[type=submit]')
    button.tap() if m else button.click()
    wait(p,"!switching&&b.title.includes('恢复')")
    saved=p.evaluate(CHECK)
    p.reload()
    wait(p,'ready')
    assert p.evaluate("id=>id===b.id&&branchList(b).length===3",saved)
    assert not errors,errors
    print('PASS recovered root + nested child archive + fallback grandchild, IDs, fresh branch, unrelated board isolation, exact original files',m,flush=True)

if __name__=='__main__':
    with sync_playwright() as pw:
        for m in [False,True]:
            p=start(pw,m,390 if m else 1150,844 if m else 800)
            try:exercise(p,m)
            finally:p.context.browser.close()
