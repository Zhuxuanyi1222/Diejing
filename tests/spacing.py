"""Offline same-layer placement, grouped card and history regressions."""
import os
from playwright.sync_api import sync_playwright
import canvas


SCENES = r"""async()=>{
    const check=(ok,msg)=>{if(!ok)throw Error(msg)}
    const place=(type,x,y,extra={})=>{
      const n=Object.assign(make(type,x,y),extra)
      b.items.push(n)
      return n
    }
    function apart(a,c){
      const s=shownSize(a),t=shownSize(c)
      return Math.abs(a.x-c.x)>=(s.w+t.w)/2||Math.abs(a.y-c.y)>=(s.h+t.h)/2
    }
    function contains(group,n){
      const s=shownSize(group),t=shownSize(n)
      return Math.abs(group.x-n.x)+t.w/2<=s.w/2&&Math.abs(group.y-n.y)+t.h/2<=s.h/2
    }
    const initial=()=>{
      selected.clear();b.items=[];b.edges=[];b.marks=[]
      undoStack=[];redoStack=[]
      Object.assign(b.view,{x:0,y:0,s:1,three:true,yaw:.23,pitch:.12})
      Object.assign(data.prefs,{motion:false,snap:false,autoFile:false})
    }
    initial()
    const g=place('group',0,0,{w:380,h:240})
    const a=place('note',0,0,{parent:g.id,size:{w:168,h:130}})
    const z=place('image',0,0,{parent:g.id,size:{w:167,h:129}})
    const mark=inkCard('pen',[[0,0],[32,35]],3);b.items.push(mark);attachInk(mark,z)
    const distant=place('plain',0,0,{z:3,size:{w:200,h:120}})
    const module=place('module',-852,0)
    const stowed=place('note',0,0,{box:module.id}),hidden=place('plain',0,0,{conditionOf:a.id})
    render()
    const orig=[mark.x-z.x,mark.y-z.y]
    remember()
    check(separateCards([z]),'colliding group child did not move')
    layout()
    check(a.x===0&&a.y===0&&distant.x===0&&distant.y===0,'moved an unrelated or other-depth card')
    check(apart(a,z)&&contains(g,a)&&contains(g,z),'group children collide or do not fit')
    check(g.w>380||g.h>240,'group failed to grow')
    check(stowed.x===0&&stowed.y===0&&hidden.x===0&&hidden.y===0,'contained item moved')
    check(mark.x-z.x===orig[0]&&mark.y-z.y===orig[1],'stroke detached from host')
    const el=elements.get(g.id)
    check(el.offsetWidth===g.w&&el.offsetHeight===g.h,'group DOM size stale')
    check(!separateCards([z]),'second pass moved a valid placement')
    historyStep()
    check(here(g.id).h===240&&here(g.id).w===380&&here(z.id).y===0&&here(z.id).x===0,'undo')
    historyStep(false)
    check(here(g.id).h===g.h&&here(g.id).w===g.w&&here(z.id).x===z.x&&here(z.id).y===z.y,'redo')
    b.view.three=false;layout()
    check(separateCards([here(distant.id)]),'flat collision not detected')
    layout()
    check(apart(here(g.id),here(distant.id)),'flat collision remained')
    check(!separateCards([],{all:true}),'second flat pass moved a valid placement')

    initial()
    const outer=place('group',0,0,{w:860,h:660})
    const inner=place('group',0,0,{w:650,h:440,parent:outer.id})
    const inside=[0,1,2].map(i=>place('note',0,0,{parent:inner.id,size:{w:163,h:110},z:i}))
    render()
    check(separateCards([],{all:true}),'nested collisions')
    layout()
    check(outer.w===860&&outer.h===660&&inner.w===650&&inner.h===440,'unnecessary frame growth')
    check(inside.every(n=>contains(inner,n)&&inside.every(t=>n===t||apart(n,t))),'nested siblings')
    const freeze=JSON.stringify(b.items.map(n=>[n.x,n.y,n.w,n.h]))
    for(let i=0;i<8;i++){b.view.yaw+=.25;layout()}
    check(freeze===JSON.stringify(b.items.map(n=>[n.x,n.y,n.w,n.h])),'camera wrote placement')

    for(const three of [false,true]){
      initial()
      Object.assign(b.view,{three,yaw:0,pitch:0})
      const group=place('group',0,0,{w:648,h:465})
      render()
      const origin={x:stage.clientWidth/2,y:stage.clientHeight/2}
      for(let i=0;i<3;i++)add('note',origin,{size:{w:165,h:106}})
      const items=b.items.slice(1)
      check(items.length===3&&items.every(n=>n.parent===group.id),'real group insertion')
      check(items.every(n=>items.every(t=>n===t||apart(n,t))),'add hook did not separate')
      for(const n of items){n.x=0;n.y=0}
      layout()
      const before=undoStack.length
      arrange()
      check(undoStack.length===before+1,'single-group tidy missing history')
      check(items.every(n=>items.every(t=>n===t||apart(n,t))),'single-group tidy')
      historyStep()
      check(b.items.slice(1).every(n=>n.x===0&&n.y===0),'single-group tidy undo')
    }
    initial()
    b.view.three=false
    const stack=Array.from({length:320},(_,i)=>place('plain',0,0,{size:{w:160+i%8*9,h:76+i%4*12}}))
    render()
    check(separateCards([],{all:true}),'stack did not separate')
    check(stack[0].x===0&&stack[0].y===0,'earliest card moved')
    check(stack.every((n,i)=>stack.every((t,j)=>i<=j||apart(n,t))),'stack still intersects')
    check(!separateCards([],{all:true}),'stack drifted')
}"""


def exercise(browser, phone):
    size = {'width':390,'height':844} if phone else {'width':1280,'height':800}
    context = browser.new_context(viewport=size, is_mobile=phone, has_touch=phone,
                                  offline=True, service_workers='block')
    context.route('**/*', canvas.route)
    page = context.new_page()
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.goto(canvas.ORIGIN+'/index.html')
    canvas.wait_ready(page)
    page.evaluate(SCENES)
    page.wait_for_timeout(150)
    assert not errors, errors
    print('PASS same-plane spacing, group/ink, history, nested groups, 320-card stack', phone, flush=True)
    context.close()


if __name__=='__main__':
    with sync_playwright() as pw:
        browser=pw.chromium.launch(headless=True,executable_path=os.environ.get('CHROMIUM'),
            args=['--no-sandbox','--disable-dev-shm-usage'])
        for phone in (False,True):
            exercise(browser,phone)
        browser.close()
