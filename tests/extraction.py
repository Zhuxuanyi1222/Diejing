"""Redirect a delayed module attachment to the card extracted mid-read."""
from boards import start,wait,sync_playwright
def check(p):
 ev=p.evaluate
 ev("""async()=>{
   data.prefs.motion=false;data.prefs.autoFile=false;applyPrefs()
   const box=window.mod=make('module',0,0),n=window.node=make('image',0,0)
   const c=document.createElement('canvas');c.width=880;c.height=640
   n.data=c.toDataURL('image/png');b.items.push(n);render()
   await save()
   n.box=box.id;box.folded=true;b.items.push(box);render()
   await save();retainedPayloads.clear();payloadBytes=0
   const old=readPart
   const gate=new Promise(resolve=>window.go=resolve)
   readPart=async(...args)=>{await gate;return old(...args)}
   window.inspect=()=>{const el=elements.get(node.id)
     return [!!pendingReads.get(node),!!node._lazy,el._lite,el._dirty,el._wants,el.querySelector('.pic')?.naturalWidth,node.data.length,requests.size]}
   mod.folded=false;render()
 }""")
 wait(p,"!!pendingReads.get(node)",80)
 print('loading',ev('inspect()'),flush=True)
 ev("takeOut(node);node.x=0;node.y=0;render();go()")
 p.wait_for_timeout(300)
 print('takeout',ev("inspect()"),flush=True)
 wait(p,"!!$('.image .pic')&&$('.image .pic').naturalWidth===880",36)
 print("PASS attachment redirected when extracting mid-read")
with sync_playwright() as pw:
 for mobile in [False,True]:
  p=start(pw,mobile,390 if mobile else 1280,844 if mobile else 800)
  try:check(p)
  finally:p.context.browser.close()
