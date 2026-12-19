from boards import start,wait,sync_playwright
import sys
def run(pw,m):
 p=start(pw,m,360 if m else 1300,800)
 ev=p.evaluate
 errors=[]
 p.on('pageerror',lambda e:errors.append(str(e)))
 def hit(s):
  loc=p.locator(s).first
  loc.tap() if m else loc.click()
  p.wait_for_timeout(75)
 def snap(s):
  if m and 'extracted' not in sys.argv[1]:p.screenshot(path='qa104p27/'+s+'.png',scale='css')
 def tab(s):hit('[data-a=prefTab][data-page='+s+']')
 ok='#modal button[type=submit]'
 cancel='#modal .actions [data-a=cancel]'
 ev("""()=>{
   window.shape=()=>getComputedStyle($('.card.note'))
   Object.assign(data.prefs,{motion:false,autoFile:false,performance2D:false,performance3D:false,performanceGlobal:true})
   b.items=[Object.assign(make('note',-102,0),{title:'清单',text:'安排时间',size:{w:154,h:140}}),make('plain',120,0)]
   b.edges=[{a:b.items[0].id,b:b.items[1].id,line:{width:5,color:'#123123'}}]
   b.view.s=.57
   applyPrefs();render();openPanel('preferences')
 }""")
 assert ev("prefs().performanceGlobal&&fast2D()&&fast3D()&&shape().borderRadius==='0px'&&!prefs().glass&&!prefs().glass3D&&!prefs().cardGlass")
 assert p.locator('[data-key=performanceGlobal]').count()==1
 assert p.locator('section[data-page=look] [data-key=performanceGlobal]').count()==0
 assert ev("$$('.prefTabs button').every(n=>n.scrollWidth<=n.clientWidth+1)")
 snap('switch')
 tab('labs')
 performance=p.locator('section[data-page=labs] [data-key=performanceGlobal]')
 assert performance.is_visible() and performance.is_enabled() and performance.get_attribute('aria-checked')=='true'
 assert p.locator('section[data-page=look] [data-key=glass]').count()==0
 assert ev("!drawer.textContent.includes('卡顿')&&!$('#crowdReminderAt')")
 for k in ('glass','cardGlass','glass3D'):
  hit('[data-key='+k+']')
  assert ev("!modal.open&&prefs()."+k)
 snap('labs')
 for k in ('frost','clear'):
  hit('[data-value='+k+']')
  for i in (0,1):
   print('glass',k,i,ev("[shape().backdropFilter, shape().borderRadius,shape().boxShadow,document.documentElement.dataset.uiGlass]"))
   assert ev("shape().backdropFilter!=='none'&&shape().borderRadius==='0px'&&shape().boxShadow==='none'&&prefs().performanceGlobal")
   ev('switchView()')
  ev("settingPage='labs';openPanel('preferences')")
 assert ev("flushSave()")
 p.reload();wait(p,"ready&&prefs().glass&&prefs().glass3D&&prefs().performanceGlobal&&b.items.length===2")
 ev("openPanel('preferences')")
 hit('[data-key=contrast]')
 assert ev("document.documentElement.dataset.cardGlass==='false'&&document.documentElement.dataset.uiGlass==='false'")
 hit('[data-key=contrast]')
 tab('labs')
 hit('[data-key=glass]')
 assert ev("!modal.open&&!prefs().glass&&document.documentElement.dataset.cardGlass==='false'")
 print('PASS global performance in labs, directly enable UI and card glass, render, persistence, high contrast, disable',m)
 tab('layout')
 ev("prefs().positions={wide:{toolbar:[.22,.33]}};prefs().order=['image','note'];prefs().labels=false;renderPanel(true)")
 def check(s,before,after):
  hit(s);assert ev("modal.open&&("+before+")")
  hit(cancel);assert ev("!modal.open&&("+before+")")
  hit(s);hit(ok);assert ev("!modal.open&&("+after+")")
 check('[data-a=resetToolOrder]','prefs().order.length===2','!prefs().order.length&&!prefs().labels')
 check('[data-a=resetUI]','!!prefs().positions.wide&&!prefs().labels','!prefs().positions.wide&&prefs().labels')
 hit('[data-a=arrangeUI]')
 ev("prefs().positions={wide:{toolbar:[.12,.32]}}")
 check('[data-a=editReset]','customLayout&&!!prefs().positions.wide','customLayout&&!prefs().positions.wide')
 hit('[data-a=finishUI]')
 ev("prefs().titleColor='#112244';settingPage='type';openPanel('preferences')")
 check('button.neutral[data-key=titleColor]',"prefs().titleColor==='#112244'","!prefs().titleColor")
 ev("closePanel();openLine(keyOf(relations()[0]))")
 check('[data-a=lineDefault]','b.edges[0].line.width===5','!b.edges[0].line.width')
 ev("closePanel();b.items[0].titleColor='#132233';openStyleMenu(b.items[0])")
 hit('[data-a=clearStyle]');hit(cancel)
 assert ev("b.items[0].titleColor==='#132233'")
 ev("openStyleMenu(b.items[0])")
 hit('[data-a=clearStyle]');hit(ok)
 assert ev("!b.items[0].titleColor")
 ev("data.prefs.theme='dark';data.prefs.performanceGlobal=false;data.prefs.imagePlaceholders=true;applyPrefs();openPanel('preferences')")
 hit('[data-a=resetAll]');snap('ack')
 assert p.locator(ok).is_disabled()
 ev("modal.querySelector('form').requestSubmit()")
 assert ev("modal.open&&prefs().theme==='dark'")
 hit('.resetAck')
 assert not p.locator(ok).is_disabled()
 hit(cancel)
 assert ev("prefs().theme==='dark'&&!prefs().performanceGlobal&&!modal.open")
 hit('[data-a=resetAll]')
 assert p.locator(ok).is_disabled()
 hit('.resetAck input');hit(ok)
 assert ev("!modal.open&&prefs().theme==='light'&&!prefs().glass&&prefs().performanceGlobal&&!prefs().imagePlaceholders&&b.items.length===2&&b.edges.length===1")
 assert not errors,errors
 print('PASS reset all checkbox, cancel and confirm layout, order, editor, color, line and card styles',m)
 p.context.browser.close()
with sync_playwright() as pw:
 for m in (True,False):run(pw,m)
