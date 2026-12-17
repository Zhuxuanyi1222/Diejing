"""Actual pointer input, including oblique drops in a group and non-Worker fallback."""
from boards import start,wait,sync_playwright
def check(p,mobile):
    ev=p.evaluate
    cdp=p.context.new_cdp_session(p)
    errors=[]
    p.on('pageerror',lambda err: errors.append(str(err)))
    def drag(a,b):
        def touch(kind,pt):
            cdp.send('Input.dispatchTouchEvent',{'type':'touch'+kind,'touchPoints':
               [] if kind=='End' else [{'x':pt[0],'y':pt[1],'id':1}]})
        if mobile: touch('Start',a)
        else:p.mouse.move(*a);p.mouse.down()
        for k in range(1,6):
            dst=[x+(y-x)*k/5 for x,y in zip(a,b)]
            if mobile:touch('Move',dst)
            else:p.mouse.move(*dst)
        p.wait_for_timeout(65)
        if mobile:touch('End',b)
        else:p.mouse.up()
        p.wait_for_timeout(85)
    ev("""mobile=>{
      Object.assign(data.prefs,{motion:false,autoFile:false,snap:false,dockGuard:false})
      applyPrefs()
      const size={w:190,h:132}
      Object.assign(b.view,{x:0,y:0,s:mobile?.42:.85,yaw:-.42,pitch:.15,cz:0,gap:130,three:false})
      window.a=spawn('note',null,{x:-162,y:-30,size:{...size}})
      window.c=spawn('note',null,{x:180,y:-30,size:{...size}})
      window.at=n=>{const r=stage.getBoundingClientRect(),q=positions.get(n.id);return [q.x+r.left,q.y+r.top]}
      window.clean=()=>Math.abs(a.x-c.x)>=190||Math.abs(a.y-c.y)>=132
      render()
    }""",mobile)
    drag(ev('at(c)'),ev('at(a)'))
    assert ev("!clean()&&hitCard(positions.get(a.id))===c"),ev('[a,c]')
    ev("historyStep();switchView();window.a=b.items[0];window.c=b.items[1];window.orig=depth(c)")
    src=ev("at(c)")
    target=[src[0]+(-34 if mobile else -64),src[1]+(60 if mobile else 98)]
    drag(src,target)
    assert ev("Math.abs(depth(c)-orig)>1&&depth(c)!==depth(a)&&c.y!==-30"),ev("[orig,depth(c),depth(a),c.y]")
    assert max(abs(x-y) for x,y in zip(ev("at(c)"),target))<3
    ev("""()=>{
      a.x=-155;c.x=135;a.y=c.y=0
      selected=new Set([a.id,c.id]);add('group')
      window.g=b.items.at(-1)
      changeMode('select')
    }""")
    drag(ev("at(c)"),ev("at(a)"))
    assert ev("clean()&&a.parent===g.id&&c.parent===g.id&&depth(a)===depth(c)"),ev("[a,c,g]")
    assert not errors,errors
    p.add_init_script('window.Worker=undefined')
    p.reload();wait(p,'ready')
    assert ev("""()=>{Object.assign(b.view,{three:true,grid:true,yaw:-.45});layout()
       const ctx=grid.getContext('2d')
       return gridPlane.fallback&&ctx.getImageData(0,0,grid.width,grid.height).data.some((v,i)=>i%4===3&&v)
       }""")
    assert not errors,errors
    print('PASS pointer drop in 2D, 3D free depth, angled group drop and Worker fallback',mobile,flush=True)
if __name__=='__main__':
    with sync_playwright() as pw:
        for mobile in (False,True):
            p=start(pw,mobile,390 if mobile else 1220,844 if mobile else 795)
            try: check(p,mobile)
            finally:p.context.browser.close()
