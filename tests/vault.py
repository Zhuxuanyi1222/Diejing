"""Offline v1 migration, isolated opens, full-detail frames and autosaved files."""
import os,sys
from pathlib import Path
from playwright.sync_api import sync_playwright
import canvas

def exercise(br,phone,no_fs=False):
    w,h=(390,844) if phone else (1280,800)
    ctx=br.new_context(viewport={'width':w,'height':h},device_scale_factor=2 if phone else 1,
        is_mobile=phone,has_touch=phone,offline=True,service_workers='block')
    ctx.route('**/*',canvas.route)
    ctx.add_init_script("""(()=>{
        window.io={reads:[],writes:[],decoded:0}
        const get=IDBObjectStore.prototype.get,put=IDBObjectStore.prototype.put,txt=Blob.prototype.text
        IDBObjectStore.prototype.get=function(k){io.reads.push(k);return get.call(this,k)}
        IDBObjectStore.prototype.put=function(v,k){io.writes.push(k);return put.call(this,v,k)}
        Blob.prototype.text=function(){io.decoded++;return txt.call(this)}
    })()""")
    if no_fs:ctx.add_init_script("Object.defineProperty(navigator.storage,'getDirectory',{value:undefined})")
    p=ctx.new_page();p.set_default_timeout(11000)
    errors=[]
    p.on('pageerror',lambda e:errors.append(str(e)))
    ev=p.evaluate
    def wait(test):
        for _ in range(250):
            if ev(test):return
            p.wait_for_timeout(45)
        raise AssertionError((test,errors,ev("[b?.title,ready,document.querySelector('#toast').textContent,document.querySelector('#modal').textContent]")))
    p.goto(canvas.ORIGIN+'/index.html')
    wait("ready")
    ev("""async()=>{
      await flushSave();cancelArchive(b.id);await archiveChain
      const a=fresh('A'),z=fresh('B')
      a.id='alpha';z.id='beta'
      a.items.push(Object.assign(make('note',0,0),{text:'start',title:'first'}))
      const c=document.createElement('canvas');c.width=800;c.height=640
      const d=c.getContext('2d')
      for(let j=0;j<192;j++){
        const x=(j%16-8)*330,y=(Math.floor(j/16)-6)*246
        const n=make(j%2?'plain':'image',x,y);n.size={w:296,h:209};n.z=j%3
        if(j%2)n.text='T'+j+'👓'.repeat(3600)+'内容尾巴'+j+'end'
        else{
          d.fillStyle='hsl('+j*13+' 66% 52%)';d.fillRect(0,0,800,640)
          d.fillStyle='#111';d.fillRect(80,j,260,175)
          n.data=c.toDataURL('image/jpeg',.9)
        }
        z.items.push(n)
      }
      z.edges.push({a:z.items[0].id,b:z.items[1].id})
      Object.assign(z.view,{three:true,yaw:.32,pitch:.22,s:1,x:0,y:0,cz:0,gap:36})
      const old={boards:[a,z],time:Date.now(),active:a.id,prefs:{motion:false,loadPhotosOnStartup:false,minZoom:1,cardGlass:true}}
      await putBatch([['main',old]],[catalogKey,sheetKey(b.id)])
    }""")
    p.reload();wait('ready')
    print('migration',phone,ev("[b.title,io.reads,io.writes.length,io.decoded]"),flush=True)
    assert ev("b.id==='alpha'&&!data.boards[1].items&&b.items[0].text==='start'&&io.decoded===0")
    assert ev("async()=>!(await readEntry('main'))")
    ev("""async()=>{
      b.items[0].text='alpha edited';await save()
      await flushArchive()
    }""")
    print('files',ev("""async()=>[fileStatus,!!(await storedFile(b.id)),!!(await fileFolder())]"""),flush=True)
    assert ev("""async()=>{
      const file=await storedFile('alpha')
      const out=JSON.parse(await file.text())
      return file.size>0&&out.boards.length===1&&out.boards[0].items[0].text==='alpha edited'
    }""")
    p.reload();wait('ready')
    ev("b.items[0].text+=' 2';save()");ev('flushSave()');p.wait_for_timeout(180)
    assert ev("""b.id==='alpha'&&io.decoded===0&&!io.reads.concat(io.writes).some(k=>k.includes('beta')||k==='main')&&
        data.boards[1].items===undefined&&document.querySelectorAll('img.pic').length===0"""),ev("io")
    print('small board read/write',ev('io'),flush=True)
    assert ev('activate(data.boards[1])'),errors
    # Both originals and full paragraphs are materialized near the camera.
    # A completed Blob read only schedules the next paint. Sample the DOM
    # after that animation frame, when the last loaded image has been attached.
    wait("!!$('img.pic')&&!!$('.bodyText')&&$$('img.pic').every(i=>i.naturalWidth===800)&&detailReads===0&&requests.size===0&&!pendingLayout&&!detailTick")
    info=ev("""()=>({cards:positions.size,decoded:io.decoded,images:$$('img.pic').length,
        hidden:b.items.filter(n=>n._lazy).length,full:$$('.bodyText').filter(el=>el.textContent.endsWith('end')).length})""")
    print('near 3D',info,flush=True)
    assert info['cards']==192 and 0<info['decoded']==info['images']+info['full']<60 and info['full']>0
    assert info['hidden']==192-info['images']-info['full']
    ev("switchView();b.view.x=110;layout()")
    wait("!!$('img.pic')&&!!$('.bodyText')&&$$('img.pic').every(i=>i.naturalWidth===800)&&detailReads===0&&requests.size===0&&!pendingLayout&&!detailTick")
    info=ev("""[io.decoded,$$('img.pic').length,$$('.bodyText').length,$$('.cardContent').length,$$('.card[data-silhouette]').length]""")
    print('near 2D',info,flush=True)
    assert 1<info[0]<60 and info[3]+info[4]==192
    ev("""()=>{
       const t=b.items[105];pickCard(t);editHere(t,'text')
    }""")
    wait("!!editor")
    assert ev("editor.obj.text.endsWith('105end')&&editor.el.textContent.endsWith('105end')")
    ev("endTyping();b.view.s=.061;layout()")
    wait("""$$('img.pic').length===96&&$$('img.pic').every(i=>i.naturalWidth===800)&&
       $$('.bodyText').length===96&&detailReads===0&&requests.size===0&&!pendingLayout&&!detailTick""")
    assert ev("""!atlas&&!$('[data-silhouette]')&&!$('[data-miniature]')&&!!$('.wireHit')&&
       $$('.cardContent').length===192&&!io.reads.some(k=>k.includes(':thumb:'))""")
    print('far 2D',ev("[io.decoded,$$('img.pic').length,$$('.bodyText').length]"),flush=True)
    assert ev('save()')
    ev('flushArchive()')
    assert ev("""async()=>{
      const f=await storedFile(b.id)
      const doc=JSON.parse(await f.text())
      const t=doc.boards[0]
      return t.id==='beta'&&doc.boards.length===1&&t.items.length===192&&t.edges.length===1&&t.items.every((n,i)=>!n._lazy&&
        (i%2?n.text.endsWith('内容尾巴'+i+'end'):n.data.startsWith('data:image/jpeg;base64,')))&&imported(doc)[0].items.length===192
    }"""),ev("fileStatus")
    ev("window.cnt=io.decoded;switchView();layout()")
    assert ev("""io.decoded===cnt&&!atlas&&$$('.cardContent').length===192&&!!$('.wireHit')&&
       $$('img.pic').length===96&&$$('img.pic').every(i=>i.naturalWidth===800)&&$$('.bodyText').filter(e=>e.textContent.endsWith('end')).length===96""")
    assert ev("activate(data.boards[0])")
    assert ev("""b.id==='alpha'&&!data.boards[1].items&&b.items[0].text==='alpha edited 2'&&elements.size===1&&
       !$('.image')&&!$('.shell')&&!$('.wireHit')&&undoStack.length===0&&redoStack.length===0""")
    ev("""async()=>{
      window.copied=null
      deliverFile=async file=>{window.copied=JSON.parse(await file.text())}
      await exportSheets(false)
    }""")
    assert ev("copied.boards.length===2&&copied.boards[1].items[104].data.length>1000&&copied.boards[1].items[105].text.endsWith('105end')")
    ev("io.reads=[];io.writes=[];b.items[0].text='done';deferSave()")
    assert ev("activate(data.boards[1])")
    wait("b.id==='beta'")
    wait("$$('img.pic').length===96&&detailReads===0&&requests.size===0&&!pendingLayout&&!detailTick")
    ev("io.decoded=0;io.reads=[];io.writes=[]")
    assert ev("activate(data.boards[0])")
    assert ev("!io.reads.concat(io.writes).some(k=>k.includes('beta'))&&io.decoded===0&&b.items[0].text==='done'"),ev('io')
    if not phone:
        assert ev('activate(data.boards[1])')
        ev('duplicateSheet()');wait("!switching&&b.title==='B1'")
        assert ev("b.items.length===192&&data.boards.length===3&&b.items[105]._lazy")
        ev("window.dup=b.id")
        assert ev('removeSheet()')
        assert ev("b.id==='alpha'&&data.boards.length===2")
        assert ev("async()=>!(await readEntry(sheetKey(dup)))&&!!(await readEntry(sheetKey('beta')))")
    ev("openPanel('preferences');settingPage='files';renderPanel()")
    assert ev("!!$('[data-key=autoFile]')&&prefs().autoFile&&!!$('[data-a=restoreAuto]')")
    ev("setPref('autoFile');closePanel();save()");ev("flushSave()");ev("flushArchive()")
    assert ev('!prefs().autoFile')
    ev("setPref('autoFile');b.items[0].text='timer';save()")
    p.wait_for_timeout(2450);ev('archiveChain')
    assert ev("async()=>JSON.parse(await (await storedFile(b.id)).text()).boards[0].items[0].text==='timer'")
    ev("restoreArchive()");wait('modal.open')
    p.locator('#modal button[type=submit]').click()
    wait("b.title.includes('恢复')")
    assert ev("b.items[0].text==='timer'&&b.id!=='alpha'&&data.boards.length===3")
    assert not errors,errors
    print('PASS isolation, late saves, huge board cold open, edit, autosave, all-board export, clone, restore',phone,no_fs,flush=True)
    ctx.close()

if __name__=='__main__':
    with sync_playwright() as pw:
        br=pw.chromium.launch(headless=True,executable_path=os.environ.get('CHROMIUM'),args=['--no-sandbox','--disable-dev-shm-usage'])
        exercise(br,False)
        exercise(br,True,True)
        br.close()
