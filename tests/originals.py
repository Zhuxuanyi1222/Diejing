"""Verify original JPEG/PNG pixels and bytes throughout canvas and Board workflows.

Run with the same offline Playwright environment as boards.py:
    python3 tests/originals.py web
    python3 tests/originals.py android-web-assets
"""
import base64
import struct
import zlib

from boards import start, wait, sync_playwright


def source_files(page):
    """Generate deterministic inputs before installing encoding probes.

    Add real metadata that would be lost even if a fresh encode were visually
    indistinguishable or used the same encoder and quality settings.
    """
    fixtures = page.evaluate("""()=>{
      return [['photo.jpg','image/jpeg',1669,957],['alpha.png','image/png',1481,825]].map(([name,mime,w,h])=>{
        const c=document.createElement('canvas');c.width=w;c.height=h
        const ctx=c.getContext('2d')
        ctx.fillStyle='#2378ca';ctx.fillRect(0,0,w-13,h-5)
        ctx.fillStyle='rgba(236,33,160,.43)';ctx.fillRect(17,41,w-20,h-43)
        for(let x=0;x<w;x+=11)ctx.fillRect(x,x%61,1,h-80)
        return [name,mime,w,h,c.toDataURL(mime,.91).split(',')[1]]
      })
    }""")
    originals = {}
    for name, mime, w, h, encoded in fixtures:
        raw = base64.b64decode(encoded, validate=True)
        if mime == 'image/jpeg':
            assert raw.startswith(b'\xff\xd8')
            comment = b'Diejing-original-JPEG'
            raw = raw[:2] + b'\xff\xfe' + struct.pack('>H', len(comment)+2) + comment + raw[2:]
        else:
            assert raw[-8:-4] == b'IEND'
            text = b'Comment\0Diejing-original-PNG'
            chunk = b'tEXt' + text
            raw = raw[:-12] + struct.pack('>I', len(text)) + chunk + struct.pack('>I', zlib.crc32(chunk)) + raw[-12:]
        originals[name] = (mime, w, h, raw)
    return originals


# Install before import and again at document start on every reload. The
# orientation sphere may copy a canvas. Drawing a photo to a tile is distinct.
PROBES = """(()=>{
  window.transforms=[]
  function watch(target,key,shouldRecord=()=>true){
    const orig=target?.[key]
    if(!orig)return
    target[key]=function(...a){
      if(shouldRecord(...a))transforms.push(key)
      return orig.apply(this,a)
    }
  }
  for(const method of ['toBlob','toDataURL'])watch(HTMLCanvasElement.prototype,method)
  watch(window.OffscreenCanvas?.prototype,'convertToBlob')
  for(const ctx of [CanvasRenderingContext2D,window.OffscreenCanvasRenderingContext2D]){
    watch(ctx?.prototype,'drawImage',arg=>arg instanceof HTMLImageElement||arg instanceof ImageBitmap)
  }
  for(const method of ['put','add'])watch(IDBObjectStore.prototype,method,(_,key)=>/thumb:|preview:/i.test(String(key)))
  const urls=new Map(),create=URL.createObjectURL
  URL.createObjectURL=function(blob){const url=create.call(URL,blob);urls.set(url,blob);return url}
  window.readPhoto=async pic=>{
    const src=pic.currentSrc||pic.src,blob=urls.get(src)
    if(!blob)return src
    return new Promise((resolve,reject)=>{
      const f=new FileReader()
      f.onload=()=>resolve(f.result);f.onerror=()=>reject(f.error);f.readAsDataURL(blob)
    })
  }
  window.photoFor=n=>n.box?document.querySelector('img[data-box-photo="'+n.id+'"]'):
     elements.get(n.id)?.querySelector('img.pic')
  window.photos=()=>b.items.filter(n=>n.type==='image')
})()"""


def check_bytes(url, name, originals):
    mime, _, _, data = originals[name]
    prefix, payload = url.split(',', 1)
    assert prefix == 'data:'+mime+';base64', (name, prefix)
    assert base64.b64decode(payload, validate=True) == data, 'Image bytes changed for '+name


def audit(page):
    assert page.evaluate("transforms") == [], page.evaluate("transforms")
    keys = page.evaluate("""()=>new Promise((ok,fail)=>{
      const q=db.transaction(shelf).objectStore(shelf).getAllKeys()
      q.onsuccess=()=>ok(q.result.filter(k=>/thumb:|preview:/i.test(String(k))))
      q.onerror=()=>fail(q.error)
    })""")
    assert not keys, keys


def verify_photos(page, originals, mode='free', one=None):
    ev = page.evaluate
    if mode != 'free':
        expanded = mode == 'expanded'
        assert ev("""open=>photos().every(n=>!!n.box&&!!n.openInBox===open)&&
            document.querySelectorAll('img[data-box-photo]').length===2""", expanded)
    else:
        assert ev("photos().length===2&&photos().every(n=>!n.box)")
    for name in ([one] if one else originals):
        ev("""name=>{
          window.testImage=()=>photoFor(photos().find(n=>n.filename===name))
          const pic=testImage()
          if(pic?.dataset.boxPhoto)pic.scrollIntoView({block:'nearest',inline:'nearest'})
        }""", name)
        wait(page, "testImage()?.complete&&testImage().naturalWidth>0")
        w, h, shown, source = ev("""async()=>{
          const pic=testImage(),css=getComputedStyle(pic),r=pic.getBoundingClientRect()
          const shown=!pic.classList.contains('tiled')&&!pic.closest('.card').querySelector('.imageWindow')
            &&css.visibility==='visible'&&Number(css.opacity)>0&&r.width>0&&r.height>0
            &&r.right>0&&r.bottom>0&&r.left<innerWidth&&r.top<innerHeight
          return [pic.naturalWidth,pic.naturalHeight,shown,await readPhoto(pic)]
        }""")
        assert (w, h) == originals[name][1:3], (name, mode, w, h)
        assert shown, (name, mode, ev('b.view'))
        check_bytes(source, name, originals)
    audit(page)


def projections(page, originals, mode='free'):
    # Exercise both sides of the former thumbnail thresholds and a tilted view.
    for three, scale in [(False, .83), (False, .027), (True, .036), (True, .8)]:
        page.evaluate("""([three,s])=>{
          Object.assign(b.view,{x:0,y:0,cz:0,s,three,yaw:.31,pitch:-.13})
          render()
        }""", [three,scale])
        verify_photos(page, originals, mode)
    # Drive the actual animated switch as well. Probes stay active on every
    # intermediate frame, detecting even a temporary re-encoded transition.
    page.evaluate("data.prefs.motion=true;data.prefs.motionRate=3;applyPrefs()")
    for target in ('!b.view.three', 'b.view.three'):
        page.evaluate("switchView()")
        wait(page, '!flight&&'+target)
        verify_photos(page, originals, mode)
    page.evaluate("data.prefs.motion=false;applyPrefs()")


def reload_sheet(page):
    assert page.evaluate('flushSave()')
    audit(page)
    page.reload()
    wait(page,'typeof ready!=="undefined"&&ready&&!switching')


def verify_export(page, originals, owner, parent=None):
    # Intercept only the final platform handoff, using the real export pipeline.
    result = page.evaluate("""async()=>{
      const send=deliverFile
      let output
      try{
        deliverFile=async file=>{output=JSON.parse(await file.text())}
        await exportSheets(false)
      }finally{deliverFile=send}
      return output
    }""")
    assert result and result['app']=='diejing'
    docs = {doc['id']:doc for doc in result['boards']}
    if parent:
        assert docs[owner]['parentId']==parent
        assert any(n.get('childId')==owner for n in docs[parent]['items'])
    images = [(doc['id'],n) for doc in docs.values() for n in doc['items'] if n['type']=='image']
    assert len(images)==2 and {n['filename'] for _,n in images}==set(originals)
    for board, card in images:
        assert owner==board and '_lazy' not in card
        check_bytes(card['data'],card['filename'],originals)
    audit(page)


def exercise(page, mobile):
    ev = page.evaluate
    originals = source_files(page)
    page.add_init_script(PROBES)
    ev(PROBES)
    ev("""()=>{
      Object.assign(data.prefs,{motion:false,dockGuard:false,autoFile:false,cardLimit:6000})
      applyPrefs()
    }""")
    page.locator('#upload').set_input_files([
        {'name':name,'mimeType':mime,'buffer':raw} for name,(mime,_,_,raw) in originals.items()
    ])
    wait(page,'!fileRead&&photos().length===2')
    parent = ev("""()=>{
      photos().forEach((n,i)=>Object.assign(n,{x:i*202-101,y:0,z:0,size:{w:182,h:124}}))
      for(let i=0;i<31;i++)b.items.push(make('note',30000+i*500,0))
      selected.clear();render();return b.id
    }""")
    projections(page,originals)
    assert ev('save()')
    reload_sheet(page)
    verify_photos(page,originals)
    verify_export(page,originals,parent)
    # Force the previous oversized-image tile path in a rotated close-up.
    for name in originals:
        ev("""name=>{
          const n=photos().find(n=>n.filename===name)
          n.size={w:4200,h:2600}
          Object.assign(b.view,{x:n.x,y:0,three:true,yaw:.14,pitch:.09,s:1.8})
          render()
        }""",name)
        verify_photos(page,originals,one=name)
        ev("name=>{photos().find(n=>n.filename===name).size={w:182,h:124}}",name)
    ev("""()=>{
      Object.assign(b.view,{three:false,x:0,y:0,s:.8})
      const mod=Object.assign(make('module',0,0),{size:{w:264,h:650}})
      b.items.push(mod);rememberBox(photos(),mod)
    }""")
    projections(page,originals,'collapsed')
    reload_sheet(page)
    verify_photos(page,originals,'collapsed')
    ev("specialAction('peekAll',{id:photos()[0].box})")
    projections(page,originals,'expanded')
    reload_sheet(page)
    verify_photos(page,originals,'expanded')
    ev("specialAction('foldBox',{id:photos()[0].box})")
    assert ev("!document.querySelector('[data-box-photo]')")
    ev("specialAction('foldBox',{id:photos()[0].box});specialAction('peekAll',{id:photos()[0].box})")
    verify_photos(page,originals,'collapsed')
    child = ev("""async()=>{
      const child=Object.assign(fresh('图像'),{parentId:b.id})
      registerBranch(child)
      b.items.push(Object.assign(make('board',500,0),{childId:child.id,title:child.title}))
      render();await save()
      pickCard(here(photos()[0].box))
      await moveBranchItems(boardHeader(child.id))
      return child.id
    }""")
    assert ev("id=>b.id===id&&!switching&&b.items.length===3",child)
    reload_sheet(page)
    verify_photos(page,originals,'collapsed')
    ev("specialAction('peekAll',{id:photos()[0].box})")
    verify_photos(page,originals,'expanded')
    ev('goParent()')
    wait(page,'!switching&&!b.parentId')
    assert ev('!photos().length')
    # Child is inactive here. Export must read its binary handles correctly.
    verify_export(page,originals,child,parent)
    ev("openBoardCard(b.items.find(n=>n.type==='board'))")
    wait(page,'!switching&&!!b.parentId')
    ev("""()=>{
      photos().forEach((n,i)=>{takeOut(n);n.x=i*202-101;n.y=0;n.z=0;n.shift=0})
      selected.clear();render()
    }""")
    projections(page,originals)
    assert ev("save()")
    reload_sheet(page)
    verify_photos(page,originals)
    verify_export(page,originals,child,parent)
    print('PASS exact JPEG/PNG originals in 2D, 3D, module, reload, Board and JSON. No encoding, tiles or preview writes.',
          'touch' if mobile else 'desktop', flush=True)


if __name__=='__main__':
    with sync_playwright() as pw:
        for mobile in (False,True):
            page=start(pw,mobile,390 if mobile else 1280,844 if mobile else 800)
            errors=[]
            page.on('pageerror',lambda err:errors.append(err.stack))
            try:
                exercise(page,mobile)
                assert not errors,errors
            finally:
                page.context.browser.close()
