"""Offline controls-plane pixel and repaint regression. Run with [path/to/web]."""
from io import BytesIO
from math import ceil, floor
from PIL import Image
from boards import start, wait, sync_playwright  # Uses canvas.route and the CLI root.

HEADER = ['header .documentPill', 'header .end']
DOCK = ['#toolbar', '#history', '#zoomtools', '#flip']


def check(p, mobile):
    ev = p.evaluate
    errors = []
    p.on('pageerror', lambda error: errors.append(str(error)))
    ev("""()=>{
      Object.assign(data.prefs,{motion:false,autoFile:false,glass:true,glass3D:true,
        material:'clear',cardGlass:false})
      applyPrefs()
      Object.assign(b.view,{three:false,grid:true,s:1,x:0,y:0,yaw:.08,pitch:.07,cz:0})
      for(let i=0;i<2;i++){
        const c=document.createElement('canvas');c.width=c.height=512
        const ctx=c.getContext('2d')
        ctx.fillStyle=i?'white':'black';ctx.fillRect(0,0,512,512)
        b.items.push({...make('image',i*3000,0),size:{w:1600,h:1600},data:c.toDataURL()})
      }
      for(let i=0;i<60;i++)b.items.push(make('plain',10000+i*200,0))
      render()
      window.settle=async()=>{for(let i=0;i<3;i++)await new Promise(r=>requestAnimationFrame(r))}
    }""")

    def settle():
        ev('settle()')
        wait(p, '!gridPlane.busy&&!gridPlane.next&&!pendingLayout&&!flight')

    def snap(side, selectors):
        # Real projected photos move below the dock. The header sits above
        # the stage, so vary its independent underlying page color as well.
        ev("""i=>{document.body.style.background=i?'white':'black';b.view.x=i*3000;layout()}""", side)
        wait(p, "$('.image:not([hidden]) .pic')&&$$('.pic').some(pic=>pic.naturalWidth===512&&getComputedStyle(pic).visibility==='visible')")
        settle()
        boxes = ev("""sels=>Object.fromEntries(sels.map(sel=>{
          const el=$(sel),r=el.getBoundingClientRect()
          return [sel,[r.left,r.top,r.right,r.bottom]]
        }))""", selectors)
        shot = Image.open(BytesIO(p.screenshot())).convert('RGB')
        d = shot.width / p.viewport_size['width']
        regions = {}
        for sel, (x, y, right, bottom) in boxes.items():
            # Stay inside the rounded material, excluding anti-aliased edges and shadows.
            pad = min(32, (bottom-y)*.5, (right-x)*.32)
            region = shot.crop((ceil((x+pad)*d), ceil((y+6)*d),
                                floor((right-pad)*d), floor((bottom-6)*d)))
            assert region.width > 0 and region.height > 0, (sel, boxes)
            regions[sel] = (region.size, region.tobytes())
        return shot, regions, boxes, d

    def compare(selectors):
        a, ra, boxes, d = snap(0, selectors)
        b, rb, other, _ = snap(1, selectors)
        assert boxes == other, (boxes, other)
        for sel in selectors:
            assert ra[sel] == rb[sel], (mobile, sel, 'pixels changed behind controls')
        if '#toolbar' in selectors:
            x = (boxes[HEADER[0]][2]+boxes[HEADER[1]][0])/2
            for pos in [(x, 22), (p.viewport_size['width']/2, boxes['#toolbar'][1]-6)]:
                pixel = tuple(round(v*d) for v in pos)
                c1, c2 = a.getpixel(pixel), b.getpixel(pixel)
                assert max(c1)<75 and min(c2)>180, (mobile, pos, c1, c2)
        else:
            assert a.tobytes()!=b.tobytes()

    compare(HEADER + DOCK)
    ev("switchView()")
    settle()
    assert ev("""b.view.three&&!!gridPlane.worker&&!gridPlane.fallback&&gridPlane.busy===null&&
      (()=>{
        const c=document.createElement('canvas');c.width=grid.width;c.height=grid.height
        const ctx=c.getContext('2d');ctx.drawImage(grid,0,0)
        return ctx.getImageData(0,0,grid.width,grid.height).data.some((v,i)=>i%4===3&&v)
      })()""")
    compare(HEADER + DOCK + ['#orbitHud'])
    ev("""()=>{
      const draw=paintScene;window.paints=0
      paintScene=(...args)=>{paints++;return draw(...args)}
    }""")
    counts=[]
    for action in ("openPanel('preferences')", "$('#drawer [data-a=prefTab][data-page=canvas]').click()",
                   "closePanel();toolsState()"):
        ev(action)
        settle()
        counts.append(ev("paints"))
        if len(counts)==2:
            assert ev("panel==='preferences'&&settingPage==='canvas'&&!drawer.hidden")
    assert counts == [0,0,0],counts
    ev("openPanel('preferences')")
    compare(HEADER + ['#drawer'])
    assert ev("!!gridPlane.worker&&!gridPlane.fallback&&gridPlane.busy===null")
    assert not errors, errors
    print('PASS', 'mobile' if mobile else 'desktop', 'unchanged 2D/3D rail, header, drawer and orbit pixels, grid worker, settings paints', counts, flush=True)


if __name__=='__main__':
    with sync_playwright() as pw:
        for mobile in (False,True):
            p = start(pw, mobile, 390 if mobile else 1280, 844 if mobile else 800)
            try:
                check(p, mobile)
            finally:
                p.context.browser.close()
