"""Copy and delete outlines without decoding their bodies; keep Board confirmation."""
from boards import start,wait,sync_playwright

with sync_playwright() as pw:
    p=start(pw,True,412,820)
    errors=[]
    p.on('pageerror',lambda e:errors.append(str(e)))
    ev=p.evaluate
    ev("""async()=>{
      Object.assign(data.prefs,{autoFile:false,dockGuard:false,motion:false,minZoom:1})
      applyPrefs()
      Object.assign(b.view,{s:.12,x:0,y:0,cz:0,yaw:0,pitch:0,three:true})
      const c=document.createElement('canvas');c.width=222;c.height=136
      b.items=[Object.assign(make('image',-340,0),{data:c.toDataURL()}),
               Object.assign(make('note',340,0),{text:'长文本'.repeat(3000)})]
      b.edges=[{a:b.items[0].id,b:b.items[1].id}]
      render();await save();await flushSave()
    }""")
    p.add_init_script("""(()=>{
       window.reads=0
       const get=IDBObjectStore.prototype.get
       IDBObjectStore.prototype.get=function(k){if(/^v2:(part|preview):/.test(String(k)))reads++;return get.apply(this,arguments)}
    })()""")
    def reload():
        p.reload()
        wait(p,'ready&&b.items.length===2')
        assert ev('cards.inert&&b.items.every(n=>n._lazy)&&!reads')
    reload()
    ev('window.originals=b.items.map(n=>n.id);selected=new Set(originals);highlight();toolsState()')
    def hit(action):
        p.locator('#multiTools [data-a='+action+']').tap()
    hit('duplicate')
    assert ev('b.items.length===4&&selected.size===2&&b.edges.length===2&&b.items.every(n=>n._lazy)&&!reads')
    ev('selected=new Set(originals);highlight();toolsState()')
    hit('delete')
    assert ev('b.items.length===2&&b.items.every(n=>!originals.includes(n.id))&&b.edges.length===1&&!reads')
    assert ev('flushSave()')
    reload()
    ev('zoomTo(.2)')
    wait(p,"$('.image img.pic')?.naturalWidth===222&&b.items[1].text.length===9000")
    assert ev("b.edges[0].a===b.items[0].id&&b.edges[0].b===b.items[1].id")
    print('PASS lazy image, long text and edge survive copy, original deletion and reload')
    ev('createBoardAt()')
    p.keyboard.insert_text('Board');p.keyboard.press('Enter')
    assert ev('flushSave()')
    ev("""()=>{const n=b.items.find(n=>n.type==='board');pickCard(n);b.view.s=.14;layout()}""")
    hit('delete')
    p.locator('#menu [data-a=deleteBoardDirect]').tap()
    assert ev('modal.open&&b.items.length===3')
    p.locator('#modal .actions [data-a=cancel]').tap()
    assert ev('!modal.open&&b.items.length===3&&cards.inert')
    assert not errors,errors
    print('PASS Board deletion confirmation and cancel')
    p.context.browser.close()
