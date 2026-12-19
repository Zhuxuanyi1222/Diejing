"""Switch the complete app offline. Identical text in a user's canvas stays intact."""
from boards import start, wait, sync_playwright


def run(pw,mobile):
    p=start(pw,mobile,360 if mobile else 1120,795)
    ev=p.evaluate
    errors=[]
    p.on('pageerror',lambda e:errors.append(str(e)))
    assert ev("uiChoice==='zh-CN'&&document.documentElement.lang==='zh-CN'")
    assert ev("""uiResolve('system','zh-Hant-HK')==='zh-TW'&&uiResolve('system','zh-SG')==='zh-CN'&&
        uiResolve('system','ja-JP')==='ja'&&uiResolve('system','fr')==='en'&&uiPreference('invalid')==='zh-CN'""")
    ev("""()=>{
      Object.assign(data.prefs,{autoFile:false,dockGuard:false,motion:false})
      applyPrefs()
      b.title='设置'
      b.items=[Object.assign(make('note',0,0),{title:'删除',text:'新建目标',memo:'复制'}),
        Object.assign(make('image',330,0),{filename:'设置.png',data:document.createElement('canvas').toDataURL()})]
      Object.assign(b.view,{s:.58,x:12,y:5,three:true,yaw:.18,pitch:-.08})
      b.edges=[{a:b.items[0].id,b:b.items[1].id}]
      render();remember()
      window.canvasContent=()=>JSON.stringify([b.title,b.items,b.view,b.edges,b.marks]);window.before=canvasContent()
      window.pic=$('img.pic')
      window.historyEntry=undoStack[0]
      window.same=()=>canvasContent()===before&&pic&&$('img.pic')===pic&&undoStack[0]===historyEntry
    }""")
    wait(p,"!!$('img.pic')?.naturalWidth")
    def hit(selector):
        el=p.locator(selector).first
        el.tap() if mobile else el.click()
    hit('header [data-a=preferences]')
    for choice,settings,copy,helptext in [
        ('en','Settings','Duplicate','Canvas controls'),('zh-TW','設定','複製','畫布操作'),
        ('zh-CN','设置','复制','画布操作'),('ja','設定','複製','キャンバスの操作')]:
        p.select_option('#uiLanguage',choice)
        assert ev('lang=>document.documentElement.lang===lang&&prefs().language===lang&&same()',choice)
        assert ev("v=>$('#panelHead').innerText.includes(v)&&$('header [data-a=preferences]').title===v",settings)
        assert ev("v=>$('#multiTools [data-a=duplicate]').innerText.includes(v)||$('#multiTools [data-a=duplicate]').textContent===v",copy)
        assert ev("$('#boardname').textContent==='设置'&&$('.note .ctitle').textContent.includes('删除')&&$('.note .bodyText').textContent==='新建目标'")
        for section in ('canvas','type','layout','files','labs','look'):
            hit('.prefTabs [data-page='+section+']')
            assert ev("s=>settingPage===s&&$('#panelBody').scrollWidth<=$('#panelBody').clientWidth+2",section), (choice,section,ev("[$('#panelBody').scrollWidth,$('#panelBody').clientWidth]"))
        ev("showHelp()")
        assert ev("s=>modal.innerText.includes(s)&&modal.innerText.includes('20%')",helptext)
        ev("modal.close()")
    assert ev('flushSave()')
    p.reload();wait(p,'ready&&!!b.items.length')
    assert ev("uiLocale==='ja'&&names.note==='ノート'&&b.title==='设置'&&b.items[0].memo==='复制'&&b.items[1].filename==='设置.png'")
    hit('header [data-a=preferences]')
    p.select_option('#uiLanguage','system')
    assert ev("uiChoice==='system'&&uiLocale===uiResolve('system')&&flushSave()")
    p.reload();wait(p,'ready')
    assert ev("uiChoice==='system'&&uiLocale===uiResolve('system')")
    ev('resetPreferences()')
    assert ev("uiLocale==='zh-CN'&&uiChoice==='zh-CN'&&b.items[0].text==='新建目标'")
    assert not errors,errors
    print('PASS languages, controls, persistence, camera, image and history',mobile)
    p.context.browser.close()


with sync_playwright() as pw:
    for mobile in (True,False):run(pw,mobile)
